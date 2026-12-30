# Backgrounds

Deterministic generator of realistic backgrounds with Godot 4: a narrow dirt path moving through a landscape with
photographic PBR textures, an HDRI sky, 3D trees and rocks, and grass in the wind.
One clip per track; same config ⇒ same video; different `seed` ⇒ different landscape.

```bash
python3 fetch_assets.py   # once: CC0 Poly Haven assets into godot/assets (not in git), Godot import, tree impostors
python3 render.py --preset norway   --duration 60 --speed 28 --seed 3 --out out/norway.mp4
python3 render.py --preset monument_valley --duration 60 --speed 0:22,30:30,60:24 --grade 0:2,20:6,56:6,60:0 --seed 7 --out out/climb.mp4
```

## From a workout

```bash
python3 track.py beginner_norway_electronic_30 "Track 2"                            # the whole track, into out/<workout>/
python3 track.py beginner_norway_electronic_30 "Track 2" --from 239 --duration 12   # a piece of it
python3 track.py beginner_norway_electronic_30                                      # every track, one after another: a night
```

`track.py` writes the config of a track from its segments and calls `render.py`. If the workout changes, run it again. Its rules:

- **Speed**: cadence × 0.31 km/h, less 1 km/h per % of grade (90 rpm on the flat is 28 km/h; 63 rpm at 4%, 15.5 km/h).
- **Climbs** (`type: climb`) are drawn 5 times steeper than the workout says, 25% at most, with a level camera (`cam_level`), and go flat
  6 s before the end: the summit.
- **Recoveries** go downhill, with a negative grade in the workout. They are also drawn 5 times steeper (-3% as -15%), with the level camera,
  after 4 s on the flat.
- The other tracks have their real grade and the camera that tilts.
- `hills` is 3 m in every track, so that the path goes where the workout says.
- Changes of grade and speed take 3 s, centred on the change of segment.
- Each track starts about where the one before ended (`start_m`), so no two show the same place.

Godot writes a temporary AVI, about 0.5 GB per minute, that cannot be over 4 GB: about 8 minutes.

## A clip by hand

Per-track parameters: `preset`, `seed`, `duration_s`, `speed_kmh` (fixed or keyframes `[[t, kmh], …]`),
`grade_pct` (fixed or keyframes `[[t, %], …]`, joined by straight lines), `cadence_rpm`, `start_m`, and `clip_from_s` (`--from`): the
second of the track where the clip starts, to render only a piece of it at its real place and height. `overrides` can change any preset value from the JSON
(e.g. `"sun_az": 180` puts the sun right behind; `"debug_look_sun": true` points the camera at the sun).
Each `.mp4` is saved with its `.json` next to it; `--config out/norway.json` renders from such a file (the only way
to pass `overrides`).

Presets: `norway` (fjord with a modern rally-game look: tight bends, a fence and a power line by the path,
knolls and forest clumps in the middle distance, forested slopes and snowy ranges far away) and `monument_valley`
(Monument Valley-style desert floor: buttes, spires and mesas whose walls are their own meshes —irregular outline,
ledges, grooves— on debris taluses; same rally look: tight bends, sandstone knolls in the middle distance, haze,
grade and camera lean, but no fence or power line).

Keys behind this look, all off by default and usable from `overrides` in any preset:

| Key | Effect |
|---|---|
| `bends_a`, `bends_l` | tight, frequent bends (amplitude and wavelength in m) on top of `meander`/`curvy`/`slalom_a` |
| `knolls_h`, `knolls_l` | hillocks 15–80 m from the path (mountain side only; both sides in the desert): a middle plane that hides the path behind bends |
| `impostor_dist` | meters up to which trees are 3D; beyond, a photo of the tree. `norway` has 0: every tree is 3D |
| `supersample` | the scene is drawn this many times larger on each side and reduced: 2 in `norway`, so that distant 3D trees come out clean |
| `forest_clump`, `tree_near`, `tree_min_off`, `tree_clearance` | trees in clumps with clearings; share of trees near the path; minimum distance; no crowns over the path and full size only beyond ~90 m |
| `foliage_scissor` | tree and bush foliage as an alpha cutout (alpha-to-coverage) instead of alpha blend: no streaks in dense stands |
| `seat_props` | rocks and bushes sink to the lowest ground under them, so they never float on slopes or lake banks |
| `bush_shoots` | total of shoots per bush, by model (`{"shrub_02": 8}` in `norway`): with one, the shrub is a bare twig |
| `bush_lod_bias` | how far bushes keep their full mesh (40 in `norway`): simplified by Godot, they lost stems and leaves, and filled in as the camera came close |
| `fence_drop` | wooden rail fence on the water side of the path wherever the bank drops more than this many meters within 15 m (4.5 m: about a third of the route); none on flat stretches |
| `rock_max_slope` | steepest ground, in degrees, where a rock can lie (20 in `norway`; without it, up to about 53) |
| `power_line` | share of the route with a wooden power line (poles every 45 m, sagging wires). `norway` has 1, all of it; no tree stands in the wires |
| `saturation`, `contrast`, `vignette`, `glow`, `fog_aerial` | grade: punchier colors, darker corners, bloom, bluer distance |
| `green_line` | height (m) below which mountain slopes read as forest from a distance; rock only on cliffs |
| `cam_level` | how level the camera stays on a slope: 0 (default) tilts with the path, which hides the grade; 1 looks at the horizon, so a climb rises ahead |
| `lean` | the camera rolls into bends, as a share of a real bike's lean (capped at ±5°) |

