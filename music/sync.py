#!/usr/bin/env python3
"""Keep the song audio in a Cloudflare R2 bucket and the song metadata in git.

Each song is a directory songs/<book>/<song>/ with song.json (the brief: what the song must be; and the Suno
style and excluded styles written from it), lyrics.txt, its Spanish translation lyrics.es.txt and one audio. Drop the WAV downloaded from Suno into that directory and run this script: it
converts the file to audio.flac and records its sha256 in song.json. Once the song is linked to a track of a workout,
it uploads it to the bucket, ordered by workout: <workout>/<NN>_<track type>_<title>_<bpm>bpm.flac, with NN the
position of the track in the workout (01 = the warm-up), and records those keys in song.json. A song used by two
workouts is in both folders; a song with no track is not uploaded. When a track moves, changes its bpm or takes
another song, the next push moves the audio to its new key. Audio files are git-ignored. To change a song's audio,
put the new WAV in place of the old one.

Examples:
  python3 sync.py                                   # validate every song, convert new audio, upload
  python3 sync.py push gatsby/green_light           # the same, for one song
  python3 sync.py push gatsby/green_light --replace # overwrite the audio in the bucket with a new one
  python3 sync.py push --no-upload                  # convert only; upload on a later push
  python3 sync.py pull                              # download the audio missing here (e.g. on a new machine)
  python3 sync.py status --remote                   # songs, local copies and the bucket
  python3 sync.py check                             # validate song.json, lyrics.txt and lyrics.es.txt only
  python3 sync.py selftest                          # check the request signing against the AWS test vector

Credentials (environment variables, or KEY=value lines in the git-ignored music/r2.env):
  R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET
  R2_ENDPOINT (optional, defaults to https://<R2_ACCOUNT_ID>.r2.cloudflarestorage.com)
"""
from __future__ import annotations

import argparse
import datetime
import hashlib
import hmac
import json
import os
import pathlib
import re
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request

import books

ROOT = pathlib.Path(__file__).resolve().parent
SONGS = ROOT / "songs"
WORKOUTS = ROOT.parent / "workout" / "workouts"
SOUNDS = ROOT / "sounds.json"     # library of genres per category, with their recipes, for the Suno prompts
ENV_FILE = ROOT / "r2.env"
CLIMB_BPM = (120, 150)      # climbs are ridden on the beat at half the BPM, workout/README.md, "Riding on the beat"
CLIMB_BPM_ASKED = (124, 140)     # what the brief asks for, with room for Suno missing the tempo
SOUND_FIELDS = ("name", "track_types", "bpm", "mood", "drums", "bass", "instruments", "vocals", "production")
VOCALS = {"male", "female", "instrumental"}     # who sings: the values of Suno's Vocal Gender option, or nobody
TRANSLATION = "lyrics.es.txt"     # Spanish, to read next to lyrics.txt; never sung
CATEGORIES = {"electronic", "rock_metal", "latin", "funk_disco"}   # music styles, README.md (repo root), "Workouts"
TRACK_TYPES = {"warmup", "flat", "climb", "intervals", "sprint", "recovery", "cooldown"}   # as in workout/validate.py
SUNO_LIMITS = {"style": 1000, "exclude_styles": 1000, "lyrics.txt": 5000}   # characters, Suno v4.5 and later
AUDIO = {".wav", ".flac", ".aiff", ".aif", ".mp3", ".m4a", ".aac", ".ogg", ".opus"}
LOSSY = {".mp3", ".m4a", ".aac", ".ogg", ".opus"}
AUDIO_FILE = "audio.flac"
PART_BYTES = 64 << 20    # of the files that are uploaded in parts
EMPTY_SHA256 = hashlib.sha256(b"").hexdigest()


def die(msg: str):
    sys.exit(f"error: {msg}")     # printed to stderr, exit code 1


# ---------------------------------------------------------------------------------------------------------------
# S3-compatible client (AWS Signature Version 4), standard library only.

def _hmac(key: bytes, msg: str) -> bytes:
    return hmac.new(key, msg.encode(), hashlib.sha256).digest()


