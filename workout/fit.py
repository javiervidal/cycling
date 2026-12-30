#!/usr/bin/env python3
"""Adapt a track of a workout to its real song.

The track names its accepted song in "music": {"song": "<book>/<song>"}. The song must have been
measured with music/analyze.py. Prints the proposed segments; --apply writes them to the workout file.

Examples:
  python3 fit.py workouts/beginner_norway_fjords_electronic_zoe.json --track "Track 1"
  python3 fit.py workouts/beginner_norway_fjords_electronic_zoe.json --track "Track 1" --apply

The script always follows the song: one segment per phase, loud phases get the hardest efforts the track already has,
quiet phases the easiest. In a song that is loud throughout, its least loud phases count as quiet. The track keeps its vocabulary (zones, cadence, grade, cues), not its timings. A track ridden
on the beat (music.on_beat) takes its cadence from the measured tempo instead. When segments in a row stand for longer
than the level allows, the easiest one is done seated. The cool down is the exception: it only goes down, whatever its song does.
A track with "approved_by_hand" is never overwritten while it lasts as long as its song.

The track ends up exactly as long as the song, in whole seconds. When that takes the workout out of the duration of
its level, the difference is taken from (or given to) tracks whose song is not written yet, whose length is provisional.
"""
from __future__ import annotations

import argparse
import copy
import json
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT.parent / "music"))

import analyze  # noqa: E402  (music/)
import sync     # noqa: E402  (music/)
import validate  # noqa: E402

MIN_SEGMENT = 10        # s, shorter phases are joined to a neighbour
NEAR = 15               # s, a change of effort in the cool down moves to a change in the music this close
MAX_BALANCE = 0.2       # share of a song-less segment that balancing may add or remove


class FitError(Exception):
    pass


def effort(s: dict) -> tuple:
    return s["zone"], s["position"] == "standing", s["grade_pct"], s["cadence_rpm"]


def alike(a: dict, b: dict) -> bool:
    """The rider does the same in both: they are one segment, even if the cadence or the grade change a little."""
    return (a["zone"], a["position"]) == (b["zone"], b["position"])


def join(segments: list[dict]) -> list[dict]:
    """Neighbours in the same zone and position become a single segment, with the cadence, grade and cue of the first one."""
    out = []
    for s in segments:
        if out and alike(out[-1], s):
            out[-1]["duration_s"] += s["duration_s"]
        else:
            out.append(dict(s))
    return out


def length(track: dict) -> int:
    return sum(s["duration_s"] for s in track["segments"])


def linked_song(track: dict) -> tuple:
    """(song directory, song, analysis) of a track; None where there is none."""
    sid = track["music"].get("song")
    if not sid:
        return None, None, None
    d = sync.SONGS / sid
    if not (d / "song.json").exists():
        return None, None, None
    song = sync.load(d)
    return d, song, analyze.read(d, song)


def phases_in_seconds(data: dict) -> list[dict]:
    """Phases with whole-second limits: each limit is rounded on its own, so errors do not add up."""
    end = round(data["duration_s"])
    out = [{"start": round(p["start_s"]), "end": min(end, round(p["end_s"])), "intensity": p["intensity"]}
           for p in data["phases"]]
    out[-1]["end"] = end
    # a phase too short to ride joins the neighbour that feels most like it
    while len(out) > 1:
        i = min(range(len(out)), key=lambda i: out[i]["end"] - out[i]["start"])
        if out[i]["end"] - out[i]["start"] >= MIN_SEGMENT:
            break
        j = min((j for j in (i + 1, i - 1) if 0 <= j < len(out)),
                key=lambda j: abs(out[j]["intensity"] - out[i]["intensity"]))
        out[j]["start"], out[j]["end"] = min(out[i]["start"], out[j]["start"]), max(out[i]["end"], out[j]["end"])
        del out[i]
    return out


