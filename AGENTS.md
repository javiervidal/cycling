# AGENTS.md

Guidance for AI coding agents working in this repository. Read [README.md](README.md) first for the product
overview; this file covers how to work here.

## Project Overview

### Purpose
Generate AI indoor cycling workouts for a YouTube channel: an instructor avatar pedalling and talking, music,
a HUD, and a realistic landscape background ridden at the pace of the workout.

### Tech Stack
- **Godot 4.7** (GDScript, Movie Maker mode) for the background landscapes.
- **Python 3** (standard library only) for CLI wrappers: rendering, asset fetching, previews.
- **Blender** (headless, `blender -b --python`) for preparing avatar assets (spin bike clean-up, animation FBX to GLB).
- **three.js** (from the jsDelivr CDN, no build step) for the avatar (Alicia) viewer and renderer.
- **ffmpeg** for encoding (H.264 MP4, ProRes 4444 with alpha) and compositing.

### Architecture at a Glance
Everything derives from a **workout script** (JSON list of tracks). Each subproject consumes it independently
and outputs media that is assembled at the end. Each subproject is self-contained in its own top-level directory.

### Key Directories
| Path | What it is |
|---|---|
| `backgrounds/` | Landscape clip generator. `godot/main.gd` is the generator, `render.py` the CLI. |
| `backgrounds/landscapes/` | One JSON per landscape: the assets common to its looks and its six looks (sky, light, map…), each with its own, in use and proposed, and the assets with their rules and authors. `looks.py` checks them. |
| `backgrounds/godot/shaders/` | Terrain, path, grass and impostor shaders. |
| `backgrounds/blender/` | Headless Blender script that prepares the downloaded models. |
| `backgrounds/godot/tools/` | Offline tools (impostor baking). |
| `workout/` | Workout scripts: one JSON file per workout (`workouts/`) and `validate.py` (rules, summary, profile chart). |
| `avatar/` | The instructors (Alicia, Zoe, Naomi, Leo, Max and Ken, all with a model) and their spin bike. |
| `avatar/web/` | three.js viewer: loads Alicia, pedals on the bike (`ride.js`), talks (`mouth.js`, `speech.js`), retargets the Quaternius clips (`retarget.js`), renders with alpha. |
| `avatar/blender/` | Headless Blender scripts (animation FBX to GLB, spin bike clean-up, edges of the characters' tops). |
| `avatar/characters/` | One avatar each: facts (`<id>.json`) and the prompt that describes the final character (`<id>_prompt.txt`, 800 characters at most), and how Alicia was made (`alicia.md`). |
| `music/` | Songs based on public-domain book chapters: `songs/<book>/<song>/` holds `song.json` (the brief, and the Suno style and excluded styles written from it), `lyrics.txt` (English) and `lyrics.es.txt` (its Spanish translation); `books/<book>/book.json` holds each book and its chapters (`books.py`); `sync.py` turns the WAV dropped there into `audio.flac` and uploads it to Cloudflare R2. |
| `script/` | What the instructor says: `scripts/<workout>/` has one JSON per track, `voices/` the personality and ElevenLabs voice of each avatar, `check.py` the rules and the timeline. |
| `.claude/skills/cycling-script/` | Skill: writes the instructor's lines of a track, timed to its song and ready for ElevenLabs. |
| `.claude/skills/cycling-lyrics/` | Skill: writes or rewrites only the lyrics of a song (English, and their Spanish translation). Needs a complete `song.json`. |
| `.claude/skills/cycling-suno/` | Skill: makes a whole song for a track of a workout, and links it to the track: brief (genre from `music/sounds.json`), lyrics (through `cycling-lyrics`), style and excluded styles. Then it creates the song in Suno, through its connector. |
| `studio/` | Cycling Studio, the general app of the project (`serve.py` + `web/`), over the files of the other subprojects. Today: workouts, tracks and songs, what the instructor says, the books, the backgrounds with their looks and assets, the avatars with their 3D view, analyzing a song and adapting the script. The video subprojects get their place here too: do not make separate apps for them. |

Planned subprojects (`voice/`, `hud/`, `assembly/`, `publish/`) do not exist yet.
Create the directory only when that subproject starts.

## Setup

### Prerequisites
- macOS (developed on an M2 Pro)
- Godot 4.7 at `/Applications/Godot.app` (or set `GODOT_BIN`)
- Python 3, ffmpeg, Blender (only for `avatar/blender/`)

### Installation
```bash
python3 backgrounds/fetch_assets.py   # CC0 Poly Haven assets, Godot import and distant-tree impostors
```
The avatars' GLB models (Meshy exports, the spin bike, the Quaternius clips) and their pictures are not in git: `python3 avatar/sync.py pull`
downloads them from the `cycling-avatar` R2 bucket. See [avatar/README.md](avatar/README.md#assets-not-in-git).

### Environment Variables
| Variable | Default | Use |
|---|---|---|
| `GODOT_BIN` | `/Applications/Godot.app/Contents/MacOS/Godot` | Godot executable used by the render scripts |
| `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET` | none | Cloudflare R2 bucket for the music audio (`music/sync.py`); can also go in the git-ignored `music/r2.env` |
| `SKETCHFAB_API_TOKEN` | none | Account that downloads the Sketchfab models (`backgrounds/sketchfab.py`); can also go in the git-ignored `backgrounds/sketchfab.env` |
| `GLB_BUCKET` | `cycling-avatar` | R2 bucket for the avatars' GLB models and pictures (`avatar/sync.py`, with the same credentials) |
| `VIDEO_BUCKET` | `cycling-backgrounds` | R2 bucket for the backgrounds of the workouts (`backgrounds/r2.py`, with the same credentials) |

### Local Services and Dependencies
- Studio: `python3 studio/serve.py`, port 8766 (`studio` in `.claude/launch.json`). Local only; it needs internet just to add books and to upload songs to R2.
- Avatar viewer: static server on port 8765 (`toon-viewer` in `.claude/launch.json`). It needs internet for the CDN.

## Common Commands

### Build
There is no build step. `backgrounds/render.py` runs the Godot project in a window (it cannot run headless).

### Run / Dev Server
```bash
python3 studio/serve.py                                           # the studio: http://localhost:8766
python3 -m http.server 8765 --bind 127.0.0.1 --directory avatar   # avatar viewer: http://localhost:8765/web/
```

### Render
```bash
# Background clip
python3 backgrounds/render.py --preset norway --duration 60 --speed 28 --seed 3 --out backgrounds/out/norway.mp4
# Background of a track of a workout
python3 backgrounds/track.py <workout> "Track 2" [--from 239 --duration 12]   # without a track, all of them: a night
# Route map for iterating (PNG + JSON)
python3 backgrounds/render.py --preset monument_valley --duration 2400 --speed 27 --seed 7 --map --out backgrounds/out/map_monument_valley
```

### Looks of the backgrounds
```bash
python3 backgrounds/looks.py   # check backgrounds/landscapes/ and list the looks
python3 backgrounds/looks.py find 1c8db33   # the asset with this id: the owner names assets by their id in the chat
python3 backgrounds/looks.py use 1c8db33 <look>|common [--undo]   # put it in use in a look or in all of them, or back in the proposed ones
python3 backgrounds/looks.py ids   # after adding assets: gives them their id
python3 backgrounds/sketchfab.py 1c8db33   # download the Sketchfab model with this id (--info: only its license and size)
python3 backgrounds/thumbs.py  # fetch the missing pictures of the assets, for the studio
```

### Backgrounds in R2
```bash
python3 backgrounds/r2.py push <workout> ["Track 2"]   # upload the finished backgrounds; also pull and status
```

### Workout scripts
```bash
python3 workout/validate.py workout/workouts/<workout>.json   # check a workout, summary + out/<id>/profile.svg
```

### Spoken script
```bash
python3 script/check.py <workout> [--track "Track 2"] [--prompt es]   # rules and timeline, or the text for ElevenLabs
```

### Avatar models
```bash
python3 avatar/sync.py         # new or changed GLBs and pictures -> cycling-avatar bucket, versions in avatar/glb.json
python3 avatar/sync.py pull    # download the files missing here
python3 avatar/render_intro.py # video that presents the instructors, drawn in the browser -> avatar/out/intro/instructors.mp4
```

### Music
```bash
python3 music/sync.py          # new WAVs in song dirs -> audio.flac, upload to R2, record in song.json
python3 music/sync.py check    # validate every song.json, lyrics.txt and lyrics.es.txt
python3 music/books.py add <Project Gutenberg link>   # store a book and the list of its chapters
python3 music/analyze.py <book>/<song>   # real duration, tempo and phases of the song
python3 workout/fit.py workout/workouts/<workout>.json --track "Track 1" [--apply]   # adapt a track to its song
python3 studio/serve.py        # the same on a page: http://localhost:8766
```
Making a song (`/cycling-suno <workout> "<track>"`, Suno, analysis, sync): see the workflow in
[music/README.md](music/README.md#workflow-making-a-song). When the fields of `song.json` change, update together its
tables in that README, `problems()` in `music/sync.py`, the two skills and the studio.

### Offline Tools
```bash
/Applications/Godot.app/Contents/MacOS/Godot --path backgrounds/godot -s tools/bake_impostors.gd   # after changing the tree model
blender -b --python backgrounds/blender/prepare_models.py   # Sketchfab models of norway -> <name>_ready: size, front, ground, lighter scans
blender -b --python avatar/blender/anim_fbx_to_glb.py -- <in.fbx> <out.glb>   # FBX animation library -> GLB clips
blender -b --python avatar/blender/clean_edges.py -- <id>_rigged_meshy.glb <id>_rigged.glb   # clean neckline and armholes of a Meshy model
```

### Test / Lint / Type Check
None set up yet. See **Testing**.

## Code Conventions

### Language and Style
- **Everything committed is in English**: code, comments, READMEs, commit messages, config keys. The only
  exceptions are `lyrics.es.txt`, the Spanish translation of a song, and the Spanish text of the spoken scripts.
- Python: standard library only, `argparse` CLIs with a module docstring showing example invocations,
  `pathlib` for paths, `ROOT = pathlib.Path(__file__).resolve().parent`.
- GDScript: Godot 4 typed syntax where practical; the generator lives in a single `main.gd` per project.

### Naming
- Presets are lowercase landscape names (`norway`, `monument_valley`).
- Config keys are snake_case with units in the name (`duration_s`, `speed_kmh`, `grade_pct`, `cadence_rpm`, `start_m`).

### File and Module Organization
- One self-contained directory per subproject with its own `README.md`.
- Generated output goes to `<subproject>/out/`; downloaded assets to `<subproject>/assets/` or `godot/assets/`.

### Determinism
- The same config must produce the same output. All randomness goes through `seed`.
- Every rendered background `.mp4` is saved with its `.json` config next to it.

### Error Handling
Scripts exit non-zero on failure. Render wrappers must detect frozen, blurred or missing frames and fail loudly rather
than produce a broken video.

### Comments and Documentation
- When adding a flag, preset or override, update the subproject README in the same change.
- Record dropped approaches under "Tried and dropped" in the subproject README, with the reason.

## Testing

### Test Strategy
No automated tests yet. Verification is visual: render a short clip or a still and look at it.

### Verifying a Change
- Workout: run `validate.py` on the workout and look at `profile.png`.
- Studio: load it via the `studio` preview and check the console. Test *Adapt script* on a copy of a workout.
- Backgrounds: render a short clip (≈10–15 s), or use `--map` for route/layout changes.
- Avatar: load the viewer via the `toon-viewer` preview, check the console for errors and look at Alicia.

### What Must Pass Before Committing
- The touched render path runs end to end without errors.
- Output is deterministic: rendering twice with the same seed gives the same result.

## Architecture Notes

### Core Domain Concepts
- **Workout script**: a workout JSON (header, tracks, segments with position, cadence, zone and grade). Format and
  rules in [workout/README.md](workout/README.md).
- **Workout format**: levels (keys `beginner`, `intermediate`, `advanced`, with their duration ranges), mandatory
  warm-up and cool down tracks with chill music, and the four music styles (`electronic`, `rock_metal`, `latin`,
  `funk_disco`) are defined in [README.md](README.md#workouts). Validate against them; ask before changing them.
- **On the beat**: climbs are ridden with one pedal stroke per beat (`music.on_beat`, cadence = half the BPM) and the
  instructor announces it. Rules in [workout/README.md](workout/README.md#riding-on-the-beat).
- **Track**: one segment of a workout. One background clip per track; no landscape continuity between tracks is required.
- **Route**: a continuous path (~18 km for a 40-minute workout); each track starts at `start_m` along it.
- **Variants**: level, landscape, music style, language, avatar. Every published video must be unique.

### Data Flow
Workout JSON → per-subproject generators → media files (MP4 / alpha MOV / audio) → assembly → publishing.

### External Integrations and APIs
- Poly Haven (CC0 assets, fetched by script)
- Project Gutenberg (books: information, text and cover)
- Suno (Pro plan; songs created and downloaded through its official connector for Claude, or by hand), Cloudflare R2 (music audio storage, S3 API)
- Quaternius Universal Animation Library (CC0 clips), Meshy (paid image-to-3D and rigging, manual export)
- Planned: ElevenLabs (voice), YouTube (multi-language audio tracks)

### Known Gotchas
- **The Godot window must stay visible while rendering.** If another window covers it, macOS stops drawing it
  and frames freeze. `render.py` uses always-on-top and checks for repeated frames. Do not remove either.
- Godot sometimes draws a tiny, upscaled window: frames come out blurred but not frozen. `render.py` checks
  blur per frame and re-renders (`--retries`).
- Norway renders at ≈0.4 s per frame on an M2 Pro, because every tree is 3D and drawn at double resolution (10 s clip ≈ 2.5 min, a
  30-minute workout ≈ 6 h). Keep test clips short: half a second is enough for a still.
- Trees are baked impostors beyond `impostor_dist` (Norway has none): changing the tree model requires re-running `bake_impostors.gd`.
- Formation ids in Monument Valley maps depend on `seed`.
- Quaternius clips are made for Quaternius' mannequin; Alicia (Meshy/Mixamo-style rig, A-pose, chibi
  proportions) gets them through `avatar/web/retarget.js`, which needs `Mannequin_F.glb` as the source.
- The avatars' rigs have no face shape keys. Their eyes are painted into the texture; `avatar/web/eyes.js` moves the irises and blinks
  in the shader, from the irises measured by hand in `characters/<id>.json`, and `mouth.js` opens the mouth along the line between the
  lips (`mouth` there): a new export of a model needs both measured again.
- The browser caches the viewer's modules: after editing them, reload without cache.

## Workflow

### Branching
Work directly on `main`: no feature branches (the owner's choice).

### Commit Messages
English, imperative, short subject.

### Pull Requests
TODO: define review expectations once there is more than one contributor.

### CI/CD
None yet.

## Boundaries

### Always Do
- Keep output deterministic and seed-driven.
- Update the subproject README when behaviour or CLI flags change.
- When the owner gives a rule for an asset of a background ("sheep in herds of 5 to 10"), write it in its `rules` in `backgrounds/landscapes/`:
  see [Rules of the assets](backgrounds/README.md#rules-of-the-assets).
- Use only assets with an approved license: CC0, MIT, Megascans (Fab Standard License), Blendkit's Royalty Free
  or CC-BY. Ask before using any other, CC-BY-NC, CC-BY-SA and CC-BY-ND included.
- Add every asset or tool that ends up in a video to [CREDITS.md](CREDITS.md) in the same change that starts using it, whatever its
  license: the credits at the end of each video are written from it. CC-BY assets also go in its CC-BY table.
  Assets of a landscape also go in `backgrounds/landscapes/<landscape>.json`, with their authors.

### Ask First
- Adding a dependency (pip package, npm package, new external service or paid tool).
- Changing the look of an approved preset (Norway and Monument Valley are approved).
- Changing the art direction of the avatar. It has been decided and reversed several times, so confirm the current target.
- Long renders (more than a few minutes).

### Never Do
- Commit downloaded assets, renders or large binaries (`assets/`, `out/`, `.godot/`).
- Publish, share or sell the source files of Megascans or Blendkit assets, modified or not: Megascans' license forbids redistributing
  them on their own, and Blendkit's reselling them.
- Use assets whose license forbids use in the EU/UK (e.g. Hunyuan3D) or requires terms that were not approved.
- Switch engines (e.g. to Unreal) without an explicit decision.

### Files and Directories Not to Touch
- `backgrounds/godot/assets/`, `avatar/assets/`: managed by fetch scripts or manual download.
- `*.uid`, `*.import`: generated by Godot.

### Generated Code
None.

## Security

### Secrets Handling
No secrets in the repo. Future API keys (ElevenLabs, Suno, YouTube) go in environment variables or a git-ignored
file, never in configs or code.

### Authentication and Authorization
N/A for now.

### Sensitive Data
None.

## Performance

### Hot Paths
- `backgrounds/godot/main.gd`: terrain, vegetation and formation generation; Norway's 3D trees.
- Avatar rendering: alpha frames from the viewer, then ffmpeg compositing.

### Known Constraints
Target output is 1920x1080 at 30 fps. Renders happen on a single Mac, so keep 40-minute workouts feasible overnight.

## Dependencies

### Adding New Dependencies
Prefer the standard library and existing tools (Godot, Blender, ffmpeg). Ask before adding anything else.

### Pinned or Forbidden Packages
- Godot 4.7 (`backgrounds/godot/project.godot` declares the `4.7` feature).
- three.js 0.170.0 from the jsDelivr CDN (import map in `avatar/web/index.html`).

## Deployment

### Environments
Local only.

### Release Process
TODO: publishing pipeline (`publish/`) not built yet. Videos are published to YouTube with one audio track per language.

### Rollback
N/A.

## Troubleshooting

### Common Errors
- Frozen frames in the output: the Godot window was covered or minimized. Re-render with the window visible.
- Godot not found: set `GODOT_BIN`.
- Missing textures or models: run `fetch_assets.py` or download the avatar assets.

### Debugging Tips
- Use background `overrides` for quick checks (e.g. `"debug_look_sun": true`, `"sun_az": 180`).
- Use `--map` to inspect a whole route before rendering clips.

## References

### Internal Docs
- [README.md](README.md), [workout/README.md](workout/README.md), [backgrounds/README.md](backgrounds/README.md), [avatar/README.md](avatar/README.md),
  [avatar/web/README.md](avatar/web/README.md)
- Character brief: `avatar/characters/alicia.md`, `alicia.json`

### External Docs
- Godot Movie Maker: https://docs.godotengine.org/en/stable/tutorials/animation/creating_movies.html
- Poly Haven license: https://polyhaven.com/license
- Fab Standard License (Megascans): https://www.fab.com/eula
- Blendkit licenses (Royalty Free and CC0): https://www.blenderkit.com/docs/licenses/
- Quaternius Universal Animation Library: https://opengameart.org/content/universal-animation-library

### Owners and Contacts
TODO