def sign_v4(method: str, host: str, path: str, headers: dict, payload_sha256: str, access_key: str,
            secret_key: str, region: str, amz_date: str, query: str = "", service: str = "s3") -> str:
    """Return the Authorization header value. `headers` must include x-amz-date and x-amz-content-sha256."""
    canonical_uri = urllib.parse.quote(path, safe="/~")
    all_headers = {"host": host, **{k.lower(): " ".join(str(v).split()) for k, v in headers.items()}}
    names = sorted(all_headers)
    canonical_headers = "".join(f"{n}:{all_headers[n]}\n" for n in names)
    signed_headers = ";".join(names)
    canonical_request = "\n".join([method, canonical_uri, query, canonical_headers, signed_headers, payload_sha256])
    date = amz_date[:8]
    scope = f"{date}/{region}/{service}/aws4_request"
    string_to_sign = "\n".join(["AWS4-HMAC-SHA256", amz_date, scope,
                                hashlib.sha256(canonical_request.encode()).hexdigest()])
    key = _hmac(("AWS4" + secret_key).encode(), date)
    for part in (region, service, "aws4_request"):
        key = _hmac(key, part)
    signature = hmac.new(key, string_to_sign.encode(), hashlib.sha256).hexdigest()
    return f"AWS4-HMAC-SHA256 Credential={access_key}/{scope}, SignedHeaders={signed_headers}, Signature={signature}"


