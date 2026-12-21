#!/usr/bin/env python3
"""Keep the avatars' GLB models and the pictures they were made from in a Cloudflare R2 bucket, out of git.

Every *.glb under avatar/assets/ (Meshy models, the spin bike, the Quaternius clips) is git-ignored, and so is the picture of
each avatar that Meshy made its model from: assets/reference/<id>.png, .jpg or .webp, where <id> is an avatar of
characters/. The style picture of the cast, assets/reference/cast_style.png, goes too (it is also in git). Other pictures in
reference/ (third-party ones) stay out of the bucket. This script uploads the files that are new or changed to the bucket,
at their path inside avatar/assets/ (meshy/ken.glb, reference/leo.webp), and records the sha256 and size of each in glb.json,
which is in git: it says which version of every file goes with each commit. `pull` downloads the ones missing here, e.g. on
a new machine.

Examples:
  python3 avatar/sync.py               # upload new or changed GLBs and pictures, and update glb.json (= push)
  python3 avatar/sync.py push --dry-run
  python3 avatar/sync.py pull          # download the files of glb.json missing or different here
  python3 avatar/sync.py pull --replace  # also overwrite local files that differ from glb.json
  python3 avatar/sync.py status        # local files, glb.json and the bucket

Credentials: the same as music/sync.py (R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, in the environment or
in the git-ignored music/r2.env). The bucket is GLB_BUCKET, cycling-glb by default.
"""
from __future__ import annotations

import argparse
import hashlib
import importlib.util
import json
import os
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parent
REPO = ROOT.parent
ASSETS = ROOT / "assets"
MANIFEST = ROOT / "glb.json"
BUCKET = os.environ.get("GLB_BUCKET", "cycling-glb")
CONTENT_TYPES = {".glb": "model/gltf-binary", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp"}
STYLE_PICTURE = "reference/cast_style.png"


def music_sync():
    """music/sync.py, for its R2 client: loaded by path, since both scripts are called sync.py."""
    spec = importlib.util.spec_from_file_location("music_sync", REPO / "music" / "sync.py")
    module = importlib.util.module_from_spec(spec)
    sys.path.insert(0, str(REPO / "music"))   # it imports books.py from its own directory
    spec.loader.exec_module(module)
    return module


def bucket():
    os.environ["R2_BUCKET"] = BUCKET   # wins over the music bucket in r2.env, which only fills what is not set
    return music_sync().Bucket()


def sha256(path: pathlib.Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        while chunk := f.read(1 << 20):
            h.update(chunk)
    return h.hexdigest()


def local_files() -> dict[str, pathlib.Path]:
    """Every GLB under avatar/assets/, the picture of each avatar and the style picture, by its path from there: its key in
    the bucket."""
    avatars = {p.stem for p in (ROOT / "characters").glob("*.json")}
    files = [p for p in ASSETS.rglob("*.glb") if p.is_file()]
    files += [p for p in (ASSETS / "reference").glob("*") if p.suffix in CONTENT_TYPES and p.stem in avatars]
    files += [p for p in [ASSETS / STYLE_PICTURE] if p.is_file()]
    return {p.relative_to(ASSETS).as_posix(): p for p in sorted(files)}


def load_manifest() -> dict:
    return json.loads(MANIFEST.read_text()) if MANIFEST.exists() else {}


def save_manifest(manifest: dict):
    MANIFEST.write_text(json.dumps(dict(sorted(manifest.items())), indent=2) + "\n")


def mb(n: int) -> str:
    return f"{n / 1e6:.1f} MB" if n >= 1e6 else f"{n / 1e3:.0f} KB"


def cmd_push(args):
    manifest, files = load_manifest(), local_files()
    if not files:
        sys.exit("error: no GLB files or pictures under avatar/assets/")
    b = None if args.dry_run else bucket()
    sent = 0
    for key, path in files.items():
        digest, size = sha256(path), path.stat().st_size
        known = manifest.get(key, {}).get("sha256") == digest
        if b and known and (b.head(key) or {}).get("x-amz-meta-sha256") == digest:
            continue
        if args.dry_run:
            if not known:
                print(f"would upload {key} ({mb(size)})")
            continue
        print(f"upload {key} ({mb(size)})", flush=True)
        b.put(key, path, digest, CONTENT_TYPES[path.suffix])
        manifest[key] = {"sha256": digest, "bytes": size}
        save_manifest(manifest)   # after each one, so an interrupted push keeps what it sent
        sent += 1
    gone = sorted(set(manifest) - set(files))
    for key in gone:
        print(f"not here (still in the bucket): {key}")
    if not args.dry_run:
        print(f"{sent} uploaded, {len(files) - sent} already in the bucket" + (f", {len(gone)} not here" if gone else ""))


def cmd_pull(args):
    manifest = load_manifest()
    if not manifest:
        sys.exit(f"error: {MANIFEST.relative_to(REPO)} is empty or missing")
    b = None
    for key, entry in manifest.items():
        dest = ASSETS / key
        if dest.exists():
            if sha256(dest) == entry["sha256"]:
                continue
            if not args.replace:
                print(f"differs from glb.json, kept (use --replace to overwrite): {key}")
                continue
        print(f"download {key} ({mb(entry['bytes'])})", flush=True)
        dest.parent.mkdir(parents=True, exist_ok=True)
        b = b or bucket()
        b.get(key, dest, entry["sha256"])


def cmd_status(_args):
    manifest, files, b = load_manifest(), local_files(), bucket()
    for key in sorted(set(manifest) | set(files)):
        entry, path = manifest.get(key), files.get(key)
        here = "missing here" if not path else "changed here" if entry and sha256(path) != entry["sha256"] else "here"
        remote = (b.head(key) or {}).get("x-amz-meta-sha256")
        there = "not in the bucket" if not remote else "in the bucket" if entry and remote == entry["sha256"] else "other version in the bucket"
        size = mb(entry["bytes"] if entry else path.stat().st_size)
        print(f"{key}  {size}  {here}, {there}" + ("" if entry else ", not in glb.json"))


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="cmd")
    push = sub.add_parser("push", help="upload new or changed files (default)")
    push.add_argument("--dry-run", action="store_true", help="only say what would be uploaded")
    push.set_defaults(func=cmd_push)
    pull = sub.add_parser("pull", help="download the files missing here")
    pull.add_argument("--replace", action="store_true", help="also overwrite local files that differ from glb.json")
    pull.set_defaults(func=cmd_pull)
    sub.add_parser("status", help="local files, glb.json and the bucket").set_defaults(func=cmd_status)
    args = p.parse_args()
    if not args.cmd:
        args = p.parse_args(["push"])
    args.func(args)


if __name__ == "__main__":
    main()