def follow(segments: list[dict], phases: list[dict], level: dict) -> list[dict]:
    zones = sorted({s["zone"] for s in segments})
    old_total = sum(s["duration_s"] for s in segments)
    total = phases[-1]["end"]
    middles, t = [], 0
    for s in segments:
        middles.append((t + s["duration_s"] / 2) / old_total)
        t += s["duration_s"]

    def zone_of(intensity: int, lowest: int = 1) -> int:
        return zones[int((intensity - lowest) / (5 - lowest) * (len(zones) - 1) + 0.49)]

    # a song that is loud throughout would be a single block at the hardest effort: its least loud phases get the easy one
    levels, lowest = {p["intensity"] for p in phases}, 1
    if len(zones) > 1 and len(levels) > 1 and {zone_of(i) for i in levels} == {zones[-1]}:
        lowest = min(levels)

    chosen = []     # [index of the original segment, seconds]
    for p in phases:
        zone = zone_of(p["intensity"], lowest)
        middle = (p["start"] + p["end"]) / 2 / total
        options = [i for i, s in enumerate(segments) if s["zone"] == zone]
        i = min(options, key=lambda i: abs(middles[i] - middle))
        if chosen and effort(segments[chosen[-1][0]]) == effort(segments[i]):
            chosen[-1][1] += p["end"] - p["start"]
        else:
            chosen.append([i, p["end"] - p["start"]])

    out, used = [], set()
    for i, seconds in chosen:
        src = segments[i]
        new = {k: v for k, v in src.items() if k != "cue"}
        new["duration_s"] = seconds
        if i not in used and "cue" in src:
            new["cue"] = src["cue"]
        elif out:
            new["cue"] = "Add resistance" if effort(src) > effort(out[-1]) else "Back off a little"
        used.add(i)
        if out and effort(out[-1]) == effort(new):      # the rest of a cut run, then an easy phase: one segment
            new["duration_s"] += out.pop()["duration_s"]
        out.extend(limit(new, segments, level))
    return out


def wind_down(segments: list[dict], phases: list[dict]) -> list[dict]:
    """The cool down only goes down, even if its song gets loud again: the efforts of the track from the hardest to the easiest,
    each for the same share of the time as before, changing with the music when it changes nearby."""
    steps = []
    for s in sorted(segments, key=effort, reverse=True):
        s = dict(s)
        if steps:
            for k in ("cadence_rpm", "grade_pct"):      # an easier zone may still ask for more legs or more grade
                s[k] = min(s[k], steps[-1][k])
            if alike(steps[-1], s):
                steps[-1]["duration_s"] += s["duration_s"]
                continue
        steps.append(s)

    old_total, total = sum(s["duration_s"] for s in steps), phases[-1]["end"]
    changes = [p["end"] for p in phases[:-1]]
    start = before = 0
    for left, s in zip(range(len(steps) - 1, 0, -1), steps):
        before += s["duration_s"]
        at = round(before / old_total * total)
        near = min(changes, key=lambda c: abs(c - at), default=at)
        if abs(near - at) <= NEAR:
            at = near
        at = max(start + MIN_SEGMENT, min(at, total - MIN_SEGMENT * left))
        s["duration_s"], start = at - start, at
    steps[-1]["duration_s"] = total - start
    return steps


def limit(seg: dict, segments: list[dict], level: dict) -> list[dict]:
    """Cut a segment that is longer than the level allows and go on one step easier."""
    cap = None
    if seg["zone"] == level["max_zone"]:
        cap = level["max_top_run"]
    if seg["position"] == "standing":
        cap = min(cap or level["max_standing_run"], level["max_standing_run"])
    if cap is None or seg["duration_s"] <= cap:
        return [seg]
    easier = [s for s in segments if s["zone"] < level["max_zone"] and s["position"] == "seated"]
    if not easier:
        return [seg]        # nothing easier in this track: validate() reports it
    rest = {k: v for k, v in max(easier, key=effort).items() if k != "cue"}
    left = seg["duration_s"] - cap
    if left < MIN_SEGMENT:
        cap, left = cap - (MIN_SEGMENT - left), MIN_SEGMENT
    return [{**seg, "duration_s": cap}, {**rest, "duration_s": left, "cue": "Hold it here"}]