class Bucket:
    def __init__(self, name: str | None = None):
        """The bucket of the songs, or another one of the same account."""
        load_env_file()
        missing = [v for v in ("R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", *(() if name else ("R2_BUCKET",))) if not os.environ.get(v)]
        endpoint = os.environ.get("R2_ENDPOINT")
        if not endpoint:
            if not os.environ.get("R2_ACCOUNT_ID"):
                missing.insert(0, "R2_ACCOUNT_ID")
            else:
                endpoint = f"https://{os.environ['R2_ACCOUNT_ID']}.r2.cloudflarestorage.com"
        if missing:
            die(f"missing {', '.join(missing)} (set them in the environment or in {ENV_FILE.relative_to(ROOT.parent)})")
        url = urllib.parse.urlsplit(endpoint)
        self.scheme, self.host = url.scheme, url.netloc
        self.bucket = name or os.environ["R2_BUCKET"]
        self.access_key = os.environ["R2_ACCESS_KEY_ID"]
        self.secret_key = os.environ["R2_SECRET_ACCESS_KEY"]
        self.region = "auto"   # R2 accepts "auto"; any S3 region name also works

    def _request(self, method: str, key: str, body: bytes = b"", payload_sha256: str = EMPTY_SHA256,
                 extra: dict | None = None, query: dict | None = None):
        path = f"/{self.bucket}/{key}"
        amz_date = datetime.datetime.now(datetime.timezone.utc).strftime("%Y%m%dT%H%M%SZ")
        headers = {"x-amz-date": amz_date, "x-amz-content-sha256": payload_sha256, **(extra or {})}
        qs = "&".join(f"{urllib.parse.quote(k, safe='~')}={urllib.parse.quote(str(v), safe='~')}" for k, v in sorted((query or {}).items()))
        headers["Authorization"] = sign_v4(method, self.host, path, headers, payload_sha256, self.access_key,
                                           self.secret_key, self.region, amz_date, qs)
        url = f"{self.scheme}://{self.host}{urllib.parse.quote(path, safe='/~')}" + (f"?{qs}" if qs else "")
        req = urllib.request.Request(url, data=body if method in ("PUT", "POST") else None, headers=headers, method=method)
        return urllib.request.urlopen(req, timeout=300)

    def refused(self):
        die(f"R2 refuses access to the bucket {self.bucket}: create it, and give the token access to it")

    def head(self, key: str) -> dict | None:
        try:
            with self._request("HEAD", key) as r:
                return {k.lower(): v for k, v in r.headers.items()}
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return None
            if e.code == 403:
                self.refused()
            die(f"HEAD {key}: HTTP {e.code} {e.reason}")
        except urllib.error.URLError as e:
            die(f"cannot reach the bucket: {e.reason}")

    def put(self, key: str, path: pathlib.Path, sha256: str, content_type: str = "audio/flac"):
        body = path.read_bytes()
        try:
            with self._request("PUT", key, body, sha256,
                               {"content-type": content_type, "x-amz-meta-sha256": sha256}):
                pass
        except urllib.error.HTTPError as e:
            die(f"PUT {key}: HTTP {e.code} {e.reason}\n{e.read().decode(errors='replace')}")
        except urllib.error.URLError as e:
            die(f"cannot reach the bucket: {e.reason}")

    def put_parts(self, key: str, path: pathlib.Path, sha256: str, content_type: str, progress=lambda done, total: None,
                  part_bytes: int = PART_BYTES):
        """Upload a big file in parts (S3 multipart): only one part is in memory, a part that fails is tried again, and there is no limit of
        5 GB. Nothing shows up at the key until all of them are there. `progress` is called with the bytes sent and the total."""
        def call(method, body=b"", extra=None, query=None):
            for wait in (2, 8, 30, None):
                try:
                    with self._request(method, key, body, hashlib.sha256(body).hexdigest(), extra, query) as r:
                        return r.headers, r.read().decode()
                except (urllib.error.URLError, OSError) as e:
                    code = getattr(e, "code", None)
                    if wait is None or (code is not None and code < 500 and code not in (408, 429)):
                        if code == 403:
                            self.refused()
                        die(f"{method} {key}: " + (f"HTTP {code} {e.reason}" if code else f"cannot reach the bucket: {e}"))
                    time.sleep(wait)

        total, done, tags = path.stat().st_size, 0, []
        progress(0, total)
        _, answer = call("POST", extra={"content-type": content_type, "x-amz-meta-sha256": sha256}, query={"uploads": ""})
        upload = re.search(r"<UploadId>(.*?)</UploadId>", answer, re.S)[1]
        try:
            with open(path, "rb") as f:
                while (chunk := f.read(part_bytes)) or not tags:
                    headers, _ = call("PUT", chunk, query={"partNumber": len(tags) + 1, "uploadId": upload})
                    tags.append(headers["ETag"])
                    done += len(chunk)
                    progress(done, total)
            parts = "".join(f"<Part><PartNumber>{n}</PartNumber><ETag>{tag}</ETag></Part>" for n, tag in enumerate(tags, 1))
            _, answer = call("POST", f"<CompleteMultipartUpload>{parts}</CompleteMultipartUpload>".encode(), query={"uploadId": upload})
            if "<Error>" in answer:     # it can fail with a 200
                die(f"PUT {key}: {answer}")
        except BaseException:           # also Ctrl+C: R2 would keep the parts for a week
            try:
                self._request("DELETE", key, query={"uploadId": upload}).close()
            except OSError:
                pass
            raise
        there = self.head(key) or {}
        if there.get("content-length") != str(total) or there.get("x-amz-meta-sha256") != sha256:
            die(f"PUT {key}: what arrived does not match the file")

    def get(self, key: str, dest: pathlib.Path, sha256: str):
        tmp = dest.with_suffix(dest.suffix + ".part")
        h = hashlib.sha256()
        try:
            with self._request("GET", key) as r, open(tmp, "wb") as f:
                while chunk := r.read(1 << 20):
                    h.update(chunk)
                    f.write(chunk)
        except urllib.error.HTTPError as e:
            tmp.unlink(missing_ok=True)
            die(f"GET {key}: HTTP {e.code} {e.reason}")
        if h.hexdigest() != sha256:
            tmp.unlink()
            die(f"GET {key}: sha256 mismatch (got {h.hexdigest()}, expected {sha256})")
        tmp.replace(dest)

    def keys(self, prefix: str = "") -> list[str]:
        """Every key in the bucket that starts with prefix. The XML answer is read with regular expressions: some Python
        builds have a broken XML parser (pyexpat)."""
        import html
        found, token = [], None
        while True:
            query = {"list-type": 2, "prefix": prefix, **({"continuation-token": token} if token else {})}
            with self._request("GET", "", query=query) as r:
                text = r.read().decode()
            found += [html.unescape(k) for k in re.findall(r"<Key>(.*?)</Key>", text, re.S)]
            more = re.search(r"<NextContinuationToken>(.*?)</NextContinuationToken>", text, re.S)
            if not more:
                return found
            token = html.unescape(more.group(1))

    def copy(self, old: str, new: str):
        """Copy an object to another key, with its metadata, and check the copy."""
        before = self.head(old)
        try:
            with self._request("PUT", new, extra={"x-amz-copy-source": urllib.parse.quote(f"/{self.bucket}/{old}", safe="/~")}):
                pass
        except urllib.error.HTTPError as e:
            die(f"COPY {old} -> {new}: HTTP {e.code} {e.reason}")
        after = self.head(new)
        if not after or after.get("content-length") != before.get("content-length") or after.get("x-amz-meta-sha256") != before.get("x-amz-meta-sha256"):
            die(f"COPY {old} -> {new}: the copy does not match")

    def delete(self, key: str):
        try:
            with self._request("DELETE", key):
                pass
        except urllib.error.HTTPError as e:
            if e.code != 404:
                die(f"DELETE {key}: HTTP {e.code} {e.reason}")

    def move(self, old: str, new: str):
        """Copy an object to another key, check the copy and delete the old one."""
        self.copy(old, new)
        self.delete(old)


def load_env_file():
    if not ENV_FILE.exists():
        return
    for line in ENV_FILE.read_text().splitlines():
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            k, v = line.split("=", 1)
            os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))


# ---------------------------------------------------------------------------------------------------------------
# Songs

