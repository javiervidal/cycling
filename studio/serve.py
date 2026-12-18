#!/usr/bin/env python3
"""Cycling Studio: the local app for making the classes. Today it covers the scripts and the music; the videos come next.

Reads the JSON files of workout/ and music/ on every request, so edits made by hand or by scripts show up at once.

Example:
  python3 serve.py            # http://localhost:8766
  python3 serve.py --port 9000
"""
from __future__ import annotations

import argparse
import hashlib
import http.server
import json
import pathlib
import re
import sys
import threading
import urllib.parse

ROOT = pathlib.Path(__file__).resolve().parent
REPO = ROOT.parent
sys.path[:0] = [str(REPO / "workout"), str(REPO / "music")]

import analyze   # noqa: E402  (music/)
import fit       # noqa: E402  (workout/)
import sync      # noqa: E402  (music/)
import validate  # noqa: E402  (workout/)

CLASSES = REPO / "workout" / "classes"
WEB = ROOT / "web"
STATIC = {"/": ("index.html", "text/html; charset=utf-8"), "/app.js": ("app.js", "text/javascript; charset=utf-8"),
          "/style.css": ("style.css", "text/css; charset=utf-8")}
AUDIO_RE = re.compile(r"^/audio/([\w-]+/[\w-]+)$")
LOCK = threading.Lock()     # one analysis or write at a time
DIGESTS: dict = {}          # path -> (its stat, its sha256)


class ApiError(Exception):
    pass


def class_file(cid: str) -> pathlib.Path:
    if not re.fullmatch(r"[\w-]+", cid or "") or not (CLASSES / f"{cid}.json").exists():
        raise ApiError(f"no class '{cid}'")
    return CLASSES / f"{cid}.json"


def revision(path: pathlib.Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()[:16]


def library_revision() -> str:
    """Changes whenever a file the page shows changes."""
    h = hashlib.sha256()
    files = [*CLASSES.glob("*.json"), *sync.SONGS.glob("*/*/*")]
    for f in sorted(files):
        st = f.stat()
        h.update(f"{f}{st.st_mtime_ns}{st.st_size}".encode())
    return h.hexdigest()[:16]


def digest(path: pathlib.Path) -> str:
    """sha256 of a file, remembered until the file changes: the page asks often and a WAV is tens of MB."""
    st = path.stat()
    key = (st.st_mtime_ns, st.st_size, st.st_ino)
    if DIGESTS.get(path, (None,))[0] != key:
        DIGESTS[path] = (key, sync.sha256_file(path))
    return DIGESTS[path][1]


def song_view(track: dict) -> dict | None:
    sid = track["music"].get("song")
    if not sid:
        return None
    d, song, data = fit.linked_song(track)
    if d is None:
        return {"id": sid, "state": "missing"}
    lyrics, audio = sync.lyrics_text(d), song.get("audio")
    local = audio is not None and (d / sync.AUDIO_FILE).exists()
    state = "no_audio" if audio is None else "analyzed" if data else "not_analyzed"
    files = sync.source_files(d)
    new = files[0].name if len(files) == 1 and sync.to_convert(d, song, files[0], digest) else None
    if new:     # what is known about the old audio does not describe this one
        state, data, local = "new_audio", None, False
    return {"id": sid, "state": state, "song": song, "analysis": data, "local": local, "new_file": new,
            "error": sync.several_sources(d, files) if len(files) > 1 else None,
            "lyrics": lyrics, "sections": sync.lyrics_sections(lyrics),
            "translation": sync.lyrics_sections(sync.lyrics_text(d, sync.TRANSLATION)),
            "audio": f"/audio/{sid}?{audio['sha256'][:8]}" if local else None}


def track_view(track: dict, start: int) -> dict:
    song, seconds = song_view(track), fit.length(track)
    if song is None:
        state = "no_song"
    elif song["state"] != "analyzed":
        state = song["state"]
    elif seconds != round(song["analysis"]["duration_s"]):
        state = "to_adapt"
    elif song["song"]["audio"].get("uploaded"):
        state = "synced"
    else:
        state = "adapted" if song["local"] else "not_local"
    return {**track, "start_s": start, "length_s": seconds, "state": state, "song": song}


def session_view(path: pathlib.Path) -> dict:
    base = {"id": path.stem, "file": str(path.relative_to(REPO)), "revision": revision(path)}
    try:
        c = json.loads(path.read_text())
        errors = validate.validate(c)
        tracks, t = [], 0
        for track in c["tracks"]:
            tracks.append(track_view(track, t))
            t += tracks[-1]["length_s"]
    except (json.JSONDecodeError, KeyError, TypeError) as e:
        return {**base, "title": path.stem, "stage": "broken", "errors": [f"cannot read the file: {e!r}"], "tracks": []}
    songs = sum(x["song"] is not None for x in tracks)
    adapted = sum(x["state"] in ("adapted", "synced") for x in tracks)
    stage = "ready" if adapted == len(tracks) and not errors else "progress" if songs else "new"
    return {**base, **{k: v for k, v in c.items() if k not in ("id", "tracks")}, "tracks": tracks, "length_s": t,
            "errors": errors, "songs": songs, "adapted": adapted, "stage": stage}


def summary(path: pathlib.Path) -> dict:
    """What the list of sessions needs. The tracks, with their songs and lyrics, are only sent for the open session."""
    s = session_view(path)
    return {k: v for k, v in s.items() if k != "tracks"} | {"track_count": len(s["tracks"])}


def library() -> dict:
    return {"revision": library_revision(), "levels": validate.LEVELS, "level_names": validate.LEVEL_NAMES,
            "styles": validate.MUSIC_STYLES, "landscapes": validate.LANDSCAPES,
            "zone_colours": validate.ZONE_COLOURS,
            "sessions": [summary(p) for p in sorted(CLASSES.glob("*.json"))]}


def propose(q: dict) -> dict:
    path = class_file(q.get("class"))
    rev, c = revision(path), json.loads(path.read_text())
    result = fit.fit(c, int(q.get("track", -1)))
    return {"revision": rev, **result}


def apply(q: dict) -> dict:
    result = propose(q)
    if q.get("revision") != result["revision"]:
        raise ApiError("the class file changed since this preview; look at the new one and apply again")
    if result["errors"]:
        raise ApiError("the adapted class breaks a rule: " + "; ".join(result["errors"]))
    class_file(q["class"]).write_text(fit.dump(result["class"]))
    return {"ok": True}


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
    return {"result": result}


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
        except (ApiError, fit.FitError) as e:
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
        if url.path == "/api/session":
            return self.answer(lambda: session_view(class_file(dict(urllib.parse.parse_qsl(url.query)).get("id"))))
        if url.path == "/api/revision":
            return self.answer(lambda: {"revision": library_revision()})
        if url.path == "/api/fit":
            return self.answer(propose, dict(urllib.parse.parse_qsl(url.query)))
        if m := AUDIO_RE.match(url.path):
            return self.audio(sync.SONGS / m.group(1) / sync.AUDIO_FILE)
        self.send_json({"error": "not found"}, 404)

    do_HEAD = do_GET

    def do_POST(self):
        body = self.rfile.read(int(self.headers.get("Content-Length") or 0))
        if not self.local() or self.headers.get("Content-Type") != "application/json":
            return self.send_json({"error": "forbidden"}, 403)
        calls = {"/api/analyze": analyze_song, "/api/apply": apply, "/api/sync": sync_song}
        if self.path not in calls:
            return self.send_json({"error": "not found"}, 404)
        with LOCK:
            self.answer(lambda: calls[self.path](json.loads(body)))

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
