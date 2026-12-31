#!/usr/bin/env python3
"""Render the background of a track of a workout: its config comes from the segments of the track.

Examples:
  python3 backgrounds/track.py beginner_norway_fjords_electronic_zoe                                    # every track, one after another: a night
  python3 backgrounds/track.py beginner_norway_fjords_electronic_zoe "Track 2"                          # the whole track
  python3 backgrounds/track.py beginner_norway_fjords_electronic_zoe "Track 2" --from 239 --duration 12 # a piece, to look at it
  python3 backgrounds/track.py beginner_norway_fjords_electronic_zoe "Track 2" --config-only            # only write the JSON

Writes out/<workout>/<nn>_<track>.mp4 and its .json next to it (a piece adds its seconds to the name). render.py does the rendering.
"""
import argparse
import functools
import json
import pathlib
import re
import subprocess
import sys

import looks

ROOT = pathlib.Path(__file__).resolve().parent
WORKOUTS = ROOT.parent / "workout" / "workouts"
HILLY = ("climb", "recovery")   # tracks whose grade has to be seen: drawn steeper, with a level camera

KMH_PER_RPM = 0.31     # speed on the flat: 90 rpm is 28 km/h
KMH_PER_GRADE = 1.0    # km/h lost for each % of the workout's grade
CLIMB_DRAWN = 5        # climbs and recoveries are drawn this many times steeper: a real 4% cannot be seen
CLIMB_MAX = 25         # %, the steepest that is drawn
HILLS = 3              # m: the presets' own hills (18-22 m) would send climbs downhill and flats uphill
RAMP = 3               # s that a change of grade or speed takes, centred on the change of segment
SUMMIT = 6             # s before the end of a climb where the path goes flat: the instructor says "the top" there
OVER_THE_TOP = 4       # s that a recovery stays flat before it goes down


def speed_kmh(segment: dict) -> float:
    return round(segment["cadence_rpm"] * KMH_PER_RPM - segment["grade_pct"] * KMH_PER_GRADE, 1)


def meters(track: dict) -> float:
    """What the rider covers in a track: its background moves exactly this much along the path. The ramps between speeds add nothing."""
    return sum(speed_kmh(s) / 3.6 * s["duration_s"] for s in track["segments"])


def drawn_grade(track: dict, segment: dict) -> float:
    grade = segment["grade_pct"]
    return min(grade * CLIMB_DRAWN, CLIMB_MAX) if track["type"] in HILLY else grade


def keyframes(steps: list) -> list:
    """[(end_s, value), ...] to [[t, value], ...]: every value is held, with a ramp of RAMP s between two."""
    keys, start = [], 0
    for i, (end, value) in enumerate(steps):
        keys.append([start + RAMP / 2 if i else 0, value])
        keys.append([end - RAMP / 2 if i < len(steps) - 1 else end, value])
        start = end
    return keys


def seed(workout: dict) -> int:
    """The seed of a workout is the one of its look."""
    for x in looks.load(workout["landscape"])["looks"]:
        if x["id"] == workout["look"]:
            return x["seed"]
    raise looks.LookError(f"{workout['landscape']} has no look '{workout['look']}'")


def config(workout: dict, index: int) -> dict:
    track = workout["tracks"][index]
    speeds, grades, t = [], [], 0
    for s in track["segments"]:
        t += s["duration_s"]
        speeds.append((t, speed_kmh(s)))
        grades.append((t, drawn_grade(track, s)))
    if track["type"] == "recovery":
        grades.insert(0, (OVER_THE_TOP, 0))
    if track["type"] == "climb":
        grades[-1] = (t - SUMMIT, grades[-1][1])
        grades.append((t, 0))
    # Each track starts about where the one before ended, so no two show the same piece of the route.
    start = sum(meters(before) for before in workout["tracks"][:index])
    return {
        "preset": workout["landscape"], "seed": seed(workout), "duration_s": t,
        "speed_kmh": keyframes(speeds), "grade_pct": keyframes(grades),
        "cadence_rpm": round(sum(s["cadence_rpm"] * s["duration_s"] for s in track["segments"]) / t, 1),
        "start_m": round(start), "fps": 30,
        "overrides": {"hills": HILLS, "cam_level": 1.0 if track["type"] in HILLY else 0.0},
    }