def song_dir(name: str) -> pathlib.Path:
    """Accept 'gatsby/green_light', 'songs/gatsby/green_light', or a path to the song directory or its song.json."""
    name = str(pathlib.Path(name).parent) if name.endswith("song.json") else name
    for cand in (pathlib.Path(name), SONGS / name, ROOT / name):
        if (cand / "song.json").exists():
            return cand.resolve()
    die(f"no song.json for '{name}' (expected {SONGS.relative_to(ROOT.parent)}/<book>/<song>/song.json)")


def song_id(d: pathlib.Path) -> str:
    return d.relative_to(SONGS).as_posix()


def all_songs(names: list[str]) -> list[pathlib.Path]:
    if names:
        return [song_dir(n) for n in names]
    return sorted(p.parent.resolve() for p in SONGS.glob("*/*/song.json"))


def load(d: pathlib.Path) -> dict:
    try:
        return json.loads((d / "song.json").read_text())
    except json.JSONDecodeError as e:
        die(f"{d / 'song.json'}: {e}")


def save(d: pathlib.Path, song: dict):
    (d / "song.json").write_text(dump(song))


def dump(song: dict) -> str:
    """JSON with one section of the structure per line."""
    text = json.dumps({**song, "structure": "@"} if song.get("structure") else song, indent=2, ensure_ascii=False)
    rows = ",\n".join("    " + json.dumps(x, ensure_ascii=False) for x in song.get("structure") or [])
    return text.replace('"structure": "@"', f'"structure": [\n{rows}\n  ]', 1) + "\n"


def lyrics_text(d: pathlib.Path, name: str = "lyrics.txt") -> str:
    path = d / name
    return path.read_text().strip() if path.exists() else ""


def lyrics_sections(text: str) -> list[dict]:
    """The lyrics split at their [Section: direction] tags. Blank lines are dropped."""
    out = []
    for line in filter(None, map(str.strip, text.splitlines())):
        if m := re.fullmatch(r"\[([^\]:]+)(?::([^\]]*))?\]", line):
            out.append({"section": m[1].strip(), "direction": (m[2] or "").strip(), "lines": []})
        else:
            if not out:
                out.append({"section": "", "direction": "", "lines": []})
            out[-1]["lines"].append(line)
    return out


def translation_problems(lyrics: str, translation: str) -> list[str]:
    """The translation is read next to the lyrics, so it needs the same sections with as many lines in each."""
    if not translation:
        return [f"missing or empty {TRANSLATION}"]
    ours, theirs = lyrics_sections(lyrics), lyrics_sections(translation)
    if [s["section"] for s in ours] != [s["section"] for s in theirs]:
        return [f"the sections of {TRANSLATION} ({', '.join(s['section'] for s in theirs)}) are not those of lyrics.txt"]
    return [f"{TRANSLATION}: section {i} ({a['section']}) has {len(b['lines'])} lines, lyrics.txt has {len(a['lines'])}"
            for i, (a, b) in enumerate(zip(ours, theirs), 1) if len(a["lines"]) != len(b["lines"])]


def has_prompt(song: dict) -> bool:
    """False for a song with only the brief, or the brief and the lyrics: the Suno prompt is still to be written."""
    return bool(song.get("style") or song.get("exclude_styles") or song.get("audio"))


def only_started(d: pathlib.Path, song: dict) -> bool:
    """A song that the studio initialized and nobody has worked on: what its track asks for, a book and a chapter."""
    return not song.get("title") and {p.name for p in d.iterdir()} <= {"song.json", ".DS_Store"}


