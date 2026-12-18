#!/usr/bin/env python3
"""Measure a real song: exact duration, tempo over time and its phases (where the energy changes).

Suno does not follow the prompt to the letter, so the workout is adapted to what the song really does. Writes
songs/<collection>/<song>/analysis.json, which is committed: the audio is not, and the workout tools need it.

Examples:
  python3 analyze.py gatsby/green_light   # one song
  python3 analyze.py                      # every song without an up-to-date analysis

How it works (standard library, ffmpeg does the filtering):
  1. split the audio into six frequency bands and measure the level of each every 10 ms;
  2. tempo: the pulse rate that best explains the onsets, over the whole song and in 16 s windows;
  3. phases: the split into stretches of steady band levels that fits best (change-point detection), each
     boundary then moved to the exact moment of the change;
  4. each phase gets an intensity (1-5, relative to this song) and a label from its level and its kick. Labels
     describe energy, not lyrics: the tool cannot tell a verse from a chorus.
"""
from __future__ import annotations

import argparse
import array
import cmath
import json
import math
import pathlib
import subprocess
import sys

import sync

VERSION = 1                 # bump when the results change, so old analyses are redone
ANALYSIS_FILE = "analysis.json"
SR = 22050
RATE = 100                  # envelope frames per second
BANDS = [("sub", None, 120), ("low", 120, 300), ("lowmid", 300, 800),
         ("mid", 800, 2500), ("high", 2500, 6000), ("air", 6000, None)]
WEIGHTS = {"sub": 1.5}      # the kick and bass are what a rider feels
STEP = 0.5                  # s, resolution of the phase search and of the curves
MIN_PHASE = 8.0             # s
PENALTY = 2500.0            # cost of one more phase: higher gives fewer phases
KICK_RANGE_DB = 8.0         # a phase has the kick when its sub band is this close to the song's loudest
TEMPO_RANGE = (75, 180)


def db(x: float) -> float:
    return 20 * math.log10(max(x, 1e-3))


def decode(path: pathlib.Path, lo: int | None, hi: int | None) -> array.array:
    filters = ([f"highpass=f={lo}"] * 2 if lo else []) + ([f"lowpass=f={hi}"] * 2 if hi else [])
    cmd = ["ffmpeg", "-v", "error", "-i", str(path), "-ac", "1", "-ar", str(SR)]
    if filters:
        cmd += ["-af", ",".join(filters)]
    r = subprocess.run(cmd + ["-f", "s16le", "-"], capture_output=True)
    if r.returncode != 0:
        sync.die(f"ffmpeg failed on {path}:\n{r.stderr.decode(errors='replace')}")
    return array.array("h", r.stdout)


def envelope(samples: array.array) -> list[float]:
    hop = SR / RATE
    out = []
    for i in range(int(len(samples) / hop)):
        chunk = samples[int(i * hop):int((i + 1) * hop)]
        out.append(math.sqrt(sum(x * x for x in chunk) / len(chunk)) / 32768)
    return out


def rms(env: list[float], a: int, b: int) -> float:
    return math.sqrt(sum(x * x for x in env[a:b]) / max(1, b - a))


# ---------------------------------------------------------------------------------------------------------------
# Tempo

def onsets(envs: dict[str, list[float]]) -> list[float]:
    n = min(len(e) for e in envs.values())
    total = [0.0] * n
    for e in envs.values():
        logs = [math.log(1e-3 + x) for x in e[:n]]
        for i in range(2, n):
            total[i] += max(0.0, logs[i] - logs[i - 2])
    half, acc = RATE // 2, [0.0]
    for x in total:
        acc.append(acc[-1] + x)
    out = []
    for i in range(n):
        a, b = max(0, i - half), min(n, i + half)
        out.append(max(0.0, total[i] - (acc[b] - acc[a]) / (b - a)))
    return out


def pulse(on: list[float], bpm: float, a: int, b: int) -> float:
    """How well a steady pulse at `bpm` (with its 2nd and 4th harmonics) explains the onsets in [a, b)."""
    win = [on[i] * (0.5 - 0.5 * math.cos(2 * math.pi * (i - a) / (b - a))) for i in range(a, b)]
    total = sum(win)
    if total <= 0:
        return 0.0
    score = 0.0
    for h in (1, 2, 4):
        w = cmath.exp(-2j * math.pi * bpm / 60 * h / RATE)
        z, rot = 0j, 1 + 0j
        for x in win:
            z += x * rot
            rot *= w
        score += abs(z) / total
    return score


