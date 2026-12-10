# Workout scripts

A class is one JSON file in `classes/`: the source every other piece of the video is generated from (backgrounds,
avatar, HUD, spoken script, music, assembly). Levels, durations, warm-up / cool down and music styles are set in
the [root README](../README.md#classes).

```bash
python3 validate.py classes/beginner_norway_electronic_30.json
```

It checks the class against the rules below, prints a summary per track (times, zones, cadence, standing, music)
and draws the class profile in `out/<id>/profile.svg` (zones over time, hatched when standing, cadence line, track
boundaries); also `profile.png` when `rsvg-convert` is installed. It exits 1 and lists every problem when a rule is
broken.

## Format

```json
{
  "id": "beginner_norway_electronic_30",
  "title": "Beginner · Norwegian Fjords · Electronic · 30 min",
  "level": "beginner",
  "landscape": "norway",
  "music_style": "electronic",
  "avatar": "alicia",
  "languages": ["es", "en"],
  "seed": 3,
  "tracks": [
    {
      "name": "Warm-up",
      "type": "warmup",
      "work_method": "Warm-up",
      "music": {"mood": "chill", "bpm": 110, "energy": 2},
      "segments": [
        {"duration_s": 120, "position": "seated", "cadence_rpm": 85, "zone": 1, "grade_pct": 0, "cue": "Easy spin"}
      ]
    }
  ]
}
```

Class:

| Key | Values |
|---|---|
| `id` | file name without `.json` |
| `title` | `<Level> · <Landscape> · <Music style> · <N> min` (checked) |
| `level` | `beginner`, `intermediate`, `advanced` |
| `landscape` | a backgrounds preset: `norway` (Norwegian Fjords), `monument_valley` (Monument Valley) |
| `music_style` | `electronic`, `rock_metal`, `latin`, `funk_disco` |
| `avatar` | `alicia` |
| `languages` | audio tracks of the video (`es`, `en`…) |
| `seed` | used by every generator (landscape, variations) |

Track:

| Key | Values |
|---|---|
| `name` | shown in the HUD |
| `type` | `warmup` (first), `flat`, `climb`, `intervals`, `sprint`, `recovery`, `cooldown` (last) |
| `work_method` | short text for the HUD ("30/30 intervals") |
| `music` | `bpm` (60-180), `energy` (1-5); `"mood": "chill"` on the warm-up and cool down only |
| `segments` | what the rider does; the track lasts as long as its segments |

Segment:

| Key | Values |
|---|---|
| `duration_s` | whole seconds |
| `position` | `seated` or `standing` |
| `cadence_rpm` | 70-110 seated, 60-90 standing |
| `zone` | effort 1-5: 1 very easy, 2 easy, 3 moderate, 4 hard, 5 maximum (HUD colours) |
| `grade_pct` | resistance 0-10, shown as a hill in the background; standing needs 3 or more |
| `cue` | optional: what the instructor says or asks for ("Add resistance") |

## Rules per level

| Level | Duration | Zones | Longest run at the top zone | Longest run standing |
|---|---|---|---|---|
| Beginner | 25–30 min | 1-4 | 60 s at zone 4 | 60 s |
| Intermediate | 30–40 min | 1-5 | 30 s at zone 5 | 120 s |
| Advanced | 40–50 min | 1-5 | 60 s at zone 5 | 180 s |

Runs count across segments and tracks. The intermediate and advanced limits are a first guess, to be checked
when the first classes of those levels are written.

## Classes

| File | Notes |
|---|---|
| `classes/beginner_norway_electronic_30.json` | First class: 8 tracks, Z1-Z4, 1:45 standing in stretches of 30-45 s, peak at minute 20-26 |

## Next

Exporters from the class to each piece: a background config per track (speed from cadence and grade, `start_m`
chaining the tracks along one route), the avatar timeline (cadence, seated/standing for `avatar/web/ride.js`), the
HUD timeline and the music plan for Suno.
