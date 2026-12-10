#!/usr/bin/env python3
"""Validate a class (workout script), print a per-track summary and draw its profile.

Examples:
  python3 validate.py classes/beginner_norway_electronic_30.json
  python3 validate.py classes/beginner_norway_electronic_30.json --out out/beginner_norway_electronic_30

Writes <out>/profile.svg (zones over time, standing stretches, cadence, track boundaries), and profile.png when
rsvg-convert is installed. Exits 1 if the class breaks a rule; every problem is listed.
"""
import argparse
import html
import json
import pathlib
import shutil
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parent

# Class format: README.md (repo root), section "Classes".
LEVELS = {
    #               duration range (s)  top zone  longest run at the top zone (s)  longest standing run (s)
    "beginner":     {"duration": (1500, 1800), "max_zone": 4, "max_top_run": 60, "max_standing_run": 60},
    "intermediate": {"duration": (1800, 2400), "max_zone": 5, "max_top_run": 30, "max_standing_run": 120},
    "advanced":     {"duration": (2400, 3000), "max_zone": 5, "max_top_run": 60, "max_standing_run": 180},
}
LEVEL_NAMES = {"beginner": "Beginner", "intermediate": "Intermediate", "advanced": "Advanced"}
MUSIC_STYLES = {"electronic": "Electronic", "rock_metal": "Rock & Metal", "latin": "Latin", "funk_disco": "Funk & Disco"}
LANDSCAPES = {"norway": "Norwegian Fjords", "monument_valley": "Monument Valley"}   # backgrounds presets
AVATARS = {"alicia"}
TRACK_TYPES = {"warmup", "flat", "climb", "intervals", "sprint", "recovery", "cooldown"}
POSITIONS = {"seated", "standing"}
CADENCE = {"seated": (70, 110), "standing": (60, 90)}   # rpm
GRADE = (0, 10)                                          # %
ZONE_COLOURS = {1: "#8fa3b8", 2: "#3d8fd6", 3: "#3fb37f", 4: "#f29b30", 5: "#e5484d"}


def mmss(s: float) -> str:
    return f"{int(s) // 60}:{int(s) % 60:02d}"


