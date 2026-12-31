# Credits

The resources used in the videos. Each video ends with [10-15 s of credits](README.md#transitions-and-credits-planned) written from this
file. Add a resource in the same change that starts using it. Which licenses are allowed: [AGENTS.md](AGENTS.md#always-do).

## What the credits of a video list

Nothing is noted by hand per video: its workout file says which of these resources it uses.

| Credit | Where it comes from |
|---|---|
| Landscape | `landscape` of the workout, in the table of landscapes below |
| Songs and their books | `music.song` of each track: the title in its `song.json`, and the title and author of its book in `music/books/<book>/book.json` |
| Instructor | `avatar` of the workout; what it is made with is the same for all of them |
| Tools | the same in every video |

10-15 s are not enough to read every texture: the video names the sources (Poly Haven, Quaternius…), and the description can have the whole list.
CC-BY authors always go in the description, with the line below.

## Landscapes

The *Backgrounds* page of the studio has the same resources with their authors and links, from `backgrounds/landscapes/`, and copies their
credits. `python3 backgrounds/looks.py` fails if one in use is missing here.

| Landscape | Source | License | Assets |
|---|---|---|---|
| Norwegian Fjords (`norway`) | [Poly Haven](https://polyhaven.com) | CC0 | Sky: `kloofendal_48d_partly_cloudy_puresky`. Textures: `aerial_grass_rock`, `rock_face_03`, `snow_02`, `rocky_trail`, `weathered_planks`. Models: `fir_sapling_medium`, `rock_moss_set_01`, `rock_moss_set_02`, `shrub_02`, `shrub_03`, `fern_02`, `tree_stump_01` |
| Norwegian Fjords (`norway`) | [Sketchfab](https://sketchfab.com) | CC-BY 4.0 | Models: `norwegian_house`, `norwegian_timber_house_17th_century`, `red_barn`, `fishing_boat_masterjack20`, `sheep_hendrikreyneke`, `cabin_kjone_fra_karlsrud_norsk_folkemuse`. Authors: in [CC-BY assets](#cc-by-assets) |
| Norwegian Fjords (`norway`) | made here | | Rail fence, power line, chimney smoke and gulls |
| Monument Valley (`monument_valley`) | [Poly Haven](https://polyhaven.com) | CC0 | Sky: `syferfontein_18d_clear_puresky`. Textures: `red_laterite_soil_stones`, `terrain_red_01`, `red_dirt_mud_01`. Models: `boulder_01`, `namaqualand_boulder_02` |

## Instructors

| Resource | Source | License |
|---|---|---|
| The six instructors and their spin bike | made with [Meshy](https://www.meshy.ai) | paid plan |
| Animation clips | [Quaternius, Universal Animation Library 1](https://opengameart.org/content/universal-animation-library) and [2](https://opengameart.org/content/universal-animation-library-2) | CC0 |

## Music and words

| Resource | Source | License |
|---|---|---|
| Songs | made with [Suno](https://suno.com) | Pro plan |
| Books the songs are based on | [Project Gutenberg](https://www.gutenberg.org) | public domain |
| Voices (planned) | [ElevenLabs](https://elevenlabs.io) | |

## Tools

Godot (landscapes), three.js (instructors), Blender (models) and ffmpeg (video).

## CC-BY assets

Their license asks for credit. Every published video credits, in its description, the assets that appear in it, one line each:

```
"<title>" by <author> (<link to the model>), CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), modified
```

Take the version of the license from the page of the model, and leave out "modified" if the asset is used as it came.

| Used in | Title | Author | Link | License | Changes |
|---|---|---|---|---|---|
| `norway` | Norwegian house | Time Machine | https://sketchfab.com/3d-models/e55cc0b48b5143ab9b02fc7e83dbc288 | CC BY 4.0 | walls repainted or darkened, roof tinted, dark window panes |
| `norway` | 17th Century Norwegian Timber House | Time Machine | https://sketchfab.com/3d-models/305408efddf24852bea24d8587de49bc | CC BY 4.0 | scaled |
| `norway` | Red Barn | volvor | https://sketchfab.com/3d-models/906b74a1b8d7443eb66545dcc8a1b1c7 | CC BY 4.0 | none, only turned |
| `norway` | Fishing Boat | masterjack20 | https://sketchfab.com/3d-models/649c006b72e748bf84e7cda011faaff2 | CC BY 4.0 | scaled |
| `norway` | Sheep | hendrikReyneke | https://sketchfab.com/3d-models/67abff7459f34afca11e3effab62c761 | CC BY 4.0 | scaled |
| `norway` | Cabin, Kjone fra Karlsrud, Norsk Folkemuseum | Epic_Tree_Store | https://sketchfab.com/3d-models/6536a360615545b5a42cf6e4a4eebfc2 | CC BY 4.0 | ground removed, scaled, fewer faces, smaller texture |
