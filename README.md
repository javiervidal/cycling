# Cycling

A YouTube channel of AI-generated indoor cycling classes: an avatar instructor who talks and pedals,
music, a HUD with zones and timers, and a realistic landscape in the background (Norwegian fjords,
Monument Valley…) that you ride through at the pace of the class. Format reference: Peloton.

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

| Subproject | Directory | Status |
|---|---|---|
| Landscape backgrounds | [`backgrounds/`](backgrounds/README.md) | Presets `norway` and `monument_valley`, both approved |
| Workout script | [`workout/`](workout/README.md) | Class format and validator; first class: Beginner · Norwegian Fjords · Electronic · 30 min. Exporters next |
| Spoken script | `script/` | Pending |
| Voice | `voice/` | Pending |
| Music | `music/` | Pending |
| Avatar | [`avatar/`](avatar/README.md) | Alicia (Meshy, chibi toon) pedals on her spin bike in a three.js viewer; gestures and JSON timeline next |
| HUD | `hud/` | Pending |
| Assembly | `assembly/` | Pending |
| Publishing | `publish/` | Pending |

Directories for pending subprojects don't exist yet; each one is created when its subproject starts.

## Classes

| Level | Key | Duration |
|---|---|---|
| Beginner | `beginner` | 25–30 min |
| Intermediate | `intermediate` | 30–40 min |
| Advanced | `advanced` | 40–50 min |

Every class starts with a **warm-up** track and ends with a **cool down** track.

Music styles (one per class):

| Style | Key |
|---|---|
| Electronic | `electronic` |
| Rock & Metal | `rock_metal` |
| Latin | `latin` |
| Funk & Disco | `funk_disco` |

The warm-up and cool down use **chill** music in the class's style (chill electronic, chill rock, latin chill,
chill funk / nu-disco); the other tracks use the style itself.

## Variants

Each class combines several axes: level, landscape, music style, language and avatar. Not every combination is uploaded: **every video must be unique**, to stay clear of
YouTube's repetitive-content policy. Languages are published as multiple audio tracks of the same video.

## Principles

- **Deterministic:** the same config produces the same result. Randomness always goes through `seed`.
- **MVP → feedback iteration:** each subproject starts as an MVP, a video is generated, feedback is
  collected and the next version builds on it.
- **Look:** realistic landscapes, like a modern rally game, with a stylized toon instructor on top.
- **Assets:** CC0 for third-party ones (Poly Haven, Quaternius); the instructor is made in Meshy (paid plan).
  None are committed: see each subproject's README for how to get them.

## Requirements

- macOS (developed on an M2 Pro)
- Godot 4.7
- Python 3
- ffmpeg
- A modern browser (avatar viewer; it loads three.js from a CDN)
- Blender (only to convert animation libraries)

The Godot window must be visible while rendering backgrounds. `backgrounds/render.py` keeps it on top and checks that the
video has no frozen frames.

## Working on the repo

Conventions, commands and gotchas for contributors and AI agents are in [AGENTS.md](AGENTS.md).
