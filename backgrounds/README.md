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
python3 track.py beginner_norway_fjords_electronic_zoe "Track 2"                            # the whole track, into out/<workout>/
python3 track.py beginner_norway_fjords_electronic_zoe "Track 2" --from 239 --duration 12   # a piece of it
python3 track.py beginner_norway_fjords_electronic_zoe                                      # every track, one after another: a night
```

`track.py` writes the config of a track from its segments and calls `render.py`. If the workout changes, run it again: the studio sees that
the config next to a clip is not the one of its track any more (so do not use `--config-only` over an old clip). Its rules:

- **Speed**: cadence × 0.31 km/h, less 1 km/h per % of grade (90 rpm on the flat is 28 km/h; 63 rpm at 4%, 15.5 km/h; the recoveries, downhill at 3%, 29 km/h).
  Where these speeds come from is in [Speeds](#speeds). The distance of a track
  is this speed over its time (`meters`): the seed has nothing to do with it. The path has no end, so a longer workout sees more of the same route.
- **Climbs** (`type: climb`) are drawn 5 times steeper than the workout says, 25% at most, with a level camera (`cam_level`), and go flat
  6 s before the end: the summit.
- **Recoveries** go downhill, with a negative grade in the workout. They are also drawn 5 times steeper (-3% as -15%), with the level camera,
  after 4 s on the flat.
- The other tracks have their real grade and the camera that tilts.
- `hills` is 3 m in every track, so that the path goes where the workout says.
- Changes of grade and speed take 3 s, centred on the change of segment.
- Each track starts about where the one before ended (`start_m`), so no two show the same place.

#### Speeds

Reviewed in December 2026, and agreed with the owner: believable on a dirt path, not the longest distance.

- The Indoor Cycling Association gives no speeds or distances in the pages we found, only cadence and resistance: most programs [climb at 60-80 rpm](https://indoorcyclingassociation.com/quick-profile-one-cadence-wonder-the-magic-of-80-rpm/).
- Peloton gets its speed from cadence and resistance, not from a landscape, and publishes no averages.
- On gravel, amateurs ride at [15-20 km/h and experienced cyclists at 20-25](https://en.upway.be/blogs/news/vitesse-moyenne-gravel-sur-route). Our first workout averages 23 km/h: 11.4 km in 29 minutes.
- Climbs, estimated for 85 kg of rider and bike at 160-200 W on gravel: 18-22 km/h at 2%, 15-18 at 3%, 13-15 at 4%, 11-13 at 5%. Ours go from 17.5 (2%) to 14.8 (5%).
- Dropped: climbs at 15 km/h at most (the rider did not speed up on their gentler parts, for 0.1 km less), descents at 41 km/h (for asphalt, not for a path),
  and everything 10% or 20% faster (12.5 or 13.7 km), which moves the scenery of every track.

Godot writes a temporary AVI, about 0.5 GB per minute, that cannot be over 4 GB: about 8 minutes.

### In R2

The videos of a workout are about 13 GB, so they are not in git: they go to the `cycling-backgrounds` bucket (or `VIDEO_BUCKET`), as
`<workout>/backgrounds/<nn>_<track>.mp4`.

```bash
python3 r2.py push beginner_norway_fjords_electronic_zoe             # upload the finished tracks that are not there yet
python3 r2.py push beginner_norway_fjords_electronic_zoe "Track 2"   # one: the same as its cloud button in the studio
python3 r2.py pull beginner_norway_fjords_electronic_zoe             # download the ones missing here
python3 r2.py status                                                 # what is here and in the bucket
```

- Only whole tracks rendered from the workout as it is now are uploaded, and none while the workout has `backgrounds_open`.
- `r2.json`, in git, records the sha256 and size of each video and a checksum of its config. If the track changes or is rendered again, the
  video in the bucket does not count any more, and the next push replaces it.
- After a pull, or without the videos on this computer, a track whose video is in the bucket counts as finished.
- Files go in parts of 64 MB. A part that fails is tried again; an upload that is stopped starts from the beginning.
- It uses the credentials of `music/sync.py` ([R2 setup](../music/README.md#r2-setup-once)): create the bucket and give the token access to it.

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
| `hamlet`, `lone`, `herds`, `boats`, `gulls` | people and animals: houses on a peninsula, buildings alone on the slope, sheep, boats and gulls; different in each track. See [below](#life-in-norway). `false` in the overrides takes one away |
| `path_far` | the path is drawn at least this wide at each side, times its distance (0.0035 in `norway`, so from 285 m on), and tilted to the viewer: at 2 m wide and seen edge-on, nobody could tell where it goes. It also turns paler with the distance, never yellower than from near |
| `far_ground` | tint of the ground from 400 m on, where no grass is drawn over it: greener in `norway`, or the shores looked yellow |
| `saturation`, `contrast`, `vignette`, `glow`, `fog_aerial` | grade: punchier colors, darker corners, bloom, bluer distance |
| `green_line` | height (m) below which mountain slopes read as forest from a distance; rock only on cliffs |
| `cam_level` | how level the camera stays on a slope: 0 (default) tilts with the path, which hides the grade; 1 looks at the horizon, so a climb rises ahead |
| `lean` | the camera rolls into bends, as a share of a real bike's lean (capped at ±5°) |

### Life in Norway

What each thing is and its rules are in [`landscapes/norway.json`](landscapes/norway.json); the numbers, in the `norway` preset. Everything is
different in each track, and depends on the seed and on `start_m`, not on the piece that is rendered. The generator looks for places that can be
seen from the path, and prints them with the second of the track when they are seen:

```
hamlet: at_m 5623, off_m -80, best seen at second 103 of the track, from 28 m over the water (1.9)
red_barn_ready: at_m 4938, off_m 37, slope before 16, seen from second 16 of the track
herd: 10 sheep, at_m 5413, off_m 42, slope before 16, seen from second 80 of the track
```

- **Hamlet**: a peninsula joined to the coast by a neck, with 3 or 4 painted houses, an old timber house, trails, and smoke in 1 or 2
  chimneys. `paints` are the colours for the walls (sRGB), over our own planks, and `own_red`
  darkens the red walls that come with the model, which one house of every hamlet keeps: in our sun they looked pink; `roof_tints` multiply the photo of the roof; `at_m` and `off_m` set
  the place by hand. A track where it would not be seen well has none, like the climbs: the path goes up ahead, and its bank hides the shore.
- **Lone buildings**: one of each per track, at `[min, max]` meters from the path, with a trail to it. The mountain side is steep, so a gentle meadow
  is made in the slope under each one, and under each herd (`_add_meadow`).
- **Boats and gulls**: out in the fjord, 120 m or more from any coast (`BOAT_COAST`), seen beyond the hamlet, or without one, where the water is seen best. On a steep climb the water may not be seen, nor they.
- **Trails**: every one starts in the middle of the path, with its same gravel (from 25 to 70 m it turns into plain soil). The fence opens there, and no grass, rock or tree stands on them. The trees also leave
  free the view of each thing.

`"debug_at": [at_m, off_m, distance]` in the overrides puts the camera next to one of these places, to look at it up close.

Before the first render, the models have to be downloaded and prepared (a missing one stops the render):

```bash
python3 backgrounds/sketchfab.py aa90abc ae44c82 cb507a3 7058eef 5f674b5 37debec
blender -b --python backgrounds/blender/prepare_models.py   # real size, front and ground; cuts the scans out of their slab and makes them lighter
python3 backgrounds/fetch_assets.py                         # Godot import
```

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

### Looks

Each landscape has six **looks**, one for each of its workouts: sky, light, air, ground and map. They are in `landscapes/<landscape>.json`,
the studio shows each one in a tab of its *Backgrounds* page, and `python3 looks.py` checks the files.

Most assets, with their rules, are the same in the six: they are in `common`, with its own `in_use` and `proposed`, and the studio shows them in the *Common* tab. A
look only lists what is specific to it: its sky, always, and things like the palms of an oasis or the leaves of a season. No asset is in both. In `norway`
everything is common except the skies.

| Field of a look | Meaning |
|---|---|
| `seed` | its map: any whole number from 0, and it means nothing by itself. It is only here: a workout names its `landscape` and its `look`, by its `id`, and gets this seed |
| `sky`, `light`, `air`, `ground`, `map`, `finish` | what it looks like, in words |
| `colours` | sky, horizon and ground, shown until there is a picture |
| `in_use` | the assets, besides the common ones, that we have agreed to use, whether or not a video shows them yet. One sky at most |
| `proposed` | the ideas for it, not agreed yet. The owner asks in the chat to move them to `in_use`, or back: `looks.py use` |
| `made` | `true` when the generator draws this look |

**Moving an asset does not change any video**: the generator does not read these files. In a look that is made, change the
generator too, add the new assets to [CREDITS.md](../CREDITS.md), and save a frame as the picture of the look (`out/` is not in git):

```bash
ffmpeg -ss 0.5 -i <clip>.mp4 -frames:v 1 -vf scale=1280:-1 -q:v 3 out/<landscape>/<look>.jpg
```

`assets` has every asset of the landscape once, by its name: `id`, `kind` (`sky`, `texture`, `model` or `built`), `name`, `use`, `rules`, `source`, `url`, `license`
and `authors`. The ones that the generator draws, like the fence, the power line or the fjord, are `built`: their source is *Made here*, `how` says how they are made, and
`crop` is where to cut their small picture from the picture of a look. `to_find` lists what has no chosen asset yet.

### Ids of the assets

Each asset of a landscape has a random `id`, like a short commit of GitHub (`1c8db33`). The owner copies it from the studio to name the asset in the
chat. It says the landscape too: a model that two landscapes have has two ids, since its rules may be different. An id never changes.

```bash
python3 looks.py find 1c8db33                    # which asset it is, its looks and its rules
python3 looks.py use 1c8db33 sunny_mist          # put it in use in a look of its landscape (a look has one sky: the one it had is proposed again)
python3 looks.py use 1c8db33 sunny_mist --undo   # back to the proposed ones
python3 looks.py use 1c8db33 common              # in use in every look: it leaves their lists. Naming a look takes it out of the common ones
python3 looks.py ids                             # after adding assets to a file: gives them their id
```

### Rules of the assets

`rules` says how an asset has to appear, in every look that has it, so in all of them if it is common. They are agreed in the chat with Claude, written here, and shown in the studio:

```json
"rules": [
  {"text": "Only where the bank drops more than 4.5 m within 15 m…", "in": "fence_drop"},
  {"text": "Once per track at most"}
]
```

`in` is the key of the preset, or the function of `godot/main.gd`, that makes the rule happen; `looks.py` fails if it is not there any more. A rule without `in` is not programmed
yet: do it when the asset is added, and then write its `in`. If a number changes in `main.gd`, change the text too.

Today only the first looks of `norway` (seed 3) and `monument_valley` (seed 7) are made: they are the presets as they are, approved by the owner.
The other looks of these two have the same base in use, the common one; in the other ten landscapes everything is still proposed.
`track.py` only takes the seed from the look of the workout yet: the rest is the preset of its landscape, whatever the look.

**No grey, sad days.** Clouds are welcome, but every look needs blue or warm light in its sky, and mist or rain only with sun. As a guide, the upper
half of the sky has a mean saturation (HSV) of 0.15 or more; the skies of 16 looks were below it and were changed (`kloofendal_overcast`,
`kloofendal_misty_morning`, `kloofendal_28d_misty`, `farm_field`, `snow_field`, `mud_road`…).

`python3 thumbs.py` gets a small picture of each asset for the studio, from the page of its source or from the picture of a look. They go to `out/thumbs/`, not to git.

In reserve: Guilin (limestone towers by a river), the Moon, Namaqualand in flower. Dropped: the Arizona desert, too close to Monument Valley.

### Where the assets come from

Reviewed in December 2026 through the catalogues of each site. The proposals are in `assets`, with their authors and licenses; only those in use have been downloaded.

| Source | License | Good for |
|---|---|---|
| [Poly Haven](https://polyhaven.com) | CC0 | skies, grounds, some rocks and plants |
| [Megascans, on Fab](https://www.fab.com/sellers/Quixel%20Megascans) | Fab Standard License: any engine, no credit needed, never share the files on their own | scanned rocks, cliffs, small plants, ruins, snow, moss. Needs an Epic account. The items proposed come in glTF; its whole trees (Megaplants) only work in Unreal |
| [PlantCatalog, on Sketchfab](https://sketchfab.com/PlantCatalog) | CC-BY | whole trees and bushes: about 2,300 models of 69 species, from the makers of the PlantCatalog program |
| [Sketchfab](https://sketchfab.com), other authors | CC-BY or CC0, model by model | what is particular to a place: Norwegian cabins, torii, basalt, boats |
| [Blendkit](https://www.blendkit.com) (before, BlenderKit) | [Royalty Free](https://www.blenderkit.com/docs/licenses/) or CC0, model by model: commercial use, no credit needed, never resell the models | Mediterranean trees: Italian cypress, pines bent by the wind, tall pines. Only its free models; choose those with glTF |
| [ambientCG](https://ambientcg.com) | CC0 | grounds: snow, leaves, sand, moss |
| [EZ-Tree](https://github.com/dgreenheck/ez-tree) | MIT | trees made to measure |

- **Check the origin on Sketchfab.** Some models taken from games are marked CC-BY by people who do not own them (tree packs from racing games, Plants vs. Zombies…):
  they are not ours to use. Prefer authors who show how they made the model.
- **Leave out models made with Hunyuan3D**: its license is not allowed (see [AGENTS.md](../AGENTS.md#never-do)), and some are published as CC-BY. Read the description.
- **Weight.** Scans over about 300,000 faces have to be simplified, and trees need distant versions, like the impostors of Monument Valley.
- **CC-BY needs credit** in every video that shows the model: see [CREDITS.md](../CREDITS.md).
- Quaternius, Kenney and KayKit (CC0) are cartoon-like: they do not fit these landscapes.

### Downloading from Sketchfab

```bash
python3 backgrounds/sketchfab.py aa90abc          # by the id of the asset, into godot/assets/models/<asset>/ (not in git)
python3 backgrounds/sketchfab.py aa90abc --info   # only its author, license and faces: needs no token
```

Sketchfab asks for an account, also for the free models. The script uses its official API with the token of the account, from
https://sketchfab.com/settings/password, in the git-ignored `backgrounds/sketchfab.env`: `SKETCHFAB_API_TOKEN=value`. It stops if the
license in Sketchfab is not the one in the landscape.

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
and, if it keeps failing, the script exits non-zero and leaves the video as `<name>_failed.mp4`, which the studio does not count.
Impostors (only with `impostor_dist` over 0): after changing the tree model, bake them again (`tools/bake_impostors.gd`).

Layout: `godot/main.gd` (generator), `godot/shaders/` (terrain, path, grass, shrub, impostors),
`godot/tools/` (impostor baking), `render.py` (Godot Movie Maker + ffmpeg → H.264 MP4), `fetch_assets.py` (CC0 assets).

## Tried and dropped

- One house by the path in `norway` (17 m from it): strange, alone, so near and without a trail. Now it is a hamlet in the distance, by the water.
- A dock by each hamlet (`e578137`) and the museum cabin with two roofs (`8c68a43`), alone on the slope: the owner did not like how they looked.
- Transparent smoke: the water reflected it upside down, as a faint second trail. Turning off the reflections (`ssr`) made the water pale and the far
  shore flat. Now the smoke is made of solid grains that change in every frame, and TAA makes them soft. Judge it after some frames, not in the first.
- The hamlet on a rock of its own in the water: it looked like an island. The peninsula needs its neck in sight.
- The last grade of a descent going on for 200 m after its end: the path that is seen ahead went 20 m under the fjord, and the cliff there had no shore.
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
