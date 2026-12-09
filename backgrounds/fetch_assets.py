#!/usr/bin/env python3
"""Download the CC0 Poly Haven assets the generator uses (textures, HDRI skies, models).

Saved to godot/assets/ (not in git). Re-runnable: skips what is already downloaded.
License: CC0 (https://polyhaven.com/license).
"""
import json
import pathlib
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parent / "godot" / "assets"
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


if __name__ == "__main__":
    main()
