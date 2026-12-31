# Cycling

A YouTube channel of AI-generated indoor cycling workouts: an avatar instructor who talks and pedals,
music, a HUD with zones and timers, and a realistic landscape in the background (Norwegian fjords,
Monument Valley…) that you ride through at the pace of the workout. Format reference: Peloton.

## Pipeline

Everything comes from a **workout script** (JSON): a list of tracks with duration, intensity,
cadence, grade and work method. Each piece is generated from it independently, and they are
assembled at the end:

```
                 ┌─► spoken script ──► voice (ElevenLabs) ─┐
                 ├─► avatar on the bike ───────────────────┤
workout script ──┼─► backgrounds (Godot) ──────────────────┼─► assembly ─► publishing
                 ├─► music (Suno prompts) ─────────────────┤
                 └─► HUD ──────────────────────────────────┘
```

### The order of the steps

| Step | Needs | Gives |
|---|---|---|
| 1. Music | the workout script | the final, exact length of each track and of the workout |
| 2. Backgrounds | the music | one clip per track, rendered at night |
| 3. Voices | the music | the spoken script of each track, and its audio in every language |
| 4. Avatars | the voices | the instructor on the bike, one clip per track, with the mouth and the gestures synced with the voice |
| 5. Assembly | all of the above | the final video: the tracks with their HUD, which is generated here, the [transitions and the credits](#transitions-and-credits-planned) |

The **HUD** is deterministic, like the backgrounds: it is drawn by code from the workout JSON, without AI, so the same workout always
gives the same HUD. Besides the zones and the timers, it shows the distance as the rider advances, in the track and in the whole workout: the
[speed of the background](backgrounds/README.md) over time (`speed_kmh` and `meters` in `backgrounds/track.py`), so the number and the landscape move together.

The studio shows the step each workout is in as its [status](studio/README.md#the-list-of-workouts).

The **studio** is the app where all of it comes together. From the root of the repo:

```bash
python3 studio/serve.py     # then open http://localhost:8766; stop it with Ctrl+C
```

Today it covers the scripts and the music; the videos come next (see [studio/README.md](studio/README.md)).

How a workout gets made, with what exists today:

1. **Write the workout** in `workout/workouts/<workout>.json`: tracks and segments, and the music each track needs (BPM and
   energy). Check it with `python3 workout/validate.py`.
2. **Make a song per track**: in Claude Code, `/cycling-suno <workout> "<track>"` writes everything that Suno needs and links the
   song to the track (`/cycling-lyrics <path>` changes only the words). It also creates the song in Suno, through its connector;
   you choose the version. Then `python3 music/sync.py` to store the audio. Every step is in [music/README.md](music/README.md#workflow-making-a-song).
3. **Measure the song** with `python3 music/analyze.py <book>/<song>`: its exact length, its tempo and where its energy
   changes ([what it does](music/README.md#analyzepy)).
4. **Adapt the track to the song** with `python3 workout/fit.py`: the script always follows the real song, because Suno
   never follows the script exactly ([how](workout/README.md#adapting-a-track-to-its-song)).
5. **Review it in the studio** : script and song on one timeline. Steps 3 and 4 can be done
   there too.
6. **Render the background** of each track with `python3 backgrounds/track.py <workout> "<track>"`, and
   keep it in R2 with the cloud button of the studio or `backgrounds/r2.py` ([how](backgrounds/README.md#in-r2)). Voice, HUD, assembly and publishing are
   still to come.

| Subproject | Directory | Status |
|---|---|---|
| Landscape backgrounds | [`backgrounds/`](backgrounds/README.md) | Presets `norway` and `monument_valley`, both approved |
| Workout script | [`workout/`](workout/README.md) | Workout format, validator and `fit.py` (adapts a track to its real song); first workout: Beginner · Norwegian Fjords · Electronic · Zoe. Exporters next |
| Studio | [`studio/`](studio/README.md) | The app for making the workouts: scripts, songs and avatars today, videos next. Start it with `python3 studio/serve.py` |
| Spoken script | [`script/`](script/README.md) | Format, checker and the `cycling-script` skill; the eight tracks of the first workout are written, not recorded yet |
| Voice | `voice/` | Pending |
| Music | [`music/`](music/README.md) | The books (public domain, from Project Gutenberg) and their chapters, and the songs about their chapters: brief, lyrics and Suno prompt in git (the `cycling-lyrics` and `cycling-suno` skills write them), audio (FLAC) in Cloudflare R2 via `sync.py`; first song: Green Light (Gatsby, ch. 1) |
| Avatar | [`avatar/`](avatar/README.md) | The six instructors (Meshy, chibi toon) pedal on their spin bike in a three.js viewer; gestures and JSON timeline next |
| HUD | `hud/` | Pending |
| Assembly | `assembly/` | Pending |
| Publishing | `publish/` | Pending |

Directories for pending subprojects don't exist yet; each one is created when its subproject starts.

## Workouts

| Level | Key | Duration |
|---|---|---|
| Beginner | `beginner` | 25–30 min |
| Intermediate | `intermediate` | 30–40 min |
| Advanced | `advanced` | 40–50 min |

Every workout starts with a **warm-up** track and ends with a **cool down** track.

The tracks between them last about the same, around 3:30 each. Only the warm-up, the recoveries and the cool down have a length
of their own. The last track before the cool down is always calmer than the ones before it, never a fast one, but still lively:
an easy flat in zones 2-3, at 90 rpm at most. Its music is asked for at 124 BPM at most; if the song comes out faster, up to about 130 BPM, it is
ridden with less resistance.

The **cool down only goes down**, the song and the script: no section is louder, and no segment harder or faster, than the one before it.

Music styles (one per workout):

| Style | Key |
|---|---|
| Electronic | `electronic` |
| Rock & Metal | `rock_metal` |
| Latin | `latin` |
| Funk & Disco | `funk_disco` |

The warm-up and cool down use **chill** music in the workout's style (chill electronic, chill rock, latin chill,
chill funk / nu-disco); the other tracks use the style itself.

**Climbs are ridden on the beat**: one pedal stroke, right or left, on every beat of the song, and the instructor says so
("we match the beat in this song"). In the other tracks the cadence is free and the music only gives energy. Rules in
[workout/README.md](workout/README.md#riding-on-the-beat).

## Transitions and credits (planned)

Both are made in the assembly, which does not exist yet.

**Transitions**: a bumper of about 2 s that covers the last second of a track and the first one of the next, maybe on a solid colour, with only a summary of the next track. The data is
in the workout: `name`, `type`, `work_method`, length and highest zone. In so little time only two or three of them can be read.

- There is always music: the end of one song and the start of the next are heard under the bumper.
- The bumper is drawn over the tracks and adds no time, so nothing has to be moved: the video lasts as long as its tracks plus the credits.
- The instructor is already silent in the first and last 3 s of every track (`EDGE` in `script/check.py`), so no line is covered.
- To decide: the colour, the exact length, and whether the two songs are crossfaded.

**Credits**: 10-15 s at the end of every video, on solid black. The music is the same in all the videos (to be made) and the text is
different: it lists the resources that the video uses. They are recorded in [CREDITS.md](CREDITS.md).

## Variants

Each workout combines several axes: level, landscape, music style, language and avatar. Not every combination is uploaded: **every video must be unique**, to stay clear of
YouTube's repetitive-content policy. Languages are published as multiple audio tracks of the same video.

## Principles

- **Deterministic:** the same config produces the same result. Randomness always goes through `seed`.
- **MVP → feedback iteration:** each subproject starts as an MVP, a video is generated, feedback is
  collected and the next version builds on it.
- **Look:** realistic landscapes, like a modern rally game, with a stylized toon instructor on top.
- **Assets:** third-party ones are CC0 (Poly Haven, Quaternius), MIT, Megascans (Fab Standard License), Blendkit (Royalty Free) or CC-BY,
  whose authors are in [CREDITS.md](CREDITS.md), in the credits and in the description of each video; the instructor is made in Meshy (paid plan).
  None are committed: see each subproject's README for how to get them.

## Requirements

- macOS (developed on an M2 Pro)
- Godot 4.7
- Python 3
- ffmpeg
- A modern browser (avatar viewer; it loads three.js from a CDN)
- Blender (only to prepare avatar assets: the spin bike and the animation library)

The Godot window must be visible while rendering backgrounds. `backgrounds/render.py` keeps it on top and checks that the
video has no frozen frames.

## Working on the repo

Conventions, commands and gotchas for contributors and AI agents are in [AGENTS.md](AGENTS.md).
