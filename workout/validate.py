#!/usr/bin/env python3
"""Validate a workout script, print a per-track summary and draw its profile.

Examples:
  python3 validate.py workouts/beginner_norway_fjords_electronic_zoe.json
  python3 validate.py workouts/beginner_norway_fjords_electronic_zoe.json --out out/beginner_norway_fjords_electronic_zoe

Writes <out>/profile.svg (zones over time, standing stretches, cadence, track boundaries), and profile.png when
rsvg-convert is installed. Exits 1 if the workout breaks a rule; every problem is listed.
"""
import argparse
import html
import json
import pathlib
import re
import shutil
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parent
SONGS = ROOT.parent / "music" / "songs"
BACKGROUNDS = ROOT.parent / "backgrounds" / "landscapes"

# Workout format: README.md (repo root), section "Workouts".
LEVELS = {
    #               duration range (s)  top zone  longest run at the top zone (s)  longest standing run (s)  fastest seated (rpm)
    "beginner":     {"duration": (1500, 1800), "max_zone": 4, "max_top_run": 60, "max_standing_run": 60, "max_cadence": 95},
    "intermediate": {"duration": (1800, 2400), "max_zone": 5, "max_top_run": 30, "max_standing_run": 120, "max_cadence": 105},
    "advanced":     {"duration": (2400, 3000), "max_zone": 5, "max_top_run": 60, "max_standing_run": 180, "max_cadence": 110},
}
LEVEL_NAMES = {"beginner": "Beginner", "intermediate": "Intermediate", "advanced": "Advanced"}
MUSIC_STYLES = {"electronic": "Electronic", "rock_metal": "Rock & Metal", "latin": "Latin", "funk_disco": "Funk & Disco"}
# The 12 landscapes, by their backgrounds preset. Not all of them are built yet: backgrounds/README.md, "The 12 landscapes".
LANDSCAPES = {"norway": "Norwegian Fjords", "monument_valley": "Monument Valley", "scottish_highlands": "Scottish Highlands",
              "lapland": "Snowy Lapland", "iceland": "Volcanic Iceland", "autumn_forest": "Autumn Forest", "tuscany": "Tuscany",
              "sahara": "Sahara Dunes", "corsica": "Corsica Coast", "african_savanna": "African Savanna",
              "tropical_coast": "Tropical Coast", "japan": "Japan in Blossom"}
AVATARS = {p.stem: json.loads(p.read_text())["name"] for p in sorted((ROOT.parent / "avatar" / "characters").glob("*.json"))}
TRACK_TYPES = {"warmup", "flat", "climb", "intervals", "sprint", "recovery", "cooldown"}
POSITIONS = {"seated", "standing"}
CADENCE = {"seated": (70, 110), "standing": (60, 90)}   # rpm
CLIMB_SEATED_MIN = 60                                    # rpm, lower than in the other tracks: climbs are heavy and slow
CLIMB_BPM = (120, 150)                                   # climbs are ridden on the beat, so this is 60-75 rpm
GRADE = (0, 10)                                          # %, also the resistance
WARMUP_MAX_ZONE = 3
GRADE_RECOVERY = (-5, -1)                                # %, recoveries go downhill, without resistance
# The only definition of the zone colours: the profile, the studio and (later) the HUD read it. Tailwind steps from
# easy to hard: lime-400, yellow-300, orange-400, red-700, purple-900. Dark text on 1-3, white on 4-5.
ZONE_COLOURS = {1: "#a3e635", 2: "#fde047", 3: "#fb923c", 4: "#b91c1c", 5: "#581c87"}

# What the instructor says and the studio shows. The zone is how hard it is for the rider; the resistance, how the pedals feel, in words
# because every bike has its own numbers. One does not give the other: the cadence counts too.
ZONES = {1: {"en": "zone one", "es": "zona uno"}, 2: {"en": "zone two", "es": "zona dos"}, 3: {"en": "zone three", "es": "zona tres"},
         4: {"en": "zone four", "es": "zona cuatro"}, 5: {"en": "zone five", "es": "zona cinco"}}
RESISTANCE = [      # (up to this grade_pct, name; two names are said in turns)
    (0, {"en": "very light resistance", "es": ["casi sin resistencia", "resistencia mínima"]}),
    (1, {"en": "light resistance", "es": "resistencia ligera"}),
    (3, {"en": "moderate resistance", "es": "resistencia media"}),
    (5, {"en": "heavy resistance", "es": "resistencia alta"}),
    (10, {"en": "very heavy resistance", "es": "resistencia muy alta"}),
]


def resistance(grade_pct: float) -> dict:
    return next(name for top, name in RESISTANCE if grade_pct <= top)


