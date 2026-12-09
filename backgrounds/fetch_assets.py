#!/usr/bin/env python3
"""Set up everything the generator needs that is not in git, in one step:

1. download the CC0 Poly Haven assets (textures, HDRI skies, models) into godot/assets/;
2. import them with Godot (a fresh clone cannot load .gltf files until they are imported), with
   explicit 3D texture settings (VRAM compression, mipmaps, normal maps flagged): Godot only
   detects those when a project is opened in the editor, so without this a fresh clone renders
   differently (flat, unmipmapped textures; normal maps read as color);
3. bake the distant-tree impostors (opens a Godot window for a few seconds).

Re-runnable: skips what is already downloaded. License: CC0 (https://polyhaven.com/license).

Example:
  python3 fetch_assets.py
"""
import json
import os
import pathlib
import subprocess
import sys
import urllib.request

GODOT_DIR = pathlib.Path(__file__).resolve().parent / "godot"
ROOT = GODOT_DIR / "assets"
GODOT = os.environ.get("GODOT_BIN", "/Applications/Godot.app/Contents/MacOS/Godot")
UA = {"User-Agent": "cycling-backgrounds-fetcher/1.0"}

TEXTURES = {  # local name -> Poly Haven asset
    "grass": "aerial_grass_rock",
    "rock": "rock_face_03",
    "snow": "snow_02",
    "path": "rocky_trail",
    "red_ground": "red_laterite_soil_stones",
    "red_rock": "terrain_red_01",
    "red_path": "red_dirt_mud_01",
    "wood": "weathered_planks",           # fences and power poles
}
TEX_MAPS = {"Diffuse": "albedo", "nor_gl": "normal", "Rough": "rough"}
HDRIS = {
    "sky_norway": "kloofendal_48d_partly_cloudy_puresky",
    "sky_colorado": "syferfontein_18d_clear_puresky",
}
MODELS = ["fir_sapling_medium", "rock_moss_set_01", "boulder_01",
          "namaqualand_boulder_02", "shrub_04", "wild_rooibos_bush",
          "rock_moss_set_02", "shrub_02", "shrub_03", "fern_02", "tree_stump_01"]


def get_json(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA)) as r:
        return json.load(r)


def download(url, dest: pathlib.Path):
    if dest.exists():
        return
    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp = dest.with_suffix(dest.suffix + ".part")
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA)) as r, open(tmp, "wb") as f:
        while chunk := r.read(1 << 20):
            f.write(chunk)
    tmp.rename(dest)
    print("  ", dest.relative_to(ROOT))


TEX_PARAMS = {  # what the Godot editor sets after detecting 3D use; normal maps get normal_map=1
    "compress/mode": "2", "compress/high_quality": "false", "mipmaps/generate": "true",
    "roughness/mode": "0", "detect_3d/compress_to": "0",
}


def texture_import_settings():
    """Write or patch the .import file of every texture so it is imported for 3D."""
    changed = 0
    for img in sorted([*ROOT.glob("textures/*"), *ROOT.glob("models/*/textures/*")]):
        if img.suffix not in (".jpg", ".png"):
            continue
        want = dict(TEX_PARAMS)
        want["compress/normal_map"] = "1" if ("normal" in img.stem or "nor_gl" in img.stem) else "0"
        imp = img.with_name(img.name + ".import")
        if not imp.exists():
            body = '[remap]\n\nimporter="texture"\ntype="CompressedTexture2D"\n\n[params]\n\n'
            imp.write_text(body + "".join(f"{k}={v}\n" for k, v in want.items()))
            changed += 1
            continue
        lines = imp.read_text().splitlines()
        out, seen = [], set()
        for ln in lines:
            k = ln.split("=", 1)[0]
            if k in want:
                seen.add(k)
                ln = f"{k}={want[k]}"
            out.append(ln)
        out += [f"{k}={v}" for k, v in want.items() if k not in seen]
        if out != lines:
            imp.write_text("\n".join(out) + "\n")
            changed += 1
    print(f"texture import settings: {changed} updated")


def main():
    for local, asset in TEXTURES.items():
        print("texture", asset)
        files = get_json(f"https://api.polyhaven.com/files/{asset}")
        for key, suffix in TEX_MAPS.items():
            entry = files[key]["2k"]
            fmt = "png" if key == "nor_gl" and "png" in entry else "jpg"
            download(entry[fmt]["url"], ROOT / "textures" / f"{local}_{suffix}.{fmt}")
    for local, asset in HDRIS.items():
        print("hdri", asset)
        files = get_json(f"https://api.polyhaven.com/files/{asset}")
        download(files["hdri"]["4k"]["hdr"]["url"], ROOT / "hdri" / f"{local}.hdr")
    for asset in MODELS:
        print("model", asset)
        g = get_json(f"https://api.polyhaven.com/files/{asset}")["gltf"]["1k"]["gltf"]
        base = ROOT / "models" / asset
        download(g["url"], base / f"{asset}.gltf")
        for rel, inc in g.get("include", {}).items():
            download(inc["url"], base / rel)
    texture_import_settings()
    print("godot import")
    subprocess.run([GODOT, "--headless", "--path", str(GODOT_DIR), "--import"], check=True,
                   stdout=subprocess.DEVNULL)
    print("impostors")
    subprocess.run([GODOT, "--path", str(GODOT_DIR), "-s", "tools/bake_impostors.gd"], check=True, timeout=300)
    missing = [m for m in ("fir_sapling_medium_0", "fir_sapling_medium_1", "fir_sapling_medium_2")
               if not (ROOT / "impostors" / f"{m}.png").exists()]
    if missing:
        sys.exit(f"ERROR: impostors were not baked: {missing}")
    print("OK: assets ready")


if __name__ == "__main__":
    main()