def validate(c: dict) -> list:
    err = []

    def need(obj, key, where):
        if key not in obj:
            err.append(f"{where}: missing '{key}'")
            return False
        return True

    for k in ("id", "title", "level", "landscape", "music_style", "avatar", "languages", "seed", "tracks"):
        need(c, k, "class")
    if err:
        return err
    level = LEVELS.get(c["level"])
    if level is None:
        return [f"class: unknown level '{c['level']}' ({', '.join(LEVELS)})"]
    if c["music_style"] not in MUSIC_STYLES:
        err.append(f"class: unknown music_style '{c['music_style']}' ({', '.join(MUSIC_STYLES)})")
    if c["landscape"] not in LANDSCAPES:
        err.append(f"class: unknown landscape '{c['landscape']}' ({', '.join(LANDSCAPES)})")
    if c["avatar"] not in AVATARS:
        err.append(f"class: unknown avatar '{c['avatar']}' ({', '.join(sorted(AVATARS))})")
    if not isinstance(c["seed"], int):
        err.append("class: seed must be an integer")

    tracks = c["tracks"]
    if not tracks:
        return err + ["class: no tracks"]
    if tracks[0].get("type") != "warmup":
        err.append("class: the first track must be the warm-up (type 'warmup')")
    if tracks[-1].get("type") != "cooldown":
        err.append("class: the last track must be the cool down (type 'cooldown')")

    # flatten into segments, checking each one
    segs = []
    for ti, t in enumerate(tracks, 1):
        where = f"track {ti} ({t.get('name', '?')})"
        for k in ("name", "type", "work_method", "music", "segments"):
            need(t, k, where)
        if t.get("type") not in TRACK_TYPES:
            err.append(f"{where}: unknown type '{t.get('type')}' ({', '.join(sorted(TRACK_TYPES))})")
        if ti not in (1, len(tracks)) and t.get("type") in ("warmup", "cooldown"):
            err.append(f"{where}: warm-up and cool down only go first and last")
        music = t.get("music", {})
        chill = t.get("type") in ("warmup", "cooldown")
        if chill and music.get("mood") != "chill":
            err.append(f"{where}: warm-up and cool down music must have \"mood\": \"chill\"")
        if not chill and music.get("mood") == "chill":
            err.append(f"{where}: only the warm-up and cool down use chill music")
        if not (60 <= music.get("bpm", 0) <= 180):
            err.append(f"{where}: music bpm must be 60-180")
        if music.get("energy") not in (1, 2, 3, 4, 5):
            err.append(f"{where}: music energy must be 1-5")
        for si, s in enumerate(t.get("segments", []), 1):
            sw = f"{where}, segment {si}"
            if not all(need(s, k, sw) for k in ("duration_s", "position", "cadence_rpm", "zone", "grade_pct")):
                continue
            if not (isinstance(s["duration_s"], int) and s["duration_s"] > 0):
                err.append(f"{sw}: duration_s must be a positive whole number of seconds")
            if s["position"] not in POSITIONS:
                err.append(f"{sw}: position must be seated or standing")
                continue
            lo, hi = CADENCE[s["position"]]
            if not (lo <= s["cadence_rpm"] <= hi):
                err.append(f"{sw}: {s['cadence_rpm']} rpm {s['position']} is outside {lo}-{hi}")
            if s["zone"] not in range(1, level["max_zone"] + 1):
                err.append(f"{sw}: zone {s['zone']} not allowed for {c['level']} (1-{level['max_zone']})")
            if not (GRADE[0] <= s["grade_pct"] <= GRADE[1]):
                err.append(f"{sw}: grade_pct must be {GRADE[0]}-{GRADE[1]}")
            if s["position"] == "standing" and s["grade_pct"] < 3:
                err.append(f"{sw}: standing needs resistance (grade_pct >= 3)")
            segs.append((ti, s))

    # runs across segment and track boundaries
    def longest(pred):
        best = run = 0
        for _, s in segs:
            run = run + s.get("duration_s", 0) if pred(s) else 0
            best = max(best, run)
        return best

    top = longest(lambda s: s.get("zone") == level["max_zone"])
    if top > level["max_top_run"]:
        err.append(f"class: {top} s in a row at zone {level['max_zone']} (max {level['max_top_run']} s for {c['level']})")
    stand = longest(lambda s: s.get("position") == "standing")
    if stand > level["max_standing_run"]:
        err.append(f"class: {stand} s standing in a row (max {level['max_standing_run']} s for {c['level']})")

    total = sum(s.get("duration_s", 0) for _, s in segs)
    lo, hi = level["duration"]
    if not (lo <= total <= hi):
        err.append(f"class: {mmss(total)} long, {c['level']} classes are {lo // 60}-{hi // 60} min")
    if total % 60 == 0 and c["level"] in LEVEL_NAMES and c["landscape"] in LANDSCAPES and c["music_style"] in MUSIC_STYLES:
        want = f"{LEVEL_NAMES[c['level']]} · {LANDSCAPES[c['landscape']]} · {MUSIC_STYLES[c['music_style']]} · {total // 60} min"
        if c["title"] != want:
            err.append(f"class: title should be \"{want}\"")
    return err


def summary(c: dict) -> str:
    rows, t0 = [], 0
    for ti, t in enumerate(c["tracks"], 1):
        segs = t["segments"]
        d = sum(s["duration_s"] for s in segs)
        zones = sorted({s["zone"] for s in segs})
        stand = sum(s["duration_s"] for s in segs if s["position"] == "standing")
        cad = sorted({s["cadence_rpm"] for s in segs})
        style = MUSIC_STYLES.get(c["music_style"], c["music_style"])
        music = ("chill " + style.lower() if t["music"].get("mood") == "chill" else style) + f" {t['music']['bpm']} bpm e{t['music']['energy']}"
        rows.append(f"{ti:>2}  {mmss(t0):>5}-{mmss(t0 + d):<5}  {mmss(d):>5}  {t['name']:<13} {t['type']:<9}  "
                    f"Z{min(zones)}-{max(zones)}  {cad[0]}-{cad[-1]} rpm  standing {stand:>3} s  {music}")
        t0 += d
    zone_time = {z: 0 for z in range(1, 6)}
    for t in c["tracks"]:
        for s in t["segments"]:
            zone_time[s["zone"]] += s["duration_s"]
    split = "  ".join(f"Z{z} {mmss(v)}" for z, v in zone_time.items() if v)
    standing = sum(s["duration_s"] for t in c["tracks"] for s in t["segments"] if s["position"] == "standing")
    return (f"{c['title']}\n"
            f" #  time          length track         type       zones cadence     standing  music\n"
            + "\n".join(rows)
            + f"\ntotal {mmss(t0)}   time in zones: {split}   standing: {mmss(standing)}")