def mmss(s: float) -> str:
    return f"{int(s) // 60}:{int(s) % 60:02d}"


def beat_cadence(bpm: float) -> int:
    """Cadence that puts a pedal stroke, right or left, on every beat: one turn of the pedals every two beats."""
    return int(bpm / 2 + 0.5)


def track_names(tracks: list) -> list:
    """Generic names, so they say nothing about the landscape or the song: Warm-up, Track 1, Track 2, Recovery…"""
    names, count, rests = [], 0, 0
    for t in tracks:
        if t.get("type") in ("warmup", "cooldown"):
            names.append({"warmup": "Warm-up", "cooldown": "Cool Down"}[t["type"]])
        elif t.get("type") == "recovery":
            rests += 1
            names.append("Recovery" if rests == 1 else f"Recovery {rests}")
        else:
            count += 1
            names.append(f"Track {count}")
    return names


def title(c: dict) -> str:
    """Without the length: it depends on the songs, and the level already gives an idea."""
    return " · ".join([LEVEL_NAMES[c["level"]], LANDSCAPES[c["landscape"]], MUSIC_STYLES[c["music_style"]], AVATARS[c["avatar"]]])


def workout_id(c: dict) -> str:
    """The name of its file: the title in one word, except that Norwegian Fjords is norway_fjords (the owner's choice)."""
    place = "norway_fjords" if c["landscape"] == "norway" else re.sub(r"[^a-z0-9]+", "_", LANDSCAPES[c["landscape"]].lower())
    return f"{c['level']}_{place}_{c['music_style']}_{c['avatar']}"


def look_names(landscape: str) -> dict:
    """The looks of a landscape, by their id. The seed of its map is in each one."""
    path = BACKGROUNDS / f"{landscape}.json"
    return {x["id"]: x["name"] for x in json.loads(path.read_text())["looks"]} if path.exists() else {}