## The 12 landscapes

The channel plans 72 videos (6 instructors × 4 music styles × 3 levels) on 12 landscapes, each with different looks: seed, sky, light,
season. A new landscape is a lot of work; a new look is mostly settings. Their names in the titles of the workouts, and
the key that each preset must have, are in `LANDSCAPES` of `workout/validate.py`; `track.py` refuses the ones that are not built.

| # | Landscape | State | What it needs |
|---|---|---|---|
| 1 | Norwegian Fjords | preset `norway` | |
| 2 | Monument Valley | preset `monument_valley` | |
| 3 | Scottish highlands | planned | grass, rocks, stone walls |
| 4 | Snowy Lapland | planned | snow materials, firs |
| 5 | Volcanic Iceland | planned | dark rock, moss |
| 6 | Autumn forest | planned | oak, ash and aspen (EZ-Tree) |
| 7 | Tuscany | planned | cypresses, olive trees |
| 8 | Sahara dunes | planned | sand, date palms |
| 9 | Corsica coast | planned | asphalt road about 100 m above the sea, low stone wall, red cliffs, dense scrub, turquoise water by the shore |
| 10 | African savanna | planned | acacias, dry grass |
| 11 | Tropical coast | planned | palms, coastal rocks |
| 12 | Japan in blossom | planned | cherry trees |

In reserve: Guilin (limestone towers by a river), the Moon, Namaqualand in flower. Dropped: the Arizona desert, too close to Monument Valley.

## Route map for iterating

```bash
python3 render.py --preset monument_valley --duration 2400 --speed 27 --seed 7 --map --out out/map_monument_valley
```

With `--duration 2400` it covers a 40-minute workout (~18 km at 27 km/h). It produces:
`_satellite.png` (realistic top-down view of the whole route, with km and ids), `_aerial_kmNN.png` and
`_aerial_kmNN_ids.png` (drone view every 3 km), `_view.png` (the rider at the start) and `_formations.json`.
Each track of the workout is a stretch of the same route: `--start 4500` (meters) starts the clip at km 4.5.
The drone camera can be adjusted with `"aerial": [x_rel, height, z_rel, look_z_rel]`. To edit formations:

```json
"overrides": {
  "formations_edit": {"5": {"H": 500}, "1": {"remove": true}},
  "formations_add": [{"type": "spire", "x": -300, "z": 900, "H": 320}],
  "tower_h_scale": 1.2
}
```
Ids depend on `seed`; same seed ⇒ same ids.

Route: `slalom_a`/`slalom_l` (amplitude/length of the big bends; in Monument Valley each bend goes around a formation),
`hills` (rolling hills up to ~7% in Norway, added to `grade_pct`: with the 18 m of the preset, a climb at 3% has stretches
that go down, so lower it in tracks where the grade matters), `coast_var` (coves and points of the coast in Norway).

Performance (M2 Pro, 1080p30): in `norway`, about 13 s to start and 0.4 s per frame, so a 30-minute workout takes a night (about 6 hours).
`render.py` keeps the Mac and its display awake (`caffeinate`) from start to end, also while it encodes and checks: when it did so only while Godot drew,
the Mac fell asleep between two tracks and a night gave four of eight. The frames are drawn at `--size` even if macOS shrinks the window. The Godot window always stays on top: if another
window covers it, macOS stops drawing it and the video would freeze; `render.py` checks for repeated frames.
It also checks every frame for blur (ffmpeg `blurdetect`): now and then Godot draws a tiny window that gets
upscaled, giving blurred frames that are not frozen. Either failure re-renders automatically (`--retries`, default 2)
and the script exits non-zero if it keeps failing.
Impostors (only with `impostor_dist` over 0): after changing the tree model, bake them again (`tools/bake_impostors.gd`).

Layout: `godot/main.gd` (generator), `godot/shaders/` (terrain, path, grass, shrub, impostors),
`godot/tools/` (impostor baking), `render.py` (Godot Movie Maker + ffmpeg → H.264 MP4), `fetch_assets.py` (CC0 assets).

## Tried and dropped

- Impostors for the trees of `norway` beyond 45 m: the photo has no shadows and looks grey, so every tree suddenly turned dark on getting close.
- Recoveries drawn at 10% downhill: it hardly showed.
- Climbs drawn 2.5 times steeper (4% as 10%), with the camera that tilts and with the level one: they did not look like climbs. The one that tilts
  hides any grade, because it follows the path.
- Bushes in `monument_valley` (`shrub_04`, `wild_rooibos_bush`): they read as grey-green mossy rocks on red sand. No suitable CC0 desert scrub yet.
- Power line in `monument_valley`: it does not fit Monument Valley.
- Rocks on steep slopes in `norway`: they looked about to roll down. The slope is measured all around the rock: in two directions only, some stayed on the edge of a slope.
- Power line along only half of the route in `norway`: a fence can start anywhere, but a line that starts at a pole in the middle of a field looks wrong.
- The shrub (`shrub_02`) as it comes: dry leaves, and stems thinner than a pixel, so the leaves seemed to float. `shrub.gdshader` turns the leaves
  green and keeps the stems about a pixel wide. Plants stand on the base of their stem (`ROOTED` in `main.gd`): resting on their lowest hanging leaf, they floated too.
- Procedural cabins in `norway` (box, slate roof, gable): without windows or variety they looked fake.
- Fence on a random side of the path: it only makes sense on the water side where the bank drops.
