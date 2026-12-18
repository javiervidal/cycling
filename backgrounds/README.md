# Backgrounds

Deterministic generator of realistic backgrounds with Godot 4: a narrow dirt path moving through a landscape with
photographic PBR textures, an HDRI sky, 3D trees and rocks, and grass in the wind.
One clip per track; same config ⇒ same video; different `seed` ⇒ different landscape.

```bash
python3 fetch_assets.py   # once: CC0 Poly Haven assets into godot/assets (not in git), Godot import, tree impostors
python3 render.py --preset norway   --duration 60 --speed 28 --seed 3 --out out/norway.mp4
python3 render.py --preset monument_valley --duration 60 --speed 0:22,30:30,60:24 --grade 5 --seed 7 --out out/climb.mp4
```

Per-track parameters: `preset`, `seed`, `duration_s`, `speed_kmh` (fixed or keyframes `[[t, kmh], …]`),
`grade_pct`, `cadence_rpm`, `start_m`. `overrides` can change any preset value from the JSON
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
| `forest_clump`, `tree_near`, `tree_min_off`, `tree_clearance` | trees in clumps with clearings; share of trees near the path; minimum distance; no crowns over the path and full size only beyond ~90 m |
| `foliage_scissor` | tree and bush foliage as an alpha cutout (alpha-to-coverage) instead of alpha blend: no streaks in dense stands |
| `seat_props` | rocks and bushes sink to the lowest ground under them, so they never float on slopes or lake banks |
| `fence_drop` | wooden rail fence on the water side of the path wherever the bank drops more than this many meters within 15 m (4.5 m: about a third of the route); none on flat stretches |
| `power_line` | share of the route with a wooden power line (poles every 45 m, sagging wires) |
| `saturation`, `contrast`, `vignette`, `glow`, `fog_aerial` | grade: punchier colors, darker corners, bloom, bluer distance |
| `green_line` | height (m) below which mountain slopes read as forest from a distance; rock only on cliffs |
| `lean` | the camera rolls into bends, as a share of a real bike's lean (capped at ±5°) |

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
`hills` (rolling hills up to ~10%, added to `grade_pct`), `coast_var` (coves and points of the coast in Norway).

Performance (M2 Pro, 1080p30): a 12 s clip takes ≈ 35–55 s. The Godot window always stays on top: if another
window covers it, macOS stops drawing it and the video would freeze; `render.py` checks for repeated frames.
It also checks every frame for blur (ffmpeg `blurdetect`): now and then Godot draws a tiny window that gets
upscaled, giving blurred frames that are not frozen. Either failure re-renders automatically (`--retries`, default 2)
and the script exits non-zero if it keeps failing.
Distant trees are impostors: after changing the tree model, bake them again (`tools/bake_impostors.gd`).

Layout: `godot/main.gd` (generator), `godot/shaders/` (terrain, path, grass, impostors),
`godot/tools/` (impostor baking), `render.py` (Godot Movie Maker + ffmpeg → H.264 MP4), `fetch_assets.py` (CC0 assets).

## Tried and dropped

- Bushes in `monument_valley` (`shrub_04`, `wild_rooibos_bush`): they read as grey-green mossy rocks on red sand. No suitable CC0 desert scrub yet.
- Power line in `monument_valley`: it does not fit Monument Valley.
- Procedural cabins in `norway` (box, slate roof, gable): without windows or variety they looked fake.
- Fence on a random side of the path: it only makes sense on the water side where the bank drops.
