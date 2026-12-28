#!/usr/bin/env python3
"""Check what the instructor says in the tracks of a workout, and print it over the track.

Examples:
  python3 script/check.py beginner_norway_electronic_30                       # every track that has a script
  python3 script/check.py beginner_norway_electronic_30 --track "Track 2"
  python3 script/check.py beginner_norway_electronic_30 --track "Track 2" --prompt es   # only the text for ElevenLabs

Exits 1 if a rule is broken; every problem is listed. How long a line takes is an estimate until it has a voice.
"""
import argparse
import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent
WORKOUTS = ROOT.parent / "workout" / "workouts"
SONGS = ROOT.parent / "music" / "songs"

EDGE = 3              # s without voice at both ends of a track, for the transitions of the video
FIRST_LINE = 8        # s: the first line starts before this
GAP = 1               # s between two lines
LONGEST_LINE = 12     # s
CHANGE = (-4, 1)      # s around a change of segment: a line has to end here
SILENCE = 45          # s without voice that deserve a look
TALK = (0.20, 0.55)   # share of the track with voice that is normal
TAG = re.compile(r"\[[^\]]*\]")


def mmss(s: float) -> str:
    return f"{int(s) // 60}:{int(s) % 60:02d}"


def spoken(text: str) -> str:
    """The text without its audio tags."""
    return " ".join(TAG.sub(" ", text).split())


def seconds(text: str) -> float:
    """How long a text takes to say: the same pace as guessTimes() in avatar/web/speech.js."""
    text = re.sub(r"\.{2,}", "…", spoken(text))
    return sum(0.4 if c in ".!?…:" else 0.22 if c in ",;" else 0.03 if c.isspace() else 0.068 for c in text)


def script_path(workout: str, tracks: list, name: str) -> pathlib.Path:
    n = next(i for i, t in enumerate(tracks, 1) if t["name"] == name)
    slug = re.sub(r"[^a-z0-9]+", "_", name.lower())
    return ROOT / "scripts" / workout / f"{n:02d}_{slug}.json"


def times(line: dict, language: str) -> tuple:
    """When a line starts and ends: at_s fixes its start and end_s its end."""
    d = seconds(line["text"][language])
    return (line["at_s"], line["at_s"] + d) if "at_s" in line else (line["end_s"] - d, line["end_s"])


def problems(script: dict, track: dict, workout: dict) -> list:
    err = []
    if script.get("workout") != workout["id"] or script.get("track") != track["name"]:
        err.append("'workout' or 'track' does not match the file")
    lines = script.get("lines") or []
    if not lines:
        return err + ["no lines"]
    for i, line in enumerate(lines, 1):
        if ("at_s" in line) == ("end_s" in line):
            err.append(f"line {i}: needs either at_s or end_s")
        for lang in workout["languages"]:
            text = line.get("text", {}).get(lang, "")
            if not spoken(text):
                err.append(f"line {i}: no text in '{lang}'")
            elif re.search(r"\d", spoken(text)):
                err.append(f"line {i} ({lang}): write numbers as words")
            if re.search(r"[<>*_#]", text):
                err.append(f"line {i} ({lang}): SSML and markdown do not work in ElevenLabs v4")
    if err:
        return err

    total = sum(s["duration_s"] for s in track["segments"])
    for lang in workout["languages"]:
        spans = [times(line, lang) for line in lines]
        if spans[0][0] > FIRST_LINE:
            err.append(f"{lang}: the first line starts at {spans[0][0]:.1f} s, after {FIRST_LINE} s")
        for i, (a, b) in enumerate(spans, 1):
            if a < EDGE or b > total - EDGE:
                err.append(f"line {i} ({lang}): {a:.1f}-{b:.1f} s, too near the ends of the track (0-{total} s, {EDGE} s free)")
            if b - a > LONGEST_LINE:
                err.append(f"line {i} ({lang}): takes {b - a:.1f} s, more than {LONGEST_LINE} s")
            if i > 1 and a < spans[i - 2][1] + GAP:
                err.append(f"line {i} ({lang}): starts at {a:.1f} s and the one before ends at {spans[i - 2][1]:.1f} s")
        t = 0
        for before, after in zip(track["segments"], track["segments"][1:]):
            t += before["duration_s"]
            if not any(t + CHANGE[0] <= b <= t + CHANGE[1] for _, b in spans):
                err.append(f"{lang}: nobody announces the change at {mmss(t)} ({before['position']} Z{before['zone']} -> "
                           f"{after['position']} Z{after['zone']})")
    return err