def clip(workout: dict, index: int) -> pathlib.Path:
    """The video of a whole track."""
    return ROOT / "out" / workout["id"] / f"{index + 1:02d}_{re.sub(r'[^a-z0-9]+', '_', workout['tracks'][index]['name'].lower())}.mp4"


@functools.lru_cache(maxsize=None)
def _seconds(path: pathlib.Path, _mtime: int, _size: int) -> float | None:
    try:
        return float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)],
                                    capture_output=True, text=True).stdout)
    except (OSError, ValueError):
        return None


def seconds(path: pathlib.Path) -> float | None:
    """Length of a video; None without one, or while it is being encoded. Read again only when the file changes."""
    try:
        st = path.stat()
    except OSError:
        return None
    return _seconds(path, st.st_mtime_ns, st.st_size)


def rendered(workout: dict, index: int) -> bool:
    """Whether the whole track has its video, made from the workout as it is now, and is not being rendered again."""
    out = clip(workout, index)
    try:
        saved = json.loads(out.with_suffix(".json").read_text())
    except (OSError, ValueError):
        return False
    cfg, length = json.loads(json.dumps(config(workout, index))), seconds(out)
    return saved == cfg and length is not None and abs(length - cfg["duration_s"]) < 0.1 and not out.with_suffix(".avi").exists()


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("workout", help="id of the workout, or its JSON")
    ap.add_argument("track", nargs="?", help="name of the track (\"Track 2\"); without it, every track")
    ap.add_argument("--from", dest="clip_from", type=float, default=0, help="second of the track where the clip starts")
    ap.add_argument("--duration", type=float, help="seconds of the clip (default: to the end of the track)")
    ap.add_argument("--config-only", action="store_true", help="write the JSON and render nothing")
    ap.add_argument("--retries", type=int, default=1, help="times render.py repeats a frozen or blurred render")
    a = ap.parse_args()
    workout = json.loads((WORKOUTS / f"{pathlib.Path(a.workout).stem}.json").read_text())
    names = [t["name"] for t in workout["tracks"]]
    if not names:
        ap.error("this workout is a skeleton, it has no tracks yet")
    presets = re.findall(r'^\t"(\w+)": \{', (ROOT / "godot" / "main.gd").read_text(), re.M)
    if workout["landscape"] not in presets:
        ap.error(f"the landscape '{workout['landscape']}' is not built yet ({', '.join(presets)})")
    try:
        seed(workout)
    except looks.LookError as e:
        ap.error(str(e))
    if a.track is None:
        if a.clip_from or a.duration is not None:
            ap.error("--from and --duration need a track")
        failed = [n for i, n in enumerate(names) if render(workout, i, a)]   # one that fails does not stop the others
        if failed:
            print("FAILED:", ", ".join(failed), file=sys.stderr)
        return 1 if failed else 0
    if a.track not in names:
        ap.error(f"no track '{a.track}' ({', '.join(names)})")
    index = names.index(a.track)
    total = sum(s["duration_s"] for s in workout["tracks"][index]["segments"])
    if a.clip_from < 0 or (a.duration is not None and a.duration <= 0) or a.clip_from + (a.duration or 0.1) > total:
        ap.error(f"the clip has to be inside the track, 0-{total} s")
    return render(workout, index, a)


def render(workout: dict, index: int, a: argparse.Namespace) -> int:
    cfg = config(workout, index)
    total = cfg["duration_s"]
    length = a.duration if a.duration is not None else total - a.clip_from
    out = clip(workout, index)
    if length < total:
        cfg.update(duration_s=length, clip_from_s=a.clip_from)
        out = out.with_name(f"{out.stem}_{a.clip_from:g}-{a.clip_from + length:g}s.mp4")
    out.parent.mkdir(parents=True, exist_ok=True)
    path = out.with_suffix(".json")
    path.write_text(json.dumps(cfg, indent=2))
    if a.config_only:
        print("OK ->", path)
        return 0
    return subprocess.run([sys.executable, str(ROOT / "render.py"), "--config", str(path), "--out", str(out),
                           "--retries", str(a.retries)]).returncode


if __name__ == "__main__":
    sys.exit(main())