def problems(d: pathlib.Path, song: dict) -> list[str]:
    out = []

    def need(where: dict, prefix: str, *fields: str):
        out.extend(f"missing '{prefix}{f}'" for f in fields if where.get(f) in (None, "", [], {}))

    def within(field: str, low: int, high: int):
        v = song.get(field)
        if v is not None and not (isinstance(v, (int, float)) and low <= v <= high):
            out.append(f"{field} {v!r} is not between {low} and {high}")

    # The brief: what the song must be.
    need(song, "", "title", "category", "genre", "track_type", "bpm", "energy", "target_duration_s", "vocals", "structure")
    if not song.get("audio"):       # songs made before signatures existed keep their audio without one
        need(song, "", "signature")
    if song.get("category") and song["category"] not in CATEGORIES:
        out.append(f"category '{song['category']}' is not one of {', '.join(sorted(CATEGORIES))}")
    if song.get("track_type") and song["track_type"] not in TRACK_TYPES:
        out.append(f"track_type '{song['track_type']}' is not one of {', '.join(sorted(TRACK_TYPES))}")
    within("bpm", 60, 180)
    within("energy", 1, 5)
    if song.get("track_type") == "climb":
        within("bpm", *CLIMB_BPM)
    within("target_duration_s", 30, 480)
    ref = song.get("reference") or {}
    need(ref, "reference.", "book", "chapter", "focus")
    out.extend(f"'reference.{f}' is not a field of a song: it is in the book" for f in ref if f not in ("book", "chapter", "focus"))
    if ref.get("book") and ref["book"] not in books.book_ids():
        out.append(f"there is no book '{ref['book']}' in {books.BOOKS.name}/ (add it in the studio, or with books.py)")
    elif ref.get("book") and ref.get("chapter") and ref["chapter"] not in [c["number"] for c in books.load(ref["book"])["chapters"]]:
        out.append(f"book '{ref['book']}' has no chapter {ref['chapter']!r}")
    elif ref.get("book") and ref.get("chapter") and not books.usable(books.load(ref["book"])["chapters"][ref["chapter"] - 1]):
        out.append(f"chapter {ref['chapter']} of '{ref['book']}' has less than {books.MIN_WORDS} words, too short for a song")
    if ref.get("book") and ref["book"] != d.parent.name:
        out.append(f"the song is in {d.parent.name}/, but its book is '{ref['book']}'")
    need(song.get("lyrics") or {}, "lyrics.", "language",
         *(() if song.get("vocals") == "instrumental" else ("point_of_view", "feeling", "hook")))
    if song.get("vocals") and song["vocals"] not in VOCALS:
        out.append(f"vocals '{song['vocals']}' is not one of {', '.join(sorted(VOCALS))}")
    genres = json.loads(SOUNDS.read_text())["sounds"].get(song.get("category"), {})
    if song.get("genre") and song["genre"] not in genres:
        out.append(f"genre '{song['genre']}' is not in the '{song.get('category')}' library of {SOUNDS.name}")
    if "sound" in song:
        out.append(f"'sound' is not a field of a song: its recipe is the one of its genre in {SOUNDS.name}")
    for i, part in enumerate(song.get("structure") or [], 1):
        need(part, f"structure[{i}].", "section", "direction")

    # The Suno prompt, written from the brief. The lyrics come first, so they can be there without the styles.
    lyrics = lyrics_text(d)
    if has_prompt(song):
        need(song, "", "style", "exclude_styles")
        if not lyrics:
            out.append("missing or empty lyrics.txt")
    for name, text in (("style", song.get("style")), ("exclude_styles", song.get("exclude_styles")),
                       ("lyrics.txt", lyrics)):
        if len(text or "") > SUNO_LIMITS[name]:
            out.append(f"{name} has {len(text)} characters; Suno takes {SUNO_LIMITS[name]}")
    if lyrics and song.get("structure"):
        tags = [t.split(":")[0].strip() for t in re.findall(r"^\[([^\]]+)\]\s*$", lyrics, re.M)]
        wanted = [part.get("section") for part in song["structure"]]
        if tags != wanted:
            out.append(f"the sections of lyrics.txt ({', '.join(tags)}) are not those of 'structure' "
                       f"({', '.join(map(str, wanted))})")
    if lyrics:
        out += translation_problems(lyrics, lyrics_text(d, TRANSLATION))
    return out


def library_problems() -> list[str]:
    """The library of genres: every genre complete."""
    out, library = [], json.loads(SOUNDS.read_text())
    out += [f"missing avoid.{k}" for k in ("intense", "chill") if not library.get("avoid", {}).get(k)]
    for category, sounds in library["sounds"].items():
        if category not in CATEGORIES:
            out.append(f"unknown category '{category}'")
        for name, s in sounds.items():
            where = f"{category}/{name}"
            out += [f"{where}: missing '{f}'" for f in SOUND_FIELDS if not s.get(f)]
            out += [f"{where}: unknown track type '{t}'" for t in s.get("track_types", []) if t not in TRACK_TYPES]
            lo, hi = s.get("bpm") or (0, 0)
            if not 60 <= lo <= hi <= 180:
                out.append(f"{where}: bpm must be a range within 60-180")
            if "climb" in s.get("track_types", []) and (hi < CLIMB_BPM_ASKED[0] or lo > CLIMB_BPM_ASKED[1]):
                out.append(f"{where}: a climb needs {CLIMB_BPM_ASKED[0]}-{CLIMB_BPM_ASKED[1]} bpm")
            if "{gender}" not in s.get("vocals", ""):
                out.append(f"{where}: vocals needs {{gender}}")
    return out