def standing(segments: list[dict]) -> int:
    """Seconds standing at the start of these segments."""
    seconds = 0
    for s in segments:
        if s["position"] != "standing":
            break
        seconds += s["duration_s"]
    return seconds


def sit_down(out: list[dict], segments: list[dict], level: dict, on_beat: bool, before: int = 0, after: int = 0) -> list[dict]:
    """Segments in a row can stand for longer than the level allows, although each one is short enough: do the easiest one of
    the run seated. `before` and `after` are the seconds standing right before and after the track."""
    out = [dict(s) for s in out]

    def runs():
        """[(seconds, [indices])] of each stretch standing."""
        found, i = [], 0
        while i < len(out):
            j = i
            while j < len(out) and out[j]["position"] == "standing":
                j += 1
            if j > i:
                seconds = sum(s["duration_s"] for s in out[i:j]) + (before if i == 0 else 0) + (after if j == len(out) else 0)
                found.append((seconds, list(range(i, j))))
            i = j + 1
        return found

    while True:
        run = next((r for seconds, r in runs() if seconds > level["max_standing_run"]), None)
        if run is None:
            break

        def longest_left(i):
            left = sum(out[k]["duration_s"] for k in run if k < i) + (before if run[0] == 0 else 0)
            right = sum(out[k]["duration_s"] for k in run if k > i) + (after if run[-1] == len(out) - 1 else 0)
            return max(left, right)

        i = min(run, key=lambda i: (out[i]["zone"], longest_left(i)))
        old = out[i]
        seated = [s for s in segments if s["position"] == "seated" and s["zone"] == old["zone"]]
        model = min(seated, key=lambda s: abs(s["grade_pct"] - old["grade_pct"])) if seated else {**old, "position": "seated"}
        out[i] = {**{k: v for k, v in model.items() if k != "cue"}, "duration_s": old["duration_s"],
                  "cue": "Sit down, stay on the beat" if on_beat else "Sit down"}

    return out


def written(track: dict) -> bool:
    """The song of the track has its prompt, so the length of the track is no longer provisional."""
    _, song, _ = linked_song(track)
    return bool(track["music"].get("song")) and (song is None or sync.has_prompt(song))


def balance(c: dict, skip: int, level: dict) -> list[dict]:
    """Bring the workout back into its level's duration using tracks whose song is not written yet. Returns the changes made."""
    lo, hi = level["duration"]
    total = sum(length(t) for t in c["tracks"])
    diff = min(0, hi - total) or max(0, lo - total)
    changes = []
    # warm-up and cool down last: they are there for safety
    free = [(s, t, si) for ti, t in enumerate(c["tracks"]) if ti != skip and not written(t)
            for si, s in enumerate(t["segments"], 1)]
    for s, t, si in sorted(free, key=lambda x: (x[1]["type"] in ("warmup", "cooldown"), -x[0]["duration_s"])):
        if diff == 0:
            break
        room = int(s["duration_s"] * MAX_BALANCE)
        step = max(-room, min(room, diff))
        if step:
            changes.append({"track": t["name"], "segment": si, "from_s": s["duration_s"],
                            "to_s": s["duration_s"] + step})
            s["duration_s"] += step
            diff -= step
    return changes


