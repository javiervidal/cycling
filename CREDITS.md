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

None yet.