def library_gaps() -> list[str]:
    """The types of track without a genre yet. Not an error: a library grows with the songs of its category."""
    return [f"{category}: no genre yet for {', '.join(gap)}" for category, genres in json.loads(SOUNDS.read_text())["sounds"].items()
            if (gap := sorted(TRACK_TYPES - {t for g in genres.values() for t in g.get("track_types", [])}))]


def validate(dirs: list[pathlib.Path]):
    bad = [(song_id(d), p) for d in dirs for p in problems(d, load(d))]
    if bad:
        die("invalid songs:\n" + "\n".join(f"  {sid}: {p}" for sid, p in bad))


def slug(text: str) -> str:
    import unicodedata
    ascii_text = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "-", ascii_text.lower()).strip("-")


def places(sid: str) -> list[str]:
    """The keys of a song in the bucket: one per track of a workout that uses it, in its workout's folder."""
    title, keys = load(SONGS / sid).get("title") or sid.split("/")[-1], []
    for path in sorted(WORKOUTS.glob("*.json")):
        workout = json.loads(path.read_text())
        for i, track in enumerate(workout.get("tracks", []), 1):
            music = track.get("music") or {}
            if music.get("song") == sid:
                keys.append(f"{workout.get('id', path.stem)}/{i:02d}_{track.get('type', 'track')}_{slug(title)}_"
                            f"{round(music.get('bpm', 0))}bpm.flac")
    return keys


def sha256_file(path: pathlib.Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        while chunk := f.read(1 << 20):
            h.update(chunk)
    return h.hexdigest()


def probe_duration(path: pathlib.Path) -> float:
    out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)],
                         capture_output=True, text=True)
    if out.returncode != 0:
        die(f"ffprobe failed on {path}:\n{out.stderr}")
    return round(float(out.stdout.strip()), 2)


def to_flac(src: pathlib.Path, dest: pathlib.Path):
    if not shutil.which("ffmpeg"):
        die("ffmpeg not found")
    with tempfile.TemporaryDirectory() as tmpdir:
        tmp = pathlib.Path(tmpdir) / dest.name
        # No metadata and bit-exact flags: the same input gives the same bytes.
        cmd = ["ffmpeg", "-v", "error", "-y", "-i", str(src), "-map", "0:a:0", "-map_metadata", "-1",
               "-fflags", "+bitexact", "-flags:a", "+bitexact", "-c:a", "flac", "-compression_level", "8", str(tmp)]
        r = subprocess.run(cmd, capture_output=True, text=True)
        if r.returncode != 0:
            die(f"ffmpeg failed on {src}:\n{r.stderr}")
        shutil.move(tmp, dest)


def source_files(d: pathlib.Path) -> list[pathlib.Path]:
    """The audio files dropped in the song directory. There should be one at most."""
    return sorted(p for p in d.iterdir() if p.is_file() and p.suffix.lower() in AUDIO and p.name != AUDIO_FILE)


def several_sources(d: pathlib.Path, files: list[pathlib.Path]) -> str:
    return f"{song_id(d)} has several audio files ({', '.join(p.name for p in files)}); leave only the one to use"


def to_convert(d: pathlib.Path, song: dict, src: pathlib.Path, digest=None) -> bool:
    """Whether the file dropped in the song directory is not the song's audio yet, or its audio.flac is gone."""
    old = song.get("audio")
    return not old or not (d / AUDIO_FILE).exists() or old.get("source_sha256") != (digest or sha256_file)(src)


def ingest(d: pathlib.Path, song: dict) -> bool:
    """Convert the audio file dropped in the song directory, if it is new. Returns whether it did (save song.json)."""
    sid, old, dest = song_id(d), song.get("audio"), d / AUDIO_FILE
    files = source_files(d)
    if not files:
        return False
    if len(files) > 1:
        die(several_sources(d, files))
    src = files[0]
    if not to_convert(d, song, src):
        return False
    src_sha = sha256_file(src)
    if dest.exists() and not old:
        die(f"{dest} exists but is not in song.json; move it away first")
    if src.suffix.lower() in LOSSY:
        print(f"warning: {src.name} is lossy; download the WAV from Suno when you can", file=sys.stderr)
    to_flac(src, dest)
    song["audio"] = {"source_sha256": src_sha, "sha256": sha256_file(dest), "bytes": dest.stat().st_size,
                     "duration_s": probe_duration(dest)}
    if old and song["audio"]["sha256"] == old["sha256"]:
        song["audio"].update({k: old[k] for k in ("keys", "old_keys") if old.get(k)})
    elif old and (stale := [*old.get("keys", []), *(k for k in old.get("old_keys", []) if k not in old.get("keys", []))]):
        song["audio"]["old_keys"] = stale   # the bucket still has the previous audio there: this one is not uploaded
    print(f"{sid}: {src.name} -> {AUDIO_FILE} ({describe(song['audio'])}){', replaces the old one' if old and old.get('source_sha256') != src_sha else ''}")
    return True


