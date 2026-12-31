#!/usr/bin/env python3
"""The looks of each background: landscapes/<landscape>.json has the assets that all its looks share (common), its six looks (sky, light,
map…) with the assets that only they have, and the rules of the assets.

Examples:
  python3 looks.py                                              # check every file, and list the looks
  python3 looks.py find 1c8db33                                 # which asset has this id, its looks and its rules
  python3 looks.py use 1c8db33 sunny_mist                       # put it in use in a look of its landscape
  python3 looks.py use 1c8db33 sunny_mist --undo                # back to the proposed ones
  python3 looks.py use 1c8db33 common                           # the same in the common ones, for every look (not the skies)
  python3 looks.py ids                                          # give an id to the new assets
"""
import argparse
import json
import pathlib
import re
import secrets
import sys

ROOT = pathlib.Path(__file__).resolve().parent
LANDSCAPES = ROOT / "landscapes"
THUMBS = ROOT / "out" / "thumbs"
GENERATOR = ROOT / "godot" / "main.gd"
CREDITS = ROOT.parent / "CREDITS.md"
LOOKS = 6                                                       # per landscape: one for each of its workouts
TEXTS = ("id", "name", "sky", "light", "air", "ground", "map")
LISTS = ("in_use", "proposed")                                  # agreed with the owner, or not: there is no other status
COMMON = "common"                                               # instead of a look: the assets that all of them share
KINDS = ("sky", "texture", "model", "built")                    # built: drawn by the generator, not a file of someone else
HERE = "Made here"                                              # the source of the built ones


class LookError(Exception):
    pass


def load(landscape: str) -> dict:
    path = LANDSCAPES / f"{landscape}.json"
    if not re.fullmatch(r"\w+", str(landscape)) or not path.exists():
        raise LookError(f"no background '{landscape}'")
    return json.loads(path.read_text())


def save(landscape: str, data: dict) -> None:
    (LANDSCAPES / f"{landscape}.json").write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n")


def by_id() -> dict[str, list[tuple[str, str]]]:
    """Every id, with the (landscape, asset) that have it: one, unless something is wrong."""
    out = {}
    for path in sorted(LANDSCAPES.glob("*.json")):
        for name, a in json.loads(path.read_text())["assets"].items():
            if a.get("id"):
                out.setdefault(a["id"], []).append((path.stem, name))
    return out


def find(asset_id: str) -> tuple[str, str]:
    """The landscape and the name of the asset with this id. The same model in two landscapes has two ids: each has its own rules."""
    found = by_id().get(asset_id, [])
    if len(found) != 1:
        raise LookError(f"{len(found) or 'no'} asset{'s have' if found else ' has'} the id '{asset_id}'")
    return found[0]


def add_ids() -> int:
    """Give a random id, like a short git commit, to the assets without one. An id never changes: it is how the owner names an asset."""
    taken, new = set(by_id()), 0
    for path in sorted(LANDSCAPES.glob("*.json")):
        data = json.loads(path.read_text())
        for name, a in data["assets"].items():
            if a.get("id"):
                continue
            while (asset_id := secrets.token_hex(4)[:7]) in taken:
                pass
            taken.add(asset_id)
            data["assets"][name] = {"id": asset_id, **a}
            new += 1
        save(path.stem, data)
    return new


def picture(landscape: str, look: str) -> pathlib.Path:
    """A frame of the look, taken by hand from a clip. Not in git, like every render."""
    return ROOT / "out" / landscape / f"{look}.jpg"


def thumbnail(asset: str) -> pathlib.Path:
    """A small picture of an asset (thumbs.py). Not in git either."""
    return THUMBS / f"{asset}.jpg"


def problems(landscape: str, data: dict) -> list[str]:
    out, looks, assets, common = [], data.get("looks", []), data.get("assets", {}), data.get("common", {})
    if not data.get("description"):
        out.append("it has no description")
    if len(looks) != LOOKS:
        out.append(f"it has {len(looks)} looks, not {LOOKS}")
    for field in ("id", "seed"):
        if len({x.get(field) for x in looks}) != len(looks):
            out.append(f"two looks have the same {field}")
    out += [f"{COMMON}: {e}" for e in list_problems(common, assets)]
    shared = {a for f in LISTS for a in common.get(f, [])}
    out += [f"{COMMON}: '{a}' is a sky, and each look has its own" for a in sorted(shared) if assets.get(a, {}).get("kind") == "sky"]
    for x in looks:
        out += [f"{x.get('id')}: {e}" for e in look_problems(x, assets)]
        out += [f"{x.get('id')}: '{a}' is already a common asset" for a in sorted(shared & {a for f in LISTS for a in x.get(f, [])})]
    generator, credits = set(re.findall(r"\w+", GENERATOR.read_text())), CREDITS.read_text()
    listed = shared | {a for x in looks for a in x.get("in_use", []) + x.get("proposed", [])}
    made = {a for x in looks if x.get("made") for a in x.get("in_use", []) + common.get("in_use", [])}
    for name, a in assets.items():
        out += [f"{name}: {e}" for e in asset_problems(a, generator)]
        if name not in listed:
            out.append(f"{name}: it is not common, and no look has it")
        if name in made and a.get("source") != HERE and f"`{name}`" not in credits:
            out.append(f"{name}: it is in use in a look that is made, but not in CREDITS.md")
    return out


def list_problems(x: dict, assets: dict) -> list[str]:
    """What is wrong with the two lists of assets of a look, or of the common ones."""
    out = []
    for f in LISTS:
        if not isinstance(x.get(f), list):
            return [f"{f} must be a list of assets"]
        if len(set(x[f])) != len(x[f]):
            out.append(f"{f} has an asset twice")
        out += [f"{f} has '{a}', which is not one of the assets" for a in x[f] if a not in assets]
    return out + [f"'{a}' is in use and proposed at the same time" for a in sorted(set(x["in_use"]) & set(x["proposed"]))]