def tempo_map(on: list[float]) -> list[dict]:
    size, n = 16 * RATE, len(on)
    if n <= size:
        starts = [0]
        size = n
    else:
        count = max(1, round((n - size) / (8 * RATE)))
        starts = [round(i * (n - size) / count) for i in range(count + 1)]
    probe = starts[::2]
    bpms = range(TEMPO_RANGE[0], TEMPO_RANGE[1] + 1)
    centre = max(bpms, key=lambda b: sum(pulse(on, b, s, s + size) for s in probe))
    out = []
    for s in starts:
        cands = [centre - 6 + i * 0.5 for i in range(25)]
        best = max(cands, key=lambda b: pulse(on, b, s, s + size))
        out.append({"t_s": round((s + size / 2) / RATE, 1), "bpm": best})
    return out


# ---------------------------------------------------------------------------------------------------------------
# Phases

def split(points: list[list[float]], min_len: int) -> list[int]:
    """Best split of `points` into stretches of constant value (least squares plus PENALTY per stretch)."""
    n, dims = len(points), len(points[0])
    s1 = [[0.0] * dims]
    s2 = [0.0]
    for p in points:
        s1.append([a + x for a, x in zip(s1[-1], p)])
        s2.append(s2[-1] + sum(x * x for x in p))

    def cost(a, b):
        return s2[b] - s2[a] - sum((y - x) ** 2 for x, y in zip(s1[a], s1[b])) / (b - a)

    best, prev = [0.0] + [math.inf] * n, [0] * (n + 1)
    for b in range(min_len, n + 1):
        for a in range(0, b - min_len + 1):
            if best[a] < math.inf:
                c = best[a] + cost(a, b) + PENALTY
                if c < best[b]:
                    best[b], prev[b] = c, a
    if best[n] == math.inf:
        return [0, n]
    cuts = [n]
    while cuts[-1] > 0:
        cuts.append(prev[cuts[-1]])
    return cuts[::-1]


def refine(envs: dict[str, list[float]], frame: int) -> int:
    """Move a boundary to the sharpest change within 2 s."""
    n, w = min(len(e) for e in envs.values()), RATE
    best, at = -1.0, frame
    for i in range(max(w, frame - 2 * RATE), min(n - w, frame + 2 * RATE), 2):
        change = sum(WEIGHTS.get(k, 1) * abs(db(rms(e, i, i + w)) - db(rms(e, i - w, i))) for k, e in envs.items())
        if change > best:
            best, at = change, i
    return at


def label(phases: list[dict]):
    loudest = max(p["level_db"] for p in phases)
    deepest = max(p["sub_db"] for p in phases)
    for p in phases:
        rel = p["level_db"] - loudest
        p["kick"] = p["sub_db"] >= deepest - KICK_RANGE_DB and rel >= -KICK_RANGE_DB
        if p["kick"]:
            p["intensity"] = 5 if rel >= -2.5 else 4
        else:
            p["intensity"] = 3 if rel >= -5.5 else 2 if rel >= -10 else 1
    kicks = [i for i, p in enumerate(phases) if p["kick"]]
    for i, p in enumerate(phases):
        if p["kick"]:
            p["label"] = "drop" if len(kicks) < len(phases) else "steady"
        elif kicks and i > kicks[-1]:
            p["label"] = "outro"
        elif i + 1 in kicks and i > 0 and p["level_db"] > phases[i - 1]["level_db"] + 0.5:
            p["label"] = "build"
        elif kicks and i < kicks[0]:
            p["label"] = "intro" if i == 0 else "quiet"
        else:
            p["label"] = "breakdown"


# ---------------------------------------------------------------------------------------------------------------