def describe(audio: dict) -> str:
    return f"{mmss(audio['duration_s'])}, {audio['bytes'] / 1e6:.1f} MB"


def mmss(s: float) -> str:
    return f"{int(s) // 60}:{int(s) % 60:02d}"


# ---------------------------------------------------------------------------------------------------------------
# Commands

def upload(d: pathlib.Path, bucket: Bucket, replace: bool = False) -> str:
    """Put the audio of a song at its places in the bucket (`places`), remove it from the old ones, and note them in
    song.json (`audio.keys`, instead of the `audio.old_keys` of the previous audio). Returns what happened: 'uploaded'
    (something changed in the bucket), 'same' (it was all there), 'other' (the bucket has another audio at one of them;
    only `replace` overwrites it), 'missing' (the audio is neither here nor in the bucket) or 'no_track' (no workout uses
    the song: it is not uploaded)."""
    sid, audio, path = song_id(d), load(d)["audio"], d / AUDIO_FILE
    keys = places(sid)
    old = [k for k in dict.fromkeys([*audio.get("keys", []), *audio.get("old_keys", [])]) if k not in keys]
    if not keys:
        return "no_track"
    if path.exists() and sha256_file(path) != audio["sha256"]:
        die(f"{path} does not match its sha256 in song.json")
    same = lambda head: head is not None and head.get("x-amz-meta-sha256") == audio["sha256"]
    heads = {k: bucket.head(k) for k in keys}
    if not replace and any(h is not None and not same(h) for h in heads.values()):
        return "other"
    copy_from = next((k for k in [*keys, *old] if same(heads.get(k) if k in heads else bucket.head(k))), None)
    missing = [k for k, h in heads.items() if not same(h)]
    if missing and not path.exists() and copy_from is None:
        return "missing"
    for k in missing:
        if path.exists():
            bucket.put(k, path, audio["sha256"])
        else:
            bucket.copy(copy_from, k)
        print(f"uploaded {k}")
    for k in old:
        bucket.delete(k)
        print(f"removed {k}")
    song = load(d)      # again: the file may have been edited during the upload
    if song["audio"]["sha256"] == audio["sha256"] and (song["audio"].get("keys") != keys or "old_keys" in song["audio"]):
        for k in ("uploaded", "old_keys"):
            song["audio"].pop(k, None)
        song["audio"]["keys"] = keys
        save(d, song)
    return "uploaded" if missing or old else "same"


def trash(d: pathlib.Path):
    """Move a directory to the Trash of macOS, where it can still be recovered."""
    r = subprocess.run(["/usr/bin/trash", "-s", str(d)], capture_output=True, text=True)
    if r.returncode != 0 or d.exists():
        die(f"cannot move {d} to the Trash: {r.stderr.strip()}")


def remove(d: pathlib.Path):
    """Delete a song: its audio from the bucket, for good, and then its directory, to the Trash. If the bucket fails,
    the directory stays, with the keys in its song.json, to try again."""
    audio = load(d).get("audio") or {}
    keys = {*audio.get("keys", []), *audio.get("old_keys", [])}
    for other in all_songs([]):
        if other != d.resolve():
            keys -= set((load(other).get("audio") or {}).get("keys", []))
    if keys:
        bucket = Bucket()
        for k in sorted(keys):
            bucket.delete(k)
            print(f"removed {k}")
    trash(d)


def named_or_written(names: list[str]) -> list[pathlib.Path]:
    """The songs given, or all but the ones only started, which cannot be complete yet."""
    return [d for d in all_songs(names) if names or not only_started(d, load(d))]


def cmd_push(args):
    dirs = named_or_written(args.songs)
    validate(dirs)
    bucket, uploaded, converted = None, 0, 0
    for d in dirs:
        sid, song = song_id(d), load(d)
        if ingest(d, song):
            save(d, song)   # record the audio before uploading, so a failed upload loses nothing
            converted += 1
        if args.no_upload or not song.get("audio"):
            continue
        bucket = bucket or Bucket()
        result = upload(d, bucket, args.replace)
        if result == "other":
            die(f"the bucket has another audio for {sid}. To overwrite it for good: "
                f"python3 music/sync.py push {sid} --replace")
        if result == "missing":
            print(f"warning: the audio of {sid} is neither here nor in the bucket", file=sys.stderr)
        if result == "no_track":
            print(f"{sid}: no track of a workout uses it, not uploaded")
        if result == "uploaded":
            uploaded += 1
    print(f"{len(dirs)} song(s), {converted} converted, {uploaded} uploaded")


