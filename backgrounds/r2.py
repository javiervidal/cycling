#!/usr/bin/env python3
"""Keep the finished backgrounds of the workouts in a Cloudflare R2 bucket, out of git.

The video of each track (track.py) goes to <workout>/backgrounds/<nn>_<track>.mp4. r2.json, which is in git, records the sha256 and size of each
one, and a checksum of the config it was rendered from: if the track changes, the video in the bucket does not count any more. Only whole tracks,
rendered from the workout as it is now, are uploaded, and never those of a workout with `backgrounds_open`: they are going to change.

Examples:
  python3 backgrounds/r2.py push beginner_norway_fjords_electronic_zoe              # every finished track that is not there yet
  python3 backgrounds/r2.py push beginner_norway_fjords_electronic_zoe "Track 2"
  python3 backgrounds/r2.py pull beginner_norway_fjords_electronic_zoe              # download the ones missing here
  python3 backgrounds/r2.py status [<workout>]                                      # what is here and in the bucket

Credentials: the same as music/sync.py (music/r2.env). The bucket is VIDEO_BUCKET, cycling-backgrounds by default.
"""
from __future__ import annotations

import argparse
import hashlib
import importlib.util
import json
import os
import pathlib
import shutil
import subprocess
import sys

import track

ROOT = pathlib.Path(__file__).resolve().parent
MANIFEST = ROOT / "r2.json"


class R2Error(Exception):
    pass