def analyze(path: pathlib.Path) -> dict:
    envs = {name: envelope(decode(path, lo, hi)) for name, lo, hi in BANDS}
    full = envelope(decode(path, None, None))
    n = min(len(full), *(len(e) for e in envs.values()))
    duration = sync.probe_duration(path)
    hop = int(STEP * RATE)
    count = n // hop

    tempo = tempo_map(onsets(envs))
    points = [[WEIGHTS.get(k, 1) * db(rms(e, max(0, i * hop - hop), (i + 2) * hop)) for k, e in envs.items()]
              for i in range(count)]
    cuts = split(points, int(MIN_PHASE / STEP))
    frames = [0] + [refine(envs, c * hop) for c in cuts[1:-1]] + [n]
    phases = []
    for a, b in zip(frames, frames[1:]):
        mid = (a + b) / 2 / RATE
        phases.append({
            "start_s": round(a / RATE, 2),
            "end_s": duration if b == n else round(b / RATE, 2),
            "bpm": min(tempo, key=lambda t: abs(t["t_s"] - mid))["bpm"],
            "level_db": round(db(rms(full, a, b)), 1),
            "sub_db": round(db(rms(envs["sub"], a, b)), 1),
        })
    label(phases)
    ordered = sorted(t["bpm"] for t in tempo)
    peak = max(full)
    return {
        "version": VERSION,
        "duration_s": duration,
        "bpm": ordered[len(ordered) // 2],
        "bpm_range": [ordered[0], ordered[-1]],
        "phases": phases,
        "tempo": tempo,
        "curve_step_s": STEP,
        "level": [round(rms(full, i * hop, (i + 1) * hop) / peak, 3) for i in range(count)],
        "sub": [round(rms(envs["sub"], i * hop, (i + 1) * hop) / peak, 3) for i in range(count)],
    }


def dump(data: dict) -> str:
    """JSON with one phase, tempo point or curve per line."""
    lines = []
    for k, v in data.items():
        if isinstance(v, list) and v and isinstance(v[0], dict):
            body = ",\n".join("    " + json.dumps(x) for x in v)
            lines.append(f"  {json.dumps(k)}: [\n{body}\n  ]")
        else:
            lines.append(f"  {json.dumps(k)}: {json.dumps(v)}")
    return "{\n" + ",\n".join(lines) + "\n}\n"


def read(d: pathlib.Path, song: dict) -> dict | None:
    """The stored analysis of the song's audio, or None when there is none or it is out of date."""
    path = d / ANALYSIS_FILE
    if not song.get("audio") or not path.exists():
        return None
    data = json.loads(path.read_text())
    return data if data.get("sha256") == song["audio"]["sha256"] and data.get("version") == VERSION else None


def run(d: pathlib.Path, song: dict) -> dict:
    sid, path = sync.song_id(d), d / sync.AUDIO_FILE
    if not song.get("audio"):
        sync.die(f"{sid} has no audio yet; copy the WAV into its directory and run: python3 music/sync.py")
    if not path.exists():
        sync.die(f"{path} is not here; run: python3 music/sync.py pull {sid}")
    if sync.sha256_file(path) != song["audio"]["sha256"]:
        sync.die(f"{path} does not match its sha256 in song.json")
    data = {"sha256": song["audio"]["sha256"], **analyze(path)}
    (d / ANALYSIS_FILE).write_text(dump(data))
    return data


def summary(sid: str, data: dict) -> str:
    lo, hi = data["bpm_range"]
    rows = [f"{sid}: {data['duration_s']:.2f} s, {data['bpm']:g} BPM"
            + (f" (drifts {lo:g}-{hi:g})" if lo != hi else "")]
    for p in data["phases"]:
        rows.append(f"  {sync.mmss(p['start_s'])}-{sync.mmss(p['end_s'])}  {p['end_s'] - p['start_s']:5.1f} s  "
                    f"{p['label']:<10} intensity {p['intensity']}  {'kick' if p['kick'] else '    '}  "
                    f"{p['bpm']:g} BPM  {p['level_db']:.1f} dB")
    return "\n".join(rows)


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("songs", nargs="*", help="collection/song (default: every song that needs it)")
    args = p.parse_args()
    done = 0
    for d in sync.all_songs(args.songs):
        song = sync.load(d)
        if not args.songs and (not song.get("audio") or read(d, song)):
            continue
        print(summary(sync.song_id(d), run(d, song)))
        done += 1
    print(f"{done} song(s) analyzed")
    return 0


if __name__ == "__main__":
    sys.exit(main())