def cmd_pull(args):
    bucket, n = None, 0
    for d in all_songs(args.songs):
        sid, audio, path = song_id(d), load(d).get("audio"), d / AUDIO_FILE
        if not audio:
            continue
        if path.exists():
            if sha256_file(path) == audio["sha256"]:
                continue
            die(f"{path} does not match its sha256 in song.json; move it away to re-download")
        if not audio.get("keys"):
            print(f"{sid}: " + ("the bucket only has its previous audio" if audio.get("old_keys") else "not in the bucket"))
            continue
        bucket = bucket or Bucket()
        bucket.get(audio["keys"][0], path, audio["sha256"])
        print(f"downloaded {path.relative_to(ROOT)}")
        n += 1
    print(f"{n} song(s) downloaded")


def cmd_status(args):
    bucket = Bucket() if args.remote else None
    for d in all_songs(args.songs):
        sid, song = song_id(d), load(d)
        ref, audio, path = song.get("reference", {}), song.get("audio"), d / AUDIO_FILE
        print(f"{sid}  {song.get('title', '')}  [{song.get('category', '?')}]  "
              f"{ref.get('book', '?')}, chapter {ref.get('chapter', '?')}")
        for p in problems(d, song):
            print(f"  ! {p}")
        if not audio:
            print("  no audio yet" if has_prompt(song) else
                  "  brief and lyrics; no style yet" if lyrics_text(d) else "  only the brief; no lyrics yet")
            continue
        local = "not here" if not path.exists() else \
                "local" if sha256_file(path) == audio["sha256"] else "LOCAL CHANGED"
        print(f"  {describe(audio)}, {local}" + ("" if places(sid) else ", no track: not uploaded"))
        for key in places(sid) if bucket else []:
            head = bucket.head(key)
            state = "NOT IN BUCKET" if head is None else "in the bucket" if head.get("x-amz-meta-sha256") == audio["sha256"] \
                else "BUCKET HAS ANOTHER AUDIO"
            print(f"    {key}: {state}")
        if bucket:
            for key in [k for k in [*audio.get("keys", []), *audio.get("old_keys", [])] if k not in places(sid)]:
                print(f"    {key}: old place, removed on the next push")


def cmd_check(args):
    dirs = named_or_written(args.songs)
    if bad := library_problems():
        die(f"{SOUNDS.name}:\n" + "\n".join(f"  {p}" for p in bad))
    validate(dirs)
    for gap in library_gaps():
        print(gap)
    started = len(all_songs(args.songs)) - len(dirs)
    print(f"{len(dirs)} song(s) OK" + (f", {started} to write with /cycling-suno" if started else ""))


def cmd_selftest(_args):
    # "GET Object" example from the AWS Signature Version 4 documentation for S3.
    auth = sign_v4("GET", "examplebucket.s3.amazonaws.com", "/test.txt",
                   {"range": "bytes=0-9", "x-amz-content-sha256": EMPTY_SHA256, "x-amz-date": "20130524T000000Z"},
                   EMPTY_SHA256, "AKIAIOSFODNN7EXAMPLE", "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY",
                   "us-east-1", "20130524T000000Z")
    expected = "f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41"
    if not auth.endswith(f"Signature={expected}"):
        die(f"signature mismatch:\n  {auth}\n  expected Signature={expected}")
    print("signing OK")


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="cmd")
    s = sub.add_parser("push", help="convert new audio and upload it (the default command)")
    s.add_argument("songs", nargs="*", help="book/song (default: all)")
    s.add_argument("--no-upload", action="store_true", help="convert only")
    s.add_argument("--replace", action="store_true", help="overwrite a different audio in the bucket, for good")
    s.set_defaults(func=cmd_push)
    s = sub.add_parser("pull", help="download the audio missing here")
    s.add_argument("songs", nargs="*", help="book/song (default: all)")
    s.set_defaults(func=cmd_pull)
    s = sub.add_parser("status", help="list songs and their audio")
    s.add_argument("songs", nargs="*", help="book/song (default: all)")
    s.add_argument("--remote", action="store_true", help="also check the bucket")
    s.set_defaults(func=cmd_status)
    s = sub.add_parser("check", help="validate song.json, lyrics.txt and lyrics.es.txt")
    s.add_argument("songs", nargs="*", help="book/song (default: all)")
    s.set_defaults(func=cmd_check)
    sub.add_parser("selftest", help="check request signing").set_defaults(func=cmd_selftest)
    args = p.parse_args()
    if args.cmd is None:
        args = p.parse_args(["push"])
    args.func(args)


if __name__ == "__main__":
    main()
