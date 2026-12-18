# Cycling Studio

The app for making the classes, from the script to the finished video. It is a local page over the files of the other
subprojects, and each of them gets its place here as it is built.

| Part | Status |
|---|---|
| Classes and their scripts | Done |
| Music: songs, lyrics, Suno prompts, analysis, adapting the script | Done |
| Videos: backgrounds, avatar, voice, HUD, assembly, publishing | Not started |

## Start it

From the root of the repo:

```bash
python3 studio/serve.py
```

Then open http://localhost:8766. Stop it with Ctrl+C. It needs Python 3, and ffmpeg to analyze songs; there is nothing to
install or build.

If the port is taken, the studio is probably running already (Claude Code starts it with the `studio` preview of
`.claude/launch.json`): open the same address, or use another port with `--port 9000`.

## How it works

It reads the JSON files in `workout/classes/` and `music/songs/` and keeps no data of its own. Edit the files or run
the scripts as usual: the page notices within 2 seconds. Standard-library Python and plain JavaScript, no build step.

## What it shows

The sidebar on the left has the main sections. Today there is one, **Sessions**: the classes of `workout/classes/`, one
session per file. A new section is one more entry in `SECTIONS` of `web/app.js`, plus its page.

### The list of sessions

A table with the length of each session, how many of its tracks have a song and are adapted to it, and its status. It
shows 50 sessions per page, sorted by title. Click a row to open the session.

- **Search**: finds the sessions with all the words in the title or the file name.
- **Filters**: level, music, landscape and status. They add up with the search. The search, the filters and the page are
  in the URL, so *Back* and bookmarks keep them.
- **Status**, worked out from the files:

  | Status | Meaning |
  |---|---|
  | Not started | no track has a song |
  | In progress | some tracks have a song |
  | Music ready | every track has a song, the script is adapted to all of them and the class passes `validate.py` |
  | Cannot be read | the JSON is broken; open the session to see the error |

  A red *Breaks its rules* pill marks the classes that do not pass `validate.py`. There is no "finished" status yet: it
  needs the subprojects that do not exist (voice, HUD, assembly).

### A session

- **The whole class**: zones over time, one column per track. Click a track to open it.
  Above each one is its status; point at it to see the detail:

  | Status | Meaning |
  |---|---|
  | Pending | something is missing before the script follows a real song: the song, its audio, the analysis or the adaptation |
  | Adapted | the song is on this computer, analyzed, and the script is adapted to it. The cloud button uploads it to R2 |
  | Synced | adapted, and the song is in R2 (`audio.uploaded` in its `song.json`) |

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
| Cloud button of an adapted track | uploads the song to R2 and records it in `song.json`. If R2 has another audio for the song, it asks before replacing it for good | `python3 music/sync.py push <song>`, with `--replace` if you accept |

**To change the audio of a song**, replace the WAV in its directory: the page says there is new audio and offers to analyze
it. Analyzing does not upload anything: for that, use the cloud button. Uploading needs internet and the [R2 credentials](../music/README.md#r2-setup-once). Errors are shown as red pills.

*Adapt script* is refused when the result breaks a class rule, or when the file changed after the preview. To undo
it, use git.

The server only listens on this computer and only answers its own page, because its calls write files.
