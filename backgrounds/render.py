#!/usr/bin/env python3
"""Render a track's background clip with Godot (Movie Maker) and encode it to MP4.

Examples:
  python3 render.py --preset norway --duration 20 --speed 28 --seed 3 --out out/norway.mp4
  python3 render.py --preset monument_valley --duration 60 --speed 0:22,30:30,60:24 --grade 0:2,20:6,56:6,60:0 --out out/climb.mp4
  python3 render.py --config out/norway.json --out out/norway_v2.mp4
  python3 render.py --preset monument_valley --seed 7 --map --out out/mv7   # route map for iterating (PNG + JSON)
"""
import argparse
import json
import math
import os
import pathlib
import re
import shutil
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parent
GODOT = os.environ.get("GODOT_BIN", "/Applications/Godot.app/Contents/MacOS/Godot")
# ffmpeg blurdetect: sharp frames of our landscapes score 3-5; glitched frames (Godot drawing a
# tiny, upscaled window) score 17+ or have no edges at all (nan)
BLUR_MAX = 8.0


def check_video(out: pathlib.Path, frames: int) -> str:
    """Return an error message if the video froze or has blurred (glitched) frames, else ''."""
    log = subprocess.run(["ffmpeg", "-i", str(out), "-vf", "mpdecimate", "-f", "null", "-"],
                         capture_output=True, text=True).stderr
    uniq = int(re.findall(r"frame=\s*(\d+)", log)[-1])
    if uniq < frames * 0.9:
        return f"only {uniq}/{frames} distinct frames: the video froze"
    log = subprocess.run(["ffmpeg", "-i", str(out), "-vf",
                          "blurdetect=block_width=32:block_height=32,metadata=print:file=-",
                          "-f", "null", "-"], capture_output=True, text=True).stdout
    blur = [float(v) for v in re.findall(r"lavfi\.blur=(\S+)", log)]
    bad = [i for i, v in enumerate(blur) if math.isnan(v) or v > BLUR_MAX]
    if len(blur) < frames * 0.9:
        return f"blur check read only {len(blur)}/{frames} frames"
    if bad:
        return f"{len(bad)}/{frames} blurred frames (first: {bad[0]}): the Godot window was not drawn properly"
    return ""


def keep_awake() -> None:
    """Keep the Mac and its display awake until this process ends: with the display asleep, macOS stops drawing the window.

    Not only while Godot draws: encoding and checking a track take 5 to 14 minutes, enough for the Mac to fall asleep before the next one.
    """
    if shutil.which("caffeinate"):
        subprocess.Popen(["caffeinate", "-di", "-w", str(os.getpid())])


def parse_keys(s: str):
    """A fixed value, or keyframes "t:value,t:value"."""
    if ":" not in s:
        return float(s)
    return [[float(t), float(v)] for t, v in (p.split(":") for p in s.split(","))]


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--config", help="JSON with the full config (ignores the other scene flags)")
    ap.add_argument("--preset", default="norway")
    ap.add_argument("--duration", type=float, default=20.0, help="seconds")
    ap.add_argument("--speed", default="28", help="fixed km/h or keyframes t:kmh,t:kmh")
    ap.add_argument("--grade", default="0", help="fixed grade in %% or keyframes t:pct,t:pct")
    ap.add_argument("--from", dest="clip_from", type=float, default=0.0,
                    help="second of the track where the clip starts, to render only a piece of it")
    ap.add_argument("--cadence", type=float, default=85.0, help="rpm (camera sway)")
    ap.add_argument("--seed", type=int, default=1)
    ap.add_argument("--start", type=float, default=0.0, help="route meter where the track starts")
    ap.add_argument("--fps", type=int, default=30)
    ap.add_argument("--size", default="1920x1080")
    ap.add_argument("--out", required=True)
    ap.add_argument("--retries", type=int, default=2,
                    help="re-render this many times if the video froze or has blurred frames")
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
            "speed_kmh": parse_keys(a.speed), "grade_pct": parse_keys(a.grade), "cadence_rpm": a.cadence, "start_m": a.start,
        }
        if a.clip_from:
            cfg["clip_from_s"] = a.clip_from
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
           f"--config={cfg_path}", f"--size={a.size}"]
    keep_awake()
    for attempt in range(a.retries + 1):
        print(" ".join(cmd), flush=True)
        subprocess.run(cmd, check=True)
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(avi), "-frames:v", str(frames),
                        "-c:v", "libx264", "-preset", "slow", "-crf", "18", "-pix_fmt", "yuv420p",
                        "-an", str(out)], check=True)
        avi.unlink()
        err = check_video(out, frames)
        if not err:
            print(f"OK -> {out} ({frames} frames, not frozen, sharp)")
            return 0
        left = a.retries - attempt
        print(f"ERROR: {err}" + (f"; retrying ({left} left)" if left else ""), file=sys.stderr, flush=True)
    bad = out.with_name(f"{out.stem}_failed.mp4")
    out.replace(bad)        # so that a video with the name of its track is always a good one
    print(f"the bad video is in {bad}", file=sys.stderr)
    return 1


if __name__ == "__main__":
    sys.exit(main())