def validate(c: dict) -> list:
    err = []

    def need(obj, key, where):
        if key not in obj:
            err.append(f"{where}: missing '{key}'")
            return False
        return True

    for k in ("id", "title", "level", "landscape", "music_style", "avatar", "languages", "look", "tracks"):
        need(c, k, "workout")
    if err:
        return err
    level = LEVELS.get(c["level"])
    if level is None:
        return [f"workout: unknown level '{c['level']}' ({', '.join(LEVELS)})"]
    if c["music_style"] not in MUSIC_STYLES:
        err.append(f"workout: unknown music_style '{c['music_style']}' ({', '.join(MUSIC_STYLES)})")
    if c["landscape"] not in LANDSCAPES:
        err.append(f"workout: unknown landscape '{c['landscape']}' ({', '.join(LANDSCAPES)})")
    elif c["look"] not in (names := look_names(c["landscape"])):
        err.append(f"workout: {LANDSCAPES[c['landscape']]} has no look '{c['look']}' ({', '.join(names)})")
    if c["avatar"] not in AVATARS:
        err.append(f"workout: unknown avatar '{c['avatar']}' ({', '.join(sorted(AVATARS))})")
    if "seed" in c:
        err.append("workout: the seed belongs to the look (backgrounds/landscapes/), not to the workout")
    if not isinstance(why := c.get("backgrounds_open", "-"), str) or not why.strip():
        err.append("workout: backgrounds_open must be a text that says what is still to do")
    if c["landscape"] in LANDSCAPES and c["music_style"] in MUSIC_STYLES and c["avatar"] in AVATARS:
        want = title(c)
        if c["title"] != want:
            err.append(f"workout: title should be \"{want}\"")
        if c["id"] != workout_id(c):
            err.append(f"workout: id, and the name of its file, should be {workout_id(c)}")

    tracks = c["tracks"]
    if not tracks:      # a skeleton: planned, its tracks are not written yet
        return err
    if tracks[0].get("type") != "warmup":
        err.append("workout: the first track must be the warm-up (type 'warmup')")
    if tracks[-1].get("type") != "cooldown":
        err.append("workout: the last track must be the cool down (type 'cooldown')")

    # flatten into segments, checking each one
    segs, used_books = [], {}
    for ti, (t, name) in enumerate(zip(tracks, track_names(tracks)), 1):
        where = t.get("name", name)
        if t.get("name", name) != name:
            err.append(f"{where}: the name should be \"{name}\" (track names are generic)")
        for k in ("name", "type", "work_method", "music", "segments"):
            need(t, k, where)
        if t.get("type") not in TRACK_TYPES:
            err.append(f"{where}: unknown type '{t.get('type')}' ({', '.join(sorted(TRACK_TYPES))})")
        if ti not in (1, len(tracks)) and t.get("type") in ("warmup", "cooldown"):
            err.append(f"{where}: warm-up and cool down only go first and last")
        reason = t.get("approved_by_hand", "-")
        if not (isinstance(reason, str) and reason.strip()):
            err.append(f"{where}: approved_by_hand must be a text that says what was adjusted")
        music = t.get("music", {})
        chill = t.get("type") in ("warmup", "cooldown")
        if chill and music.get("mood") != "chill":
            err.append(f"{where}: warm-up and cool down music must have \"mood\": \"chill\"")
        if not chill and music.get("mood") == "chill":
            err.append(f"{where}: only the warm-up and cool down use chill music")
        if not (60 <= music.get("bpm", 0) <= 180):
            err.append(f"{where}: music bpm must be 60-180")
        if music.get("on_beat") not in (None, True, False):
            err.append(f"{where}: music on_beat must be true or false")
        if t.get("type") == "climb":
            if music.get("on_beat") is not True:
                err.append(f"{where}: climbs are ridden on the beat, music needs \"on_beat\": true")
            if not (CLIMB_BPM[0] <= music.get("bpm", 0) <= CLIMB_BPM[1]):
                err.append(f"{where}: climb music must be {CLIMB_BPM[0]}-{CLIMB_BPM[1]} bpm, to be ridden on the beat")
        if music.get("energy") not in (1, 2, 3, 4, 5):
            err.append(f"{where}: music energy must be 1-5")
        if "song" in music:
            song_file = SONGS / str(music["song"]) / "song.json"
            if not song_file.exists():
                err.append(f"{where}: song '{music['song']}' does not exist (music/songs/{music['song']}/song.json)")
            else:
                song = json.loads(song_file.read_text())
                if song.get("category") != c["music_style"]:
                    err.append(f"{where}: song '{music['song']}' is {song.get('category')}, the workout is {c['music_style']}")
                book = (song.get("reference") or {}).get("book")
                if book and used_books.setdefault(book, where) != where:
                    err.append(f"{where}: its song is about the book '{book}', like the one of {used_books[book]} "
                               "(every song of a workout is about a different book)")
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
            if s["position"] == "seated":
                hi = min(hi, level["max_cadence"])
            if t.get("type") == "climb":
                lo = min(lo, CLIMB_SEATED_MIN)
            if not (lo <= s["cadence_rpm"] <= hi):
                err.append(f"{sw}: {s['cadence_rpm']} rpm {s['position']} is outside {lo}-{hi} for {c['level']}")
            if music.get("on_beat") is True and s["cadence_rpm"] != beat_cadence(music.get("bpm", 0)):
                err.append(f"{sw}: {s['cadence_rpm']} rpm is off the beat, {music.get('bpm')} bpm needs "
                           f"{beat_cadence(music.get('bpm', 0))} rpm")
            if s["zone"] not in range(1, level["max_zone"] + 1):
                err.append(f"{sw}: zone {s['zone']} not allowed for {c['level']} (1-{level['max_zone']})")
            lo, hi = GRADE_RECOVERY if t.get("type") == "recovery" else GRADE
            if not (lo <= s["grade_pct"] <= hi):
                err.append(f"{sw}: grade_pct must be from {lo} to {hi}" + (", a recovery goes downhill" if hi < 0 else ""))
            if s["position"] == "standing" and s["grade_pct"] < 3:
                err.append(f"{sw}: standing needs resistance (grade_pct >= 3)")
            if si > 1 and all(s[k] == t["segments"][si - 2].get(k) for k in ("zone", "position")):
                err.append(f"{sw}: same zone and position as the segment before, make them one")
            segs.append((ti, s))

    if tracks[0].get("type") == "warmup":
        err += progressive(tracks[0])

    # runs across segment and track boundaries
    def longest(pred):
        best = run = 0
        for _, s in segs:
            run = run + s.get("duration_s", 0) if pred(s) else 0
            best = max(best, run)
        return best

    top = longest(lambda s: s.get("zone") == level["max_zone"])
    if top > level["max_top_run"]:
        err.append(f"workout: {top} s in a row at zone {level['max_zone']} (max {level['max_top_run']} s for {c['level']})")
    stand = longest(lambda s: s.get("position") == "standing")
    if stand > level["max_standing_run"]:
        err.append(f"workout: {stand} s standing in a row (max {level['max_standing_run']} s for {c['level']})")

    total = sum(s.get("duration_s", 0) for _, s in segs)
    lo, hi = level["duration"]
    if not (lo <= total <= hi):
        err.append(f"workout: {mmss(total)} long, {c['level']} workouts are {lo // 60}-{hi // 60} min")
    return err