def fit(c: dict, index: int) -> dict:
    """Propose a workout with track `index` (from 0) adapted to its song. Does not change `c`."""
    if not 0 <= index < len(c["tracks"]):
        raise FitError("no such track")
    track = c["tracks"][index]
    if not track["music"].get("song"):
        raise FitError(f"{track['name']} has no song yet (make one with /cycling-suno)")
    d, song, data = linked_song(track)
    if d is None:
        raise FitError(f"song {track['music']['song']} does not exist")
    if not song.get("audio"):
        raise FitError(f"{track['music']['song']} has no audio yet")
    if data is None:
        raise FitError(f"{track['music']['song']} is not analyzed yet")
    level = validate.LEVELS[c["level"]]
    bpm, source = round(data["bpm"]), track["segments"]
    if track["music"].get("on_beat"):
        source = [{**s, "cadence_rpm": validate.beat_cadence(bpm)} for s in source]
    phases = phases_in_seconds(data)
    segments = wind_down(source, phases) if track["type"] == "cooldown" else follow(source, phases, level)
    earlier = [s for t in c["tracks"][:index] for s in t["segments"]]
    later = [s for t in c["tracks"][index + 1:] for s in t["segments"]]
    segments = join(sit_down(segments, source, level, bool(track["music"].get("on_beat")),
                             before=standing(earlier[::-1]), after=standing(later)))

    new = copy.deepcopy(c)
    new["tracks"][index].pop("approved_by_hand", None)      # the approval was for the segments that this replaces
    new["tracks"][index]["segments"] = segments
    new["tracks"][index]["music"]["bpm"] = bpm
    changes = balance(new, index, level)
    return {"workout": new, "segments": segments, "balance": changes, "errors": validate.validate(new),
            "approved": bool(track.get("approved_by_hand")) and length(track) == phases[-1]["end"],
            "from_s": length(track), "to_s": length(new["tracks"][index]),
            "workout_from_s": sum(length(t) for t in c["tracks"]), "workout_to_s": sum(length(t) for t in new["tracks"])}


def dump(c: dict) -> str:
    """Workout JSON in the style of workouts/: one segment per line."""
    one = lambda x: json.dumps(x, ensure_ascii=False)     # noqa: E731
    lines = ["{"]
    lines += [f"  {one(k)}: {one(v)}," for k, v in c.items() if k != "tracks"]
    lines.append('  "tracks": [')
    for ti, t in enumerate(c["tracks"]):
        lines.append("    {")
        lines += [f"      {one(k)}: {one(v)}," for k, v in t.items() if k != "segments"]
        lines.append('      "segments": [')
        lines.append(",\n".join(f"        {one(s)}" for s in t["segments"]))
        lines.append("      ]")
        lines.append("    }" + ("," if ti < len(c["tracks"]) - 1 else ""))
    return "\n".join(lines + ["  ]", "}"]) + "\n"


def report(result: dict, track: dict) -> str:
    rows = [f"{track['name']}: {validate.mmss(result['from_s'])} -> {validate.mmss(result['to_s'])}"]
    t = 0
    for s in result["segments"]:
        rows.append(f"  {validate.mmss(t)}-{validate.mmss(t + s['duration_s'])}  {s['duration_s']:>3} s  Z{s['zone']}  "
                    f"{s['position']:<8}  {s['cadence_rpm']} rpm  {s['grade_pct']}%  {s.get('cue', '')}")
        t += s["duration_s"]
    for b in result["balance"]:
        rows.append(f"  balance: {b['track']}, segment {b['segment']}: {b['from_s']} s -> {b['to_s']} s")
    rows.append(f"workout {validate.mmss(result['workout_from_s'])} -> {validate.mmss(result['workout_to_s'])}")
    return "\n".join(rows)


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("workout", help="workout JSON")
    ap.add_argument("--track", required=True, help="track name, e.g. \"Track 1\"")
    ap.add_argument("--apply", action="store_true", help="write the result to the workout file")
    a = ap.parse_args()
    path = pathlib.Path(a.workout)
    c = json.loads(path.read_text())
    names = [t["name"] for t in c["tracks"]]
    index = next((i for i, n in enumerate(names) if n.lower() == a.track.lower()), None)
    if index is None:
        print(f"ERROR no track '{a.track}' ({', '.join(names)})", file=sys.stderr)
        return 1
    try:
        result = fit(c, index)
    except FitError as e:
        print(f"ERROR {e}", file=sys.stderr)
        return 1
    print(report(result, c["tracks"][index]))
    if result["errors"]:
        print("\n".join("ERROR " + e for e in result["errors"]), file=sys.stderr)
        return 1
    if result["approved"]:
        print("this track is approved by hand and lasts as long as its song: the segments above are only what the song asks for")
        if a.apply:
            print("ERROR not written; to replace it, remove \"approved_by_hand\" from the track", file=sys.stderr)
            return 1
    if a.apply:
        path.write_text(dump(result["workout"]))
        print("OK ->", path)
    return 0


if __name__ == "__main__":
    sys.exit(main())