def look_problems(x: dict, assets: dict) -> list[str]:
    out = [f"{f} is missing" for f in TEXTS if not x.get(f)]
    if not isinstance(x.get("seed"), int):
        out.append("seed must be a whole number")
    if not isinstance(x.get("made"), bool):
        return out + ["made must be true or false"]
    if len(x.get("colours", [])) != 3:
        out.append("it needs 3 colours: sky, horizon and ground")
    out += list_problems(x, assets)
    if any(not isinstance(x.get(f), list) for f in LISTS):
        return out
    skies = {f: [a for a in x[f] if assets.get(a, {}).get("kind") == "sky"] for f in LISTS}
    if len(skies["in_use"]) > 1:
        out.append("it has more than one sky in use")
    if not skies["in_use"] + skies["proposed"]:
        out.append("it has no sky")
    if x["made"] and not skies["in_use"]:
        out.append("it is made, so it must have a sky in use")
    return out


def asset_problems(a: dict, generator: set[str]) -> list[str]:
    if not re.fullmatch(r"[0-9a-f]{7}", str(a.get("id", ""))):
        return ["it has no id: run python3 backgrounds/looks.py ids"]
    here = a.get("source") == HERE
    out = [f"{f} is missing" for f in ("name", "use", "source", *(("how",) if here else ("url", "license", "authors"))) if not a.get(f)]
    if a.get("kind") not in KINDS:
        out.append(f"kind must be one of {', '.join(KINDS)}")
    if here != (a.get("kind") == "built"):
        out.append(f"the ones with kind 'built', and only those, have the source '{HERE}'")
    if not isinstance(a.get("rules"), list):
        return out + ["rules must be a list, empty if it has none"]
    for r in a["rules"]:
        if not isinstance(r, dict) or not r.get("text") or set(r) - {"text", "in"}:
            out.append("a rule has a text and, once the generator follows it, 'in'")
        elif "in" in r and r["in"] not in generator:
            out.append(f"the rule '{r['text']}' says that it is in '{r['in']}', which is not in main.gd")
    return out


def use(landscape: str, look: str, asset: str, in_use: bool) -> str | None:
    """Put an asset of the landscape in use in a look, or among its proposed ones. A look has one sky: the one it had goes back to the
    proposed ones, and its id is returned. With 'common' it is for every look, so it leaves their lists; and the other way round."""
    data = load(landscape)
    x = data["common"] if look == COMMON else next((x for x in data["looks"] if x["id"] == look), None)
    if x is None:
        raise LookError(f"{landscape} has no look '{look}'")
    if look == COMMON and data["assets"][asset]["kind"] == "sky":
        raise LookError("a sky cannot be common: each look has its own")
    for other in data["looks"] if look == COMMON else [data["common"]]:
        for f in LISTS:
            other[f] = [a for a in other[f] if a != asset]
    used, assets = set(x["in_use"]) - {asset}, data["assets"]
    before = None
    if in_use:
        if assets[asset]["kind"] == "sky":
            before = next((a for a in used if assets[a]["kind"] == "sky"), None)
        used = used - {before} | {asset}
    mine = [a for a in assets if a in x["in_use"] + x["proposed"] + [asset]]          # always in the order of the assets
    x["in_use"], x["proposed"] = [a for a in mine if a in used], [a for a in mine if a not in used]
    save(landscape, data)
    return before


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="command")
    sub.add_parser("ids", help="give an id to the assets without one")
    sub.add_parser("find", help="show the asset of an id").add_argument("id")
    p = sub.add_parser("use", help="put an asset in use in a look")
    p.add_argument("id")
    p.add_argument("look", help="a look of the landscape of the asset, or common")
    p.add_argument("--undo", action="store_true", help="back to the proposed ones")
    a = ap.parse_args()
    if a.command == "ids":
        print(f"{add_ids()} new ids")
        return 0
    if a.command:
        try:
            landscape, name = find(a.id)
            before = use(landscape, a.look, name, not a.undo) if a.command == "use" else None
        except LookError as e:
            sys.exit(f"error: {e}")
        data = load(landscape)
        if a.command == "find":
            print(landscape, name, json.dumps(data["assets"][name], indent=2, ensure_ascii=False))
            for x in [{"id": COMMON, **data["common"]}, *data["looks"]]:
                print(f"  {x['id']}: {', '.join(f for f in LISTS if name in x[f]) or 'not there'}")
            return 0
        print(f"OK: {data['assets'][name]['name']} is {'proposed' if a.undo else 'in use'} in {landscape}, {a.look}" + (f": {before} is proposed again, because a look has one sky" if before else ""))
        return 0
    bad = 0
    for asset_id, found in by_id().items():
        if len(found) > 1:
            bad += 1
            print(f"ERROR: {asset_id} is the id of {len(found)} assets: {', '.join('/'.join(f) for f in found)}")
    for path in sorted(LANDSCAPES.glob("*.json")):
        data = json.loads(path.read_text())
        print(f"{path.stem}: {len(data['common']['in_use'])} common in use, {len(data['common']['proposed'])} proposed")
        for x in data["looks"]:
            print(f"  {'made' if x['made'] else 'to make':8} seed {x['seed']}  {len(x['in_use']):2} in use, {len(x['proposed']):2} proposed  {x['id']}")
        for e in problems(path.stem, data):
            bad += 1
            print("  ERROR:", e)
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
