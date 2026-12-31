# Workout scripts

A workout is one JSON file in `workouts/`: the source every other piece of the video is generated from (backgrounds,
avatar, HUD, spoken script, music, assembly). Levels, durations, warm-up / cool down and music styles are set in
the [root README](../README.md#workouts).

```bash
python3 validate.py workouts/beginner_norway_fjords_electronic_zoe.json
```

It checks the workout against the rules below, prints a summary per track (times, zones, cadence, standing, music)
and draws the workout profile in `out/<id>/profile.svg` (zones over time, hatched when standing, cadence line, track
boundaries); also `profile.png` when `rsvg-convert` is installed. It exits 1 and lists every problem when a rule is
broken.

## Format

```json
{
  "id": "beginner_norway_fjords_electronic_zoe",
  "title": "Beginner · Norwegian Fjords · Electronic · Zoe",
  "level": "beginner",
  "landscape": "norway",
  "music_style": "electronic",
  "avatar": "zoe",
  "languages": ["es", "en"],
  "look": "clear_summer_midday",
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

Workout:

| Key | Values |
|---|---|
| `id` | file name without `.json`: `<level>_<landscape>_<music_style>_<avatar>`, with the full name of the landscape, like `advanced_snowy_lapland_electronic_zoe`. Norwegian Fjords is `norway_fjords` (checked) |
| `title` | `<Level> · <Landscape> · <Music style> · <Instructor>` (checked). Not the length: it is only a plan until the songs exist |
| `level` | `beginner`, `intermediate`, `advanced` |
| `landscape` | one of [the 12 landscapes](../backgrounds/README.md#the-12-landscapes): a backgrounds preset, built or planned (`LANDSCAPES` in `validate.py`) |
| `music_style` | `electronic`, `rock_metal`, `latin`, `funk_disco` |
| `avatar` | an avatar of [`avatar/characters/`](../avatar/characters/): `alicia`, `zoe`, `naomi`, `leo`, `max`, `ken` |
| `languages` | audio tracks of the video (`es`, `en`…) |
| `look` | the look of its landscape that its background has, by its id in [`backgrounds/landscapes/`](../backgrounds/README.md#looks). The seed of the map is in the look, not here |
| `backgrounds_open` | optional: the backgrounds are not finished even if every track has its video. A sentence that says what is still to do, shown in the studio. Remove it when the owner is happy with them |

Track:

| Key | Values |
|---|---|
| `name` | generic, shown in the HUD: `Warm-up`, `Track 1`, `Track 2`…, `Recovery` (then `Recovery 2`…), `Cool Down`. Tracks count from the first one after the warm-up, skipping recoveries (checked) |
| `type` | `warmup` (first), `flat`, `climb`, `intervals`, `sprint`, `recovery`, `cooldown` (last) |
| `work_method` | short text for the HUD ("30/30 intervals") |
| `music` | `bpm` (60-180), `energy` (1-5); `"mood": "chill"` on the warm-up and cool down only; `song`: the accepted song, `<book>/<song>` in `music/songs/`, of the workout's music style, about a book that no other song of the workout uses; `"on_beat": true`: the track is [ridden on the beat](#riding-on-the-beat), needed in climbs |
| `approved_by_hand` | optional: the user approved segments adjusted by hand. A sentence that says what was adjusted and why, shown in the studio. While the track lasts as long as its song, neither `fit.py` nor the studio overwrite it; adapting it to a song of another length removes the approval |
| `segments` | what the rider does; the track lasts as long as its segments: about 3:30, except the warm-up, recoveries and cool down |

Segment:

| Key | Values |
|---|---|
| `duration_s` | whole seconds |
| `position` | `seated` or `standing` |
| `cadence_rpm` | seated, from 70 (60 in climbs) to the [maximum of the level](#rules-per-level), 60-90 standing; on the beat, half the BPM |
| `zone` | effort 1-5: 1 very easy, 2 easy, 3 moderate, 4 hard, 5 maximum. Colours: lime, yellow, orange, red, purple (`ZONE_COLOURS` in `validate.py`) |
| `grade_pct` | [resistance](#zone-and-resistance) 0-10, shown as a hill in the background; standing needs 3 or more. Recoveries go downhill, without resistance: from -5 to -1 (checked), -3 is the usual |
| `cue` | optional: what the instructor says or asks for ("Add resistance") |

## Zone and resistance

The rider always has to know both. The instructor says them at every change, with these words (`ZONES` and `RESISTANCE` in `validate.py`), and the
studio shows them. Resistance has no number: on a video, every rider has a different bike, and a "4" means nothing on theirs.

| Zone | How hard it is | |
|---|---|---|
| 1 | nothing hurts | |
| 2 | you can chat | |
| 3 | you can say a sentence | |
| 4 | only single words | the top one for beginners |
| 5 | you cannot talk | |

| Resistance | Spanish | How the pedals feel | `grade_pct` |
|---|---|---|---|
| very light | casi sin resistencia, resistencia mínima (in turns) | they turn easily, but there is always something to feel | 0 or less |
| light | ligera | a flat road | 1 |
| moderate | media | they start to feel heavy | 2-3 |
| heavy | alta | a climb: you have to push | 4-5 |
| very heavy | muy alta | a steep climb | 6-10 |

Very light is never zero: with no resistance the flywheel drags the legs round. Nobody says that the pedals turn on their own.

They are not equivalent: zone 4 can be moderate resistance at 95 rpm or heavy resistance at 64 rpm.

## Riding on the beat

A track with `"on_beat": true` in its `music` is ridden on the beat: one pedal stroke, right or left, on every beat. One
turn of the pedals is two strokes, so the cadence is **half the BPM** (rounded, halves up) in all its segments: 126 BPM is
63 rpm. The effort changes with the resistance and the position, not with the cadence.

- **Climbs are always on the beat.** Their music is 120-150 BPM, which is 60-75 rpm, a natural climbing cadence. Ask for at
  least 124 BPM: Suno misses the tempo by a few BPM, and under 120 the cadence would be too low.
- The other tracks have a free cadence. Riding a flat at 85-90 rpm on the beat would need music at 170-180 BPM.
- **The instructor announces it** at the start of the track ("we match the beat in this song"). The flag is what tells the
  spoken script which songs to announce; it does not have to be written in a `cue`.
- `fit.py` takes the cadence from the tempo measured in the song. `validate.py` rejects a climb without the flag and any
  segment that is off the beat.

## Adapting a track to its song

The script is written first and says what music it needs. The real song never matches it exactly, so once a song is
accepted the track is adapted to it:

1. Link the song to the track: `"music": {"bpm": 124, "energy": 3, "song": "gatsby/green_light"}`. `/cycling-suno` does it when
   it makes the song ([how](../music/README.md#workflow-making-a-song)).
2. Measure the song: `python3 music/analyze.py gatsby/green_light` (see [music/README.md](../music/README.md)).
3. Adapt: `python3 workout/fit.py workout/workouts/<workout>.json --track "Track 1"`, and again with `--apply` to write it.

Or do 2 and 3 in the [studio](../studio/README.md), which shows the song and both scripts together.

The script always follows the song, whatever the type of track: one segment per phase, where loud phases get the
track's harder efforts and quiet ones the easier. So the structure has to be in the music: an interval track needs a
song with several drops, and a song with the same energy throughout gives a single block. When every phase is loud but some less
than others, those get the easiest effort of the track instead of the hardest.

**A song faster than planned is ridden with less load**: when the measured tempo is clearly over what the track asked for, in a track with
a free cadence, lower the grade by a point (and the zone of its first part, if it helps), not the song. The faster music already pushes. Track 5
of the first workout asked for 124 BPM and got 129.5: its Z3 is at 1% instead of 2%, and its first minute is in Z2.
Once the user approves it, add `approved_by_hand`: `fit.py` starts from the efforts of the script, so nothing else tells that they were adjusted.

**The warm-up builds up**: no rest is easier (zone, then grade) than the rest before it, and the last segment is the hardest, in zone 3 at most
(checked). `fit.py` does not put them in order: after adapting a warm-up, do it by hand and, once the user
approves it, add `approved_by_hand` to the track, so that `fit.py` and the studio do not overwrite it.

**The cool down is the exception: its effort only goes down**, whatever the song does. No segment has a higher zone, cadence or grade than the
one before it, and it ends in zone 1. `fit.py` orders the efforts that the track already has from the hardest to the easiest, keeps the share of
the time of each one, and moves a change to where the music changes if that is within 15 s.

The track then lasts exactly as long as the song (in whole seconds) and `bpm` is the measured one (on the beat, the
cadence follows it). Efforts come from
the track itself, so no moment is harder than its hardest one, but the time spent at each effort changes with the
song; runs over the level's limits are cut and go on easier. When several segments in a row add up to
more time standing than the level allows, the easiest of them is done seated. Neighbours in the same zone and
position are always a single segment, although their cadence or grade differ a little (checked). If the workout
leaves its level's duration, the difference comes out of tracks whose song is not written yet, at most 20% of a segment, warm-up
and cool down last. When every track has a song there is nothing left to adjust: a workout over the limit is
reported and not written.

## Rules per level

| Level | Duration | Zones | Longest run at the top zone | Longest run standing | Fastest cadence, seated |
|---|---|---|---|---|---|
| Beginner | 25–30 min | 1-4 | 60 s at zone 4 | 60 s | 95 rpm |
| Intermediate | 30–40 min | 1-5 | 30 s at zone 5 | 120 s | 105 rpm |
| Advanced | 40–50 min | 1-5 | 60 s at zone 5 | 180 s | 110 rpm |

Fast legs with little resistance only bounce in the saddle, so the less experienced the rider, the lower the limit.
Runs count across segments and tracks. The intermediate and advanced limits are a first guess, to be checked
when the first workouts of those levels are written.

## Workouts

| File | Notes |
|---|---|
| `workouts/beginner_norway_fjords_electronic_zoe.json` | First workout: 8 tracks, Z1-Z4, 1:40 standing, peak at minute 15-22, calmer Track 5 before the cool down |
| the other 71 | Skeletons: the header is final, `tracks` is empty until the workout is written |

The 72 workouts are every combination of instructor (6), music style (4) and level (3). They are spread so that:

- each instructor rides each of the 12 landscapes once;
- each landscape has 2 workouts of every level, and 1 or 2 of every music style, never the same level and style twice;
- workouts on the same landscape have different seeds, so different routes.

The planned length is 30 min for beginners, 35 for intermediate and 45 for advanced. It is not in the `id`, because the songs decide the real one.

## Tried and dropped

- **Choosing how a track adapts** (`fit.py --mode`: follow the song, or keep the script's segments stretched to it):
  the script always follows the song, so there is nothing to choose.

## Next

The background of a track already comes from the workout (`backgrounds/track.py`). Exporters to the other pieces: the avatar timeline (cadence, seated/standing for `avatar/web/ride.js`), the
HUD timeline and the first brief of each song (`song.json`).

In tracks on the beat, the avatar timeline has to take every pedal stroke from the beats of the audio, not from
`cadence_rpm`: that is a whole number for the HUD, and songs drift by a few BPM, so the legs would lose the beat within
seconds. `analysis.json` has the tempo along the song but not yet the time of each beat.
