# Backgrounds

Deterministic generator of realistic backgrounds with Godot 4: a narrow dirt path moving through a landscape with
photographic PBR textures, an HDRI sky, 3D trees and rocks, and grass in the wind.
One clip per track; same config ⇒ same video; different `seed` ⇒ different landscape.

```bash
python3 fetch_assets.py   # once: downloads CC0 assets from Poly Haven into godot/assets (not in git)
/Applications/Godot.app/Contents/MacOS/Godot --path godot -s tools/bake_impostors.gd   # once: distant trees
python3 render.py --preset norway   --duration 60 --speed 28 --seed 3 --out out/norway.mp4
python3 render.py --preset colorado --duration 60 --speed 0:22,30:30,60:24 --grade 5 --seed 7 --out out/climb.mp4
```

Per-track parameters: `preset`, `seed`, `duration_s`, `speed_kmh` (fixed or keyframes `[[t, kmh], …]`),
`grade_pct`, `cadence_rpm`, `start_m`. `overrides` can change any preset value from the JSON
(e.g. `"sun_az": 180` puts the sun right behind; `"debug_look_sun": true` points the camera at the sun).
Each `.mp4` is saved with its `.json` next to it; `--config out/norway.json` renders from such a file (the only way
to pass `overrides`).

Presets: `norway` (fjord, firs, grass, snowy ranges) and `colorado` (Monument Valley-style desert floor:
buttes, spires and mesas whose walls are their own meshes —irregular outline, ledges, grooves— on debris taluses).

## Route map for iterating

```bash
python3 render.py --preset colorado --duration 2400 --speed 27 --seed 7 --map --out out/map_colorado
```

With `--duration 2400` it covers a 40-minute class (~18 km at 27 km/h). It produces:
`_satellite.png` (realistic top-down view of the whole route, with km and ids), `_aerial_kmNN.png` and
`_aerial_kmNN_ids.png` (drone view every 3 km), `_view.png` (the rider at the start) and `_formations.json`.
Each track of the class is a stretch of the same route: `--start 4500` (meters) starts the clip at km 4.5.
The drone camera can be adjusted with `"aerial": [x_rel, height, z_rel, look_z_rel]`. To edit formations:

```json
"overrides": {
  "formations_edit": {"5": {"H": 500}, "1": {"remove": true}},
  "formations_add": [{"type": "spire", "x": -300, "z": 900, "H": 320}],
  "tower_h_scale": 1.2
}
```
Ids depend on `seed`; same seed ⇒ same ids.

Route: `slalom_a`/`slalom_l` (amplitude/length of the big bends; in Colorado each bend goes around a formation),
`hills` (rolling hills up to ~10%, added to `grade_pct`), `coast_var` (coves and points of the coast in Norway).

Performance (M2 Pro, 1080p30): a 12 s clip takes ≈ 35–55 s. The Godot window always stays on top: if another
window covers it, macOS stops drawing it and the video would freeze; `render.py` checks for repeated frames.
Distant trees are impostors: after changing the tree model, bake them again (`tools/bake_impostors.gd`).

Layout: `godot/main.gd` (generator), `godot/shaders/` (terrain, path, grass, impostors),
`godot/tools/` (impostor baking), `render.py` (Godot Movie Maker + ffmpeg → H.264 MP4), `fetch_assets.py` (CC0 assets).
