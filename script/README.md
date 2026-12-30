# Spoken script

What the instructor says in each track, in every language of the workout, timed to the track and written for ElevenLabs. The
`cycling-script` skill writes it: in Claude Code, `/cycling-script beginner_norway_fjords_electronic_zoe "Track 2"`.

```bash
python3 script/check.py beginner_norway_fjords_electronic_zoe --track "Track 2"               # rules, and the lines over the track and its music
python3 script/check.py beginner_norway_fjords_electronic_zoe --track "Track 2" --prompt es   # only the text for ElevenLabs
```

The studio shows it too, with the same rules: the *Script* tab of a track in *Workouts*.

Write it after the track is adapted to its song: `fit.py` changes the times. If it runs again, `check.py` says which changes are no
longer announced.

## Format

`scripts/<workout>/<nn>_<track>.json`, one file per track:

```json
{
  "workout": "beginner_norway_fjords_electronic_zoe",
  "track": "Track 2",
  "lines": [
    {"at_s": 4, "text": {"es": "[upbeat] Primera subida del día.", "en": "[upbeat] First climb of the day."}},
    {"end_s": 62, "text": {"es": "Tres... dos... uno.", "en": "Three... two... one."}}
  ]
}
```

| Key | Values |
|---|---|
| `at_s` | second of the track where the line starts |
| `end_s` | second where it ends, instead of `at_s`: for the lines that announce a change, which land on it however long the voice takes |
| `text` | per language, what is sent to ElevenLabs: words and audio tags in brackets |

`voices/<avatar>.json`, one per avatar that speaks:

| Key | Values |
|---|---|
| `personality` | how it talks, for writing the lines |
| `design_prompt` | prompt for Voice Design in ElevenLabs |
| `model`, `stability`, `similarity` | of the ElevenLabs requests |
| `voice_id` | the chosen voice; `null` until there is one |

## What `check.py` checks

- Every line has text in all the languages, without digits, SSML or markdown, and takes 12 s at most.
- Lines are 1 s apart or more, in every language. The first one starts before second 8.
- Every change of segment has a line that ends there (from 4 s before to 1 s after).
- The zone and the resistance of every segment are said, with [their names](../workout/README.md#zone-and-resistance), in the line that
  announces it or in its first 8 s (30 s in the first segment, where the track is explained).
- Spanish says "los pedales", not "el pedal".
- The first and last 3 s of the track are free, for the transitions between tracks.
- No line repeats the words of another one in the workout.

It also warns when the voice takes less than 20% or more than 55% of the track (65% in the warm-up, which explains the workout), is silent for more than 45 s, or
has no silence of 20 s in a working track (all but the warm-up, the recoveries and the cool down). These limits are a first
guess, to be corrected with the first video. The length of a line is estimated at the pace of `guessTimes()` in `avatar/web/speech.js`; it has
not been compared with a real voice yet.

## Next

`voice/`: one request per line to ElevenLabs with the time of each letter, which `avatar/web/speech.js` already reads for the mouth. Then
check again with the real lengths.
