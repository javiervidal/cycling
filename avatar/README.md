# Avatar

The instructor: Alicia, a stylized 3D character rendered with an alpha channel to be composited over the
background. Today she walks, runs, jumps and dances in a browser viewer; the goal is to have her on the bike,
animated from a JSON timeline (cadence, seated/standing, gestures, speech).

- `characters/alicia.md`: who she is, how she was made (Meshy prompts and settings) and her files.
- `web/`: browser viewer (three.js) that loads her, plays the animations and renders her over a transparent
  background. See [web/README.md](web/README.md).
- `blender/anim_fbx_to_glb.py`: converts an FBX animation library to GLB clips.

Next: the spin bike (`assets/meshy/spin_bike.glb`, to be made in Meshy without cranks or pedals), cranks and pedals
added in code, and pedalling with leg IK driven by crank angle and cadence.

## Assets (not in git)

| Path | What |
|---|---|
| `assets/meshy/alicia.glb`, `alicia_rigged.glb` | Alicia from Meshy, unrigged and rigged (Mixamo-style skeleton) |
| `assets/quaternius/` | Quaternius Universal Animation Library 1 + 2 (CC0) and its female mannequin |
| `assets/reference/` | Third-party style and face references used in the prompts (not to be published) |

## Animations: Quaternius Universal Animation Library (CC0)

Ready-made animations instead of procedural ones, retargeted onto Alicia's skeleton by the viewer
(`web/retarget.js`). The "Standard" (free) zips come from OpenGameArt
([UAL 1](https://opengameart.org/content/universal-animation-library),
[UAL 2](https://opengameart.org/content/universal-animation-library-2)); they go under `assets/quaternius/`:

- `ual2/Mannequin_F.glb` (female mannequin, the retargeting source) and `ual2/UAL2_Standard.glb` (43 clips), from
  the UAL 2 zip (`Unreal-Godot/` folder).
- `ual1/UAL1_Standard_UE.glb` (45 clips: idle, walk, jog, sprint, crouch, jump, dance…), converted from the
  Unreal FBX of the UAL 1 zip (its GLB has Rigify bone names):

```bash
blender -b --python blender/anim_fbx_to_glb.py -- assets/quaternius/ual1/AL_Standard.fbx \
    assets/quaternius/ual1/UAL1_Standard_UE.glb
```

## Tried and dropped

Dec 2026 clean-up: the code, models and renders of these attempts were deleted; this list keeps the lessons.

- Godot rider on a primitive spin bike with two-bone IK (Mesh2Motion characters, `godot/`, `render.py`,
  `preview.py`): worked, but the characters looked poor. The pedalling IK will be redone for Alicia.
- MPFB (MakeHuman) characters: faces too generic.
- Microsoft Rocketbox avatars (MIT, with visemes): the user didn't like the look.
- Mesh2Motion characters and auto-rigging our own models onto its skeleton (`rig_to_mesh2motion.py`, Tanya,
  Sophia, a realistic Meshy instructor): rigged correctly, but automatic weights deformed badly with the clips.
- Comic style (cel shading and ink outline): dropped in favour of the model's own textures.
- Dressing Quaternius' mannequin (a Meshy model made in its T-pose and proportions, with its skin weights copied
  over, `dress_mannequin.py`): moved well, but realistic proportions looked deformed. Replaced by a chibi style,
  Meshy's own rig and retargeting.