def progressive(track: dict) -> list[str]:
    """A warm-up builds up: no rest is easier than the one before it, and the last segment is the hardest."""
    where, segs = track.get("name", "Warm-up"), track.get("segments", [])
    if not segs or not all(isinstance(s.get(k), (int, float)) for s in segs for k in ("zone", "grade_pct")):
        return []
    err, effort = [], [(s["zone"], s["grade_pct"]) for s in segs]
    if max(effort)[0] > WARMUP_MAX_ZONE:
        err.append(f"{where}: a warm-up does not go over zone {WARMUP_MAX_ZONE}")
    if effort[-1] < max(effort):
        err.append(f"{where}: the last segment must be the hardest of the warm-up")
    # the start counts as a rest, and so does every segment easier than its neighbours
    rests = [0] + [i for i in range(1, len(effort) - 1) if effort[i] < effort[i - 1] and effort[i] < effort[i + 1]]
    for a, b in zip(rests, rests[1:]):
        if effort[b] < effort[a]:
            err.append(f"{where}, segment {b + 1}: easier than the rest before it, a warm-up builds up")
    return err


def summary(c: dict) -> str:
    rows, t0 = [], 0
    for t in c["tracks"]:
        segs = t["segments"]
        d = sum(s["duration_s"] for s in segs)
        zones = sorted({s["zone"] for s in segs})
        stand = sum(s["duration_s"] for s in segs if s["position"] == "standing")
        cad = sorted({s["cadence_rpm"] for s in segs})
        style = MUSIC_STYLES.get(c["music_style"], c["music_style"])
        music = ("chill " + style.lower() if t["music"].get("mood") == "chill" else style) + f" {t['music']['bpm']} bpm e{t['music']['energy']}"
        music += ", on the beat" if t["music"].get("on_beat") else ""
        rows.append(f"{mmss(t0):>5}-{mmss(t0 + d):<5}  {mmss(d):>5}  {t['name']:<13} {t['type']:<9}  "
                    f"Z{min(zones)}-{max(zones)}  {cad[0]}-{cad[-1]} rpm  standing {stand:>3} s  {music}")
        t0 += d
    zone_time = {z: 0 for z in range(1, 6)}
    for t in c["tracks"]:
        for s in t["segments"]:
            zone_time[s["zone"]] += s["duration_s"]
    split = "  ".join(f"Z{z} {mmss(v)}" for z, v in zone_time.items() if v)
    standing = sum(s["duration_s"] for t in c["tracks"] for s in t["segments"] if s["position"] == "standing")
    return (f"{c['title']}\n"
            f"time          length track         type       zones cadence     standing  music\n"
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
           f'<rect width="{W}" height="{H}" fill="#ffffff"/>',
           '<defs><pattern id="stand" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">'
           '<rect width="3" height="8" fill="#171c20" fill-opacity="0.35"/></pattern></defs>',
           f'<text x="{L}" y="30" fill="#171c20" font-size="22" font-weight="bold">{e(c["title"])}</text>',
           f'<text x="{W - R}" y="30" fill="#4c5760" font-size="14" text-anchor="end">hatched = standing · line = cadence (60-110 rpm)</text>']
    for z in range(1, 6):
        y = H - B - z * zh
        out.append(f'<line x1="{L}" x2="{W - R}" y1="{y:.1f}" y2="{y:.1f}" stroke="#d3d9de"/>')
        out.append(f'<text x="{L - 10}" y="{y + zh / 2 + 5:.1f}" fill="#4c5760" font-size="14" text-anchor="end">Z{z}</text>')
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
        out.append(f'<line x1="{X(start):.1f}" x2="{X(start):.1f}" y1="{T - 20}" y2="{H - B}" stroke="#171c20" stroke-opacity="0.5"/>')
        out.append(f'<text x="{X(start) + 5:.1f}" y="{T - 6}" fill="#171c20" font-size="13">{e(tr["name"])}</text>')
    out.append('<polyline fill="none" stroke="#171c20" stroke-width="2" points="'
               + " ".join(f"{x:.1f},{y:.1f}" for x, y in cad_pts) + '"/>')
    for m in range(0, total // 60 + 1, 5):
        out.append(f'<text x="{X(m * 60):.1f}" y="{H - B + 22}" fill="#4c5760" font-size="13" text-anchor="middle">{m}\'</text>')
    out.append("</svg>")
    return "\n".join(out)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("workout", help="workout JSON")
    ap.add_argument("--out", help="output folder (default: out/<workout id>)")
    a = ap.parse_args()
    c = json.loads(pathlib.Path(a.workout).read_text())
    err = validate(c)
    if err:
        print("\n".join("ERROR " + e for e in err), file=sys.stderr)
        return 1
    if not c["tracks"]:
        print(f"{c['title']}\nOK, a skeleton: it has no tracks yet")
        return 0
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
