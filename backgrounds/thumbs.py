#!/usr/bin/env python3
"""A small picture of each asset of landscapes/, for the studio: from the page of its source or, for what the generator draws, from the
picture of a look (`crop`: the look, x, y, width and height).

They go to out/thumbs/<asset>.jpg, which is not in git: they belong to their authors. Only the missing ones are fetched.

Examples:
  python3 thumbs.py             # fetch the missing ones
  python3 thumbs.py --again     # fetch all of them again
"""
import argparse
import concurrent.futures
import json
import subprocess
import sys
import time
import urllib.error
import urllib.request

import looks

HEADERS = {"User-Agent": "asset-catalogue-reader/1.0"}
WIDTH = 320
FILTER = f"scale={WIDTH}:{WIDTH * 3 // 4}:force_original_aspect_ratio=decrease"


def get(url: str) -> bytes:
    for wait in (2, 5, None):
        try:
            return urllib.request.urlopen(urllib.request.Request(url, headers=HEADERS), timeout=40).read()
        except (urllib.error.URLError, TimeoutError) as e:
            if wait is None or getattr(e, "code", 0) in (403, 404):
                raise
            time.sleep(wait)


def closest(images: list[dict]) -> str:
    """The smallest image that is wide enough, or the widest."""
    wide = [i for i in images if i["width"] >= WIDTH]
    return (min(wide, key=lambda i: i["width"]) if wide else max(images, key=lambda i: i["width"]))["url"]


def address(asset: str, r: dict) -> str | None:
    """Where the source of a resource has its picture; None if it has none."""
    if r["source"] == looks.HERE:
        return None
    key = r["url"].rstrip("/").split("/")[-1]
    match r["source"]:
        case "Poly Haven":
            return f"https://cdn.polyhaven.com/asset_img/thumbs/{key}.png?width={WIDTH * 2}&height={WIDTH}"
        case "Sketchfab":
            return closest(json.loads(get(f"https://api.sketchfab.com/v3/models/{key}"))["thumbnails"]["images"])
        case "Fab (Megascans)":
            picture = json.loads(get(f"https://www.fab.com/i/listings/{key}"))["thumbnails"][0]
            return closest(picture["images"]) if picture.get("images") else picture["mediaUrl"]
        case "Blendkit":
            return json.loads(get(f"https://www.blendkit.com/api/v1/search/?query=asset_base_id:{key}"))["results"][0]["thumbnailMiddleUrl"]
        case "ambientCG":
            found = json.loads(get(f"https://ambientcg.com/api/v2/full_json?id={asset}&include=imageData"))["foundAssets"][0]
            return found["previewImage"]["512-PNG"]
    return None


def fetch(asset: str, r: dict) -> str | None:
    """Save the picture of an asset. Returns what went wrong."""
    out = looks.thumbnail(asset)
    try:
        if "crop" in r:
            look, x, y, w, h = r["crop"]
            if not (frame := looks.picture(r["landscape"], look)).exists():
                return None
            subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(frame), "-vf", f"crop={w}:{h}:{x}:{y},{FILTER}", "-q:v", "4", str(out)],
                           check=True, capture_output=True)
            return None
        if not (url := address(asset, r)):
            return None
        # from a panorama, only the sky: Poly Haven puts test spheres under it
        crop = "crop=iw:ih*0.42:0:0," if r["kind"] == "sky" else ""
        # over white, because some pictures are transparent
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", "-", "-filter_complex",
                        f"[0]{crop}{FILTER},format=rgba,split[a][b];[a]drawbox=c=white:t=fill:replace=1[w];[w][b]overlay,format=yuvj420p",
                        "-frames:v", "1", "-q:v", "4", str(out)], input=get(url), check=True, capture_output=True)
    except (urllib.error.URLError, TimeoutError, KeyError, IndexError, ValueError) as e:
        return f"{asset}: {e!r}"
    except subprocess.CalledProcessError as e:
        out.unlink(missing_ok=True)
        return f"{asset}: {e.stderr.decode().strip()}"
    return None


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--again", action="store_true", help="fetch the ones that are here too")
    a = ap.parse_args()
    all_ = {k: {**v, "landscape": f.stem} for f in sorted(looks.LANDSCAPES.glob("*.json")) for k, v in json.loads(f.read_text())["assets"].items()}
    todo = {k: v for k, v in all_.items() if a.again or not looks.thumbnail(k).exists()}
    looks.THUMBS.mkdir(parents=True, exist_ok=True)
    with concurrent.futures.ThreadPoolExecutor(6) as pool:
        bad = [e for e in pool.map(fetch, todo.keys(), todo.values()) if e]
    for e in bad:
        print("ERROR:", e)
    without = [n for n in sorted(all_) if not looks.thumbnail(n).exists()]
    print(f"{len(all_) - len(without)} of {len(all_)} assets have a picture" + (f"; without: {', '.join(without)}" if without else ""))
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