def profile_svg(c: dict) -> str:
    W, H, L, R, T, B = 1600, 460, 60, 20, 70, 60
    total = sum(s["duration_s"] for t in c["tracks"] for s in t["segments"])
    sx = (W - L - R) / total
    zh = (H - T - B) / 5

    def X(t):
        return L + t * sx

    e = html.escape
    out = [f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" font-family="Helvetica, Arial, sans-serif">',
           f'<rect width="{W}" height="{H}" fill="#16181d"/>',
           '<defs><pattern id="stand" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">'
           '<rect width="3" height="8" fill="#ffffff" fill-opacity="0.35"/></pattern></defs>',
           f'<text x="{L}" y="30" fill="#fff" font-size="22" font-weight="bold">{e(c["title"])}</text>',
           f'<text x="{W - R}" y="30" fill="#9aa3ad" font-size="14" text-anchor="end">hatched = standing · line = cadence (60-110 rpm)</text>']
    for z in range(1, 6):
        y = H - B - z * zh
        out.append(f'<line x1="{L}" x2="{W - R}" y1="{y:.1f}" y2="{y:.1f}" stroke="#2a2e36"/>')
        out.append(f'<text x="{L - 10}" y="{y + zh / 2 + 5:.1f}" fill="{ZONE_COLOURS[z]}" font-size="14" text-anchor="end">Z{z}</text>')
    t = 0
    cad_pts = []
    for tr in c["tracks"]:
        start = t
        for s in tr["segments"]:
            x0, w = X(t), s["duration_s"] * sx
            h = s["zone"] * zh
            out.append(f'<rect x="{x0:.1f}" y="{H - B - h:.1f}" width="{w:.1f}" height="{h:.1f}" fill="{ZONE_COLOURS[s["zone"]]}"/>')
            if s["position"] == "standing":
                out.append(f'<rect x="{x0:.1f}" y="{H - B - h:.1f}" width="{w:.1f}" height="{h:.1f}" fill="url(#stand)"/>')
            cy = H - B - (s["cadence_rpm"] - 60) / 50 * (H - T - B)
            cad_pts += [(x0, cy), (x0 + w, cy)]
            t += s["duration_s"]
        out.append(f'<line x1="{X(start):.1f}" x2="{X(start):.1f}" y1="{T - 20}" y2="{H - B}" stroke="#fff" stroke-opacity="0.5"/>')
        out.append(f'<text x="{X(start) + 5:.1f}" y="{T - 6}" fill="#fff" font-size="13">{e(tr["name"])}</text>')
    out.append('<polyline fill="none" stroke="#fff" stroke-width="2" points="'
               + " ".join(f"{x:.1f},{y:.1f}" for x, y in cad_pts) + '"/>')
    for m in range(0, total // 60 + 1, 5):
        out.append(f'<text x="{X(m * 60):.1f}" y="{H - B + 22}" fill="#9aa3ad" font-size="13" text-anchor="middle">{m}\'</text>')
    out.append("</svg>")
    return "\n".join(out)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("klass", help="class JSON")
    ap.add_argument("--out", help="output folder (default: out/<class id>)")
    a = ap.parse_args()
    c = json.loads(pathlib.Path(a.klass).read_text())
    err = validate(c)
    if err:
        print("\n".join("ERROR " + e for e in err), file=sys.stderr)
        return 1
    print(summary(c))
    out = pathlib.Path(a.out) if a.out else ROOT / "out" / c["id"]
    out.mkdir(parents=True, exist_ok=True)
    svg = out / "profile.svg"
    svg.write_text(profile_svg(c))
    print("OK ->", svg)
    if shutil.which("rsvg-convert"):
        subprocess.run(["rsvg-convert", str(svg), "-o", str(svg.with_suffix(".png"))], check=True)
        print("OK ->", svg.with_suffix(".png"))
    return 0


if __name__ == "__main__":
    sys.exit(main())