def bucket():
    """The R2 client of music/sync.py: loaded by path, since avatar/ has another sync.py."""
    path = ROOT.parent / "music" / "sync.py"
    if path.parent.as_posix() not in sys.path:
        sys.path.insert(0, path.parent.as_posix())      # it imports books.py from its own directory
    spec = importlib.util.spec_from_file_location("music_sync", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module.Bucket(os.environ.get("VIDEO_BUCKET", "cycling-backgrounds"))


def load() -> dict:
    return json.loads(MANIFEST.read_text()) if MANIFEST.exists() else {}


def save(manifest: dict) -> None:
    tmp = MANIFEST.with_suffix(".tmp")
    tmp.write_text(json.dumps(dict(sorted(manifest.items())), indent=2) + "\n")
    tmp.replace(MANIFEST)       # at once: the studio may be reading it


def key(workout: dict, index: int) -> str:
    return f"{workout['id']}/backgrounds/{track.clip(workout, index).name}"


def config_id(workout: dict, index: int) -> str:
    return hashlib.sha256(json.dumps(track.config(workout, index), sort_keys=True).encode()).hexdigest()[:16]


def state(workout: dict, index: int, manifest: dict) -> str:
    """'synced' (the bucket has the video of the track as it is now), 'local' (only this computer has it) or 'none'."""
    entry, clip = manifest.get(key(workout, index)), track.clip(workout, index)
    uploaded = entry is not None and entry["config"] == config_id(workout, index)
    if not clip.exists():
        return "synced" if uploaded else "none"
    if not track.rendered(workout, index):
        return "none"
    return "synced" if uploaded and entry["bytes"] == clip.stat().st_size else "local"     # another size: rendered again since


def upload(workout: dict, index: int, progress=lambda done, total: None, client=None) -> str:
    """Put the video of a track in the bucket and record it. Returns 'uploaded', or 'same' if it was there."""
    name, clip = workout["tracks"][index]["name"], track.clip(workout, index)
    if workout.get("backgrounds_open"):
        raise R2Error(f"the backgrounds of this workout are not finished: {workout['backgrounds_open']}")
    if not track.rendered(workout, index):
        raise R2Error(f"{name} has no finished video of the track as it is now")
    before = clip.stat()
    with open(clip, "rb") as f:
        digest = hashlib.file_digest(f, "sha256").hexdigest()
    client, where = client or bucket(), key(workout, index)
    there = (client.head(where) or {}).get("x-amz-meta-sha256") == digest
    if not there:
        client.put_parts(where, clip, digest, "video/mp4", progress)
    after = clip.stat()
    if (before.st_mtime_ns, before.st_size) != (after.st_mtime_ns, after.st_size):
        raise R2Error(f"the video of {name} changed while it was uploaded: upload it again")
    entry = {"sha256": digest, "bytes": before.st_size, "config": config_id(workout, index)}
    manifest = load()
    if manifest.get(where) != entry:
        save({**manifest, where: entry})
    return "same" if there else "uploaded"


def workouts(name: str | None) -> list[dict]:
    paths = [track.WORKOUTS / f"{pathlib.Path(name).stem}.json"] if name else sorted(track.WORKOUTS.glob("*.json"))
    if not paths[0].exists():
        raise R2Error(f"no workout '{name}'")
    return [json.loads(p.read_text()) for p in paths]


def chosen(workout: dict, name: str | None) -> list[int]:
    names = [t["name"] for t in workout["tracks"]]
    if name is not None and name not in names:
        raise R2Error(f"no track '{name}' ({', '.join(names)})")
    return [i for i, n in enumerate(names) if name in (None, n)]


def cmd_push(a) -> int:
    workout = workouts(a.workout)[0]
    indexes, manifest, client, bad = chosen(workout, a.track), load(), None, 0
    if workout.get("backgrounds_open"):
        raise R2Error(f"the backgrounds of this workout are not finished: {workout['backgrounds_open']}")
    if shutil.which("caffeinate"):
        subprocess.Popen(["caffeinate", "-i", "-w", str(os.getpid())])      # a sleeping Mac stops the upload
    for i in indexes:
        name, now = workout["tracks"][i]["name"], state(workout, i, manifest)
        if now == "none":
            print(f"{name}: not finished here")
            bad += a.track is not None
            continue
        if now == "synced":
            print(f"{name}: already there")
            continue
        client = client or bucket()
        show = lambda done, total: print(f"\r{name}: {done / 1e6:.0f} of {total / 1e6:.0f} MB", end="", flush=True)
        print(f"\r{name}: {upload(workout, i, show, client)}" + " " * 20)
    return 1 if bad else 0


def cmd_pull(a) -> int:
    workout, manifest, client = workouts(a.workout)[0], load(), None
    for i in chosen(workout, a.track):
        name, clip, entry = workout["tracks"][i]["name"], track.clip(workout, i), manifest.get(key(workout, i))
        if clip.exists():
            print(f"{name}: here already")
        elif state(workout, i, manifest) != "synced":
            print(f"{name}: " + ("the bucket has the video of an older version of the track" if entry else "not in the bucket"))
        else:
            print(f"{name}: downloading {entry['bytes'] / 1e6:.0f} MB", flush=True)
            clip.parent.mkdir(parents=True, exist_ok=True)
            client = client or bucket()
            client.get(key(workout, i), clip, entry["sha256"])
            clip.with_suffix(".json").write_text(json.dumps(track.config(workout, i), indent=2))
    return 0


def cmd_status(a) -> int:
    manifest, known = load(), set()
    for workout in workouts(a.workout):
        for i, t in enumerate(workout["tracks"]):
            known.add(key(workout, i))
            print(f"{key(workout, i)}: " + {"synced": "in the bucket", "local": "only on this computer", "none": "not finished"}[state(workout, i, manifest)])
    for k in sorted(set(manifest) - known if a.workout is None else ()):
        print(f"{k}: in the bucket, but no track has this name any more")
    return 0


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="command", required=True)
    for name, call, text in (("push", cmd_push, "upload the finished tracks"), ("pull", cmd_pull, "download the ones missing here"),
                             ("status", cmd_status, "what is here and in the bucket")):
        p = sub.add_parser(name, help=text)
        p.add_argument("workout", nargs="?" if name == "status" else None, help="id of the workout, or its JSON")
        if name != "status":
            p.add_argument("track", nargs="?", help="name of the track; without it, every track")
        p.set_defaults(call=call)
    a = ap.parse_args()
    try:
        return a.call(a)
    except R2Error as e:
        sys.exit(f"error: {e}")


if __name__ == "__main__":
    sys.exit(main())
