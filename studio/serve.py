#!/usr/bin/env python3
"""Cycling Studio: the local app for making the workouts. Today it covers the scripts and the music; the videos come next.

Reads the JSON files of workout/ and music/ on every request, so edits made by hand or by scripts show up at once.

Example:
  python3 serve.py            # http://localhost:8766
  python3 serve.py --port 9000
"""
from __future__ import annotations

import argparse
import concurrent.futures
import hashlib
import http.server
import json
import pathlib
import re
import shutil
import sys
import threading
import urllib.parse

ROOT = pathlib.Path(__file__).resolve().parent
REPO = ROOT.parent
sys.path[:0] = [str(REPO / "workout"), str(REPO / "music"), str(REPO / "script"), str(REPO / "backgrounds")]

import analyze   # noqa: E402  (music/)
import books     # noqa: E402  (music/)
import check     # noqa: E402  (script/)
import fit       # noqa: E402  (workout/)
import looks     # noqa: E402  (backgrounds/)
import sync      # noqa: E402  (music/)
import track as backgrounds  # noqa: E402  (backgrounds/)
import r2         # noqa: E402  (backgrounds/)
import validate  # noqa: E402  (workout/)

WORKOUTS = REPO / "workout" / "workouts"
AVATAR = REPO / "avatar"
CHARACTERS = AVATAR / "characters"
WEB = ROOT / "web"
STATIC = {"/": ("index.html", "text/html; charset=utf-8"), "/app.js": ("app.js", "text/javascript; charset=utf-8"),
          "/style.css": ("style.css", "text/css; charset=utf-8")}
