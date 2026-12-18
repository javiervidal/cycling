# Class Studio

A local page that puts each class next to its real songs: every class and how far along it is, the script of each
track, the accepted song, and a control to measure the song and adapt the script to it.

```bash
python3 studio/serve.py     # http://localhost:8766 (or the `studio` preview in .claude/launch.json)
```

It reads the JSON files in `workout/classes/` and `music/songs/` and keeps no data of its own. Edit the files or run
the scripts as usual: the page notices within 2 seconds. Standard-library Python and plain JavaScript, no build step.

## What it shows

- **Classes**, grouped by stage, worked out from the files:

  | Stage | Meaning |
  |---|---|
  | Not started | no track has a song |
  | In progress | some tracks have a song |
  | Music ready | every track has a song, the script is adapted to all of them and the class passes `validate.py` |
  | Cannot be read | the JSON is broken; the page shows the error |

  There is no "finished" stage yet: it needs the subprojects that do not exist (voice, HUD, assembly).
- **The whole class**: zones over time, one column per track. Click a track to open it.
- **A track**: the song's phases, level and tempo above the script, on the same time axis, so it is easy to see
  whether an effort lands on a change in the music. Press *Play song* (or the space bar) to hear it with a playhead;
  click the song to jump. Tracks [ridden on the beat](../workout/README.md#riding-on-the-beat) have an *On the beat* pill.
- **Song and Script**: in the chart and in the tables, *Song* is the script the song asks for and *Script* is the one in
  the class file. When they are the same, *Script* is not repeated: it shows a green check.
- **The song**, in two blocks:
  - *Brief*: what the song must be (category, book and chapter, with a link to the book if it has `reference.url`, the track it is written for, sound, what to avoid,
    structure). Suno never sees it.
  - *For Suno*: what `/cycling-suno` wrote from the brief. The options to set are blue pills (vocal gender, from
    `sound.vocal_gender`, and duration, from `target_duration_s`); the styles and the exclude styles have a copy button.
- **The lyrics**, in English and Spanish side by side: one block per section, each line next to its translation. *Copy
  lyrics* copies the English ones with their section tags.

## Controls

| Control | Does | Same as |
|---|---|---|
| Analyze song | if there is a new WAV in the song's directory, converts it and records it in `song.json` as the song's audio; then measures the song (about 10 s) and writes `analysis.json` ([what it does](../music/README.md#analyzepy)) | `python3 music/sync.py push <song> --no-upload` and `python3 music/analyze.py <song>` |
| Adapt script | writes the previewed script to the class file | `python3 workout/fit.py … --apply` |

**To change the audio of a song**, replace the WAV in its directory: the page says there is new audio and offers to analyze
it. It does not upload anything: for that, run `music/sync.py`. Errors are shown as red pills.

*Adapt script* is refused when the result breaks a class rule, or when the file changed after the preview. To undo
it, use git.

The server only listens on this computer and only answers its own page, because its calls write files.
