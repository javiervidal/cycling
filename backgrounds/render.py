#!/usr/bin/env python3
"""Render a track's background clip with Godot (Movie Maker) and encode it to MP4.

Examples:
  python3 render.py --preset norway --duration 20 --speed 28 --seed 3 --out out/norway.mp4
  python3 render.py --preset colorado --duration 60 --speed 0:22,30:30,60:24 --grade 4 --out out/climb.mp4
  python3 render.py --config out/norway.json --out out/norway_v2.mp4
  python3 render.py --preset colorado --seed 7 --map --out out/col7   # route map for iterating (PNG + JSON)
"""
import argparse
import json
import os
import pathlib
import re
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parent
GODOT = os.environ.get("GODOT_BIN", "/Applications/Godot.app/Contents/MacOS/Godot")


def parse_speed(s: str):
    if ":" not in s:
        return float(s)
    return [[float(t), float(v)] for t, v in (p.split(":") for p in s.split(","))]


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--config", help="JSON with the full config (ignores the other scene flags)")
    ap.add_argument("--preset", default="norway")
    ap.add_argument("--duration", type=float, default=20.0, help="seconds")
    ap.add_argument("--speed", default="28", help="fixed km/h or keyframes t:kmh,t:kmh")
    ap.add_argument("--grade", type=float, default=0.0, help="grade in %%")
    ap.add_argument("--cadence", type=float, default=85.0, help="rpm (camera sway)")
    ap.add_argument("--seed", type=int, default=1)
    ap.add_argument("--start", type=float, default=0.0, help="route meter where the track starts")
    ap.add_argument("--fps", type=int, default=30)
    ap.add_argument("--size", default="1920x1080")
    ap.add_argument("--out", required=True)
    ap.add_argument("--map", action="store_true",
                    help="instead of a video: <out>_satellite.png, _aerial_kmNN(_ids).png per 3 km segment, _view.png and _formations.json")
    a = ap.parse_args()

    out = pathlib.Path(a.out).resolve()
    out.parent.mkdir(parents=True, exist_ok=True)
    if a.config:
        cfg = json.loads(pathlib.Path(a.config).read_text())
    else:
        cfg = {
            "preset": a.preset, "seed": a.seed, "duration_s": a.duration,
            "speed_kmh": parse_speed(a.speed), "grade_pct": a.grade, "cadence_rpm": a.cadence, "start_m": a.start,
        }
    cfg.setdefault("fps", a.fps)
    if a.map:
        out = out.with_suffix("")
        cfg_path = out.parent / (out.name + "_config.json")
        cfg_path.write_text(json.dumps(cfg, indent=2))
        cmd = [GODOT, "--path", str(ROOT / "godot"), "--always-on-top", "--resolution", a.size, "--",
               f"--config={cfg_path}", f"--map_out={out}"]
        print(" ".join(cmd), flush=True)
        subprocess.run(cmd, check=True, timeout=1800)
        for f in sorted(out.parent.glob(out.name + "_*")):
            print("OK ->", f)
        return 0
    cfg_path = out.with_suffix(".json")
    cfg_path.write_text(json.dumps(cfg, indent=2))  # saved next to the video: reproducible

    avi = out.with_suffix(".avi")
    frames = int(round(float(cfg["duration_s"]) * int(cfg["fps"])))
    # --quit-after: safety cap in case the script fails and never quits Godot.
    # --always-on-top: if another window covers Godot, macOS stops drawing it and the video freezes
    cmd = [GODOT, "--path", str(ROOT / "godot"), "--always-on-top", "--write-movie", str(avi),
           "--fixed-fps", str(cfg["fps"]), "--resolution", a.size,
           "--quit-after", str(int(frames * 1.2) + 120), "--",
           f"--config={cfg_path}"]
    print(" ".join(cmd), flush=True)
    subprocess.run(cmd, check=True)

    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(avi), "-frames:v", str(frames),
                    "-c:v", "libx264", "-preset", "slow", "-crf", "18", "-pix_fmt", "yuv420p",
                    "-an", str(out)], check=True)
    avi.unlink()
    # check: the video must not freeze (repeated frames)
    log = subprocess.run(["ffmpeg", "-i", str(out), "-vf", "mpdecimate", "-f", "null", "-"],
                         capture_output=True, text=True).stderr
    uniq = int(re.findall(r"frame=\s*(\d+)", log)[-1])
    if uniq < frames * 0.9:
        print(f"ERROR: only {uniq}/{frames} distinct frames: the video froze", file=sys.stderr)
        return 1
    print(f"OK -> {out} ({uniq}/{frames} distinct frames)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