AUDIO_RE = re.compile(r"^/audio/([\w-]+/[\w-]+)$")
AVATAR_FILE_RE = re.compile(r"^/avatar/((?:web|assets|characters|out)/[\w./-]*)$")     # the 3D viewer, what it loads, and pictures
AVATAR_KINDS = {".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".glb": "model/gltf-binary",
                ".json": "application/json; charset=utf-8", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp"}
STYLE_PICTURE = "assets/reference/cast_style.png"      # Alicia from the front: the style of the rest of the avatars
SHARED_FILES = [("assets/meshy/spin_bike.glb", "Spin bike"), ("assets/quaternius/ual1/UAL1_Standard_UE.glb", "Animation clips, library 1"),
                ("assets/quaternius/ual2/UAL2_Standard.glb", "Animation clips, library 2"),
                ("assets/quaternius/ual2/Mannequin_F.glb", "Mannequin the clips were made for")]
PICTURE_RE = re.compile(r"^/background/(\w+)/([\w-]+)$")      # a frame of a look, or thumbs/ and the picture of an asset
COVER_RE = re.compile(r"^/cover/([\w-]+)$")
LOCK = threading.Lock()     # one analysis or write at a time
UPLOADS = {}                # {(workout, index of the track): {"percent"} or {"error"}}: the backgrounds on their way to R2
UPLOADER = concurrent.futures.ThreadPoolExecutor(1)      # one at a time
DIGESTS: dict = {}          # path -> (its stat, its sha256)


class ApiError(Exception):
    pass


def workout_file(cid: str) -> pathlib.Path:
    if not re.fullmatch(r"[\w-]+", cid or "") or not (WORKOUTS / f"{cid}.json").exists():
        raise ApiError(f"no workout '{cid}'")
    return WORKOUTS / f"{cid}.json"


def revision(path: pathlib.Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()[:16]


def library_revision() -> str:
    """Changes whenever a file the page shows changes."""
    h = hashlib.sha256()
    files = [sync.SOUNDS, *WORKOUTS.glob("*.json"), *sync.SONGS.glob("*/*/*"), *books.BOOKS.glob("*/book.json"),
             *CHARACTERS.iterdir(), *AVATAR.glob("assets/meshy/*.glb"), *AVATAR.glob("out/*/*_portrait.png"),
             *AVATAR.glob("assets/reference/*"), *check.ROOT.glob("scripts/*/*.json"),
             *looks.LANDSCAPES.glob("*.json"), looks.CREDITS, *([r2.MANIFEST] if r2.MANIFEST.exists() else []), *(backgrounds.ROOT / "out").glob("*/*.jpg")]
    for f in sorted(files):
        st = f.stat()
        h.update(f"{f}{st.st_mtime_ns}{st.st_size}".encode())
    for f in sorted((backgrounds.ROOT / "out").glob("*/[0-9][0-9]_*")):     # not their sizes: they grow while they render
        h.update(f"{f}{backgrounds.seconds(f) if f.suffix == '.mp4' else ''}{f.read_text() if f.suffix == '.json' else ''}".encode())
    h.update(repr(UPLOADS).encode())        # the page follows the uploads
    return h.hexdigest()[:16]


def digest(path: pathlib.Path) -> str:
    """sha256 of a file, remembered until the file changes: the page asks often and a WAV is tens of MB."""
    st = path.stat()
    key = (st.st_mtime_ns, st.st_size, st.st_ino)
    if DIGESTS.get(path, (None,))[0] != key:
        DIGESTS[path] = (key, sync.sha256_file(path))
    return DIGESTS[path][1]


def book_names() -> dict:
    """{book: {id, title, author, url}}"""
    return {b: {"id": b, **{k: d.get(k) for k in ("title", "author", "url")}} for b in books.book_ids() for d in [books.load(b)]}


def players() -> dict:
    """{song: [(workout/track number, name of the track)]}: where each song is played."""
    out = {}
    for path in sorted(WORKOUTS.glob("*.json")):
        try:
            for i, t in enumerate(json.loads(path.read_text())["tracks"], 1):
                if sid := t["music"].get("song"):
                    out.setdefault(sid, []).append((f"{path.stem}/{i}", t["name"]))
        except (json.JSONDecodeError, KeyError, TypeError, AttributeError):
            continue        # its own page says what is wrong
    return out


def song_view(track: dict) -> dict | None:
    sid = track["music"].get("song")
    if not sid:
        return None
    d, song, data = fit.linked_song(track)
    if d is None:
        return {"id": sid, "state": "missing"}
    lyrics, audio = sync.lyrics_text(d), song.get("audio")
    local = audio is not None and (d / sync.AUDIO_FILE).exists()
    state = "to_write" if not sync.has_prompt(song) else "no_audio" if audio is None else "analyzed" if data else "not_analyzed"
    files = sync.source_files(d)
    new = files[0].name if len(files) == 1 and sync.to_convert(d, song, files[0], digest) else None
    if new and state != "to_write":     # what is known about the old audio does not describe this one
        state, data, local = "new_audio", None, False
    return {"id": sid, "state": state, "song": song, "analysis": data, "local": local, "new_file": new,
            "book": book_names().get((song.get("reference") or {}).get("book")), "only_started": sync.only_started(d, song),
            "error": sync.several_sources(d, files) if len(files) > 1 else None, "played": len(players().get(sid, [])),
            "lyrics": lyrics, "sections": sync.lyrics_sections(lyrics),
            "translation": sync.lyrics_sections(sync.lyrics_text(d, sync.TRANSLATION)),
            "audio": f"/audio/{sid}?{audio['sha256'][:8]}" if local else None}


def speech_view(script: dict | None, errors: list, track: dict, languages: list) -> dict:
    """What the instructor says in a track: each line with when it is said in every language (estimated until it has a voice)."""
    if script is None:
        return {"errors": errors, "lines": [], "totals": {}}
    return {"errors": errors, "totals": {lang: check.totals(script, track, lang) for lang in languages},
            "lines": [{"text": line["text"], "times": {lang: check.times(line, lang) for lang in languages}} for line in script["lines"]]}


def in_r2(song: dict) -> bool:
    """Whether a song is in the folder of every workout that uses it. A workout that cannot be read is left out, so that the others
    can still be shown; sync.py does stop there, because it deletes from R2."""
    keys = song["song"]["audio"].get("keys", [])
    try:
        return set(sync.places(song["id"])) <= set(keys)
    except (ValueError, AttributeError):
        return bool(keys)


def track_view(track: dict, start: int) -> dict:
    song, seconds = song_view(track), fit.length(track)
    if song is None:
        state = "no_song"
    elif song["state"] != "analyzed":
        state = song["state"]
    elif seconds != round(song["analysis"]["duration_s"]):
        state = "to_adapt"
    elif in_r2(song):
        state = "synced"
    else:
        state = "adapted" if song["local"] else "not_local"
    return {**track, "start_s": start, "length_s": seconds, "state": state, "song": song}


def track_parts(state: str, background: str) -> dict:
    """How far each part of the video of a track is: 'synced' (in R2), 'local' (finished on this computer) or 'none'. The voices, the
    avatars and the final videos do not exist yet: each of them works out its own state here when its subproject starts."""
    return {"music": {"synced": "synced", "adapted": "local"}.get(state, "none"), "background": background,
            "voices": "none", "avatar": "none", "video": "none"}


def stage_of(tracks: list, adapted: int, rendered: int, errors: list, backgrounds_open: bool) -> str:
    """The step a workout is in: new, music, backgrounds, voices, avatars, assembly or done (README.md, "The order of the steps").
    Nothing makes the voices, the avatars or the final video yet, so it stops at voices: each of them adds its check here when its
    subproject starts. Rendered backgrounds are not finished while the workout has `backgrounds_open`."""
    if not any(t["song"] for t in tracks):
        return "new"
    if adapted < len(tracks) or errors:
        return "music"
    return "voices" if rendered == len(tracks) and not backgrounds_open else "backgrounds"


def workout_view(path: pathlib.Path) -> dict:
    base = {"id": path.stem, "file": str(path.relative_to(REPO)), "revision": revision(path)}
    try:
        c = json.loads(path.read_text())
        errors = validate.validate(c)
        tracks, t, scripts = [], 0, check.read_all(c)
        for track in c["tracks"]:
            speech = scripts.get(track["name"])
            tracks.append(track_view(track, t) | {"speech": speech and speech_view(*speech, track, c["languages"])})
            t += tracks[-1]["length_s"]
        manifest = r2.load()
        clips = [r2.state(c, i, manifest) for i in range(len(tracks))]
        rendered = sum(clip != "none" for clip in clips)
        for i, (track, clip) in enumerate(zip(tracks, clips)):
            track |= {"parts": track_parts(track["state"], clip), "uploading": UPLOADS.get((path.stem, i))}
    except (json.JSONDecodeError, KeyError, TypeError) as e:
        return {**base, "title": path.stem, "stage": "broken", "errors": [f"cannot read the file: {e!r}"], "tracks": []}
    songs = sum(x["state"] not in ("no_song", "missing", "to_write") for x in tracks)
    adapted = sum(x["state"] in ("adapted", "synced") for x in tracks)
    return {**base, **{k: v for k, v in c.items() if k not in ("id", "tracks")}, "tracks": tracks, "length_s": t,
            "errors": errors, "songs": songs, "adapted": adapted, "backgrounds": rendered,
            "parts": {"credits": "none", "video": "none"},      # of the whole workout: nothing makes them yet
            "stage": stage_of(tracks, adapted, rendered, errors, bool(c.get("backgrounds_open")))}


def summary(path: pathlib.Path) -> dict:
    """What the list of workouts needs. The tracks, with their songs and lyrics, are only sent for the open workout."""
    s = workout_view(path)
    return {k: v for k, v in s.items() if k != "tracks"} | {"track_count": len(s["tracks"])}


def genre_names() -> dict:
    """{category: {genre: name}}. Without them the workouts can still be shown; the Music page says what is wrong."""
    try:
        return {c: {key: g.get("name", key) for key, g in genres.items()}
                for c, genres in json.loads(sync.SOUNDS.read_text())["sounds"].items()}
    except (OSError, ValueError, KeyError, AttributeError):
        return {}


def library() -> dict:
    return {"revision": library_revision(), "levels": validate.LEVELS, "level_names": validate.LEVEL_NAMES,
            "styles": validate.MUSIC_STYLES, "genres": genre_names(), "landscapes": validate.LANDSCAPES,
            "zone_colours": validate.ZONE_COLOURS,
            "resistance": [{"up_to": top, "name": name["en"].removesuffix(" resistance")} for top, name in validate.RESISTANCE],
            "workouts": [summary(p) for p in sorted(WORKOUTS.glob("*.json"))]}


def music() -> dict:
    """The library of genres that /cycling-suno chooses from (music/sounds.json), and the songs that use each one."""
    songs = [(sync.song_id(d), sync.load(d)) for d in sync.all_songs([])]
    return {**json.loads(sync.SOUNDS.read_text()), "file": str(sync.SOUNDS.relative_to(REPO)),
            "problems": sync.library_problems(),
            "songs": [{"id": sid, "title": s.get("title") or sid, "category": s.get("category"),
                       "genre": s.get("genre")} for sid, s in songs]}


def book_list() -> dict:
    used = books.uses()
    return {"books": [{"id": b, "title": d["title"], "author": d["author"], "language": d["language"],
                       "chapters": len(d["chapters"]),
                       "usable": sum(map(books.usable, d["chapters"])), "used": len(used.get(b, {}))}
                      for b in books.book_ids() for d in [books.load(b)]]}


def book_view(book: str) -> dict:
    """A book, with the songs about each chapter and where each song is played."""
    data, used, played = books.load(book), books.uses().get(book, {}), players()

    def songs(number) -> list[dict]:
        found = [(sid, sync.load(sync.SONGS / sid)) for sid in used.get(number, [])]
        return [{"id": sid, "title": s.get("title") or f"{name}, to write", "track": track}
                for sid, s in found for track, name in played.get(sid, [(None, "a song")])[:1]]

    return {**data, "id": book, "in_use": bool(used), "min_words": books.MIN_WORDS,
            "chapters": [{**c, "usable": books.usable(c), "songs": songs(c["number"])} for c in data["chapters"]]}


def avatar_list() -> dict:
    """The avatars of avatar/characters/ (one JSON each, and the prompt of its picture), how far each one is, worked out
    from its files, and the workouts that use it."""
    used = {}
    for path in sorted(WORKOUTS.glob("*.json")):
        try:
            c = json.loads(path.read_text())
            used.setdefault(c["avatar"], []).append({"id": path.stem, "title": c.get("title") or path.stem})
        except (json.JSONDecodeError, KeyError, TypeError, AttributeError):
            continue        # its own page says what is wrong

    def file(path: str, what: str) -> dict:
        f = AVATAR / path
        return {"path": f"avatar/{path}", "what": what, "size": f.stat().st_size if f.exists() else None}

    def url(path: str) -> str | None:
        f = AVATAR / path
        return f"/avatar/{path}?{f.stat().st_mtime_ns}" if f.exists() else None

    def view(path: pathlib.Path) -> dict:
        data, who, prompt = json.loads(path.read_text()), path.stem, path.with_name(f"{path.stem}_prompt.txt")
        pictures = [f"assets/reference/{who}{kind}" for kind in (".png", ".jpg", ".webp")]       # the one its model was made from
        rigged, plain = file(f"assets/meshy/{who}_rigged.glb", "Rigged model, the one in the 3D view"), file(f"assets/meshy/{who}.glb", "Model without rig")
        if rigged["size"] is not None:
            state = "ready" if data.get("irises") else "eyes"
        elif data.get("irises"):        # it was finished, so its files are only missing here
            state = "missing"
        else:
            state = "to_rig" if plain["size"] is not None else "to_generate"
        return {**data, "id": who, "state": state, "model": url(f"assets/meshy/{who}_rigged.glb"),
                "portrait": url(f"out/{who}/{who}_portrait.png"),
                "picture": next(filter(None, map(url, pictures)), None), "files": [rigged, plain, *(file(*f) for f in SHARED_FILES)],
                "workouts": used.get(who, []), "prompt": prompt.read_text().strip() if prompt.exists() else None}

    return {"avatars": [view(p) for p in sorted(CHARACTERS.glob("*.json"))], "style": url(STYLE_PICTURE)}


def background_list() -> dict:
    """The landscapes of the workouts, with the looks and the assets of backgrounds/landscapes/. The seed of a workout is its
    map, so it says which look the workout has."""
    played = {}
    for path in sorted(WORKOUTS.glob("*.json")):
        try:
            c = json.loads(path.read_text())
            played.setdefault((c["landscape"], c["seed"]), []).append({"id": path.stem, "title": c.get("title") or path.stem})
        except (json.JSONDecodeError, KeyError, TypeError, AttributeError):
            continue        # its own page says what is wrong

    def link(f: pathlib.Path) -> str | None:
        return f"/background/{f.parent.name}/{f.stem}?{f.stat().st_mtime_ns}" if f.exists() else None

    def view(landscape: str, name: str) -> dict:
        base = {"id": landscape, "name": name}
        try:
            data = looks.load(landscape)
            return {**base, **data, "problems": looks.problems(landscape, data), "looks": [
                {**x, "picture": link(looks.picture(landscape, x["id"])), "workouts": played.get((landscape, x["seed"]), [])} for x in data["looks"]],
                "assets": {k: {**a, "picture": link(looks.thumbnail(k))} for k, a in data["assets"].items()}}
        except (looks.LookError, ValueError, KeyError, TypeError, AttributeError) as e:
            return {**base, "description": "", "looks": [], "assets": {}, "to_find": [], "problems": [f"cannot read its file: {e}"]}

    return {"backgrounds": [view(*x) for x in validate.LANDSCAPES.items()]}


def use_asset(q: dict) -> dict:
    if not isinstance(q.get("in_use"), bool):
        raise ApiError("say whether the look uses the asset")
    return {"before": looks.use(q.get("background"), q.get("look"), q.get("asset"), q["in_use"])}


def add_book(q: dict) -> dict:
    return {"id": books.add(q.get("link"))}


def delete_book(q: dict) -> dict:
    books.remove(q.get("book"))
    return {"ok": True}


def propose(q: dict) -> dict:
    path = workout_file(q.get("workout"))
    rev, c = revision(path), json.loads(path.read_text())
    result = fit.fit(c, int(q.get("track", -1)))
    return {"revision": rev, **result}


def apply(q: dict) -> dict:
    result = propose(q)
    if q.get("revision") != result["revision"]:
        raise ApiError("the workout file changed since this preview; look at the new one and apply again")
    if result["approved"]:
        raise ApiError("the script of this track is approved by hand")
    if result["errors"]:
        raise ApiError("the adapted workout breaks a rule: " + "; ".join(result["errors"]))
    workout_file(q["workout"]).write_text(fit.dump(result["workout"]))
    return {"ok": True}


def open_track(q: dict) -> tuple:
    """(workout file, workout, track) of a call that changes the song of a track."""
    path = workout_file(q.get("workout"))
    if q.get("revision") != revision(path):
        raise ApiError("the workout file changed meanwhile; look at the new one and try again")
    c, index = json.loads(path.read_text()), q.get("track")
    if not isinstance(index, int) or not 0 <= index < len(c["tracks"]):
        raise ApiError("no such track")
    return path, c, c["tracks"][index]


def start_song(q: dict) -> dict:
    """Create the song of a track: its directory and a song.json with what its track asks for and the chapter chosen.
    /cycling-suno writes the rest. Again on a song that is only started, it changes the chapter."""
    path, c, track = open_track(q)
    old, song, _ = fit.linked_song(track)
    if track["music"].get("song") and not (song and sync.only_started(old, song)):
        raise ApiError(f"{track['name']} already has a song")
    book, number = q.get("book"), q.get("chapter")
    chapter = next((x for x in books.load(book)["chapters"] if x["number"] == number), None)
    if chapter is None:
        raise ApiError("choose a chapter of the book")
    if not books.usable(chapter):
        raise ApiError(f"chapter {number} has less than {books.MIN_WORDS} words, too short for a song")
    reference = {"book": book, "chapter": number}
    if song and song.get("reference") == reference:
        return {"song": sync.song_id(old)}

    before, n = validate.validate(c), 1
    while (d := sync.SONGS / book / (f"chapter_{number}" + (f"_{n}" if n > 1 else ""))).exists():
        n += 1
    d.mkdir(parents=True)
    music = track["music"]
    sync.save(d, {"category": c["music_style"], "reference": reference, "track_type": track["type"], "bpm": music["bpm"],
                  "energy": music["energy"], "target_duration_s": fit.length(track)})
    music["song"] = sync.song_id(d)
    if broken := [e for e in validate.validate(c) if e not in before]:     # the same book in two tracks
        shutil.rmtree(d)
        raise ApiError("; ".join(broken))
    path.write_text(fit.dump(c))
    if old:
        shutil.rmtree(old)      # only_started: it has nothing but its song.json
    return {"song": music["song"]}


def reset_song(q: dict) -> dict:
    """Leave a track without its song, to start another one. The song is deleted, here and in R2, unless another track
    plays it too. The segments of the track stay as they are."""
    path, c, track = open_track(q)
    sid = track["music"].get("song")
    if not sid or sid != q.get("song"):
        raise ApiError(f"{track['name']} does not have that song")
    shared = len(players().get(sid, [])) > 1
    if not shared and (sync.SONGS / sid / "song.json").exists():
        sync.remove(song_dir(sid))
    del track["music"]["song"]
    path.write_text(fit.dump(c))
    return {"deleted": not shared}


def song_dir(sid) -> pathlib.Path:
    if not re.fullmatch(r"[\w-]+/[\w-]+", str(sid)) or not (sync.SONGS / sid / "song.json").exists():
        raise ApiError(f"no song '{sid}'")
    return sync.SONGS / sid


def sync_song(q: dict) -> dict:
    """Upload the audio of a song to R2. `other` in the answer: R2 has another audio, and it needs `replace`."""
    d = song_dir(q.get("song"))
    if not sync.load(d).get("audio"):
        raise ApiError("the song has no audio yet")
    sync.validate([d])
    result = sync.upload(d, sync.Bucket(), q.get("replace") is True)
    if result == "missing":
        raise ApiError("the audio is neither on this computer nor in R2")
    if result == "no_track":
        raise ApiError("no track of a workout uses this song yet")
    return {"result": result}


def upload_background(q: dict) -> dict:
    """Leave the video of a track in the queue to R2. It takes minutes, so it is not done here: the page follows it in `uploading`."""
    path, index = workout_file(q.get("workout")), q.get("track")
    c = json.loads(path.read_text())
    if not isinstance(index, int) or not 0 <= index < len(c["tracks"]):
        raise ApiError("no such track")
    if c.get("backgrounds_open"):
        raise ApiError("the backgrounds of this workout are not finished")
    if r2.state(c, index, r2.load()) != "local":
        raise ApiError("there is nothing to upload")
    if UPLOADS.get((path.stem, index), {}).get("error", "-") == "-" and (path.stem, index) in UPLOADS:
        raise ApiError("it is uploading already")
    UPLOADS[path.stem, index] = {"percent": 0}
    UPLOADER.submit(run_upload, path, index)
    return {"ok": True}


def run_upload(path: pathlib.Path, index: int):
    def progress(done: int, total: int):
        UPLOADS[path.stem, index] = {"percent": 5 * (20 * done // max(total, 1))}       # in steps: each one draws the page again
    try:
        r2.upload(json.loads(path.read_text()), index, progress)
        del UPLOADS[path.stem, index]
    except (Exception, SystemExit) as e:        # sync.die() is a SystemExit
        UPLOADS[path.stem, index] = {"error": str(e).removeprefix("error: ") or type(e).__name__}


def analyze_song(q: dict) -> dict:
    d = song_dir(q.get("song"))
    song = sync.load(d)
    if sync.ingest(d, song):
        sync.save(d, song)
    analyze.run(d, song)
    return {"ok": True}


class Handler(http.server.BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def local(self) -> bool:
        """Only answer this machine's own pages: the POST calls write files."""
        port = self.server.server_address[1]
        hosts = {f"localhost:{port}", f"127.0.0.1:{port}"}
        origin = self.headers.get("Origin")
        return self.headers.get("Host") in hosts and (origin is None or origin in {f"http://{h}" for h in hosts})

    def send(self, status: int, body: bytes, kind: str, extra: dict | None = None):
        self.send_response(status)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        for k, v in (extra or {}).items():
            self.send_header(k, v)
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def send_json(self, data, status: int = 200):
        self.send(status, json.dumps(data, ensure_ascii=False).encode(), "application/json; charset=utf-8")

    def answer(self, call, *args):
        try:
            self.send_json(call(*args))
        except (ApiError, fit.FitError, books.BookError, looks.LookError) as e:
            self.send_json({"error": str(e)}, 400)
        except SystemExit as e:     # sync.die()
            self.send_json({"error": str(e.code).removeprefix("error: ")}, 400)
        except Exception as e:      # show it on the page instead of dropping the connection
            self.log_error("%r", e)
            self.send_json({"error": f"{type(e).__name__}: {e}"}, 500)

    def do_GET(self):
        if not self.local():
            return self.send_json({"error": "forbidden"}, 403)
        url = urllib.parse.urlsplit(self.path)
        if url.path in STATIC:
            name, kind = STATIC[url.path]
            return self.send(200, (WEB / name).read_bytes(), kind)
        if url.path == "/api/library":
            return self.answer(library)
        if url.path == "/api/music":
            return self.answer(music)
        if url.path == "/api/books":
            return self.answer(book_list)
        if url.path == "/api/book":
            return self.answer(book_view, dict(urllib.parse.parse_qsl(url.query)).get("id"))
        if url.path == "/api/avatars":
            return self.answer(avatar_list)
        if url.path == "/api/backgrounds":
            return self.answer(background_list)
        if url.path == "/api/workout":
            return self.answer(lambda: workout_view(workout_file(dict(urllib.parse.parse_qsl(url.query)).get("id"))))
        if url.path == "/api/revision":
            return self.answer(lambda: {"revision": library_revision()})
        if url.path == "/api/fit":
            return self.answer(propose, dict(urllib.parse.parse_qsl(url.query)))
        if m := AUDIO_RE.match(url.path):
            return self.audio(sync.SONGS / m.group(1) / sync.AUDIO_FILE)
        if m := AVATAR_FILE_RE.match(url.path):
            return self.avatar_file(m.group(1))
        if m := PICTURE_RE.match(url.path):
            path = looks.picture(*m.groups())
            return self.send(200, path.read_bytes(), "image/jpeg") if path.exists() else self.send_json({"error": "not found"}, 404)
        if m := COVER_RE.match(url.path):
            try:
                return self.send(200, books.cover(m.group(1)).read_bytes(), "image/jpeg")
            except books.BookError as e:
                return self.send_json({"error": str(e)}, 404)
        self.send_json({"error": "not found"}, 404)

    do_HEAD = do_GET

    def do_POST(self):
        body = self.rfile.read(int(self.headers.get("Content-Length") or 0))
        if not self.local() or self.headers.get("Content-Type") != "application/json":
            return self.send_json({"error": "forbidden"}, 403)
        calls = {"/api/analyze": analyze_song, "/api/apply": apply, "/api/sync": sync_song, "/api/songs/start": start_song,
                 "/api/songs/reset": reset_song, "/api/looks/use": use_asset, "/api/backgrounds/upload": upload_background,
                 "/api/books/add": add_book, "/api/books/delete": delete_book}
        if self.path not in calls:
            return self.send_json({"error": "not found"}, 404)
        with LOCK:
            self.answer(lambda: calls[self.path](json.loads(body)))

    def avatar_file(self, name: str):
        path = (AVATAR / name / "index.html" if name.endswith("/") else AVATAR / name).resolve()
        inside = any(path.is_relative_to(AVATAR / d) for d in ("web", "assets", "characters", "out"))
        if not inside or path.suffix not in AVATAR_KINDS or not path.is_file():
            return self.send_json({"error": "not found"}, 404)
        self.send(200, path.read_bytes(), AVATAR_KINDS[path.suffix])

    def audio(self, path: pathlib.Path):
        """Serve a song with byte ranges, which browsers need to seek."""
        if not path.exists():
            return self.send_json({"error": "not found"}, 404)
        size = path.stat().st_size
        m = re.fullmatch(r"bytes=(\d*)-(\d*)", self.headers.get("Range", ""))
        if not m or m.group(0) == "bytes=-":
            return self.send(200, path.read_bytes(), "audio/flac", {"Accept-Ranges": "bytes"})
        first, last = m.groups()
        a = int(first) if first else max(0, size - int(last))
        b = min(size - 1, int(last)) if first and last else size - 1
        if a > b:
            return self.send(416, b"", "audio/flac", {"Content-Range": f"bytes */{size}"})
        b = min(b, a + (4 << 20) - 1)
        with open(path, "rb") as f:
            f.seek(a)
            body = f.read(b - a + 1)
        self.send(206, body, "audio/flac", {"Accept-Ranges": "bytes", "Content-Range": f"bytes {a}-{b}/{size}"})

    def handle(self):
        try:
            super().handle()
        except (ConnectionResetError, BrokenPipeError):
            pass        # the browser cancels audio requests when seeking

    def log_message(self, fmt, *args):
        if "/api/revision" not in str(args[0] if args else ""):
            super().log_message(fmt, *args)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--port", type=int, default=8766)
    a = ap.parse_args()
    try:
        server = http.server.ThreadingHTTPServer(("127.0.0.1", a.port), Handler)
    except OSError as e:
        sys.exit(f"error: cannot use port {a.port} ({e.strerror}). The studio may be running already: open "
                 f"http://localhost:{a.port}, or choose another port with --port")
    print(f"studio: http://localhost:{a.port}", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
