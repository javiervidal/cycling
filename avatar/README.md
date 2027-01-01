# Avatar

The instructors: six stylized 3D characters of the same family, rendered with an alpha channel to be composited over the
background. In the browser viewer they pedal on the spin bike at any cadence, seated or standing, and also walk, run, jump and
dance; the goal is to animate them on the bike from a JSON timeline (cadence, seated/standing, gestures, speech).

| | Women | Men |
|---|---|---|
| White | Alicia (teal) | Leo (sky blue) |
| Black | Zoe (pastel yellow) | Max (orange) |
| Asian | Naomi (pink) | Ken (red) |

The colour is the one of the top; the rest of the outfit is the same for all: black mid-calf leggings (women) or knee-length
shorts (men) and white sneakers. All six have a model. The names are short, common and easy to say in English and in Spanish.

- `characters/`: one avatar each. `<id>.json` has the facts (look, colour, height, rig), `<id>_prompt.txt` the only prompt
  of the avatar: it describes the final character, for Meshy's *Image* page with `assets/reference/cast_style.png` as image 1 (rewritten in
  December 2026 from the final pictures, some of which came from several prompts), and `alicia.md` how Alicia was made. The [studio](../studio/README.md#avatars) shows them with their
  3D view, or with the steps to make the model.
- `web/`: browser viewer (three.js) that loads her, plays the animations and renders her over a transparent
  background. `web/ride.js` is the bike and the pedalling, `web/eyes.js` the eye movement and blinking. See [web/README.md](web/README.md).
- `blender/anim_fbx_to_glb.py`: converts an FBX animation library to GLB clips.
- `blender/clean_edges.py`: paints again the neckline and the armholes of a character's texture ([why](#torn-edges-of-the-top)).
- `blender/prepare_spin_bike.py`: turns the Meshy spin bike into the final one (see below).

Next: hand gestures off the handlebar, and the JSON timeline.

The gestures, chosen but not made yet. Each one always means the same, with one hand, so the other keeps holding the bar:

| When | Gesture |
|---|---|
| Add resistance | turns an imaginary knob clockwise |
| Take resistance off | turns the same knob anticlockwise |
| Stand up | palm up, rising |
| Sit down | points at the saddle |
| "Three, two, one" | counts with the fingers |

- The first four come from the changes of segment of the workout, a little before each one, with the voice; the count, from the lines that have it.
- Standing, both hands stay on the bar.
- Clockwise is as the rider sees their own knob. An avatar who faces the camera shows it the other way round: look at it on screen before
  choosing the side.
- To check first: whether the hands of the six models can move each finger on its own. If not, the count is only on screen.

## Adding an avatar

1. `characters/<id>.json`, with the fields of `leo.json`, and `characters/<id>_prompt.txt`, with 800 characters at most
   (the limit of Meshy's *Image* page). From then on it is on the *Avatars* page of the studio and workouts can use it.
2. Follow the steps of its page, with every setting of Meshy: a picture from the front, with `assets/reference/cast_style.png`
   (Alicia in the viewer) as the style reference; then the 3D model, with the other views made by Meshy from that picture, the
   remesh to 30,000 triangles and the rig, saved as `assets/meshy/<id>.glb` and
   `assets/meshy/<id>_rigged.glb`. The viewer finds them by name. Save the approved picture too, as
   `assets/reference/<id>.png`, `.jpg` or `.webp`: it is the reference for any later picture or retexture of that avatar.
   When a later picture replaces it, rewrite `<id>_prompt.txt` too, so it describes the new one. Keep Alicia's proportions and height: the bike
   is built for them.
3. Clean the edges of the top with `blender/clean_edges.py` ([Torn edges of the top](#torn-edges-of-the-top)).
   Measure where the lips meet and write it in `mouth` of the JSON: both corners and the middle, on the same front map as the irises
   (see [web/README.md](web/README.md#talking-mouthjs-speechjs)). A beard needs a low `pucker` (0.35 for Max).
   Measure the irises on the rigged model and write them in `irises` of the JSON (see [web/README.md](web/README.md#riding-ridejs)):
   on a front map of the face drawn from the texture, the row where the iris is widest gives its centre and its radius (that
   gave the hand-measured irises of Ken's first model again, within 0.5 mm). Then `skin_lighten` if the skin comes out too dark
   (0.35 for Leo and Zoe; the first models of Alicia and Ken had 0.7, their second ones, made with lighter skin, need none, and neither does Naomi, made with Ken's skin). Blond hair needs `skin_max_hue` when the skin
   is lightened, or it goes pale with it (32 for Leo). Dark skin also needs `skin_min_brightness`
   (0.2 for Max, with `skin_lighten` 0.35; see [web/README.md](web/README.md#shading)).
   If the eyes are not the right shape, `eye_shape` changes them (see [web/README.md](web/README.md#riding-ridejs)).
   Then look at the hands and the feet over a full turn, seated and standing: `miss` must be 0 in `viewer.ride.report`.
   If the feet do not reach the pedals, or the hands the handlebar, compare the legs, the arms and the head with Alicia's and
   Ken's: `proportions` lengthens the legs and the arms and scales the head (see [web/README.md](web/README.md#riding-ridejs)). Max came with legs 14% shorter and a head with
   its hair 17% bigger, and has `{ "legs": 1.15, "head": 0.85 }`: seated knee 28-117° and elbows 62-67°, like Ken.
   Leo's second model (December 2026, made again for his sky blue top) has a torso 7 mm longer, shins 7 mm shorter and
   upper arms 3 mm shorter than his first: seated, the knee went straight (5°), the foot missed the pedal by 4 mm and the
   hands the bar by 9 mm, with the elbows straight. `{ "legs": 1.1, "arms": 1.08 }` give a seated knee of 23-113° and
   elbows of 38-47°, standing 19-114° and 14-36°, as his first model had with legs 1.05.
   His third model (the same month, from a picture of the second with blonder hair and a smooth top) has legs 31.3% of the
   height and arms 21.1%: with no `proportions`, the foot missed the pedal by 25 mm seated. `{ "legs": 1.14, "arms": 1.04 }`
   give a seated knee of 29-115° and elbows of 46-54°, standing 20-114° and 26-41°.
   Alicia's second model (December 2026, from a picture of the first with a lighter top and lighter skin) has legs 33.6% of
   the height instead of 34.8%: seated, the knee went straight (5°) and the foot missed the pedal by 0.8 mm. `{ "legs": 1.06 }`
   gives a seated knee of 29-115° and elbows of 51-63°.
   Zoe came with the legs of Alicia's first model (34.8% of the height) and needs no `proportions`: seated knee 41-118° and elbows 53-64°.
   Neither does Naomi (legs 35.2%): seated knee 40-117° and elbows 63-68°.
   To change the colour of the top, `top` (see [web/README.md](web/README.md#shading)).
4. Save a portrait for its card, 800x600 on a light tint of its colour, as `out/<id>/<id>_portrait.png`.

## Assets (not in git)

No GLB is in git (`*.glb` in `.gitignore`), nor the pictures of the avatars: they are in the `cycling-avatar` R2 bucket, at
their path inside `assets/` (`meshy/ken.glb`, `reference/leo.png`), and `glb.json` records the sha256 and size of each, so
every commit says which version of each model and picture it uses. The bucket gets every GLB and the picture of each avatar
of `characters/` (`reference/<id>.*`); `cast_style.png`, which is in git, and the third-party pictures of `reference/`
stay out. After saving or changing a model or a picture, upload it; on a new machine, download them:

```bash
python3 avatar/sync.py          # upload the new or changed files and update glb.json (= push; --dry-run to see what)
python3 avatar/sync.py pull     # download the files of glb.json missing here (--replace also overwrites changed ones)
python3 avatar/sync.py status   # local files, glb.json and the bucket
```

It uses the credentials of `music/sync.py` (`music/r2.env`); the R2 token needs access to both buckets.

| Path | What |
|---|---|
| `assets/meshy/<id>.glb`, `<id>_rigged.glb` | The avatar from Meshy, as it came out of *Image to 3D* (hundreds of thousands of triangles), and remeshed to 30,000 and rigged (Mixamo-style skeleton with finger bones) |
| `assets/meshy/spin_bike_meshy.glb`, `spin_bike.glb` | Spin bike: Meshy export and the cleaned-up version |
| `assets/quaternius/` | Quaternius Universal Animation Library 1 + 2 (CC0) and its female mannequin |
| `assets/reference/<id>.*` | The approved picture of each avatar, the one Meshy made its model from (Leo's with the golden blond hair and the smooth sky blue top) |
| `assets/reference/` | `cast_style.png`, the style reference of the cast, and third-party style and face references used in Alicia's prompt (not to be published) |

## Spin bike

```bash
blender -b --factory-startup --python-exit-code 1 --python blender/prepare_spin_bike.py -- \
    assets/meshy/spin_bike_meshy.glb assets/meshy/spin_bike.glb
```

Takes about 20 s. Options: `--reach` (saddle to crank axis in metres before lowering the saddle, sets the scale; 0.50), `--bar-up` and
`--bar-forward` (how far the handlebar is moved from Meshy's position, in metres; 0.08 and 0.07), `--saddle-down` (0.04), `--faces` (80000) and
`--texture` (4096). In the GLB the floor is y = 0, the origin is under the crank axis and the front points to +Z, like
Alicia. It carries empty nodes for the next steps: `crank_axis_l`, `crank_axis_r`, `saddle`,
`bar_l` and `bar_r` (horizontal part of the handlebar), `grip_l` and `grip_r` (horns).
The paint fixes use coordinates measured on this model, so another Meshy export needs its own.

There is one bike for all the avatars, black with grey accents. Its texture has them in teal; the viewer repaints them in the grey of the
flywheel when it loads (`ACCENT` and `repaint()` in `web/ride.js`), so another colour needs no Blender. If the teal of `COLOURS` in the script changes, change `TEAL` there too.

## Torn edges of the top

Meshy paints the texture from a few pictures, and where the top meets the skin it smears one over the other: the neckline and the
armholes look torn from close up. It happened in the six models, also in the full ones (`<id>.glb`), so a remesh does not fix it.

```bash
blender -b --python blender/clean_edges.py -- assets/meshy/<id>_rigged_meshy.glb assets/meshy/<id>_rigged.glb
```

Keep the model as it came from Meshy as `<id>_rigged_meshy.glb`; `<id>_rigged.glb`, the one everything uses, is the clean one. It takes about a
minute, and the same file gives the same result. The script finds the three edges by itself (the neck and each arm), from the colour of the middle of the chest and of the
front of the neck, fits a smooth line to each one and paints both sides again, up to 2 cm. Only the base colour texture changes. It
is made for a sleeveless top of one colour. Look at the result from the front, the back and both sides: with the edge found by averaging the
colours around, without the line, it came out wavy.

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

## Intro video of the instructors

```bash
python3 avatar/render_intro.py     # -> out/intro/instructors.mp4: 20.5 s, 1920x1080, 30 fps, no sound
```

One after another, 10 m apart, each on the bike: Alicia, Leo, Zoe, Max, Naomi and Ken. The camera goes round each one from their
right to their left and whips to the right to the next. They all wave, looking at the camera: Leo and Max with the left hand, the others
with the right one.
The script opens a browser page that draws the frames, and stops with an error if one is missing or repeated. Keep that page open
until it ends. The order, the times and the camera are at the top of `web/intro.js`; see [web/README.md](web/README.md#intro-video-introjs).

## Tried and dropped

Dec 2026 clean-up: the code, models and renders of these attempts were deleted; this list keeps the lessons.

- A taller Max (1.90 m) for his short legs: the feet reached the pedals, but his head and body were too big for the bike.
- A lower saddle for Max's short legs: the feet reached the pedals 6 cm lower, but the elbows bent to 90-100°, because the
  handlebar would have to come down too. His legs are longer and his head smaller instead (`proportions`).
- Each bike in the colour of its avatar's top (`bike_colour`): too much of one colour, the user preferred a neutral bike. All are grey now.
- Front, side and back in one picture from Meshy's *Image* page, for Ken: right style, but the figures overlapped or came out too
  small for the detail of the face. It came from *Pose: A-Pose*; with *None* it draws only the front.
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
