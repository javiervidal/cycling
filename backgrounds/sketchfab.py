#!/usr/bin/env python3
"""Download the Sketchfab models of the landscapes, by the id of the asset, through Sketchfab's official API.

Examples:
  python3 backgrounds/sketchfab.py aa90abc           # -> godot/assets/models/norwegian_house/norwegian_house.gltf
  python3 backgrounds/sketchfab.py aa90abc 952cf26   # several
  python3 backgrounds/sketchfab.py aa90abc --info    # name, author, license and size of the model, without downloading it
  python3 backgrounds/sketchfab.py aa90abc --force   # download it again

Sketchfab only gives files to people with an account, also the free ones. The API token of the account is in
https://sketchfab.com/settings/password; it goes in the environment variable SKETCHFAB_API_TOKEN, or in the git-ignored
backgrounds/sketchfab.env as SKETCHFAB_API_TOKEN=value. --info needs no token.
"""
import argparse
import io
import json
import os
import pathlib
import re
import shutil
import sys
import urllib.error
import urllib.request
import zipfile

import looks

ROOT = pathlib.Path(__file__).resolve().parent
MODELS = ROOT / "godot" / "assets" / "models"
ENV_FILE = ROOT / "sketchfab.env"
API = "https://api.sketchfab.com/v3/models/"
LICENSES = {"by": "CC-BY 4.0", "cc0": "CC0"}   # the ones of Sketchfab that the project accepts (AGENTS.md)
MAX_BYTES = 1 << 30                            # a bigger archive is surely not a prop
UA = "cycling-backgrounds-fetcher/1.0"


def die(msg: str):
    sys.exit(f"error: {msg}")


def token() -> str:
    value = os.environ.get("SKETCHFAB_API_TOKEN", "")
    if not value and ENV_FILE.exists():
        for line in ENV_FILE.read_text().splitlines():
            key, _, v = line.partition("=")
            if key.strip() == "SKETCHFAB_API_TOKEN":
                value = v.strip().strip("\"'")
    if not value:
        die("Sketchfab needs the API token of an account: copy it from https://sketchfab.com/settings/password into "
            f"{ENV_FILE} as SKETCHFAB_API_TOKEN=value")
    return value


def api(path: str, auth: str = "") -> dict:
    headers = {"User-Agent": UA, **({"Authorization": f"Token {auth}"} if auth else {})}
    try:
        with urllib.request.urlopen(urllib.request.Request(API + path, headers=headers), timeout=60) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        why = {401: "Sketchfab does not accept the API token", 403: "this account may not download the model",
               404: "the model is no longer in Sketchfab", 429: "too many downloads: wait before trying again"}
        die(why.get(e.code, f"Sketchfab answered {e.code}"))
    except urllib.error.URLError as e:
        die(f"Sketchfab cannot be reached: {e.reason}")


def unpack(data: bytes, key: str, dest: pathlib.Path):
    """Put the glTF of the archive in dest, as <key>.gltf: the name the generator looks for."""
    tmp = dest.with_name(dest.name + ".part")
    shutil.rmtree(tmp, ignore_errors=True)
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        if sum(i.file_size for i in z.infolist()) > MAX_BYTES:
            die("the archive is too big once unpacked")
        z.extractall(tmp)     # it drops absolute paths and ".."
    scenes = list(tmp.glob("*.gltf"))
    if len(scenes) != 1:
        shutil.rmtree(tmp)
        die(f"the archive has {len(scenes)} .gltf files, not one")
    scenes[0].rename(tmp / f"{key}.gltf")
    if dest.exists():
        shutil.rmtree(dest)
    tmp.rename(dest)


def fetch(asset_id: str, info_only: bool, force: bool):
    try:
        landscape, key = looks.find(asset_id)
    except looks.LookError as e:
        die(str(e.args[0]))
    asset = json.loads((looks.LANDSCAPES / f"{landscape}.json").read_text())["assets"][key]
    uid = re.search(r"[0-9a-f]{32}", asset.get("url", ""))
    if asset.get("source") != "Sketchfab" or not uid:
        die(f"{asset_id} ({asset['name']}) is not a Sketchfab model")
    model = api(uid[0])
    slug = (model.get("license") or {}).get("slug", "")
    print(f"{asset_id}  {model['name']}, by {model['user']['displayName']}: {LICENSES.get(slug, slug or 'no license')}, "
          f"{model['faceCount']} faces")
    if LICENSES.get(slug) != asset["license"]:
        die(f"its license in Sketchfab is not the {asset['license']} of the landscape")
    if info_only:
        return
    dest = MODELS / key
    if dest.exists() and not force:
        print(f"   already in {dest.relative_to(ROOT)}")
        return
    link = api(f"{uid[0]}/download", token()).get("gltf")
    if not link:
        die("Sketchfab has no glTF of this model")
    if link["size"] > MAX_BYTES:
        die(f"too big: {link['size'] >> 20} MB")
    # The link is signed and lasts a few minutes. The token does not go with it: the files are in another host.
    with urllib.request.urlopen(urllib.request.Request(link["url"], headers={"User-Agent": UA}), timeout=300) as r:
        data = r.read()
    if len(data) != link["size"]:
        die(f"the download is incomplete: {len(data)} of {link['size']} bytes")
    unpack(data, key, dest)
    print(f"   {len(data) / 1e6:.1f} MB -> {(dest / f'{key}.gltf').relative_to(ROOT)}")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("ids", nargs="+", metavar="id", help="id of an asset of backgrounds/landscapes/")
    ap.add_argument("--info", action="store_true", help="only show the model, without downloading it")
    ap.add_argument("--force", action="store_true", help="download it again")
    a = ap.parse_args()
    for asset_id in a.ids:
        fetch(asset_id, a.info, a.force)


if __name__ == "__main__":
    main()