def timeline(script: dict, track: dict, languages: list) -> str:
    """Segments, phases of the song and lines, in order of time."""
    rows, t = [], 0
    for s in track["segments"]:
        rows.append((t, 0, f"{mmss(t):>5}  == {s['position']} Z{s['zone']} {s['cadence_rpm']} rpm {s['grade_pct']}% for {s['duration_s']} s"))
        t += s["duration_s"]
    analysis = SONGS / track["music"].get("song", "-") / "analysis.json"
    if analysis.exists():
        for p in json.loads(analysis.read_text())["phases"]:
            rows.append((p["start_s"], 1, f"{mmss(p['start_s']):>5}     ~ music: {p['label']}, intensity {p['intensity']}"))
    for i, line in enumerate(script["lines"], 1):
        for k, lang in enumerate(languages):
            a, b = times(line, lang)
            rows.append((times(line, languages[0])[0], 2 + i + k / 10, f"{mmss(a):>5}  {i:>2} {lang} {b - a:4.1f} s  {line['text'][lang]}"))
    out = [text for *_, text in sorted(rows, key=lambda r: r[:2])]
    for lang in languages:
        spans = [times(line, lang) for line in script["lines"]]
        talk = sum(b - a for a, b in spans) / t
        quiet, at = max((a - b, b) for b, a in zip([0] + [b for _, b in spans], [a for a, _ in spans] + [t]))
        out.append(f"{lang}: {len(spans)} lines, {sum(len(l['text'][lang]) for l in script['lines'])} characters, talks {talk:.0%} of "
                   f"{mmss(t)}, longest silence {quiet:.0f} s at {mmss(at)}")
        if not TALK[0] <= talk <= TALK[1]:
            out.append(f"  look: the usual is {TALK[0]:.0%}-{TALK[1]:.0%} of the track")
        if quiet > SILENCE:
            out.append(f"  look: more than {SILENCE} s without voice")
    return "\n".join(out)


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("workout", help="id of the workout, or its JSON")
    ap.add_argument("--track", help="only this track (\"Track 2\")")
    ap.add_argument("--prompt", metavar="LANGUAGE", help="print only the text for ElevenLabs in this language, a block per line")
    a = ap.parse_args()
    workout = json.loads((WORKOUTS / f"{pathlib.Path(a.workout).stem}.json").read_text())
    tracks = workout["tracks"]
    if a.track and a.track not in [t["name"] for t in tracks]:
        ap.error(f"no track '{a.track}' ({', '.join(t['name'] for t in tracks)})")
    if a.prompt and a.prompt not in workout["languages"]:
        ap.error(f"the workout has no '{a.prompt}' ({', '.join(workout['languages'])})")

    # Every script is read, also with --track: a line may repeat one of another track.
    scripts = {t["name"]: json.loads(p.read_text()) for t in tracks if (p := script_path(workout["id"], tracks, t["name"])).exists()}
    failed, seen = False, {}
    for t in tracks:
        name, script, shown = t["name"], scripts.get(t["name"]), a.track in (None, t["name"])
        if script is None:
            if shown:
                print(f"{name}: no script yet ({script_path(workout['id'], tracks, name).relative_to(ROOT.parent)})", file=sys.stderr)
                failed = failed or bool(a.track)
            continue
        err = problems(script, t, workout)
        for i, line in enumerate(script.get("lines") or [], 1):
            for lang, text in line.get("text", {}).items():
                said = re.sub(r"\W+", " ", spoken(text)).strip().lower()
                other = seen.setdefault((lang, said), f"{name}, line {i}")
                if said and other != f"{name}, line {i}":
                    err.append(f"line {i} ({lang}): the same words as {other}")
        if not shown:
            continue
        failed = failed or bool(err)
        for e in err:
            print(f"ERROR {name}: {e}", file=sys.stderr)
        if any("needs either" in e or "no text" in e or e == "no lines" for e in err):
            continue
        if a.prompt:
            print("\n\n".join(line["text"][a.prompt] for line in script["lines"]))
        else:
            print(f"\n{name} - {t['work_method']}\n" + timeline(script, t, workout["languages"]))
    return int(failed)


if __name__ == "__main__":
    sys.exit(main())
