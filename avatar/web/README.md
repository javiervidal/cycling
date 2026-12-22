# Character viewer

A browser test bench for Alicia, the instructor (`../characters/alicia.md`), and any other rigged humanoid: it
draws only the character (transparent background, optional floor grid and shadow) and lets you drive it like a
game character.

```bash
python3 -m http.server 8765 --bind 127.0.0.1 --directory avatar
```

Then open http://localhost:8765/web/ (three.js is loaded from the jsDelivr CDN, so it needs internet).

The [studio](../../studio/README.md#avatars) serves it too, at `/avatar/web/`, and embeds it on its *Avatars* page. In the URL,
`?avatar=leo` chooses the avatar (Alicia by default) and `?embed` hides the panel, uses a light background and only zooms with the wheel once the
view has the focus. The page around it uses `window.viewer` (`setRiding`, `setStanding`, `playClip`, `ride.params`) and
listens to the `viewerchange` event of its window, sent when the model, the bike or the position changes.

## Controls

B gets on or off the bike (she starts on it) and Space stands up or sits down on it. Off the bike: WASD / arrows move (relative to the camera), Shift runs, Space jumps, C crouches, E plays the emote, the mouse orbits and zooms,
H hides the panel. "Save PNG" saves the current frame with alpha.

## Riding (`ride.js`)

Loads `assets/meshy/spin_bike.glb`, builds the cranks and pedals in code and poses the whole body from the crank angle,
without clips. Each frame starts from the rest pose, so the pose depends only on the crank angle, the time, how far up
she is (`viewer.ride.up`, 0 = seated, 1 = standing) and the settings.

- Panel: standing, cadence, torso lean seated and standing, hip height over the saddle, crank length, body sway and looking around. The other settings are in
  `RIDE_DEFAULTS` (`viewer.ride.params` from the console).
- Legs: two-bone IK to the pedals. The centre and the direction of each shoe's sole are measured on the mesh, the
  shoes are centred on the pedals, and
  the pedals are placed as close to the cranks as the shoes allow. The toes point down 6-24° seated
  and 15-25° standing, and more when the ankle needs it.
- Ankles: the foot never folds up more than 24° from square to the shin (`ANKLE_FOLD`). Past that the heel comes up, and the pedal
  tilts with it. Without the limit it folded up to 64° when standing.
- Torso: the pelvis takes 45% of the lean and the spine the rest; it rocks slightly towards the pushing leg. The head
  stays level.
- Standing: `params.standing` moves her up or down in `params.rise` seconds (1.2). The hips go 10 cm forward and 4 cm up, from the
  saddle to just behind the cranks, the torso comes up from 50° to 26° of lean and the body swings over the pushing leg. Higher
  (`standUp`), the feet do not reach the pedals; further forward (`standForward`), the shins
  lie almost flat, the ankles fold too much and the knees hit the handlebar. The cadence does not change by itself.
- Grip: seated, overhand on the horizontal bar; standing, on the horns. The left hand changes first and then the right
  one (`HAND_CHANGE`), so one hand always holds on.
- Wrists: the hands follow the forearms. Each one turns around the bar as much as it needs and slants on it up to 24° (`GRIP_SLANT`).
- Looking around: every few seconds the eyes jump to one side, the head follows slowly (up to `headTurn`, 5° to each
  side) and the eyes come halfway back. It depends only on the time; `look` scales it (0 = still).
- Eyes (`eyes.js`): they are painted into her texture, so when she loads they are copied and split into the white and
  the iris, and the shaders draw the iris shifted (up to `eyeShift`, 5 mm) behind fixed eyelids. The position of the
  irises is measured by hand per model (`irises` in its `../characters/<id>.json`): another model, or a new export of Alicia, needs its own. Without
  it, the eyes stay still and do not blink. They only look around on the bike.
- Shape of the eyes (`shapeEyes` in `eyes.js`, `eye_shape` in the JSON, optional): moves the skin around the eyes when the model loads.
  `narrow` lowers the opening (0.25 = 25%), `lengthen` makes it longer and `tilt` lifts the outer corners, in degrees. The irises stay
  round, partly covered by the eyelids. `irises` is still measured on the model as it came. Ken's first model had 0.1, 0.05 and 3 (0.25, 0.1 and 8 looked too
  narrow); his second came with almond-shaped eyes and needs none.
- Opening of each eye (`splitEye` in `eyes.js`): the white is the pale pixels next to the iris, but only between the lash lines.
  The texture of Alicia's first model has pale skin beyond the outer corner, which made the eyelid too tall when blinking.
  Each column of the eye also ends at warm skin (`SKIN_SATURATION`) inside the iris's circle, and the opening only takes
  the part of that circle between the lash lines: Ken's almond eyes cover the top and the bottom of his irises, and his light
  skin by the inner corners passed for white, so a shifted iris showed a grey arc above the lashes and a beige band in the
  white. A white of less saturation (0.16 instead of 0.24) also kept that skin out, but not the cream whites of Alicia's first model.
- Light in the eyes (`glint` in `irises`, optional): x, y and radius from the centre of the iris, in iris radii. For a model whose
  texture came without it, like Leo's third (`[-0.36, 0.38, 0.17]`); the rest have it painted. It moves with the irises.
- Blinking (`blinkAt` in `eyes.js`): every 2-5 seconds, sometimes twice in a row, on and off the bike. The shaders draw
  an upper eyelid in her skin colour coming down, and fade out the painted upper lashes meanwhile.
- Hands (`setupGrips`): the finger bones of the rig close around the bar. A rig without them (Alicia's first one) gets three bones per
  hand when it loads (knuckles, middle joints, thumb), which share the hand's skin weights and only move on the bike.
  The hand goes on the bar from the skin of each model, every frame: the bar (a tube of `BAR_RADIUS`, 27 mm, around its node) lies one
  radius behind the knuckles and as deep in the hand as it can without going into the palm, for the slant the hand has at that moment.
  Then all the joints of each finger close together, the knuckle first (`CURL_LEAD`: 3°, 1.8° and 1.2° a step), and when a part of the
  finger touches the bar, it and the joints before it stop, while the ones after it go on (`closeOn`). The thumb (`wrapThumb`) turns
  about the hand's length until it lies across the bar, then about the bar, through its base, as close to it as it can on the palm's
  side, and its other joints curl around the bar until they touch it: on the horns it closes over the top of the fist, not up along
  the horn. `curl`, `tipCurl` and `thumb` are the most each joint closes. Nothing goes more than about 6 mm into the bar (the skin
  at the wrist and at the base of the thumb, which partly follows the bones next to it), seated or standing, on the four avatars.
  The hold on the bar and on the horn (`learnHolds`) is worked out once, when the model loads and again when a parameter but the
  cadence or standing changes (about 50 ms): the hand lies as it would for the forearm's mean direction over a turn of the cranks,
  and its fingers and thumb close on the bar from there. Then a hand on the bar or on the horn, and its fingers, stay still; the
  wrist bends instead, up to about 14° standing and 20° seated. About 0.5 ms a frame.
  Before (Dec 2026) every joint closed by a fixed angle and the hand sat by fixed fractions of its length: the palm stayed 13 mm above
  the bar, the fingers lay on top of it with their tips inside, and the thumb went 22 mm into it. Turning the thumb only down
  along the bar until it touched it kept it out of the bar, but on the horns it pointed up, like a thumbs-up.
  Working the hold out every frame, from that frame's forearm, made the hand roll on the horn (8°, 16 mm at the wrist) and the
  fingers jump up to 50° from one frame to the next, a tremor. Keeping the first hold the hand took fixed the frame it was taken
  in: taken while getting up, it left the wrist bent 35-52° standing.
- Legs of another length: `standUp` is for Alicia's. When a model loads, `fitLegs` lowers the standing hips until the knees keep at
  least 18° of bend (4 cm for Ken, whose legs are 6 cm shorter). Without it, his foot came 3 cm off the pedal. Seated it
  cannot help: legs too short for the saddle, as `miss` shows, need `proportions` in the avatar's JSON. `legs` lengthens the
  thighs and the shins (the knees and ankles move away along the bones and the skin stretches with them), `arms` the upper
  arms and the forearms in the same way, and `head` scales the
  head with its hair, in the rest pose and before the model is fitted to its height, so the feet stay on the floor. Max: legs
  1.15 and head 0.85, for a model that Meshy made with short legs and a big head; Leo: legs 1.14 and arms
  1.04, which his third model needs to reach the pedals and the handlebar seated (his second one, legs 1.1 and arms 1.08; his
  first, legs 1.05); Alicia: legs 1.06, for her second model.
- `viewer.ride.report` has the knee and elbow bend, how far the ankle folds (`ankle`) and the wrist bends (`wrist`) in the last frame, and `miss`: how far a hand or foot was from its
  target (0 = reached).

Checked over a full turn with the default settings, where Alicia and Ken reach every target (also halfway between positions). Alicia:

| | Seated | Standing |
|---|---|---|
| Knee bend | 29-115° | 20-114° |
| Elbow bend | 51-63° | 26-48° |
| Ankle, folded up (+) or pointed (-) | -8 to 18° | -23 to 22° |
| Wrist bend, at most | 14° | 0° |
| Legs to handlebar, about | 10 cm | 5 cm |

## Talking (`mouth.js`, `speech.js`)

The models come with the mouth closed, nothing inside and no face shape keys. `mouth.js` opens it in the shaders, like the eyes:

- When the model loads, the lower part of the face is copied from the front. The shaders split it along the line between the
  lips and draw the lower lip further down and the upper one a little up, from that copy, with the dark of the
  mouth and the tongue between them. Upper teeth were tried and dropped: painted flat, they looked like a white strip in the mouth. The chin goes down with it. Closed, the face is exactly the model's.
- The line is measured by hand per model, in its rest pose, in metres (`mouth` in its `../characters/<id>.json`): the corners `left` and
  `right` (x, y) and the height in the `middle`. A new export needs its own; without it, the mouth stays closed. With the line
  too low, the mouth opens under the lower lip. `pucker` (optional, 1) is how much of the puckering of *o* and *u* to do: Max has
  0.35, because his beard came in with the skin.
- A shape is `[open, part, pucker]`: how far it opens, in half-widths of the mouth; how much of the lips part (0-1); how much they
  pucker (0-1). `SHAPES` in `speech.js` has one per group of sounds.

`speech.js` turns a text with the time of each letter into a shape at any moment: `new Speech(alignment, language)`, where `alignment` has
`characters`, `character_start_times_seconds` and `character_end_times_seconds`, the names of ElevenLabs' answers with timestamps, and
`language` is `en` or `es`. Letters become sounds with a few rules per language (`RULES`), neighbouring sounds blend, and *m*, *b* and *p*
close the lips. It depends only on the time. `viewer.talk(speech, from)` starts it at a moment of the viewer's time (`viewer.talk(null)`
stops it); `guessTimes(text)` makes up the times when there is no voice yet. *Talking* in the panel says a sample sentence over
and over, without sound.

Tested in December 2026 with the voices of macOS, whose word times are not available: only the start and the end of each phrase were real. Not
tested with ElevenLabs yet.

## Texture seams

Meshy's textures are cut into many small pieces, close to each other. In the small mip levels they mix, which drew thin light lines along
the seams (skin colour on black hair) when the character was small in the frame. `readMap` in `main.js` averages 16 points within each
pixel from sharper levels instead.

## Avatars and clips

The avatar of the URL is `../characters/<id>.json` (height, proportions, skin lighten, top colour, irises, shape of the eyes) and `assets/meshy/<id>_rigged.glb`. It loads the Quaternius animation libraries
(`../README.md`, "Animations"), retargeted onto its Meshy skeleton (see below); a model with the mannequin's own
skeleton would play them directly. Roles are picked by clip name and can be changed in the panel: idle, walk,
run (Shift), crouch idle / walk (C), jump start / air / land (Space) and an emote (E, dance by default; any of the
88 clips can be chosen). Movement speeds are measured from the clips (how far the feet travel), so the clips play
at their own pace and the feet do not slide; the panel status shows them.

## Retargeting (`retarget.js`)

Clips made for the Quaternius mannequin are converted for other humanoid skeletons (Meshy or Mixamo auto-rigs,
A-pose or T-pose, any proportions). Bones are matched by role from their names (hips, spine chain, neck, head,
clavicle, upper/lower arm, hand, thigh, calf, foot, toe; fingers when both name them alike). Arm bones are first
swung to point like the source's at rest (so an A-pose arm counts as the mannequin's T-pose arm); torso, head and
legs are left as they are (both rest poses stand upright; forcing the mannequin's bone directions there tilted the
head and lifted the toes). Then each bone gets the source bone's rotation relative to its rest pose, in the
character's frame (facing measured from the hips);
the hips' motion is scaled by the ratio of hip heights. She is put in her rest pose first, because she may already be pedalling. All 88 clips take about 1.5 s. The browser console lists
the bone pairs. "Arms forward" (10° by default on retargeted characters) swings the upper arms forward: the
mannequin's clips hang the arms slightly back, which looks wrong on a deeper toon torso; "Head up" (also 10°) lifts a big toon head that would otherwise look down. Checked by retargeting onto a moved, turned and scaled copy of the mannequin (≤0.07° off).

## Loading Meshy characters

1. "Load model…" (or drop a `.glb` on the page): the rigged model; it is scaled to the chosen height with the
   feet on the floor. "Flip 180°" if it walks backwards.
   Humanoid models get the Quaternius clips added automatically: as they are on the mannequin's skeleton (bones
   `pelvis`, `upperarm_l`…), retargeted on any other rig.
2. "Add clips…": the other Meshy animation GLBs (idle, walking, running…). Clips bind by bone name, so they
   must come from the same rig. Dropping several files at once loads the first as the model and the rest as clips.
3. The Idle / Walk / Run selectors are filled automatically from clip names and can be changed by hand.
   Horizontal root motion is removed ("In-place clips") and the clip speed is matched to the walking speed.

Without clips (a model whose skeleton is not recognised as humanoid), a procedural walk/run cycle is used; it
looks stiff and is only a fallback.

## What is procedural on top of the clips

- Lean into turns and with acceleration ("Lean").
- Without crouch or jump clips: crouch, landing squash and jump tuck with two-bone leg IK.
- Arms down (for A-pose models without clips).

## Shading

- Original (default): the model's own materials and textures; chosen for Alicia.
- Toon: `MeshToonMaterial` with 2-5 hard bands; "Flatten texture" samples a blurrier mip level so detail painted
  into the texture melts into flat colour blocks (off by default: it blurs already-stylized textures such as
  Alicia's); optional posterize.
- Skin lighten (both shaders, `skin_lighten` of each avatar: 0.35 for Max, Leo and Zoe, 0 for Naomi and the second models of Alicia and Ken, whose first ones had 0.7): lightens texels that look
  like skin (orange hue, medium saturation, bright) and leaves hair and clothes alone; negative values darken. It runs before the
  eyes are drawn, so the irises keep their colour, and the eyelids get it too when blinking. Skin starts at 45% brightness, which
  leaves Alicia's brown hair out; dark skin needs its own start (`skin_min_brightness`, 0.2 for Max, whose skin is at 36%). Then
  redder hues count as skin too, clothes much brighter than the skin are left out (his orange top), and the skin is brightened
  keeping its warm brown: the mix towards a pale tone used for light skin turned his grey. `skin_max_hue` is the yellowest hue
  that counts as skin, in degrees (no limit by default; 32 for Leo): his skin is at 25-27° and his golden hair at 37°, and
  without it the hair lost its blond.
- Top colour (`top` of each avatar, optional, `setTop` in `main.js`): `{ "from": "#276c66", "to": "#4fb5aa" }` changes the
  texture once, when the model loads (about 2.5 s for a 4K texture), so both shaders get it. The top is found by hue and
  saturation (`from`, as measured on the texture), whatever the brightness, on the triangles below 76% of the height of the
  model, so the irises (Leo's are blue like his top), the lips and the hair keep theirs. Each texel of it moves by the same
  step from `from` to `to`, which keeps the folds. The texels up to 8 away move by how far their hue is from the rest towards
  the top: Meshy paints a dark outline up to 8 texels wide between the top and the skin, and a margin of the old colour around
  each piece of the texture, which the 3D view mixes in from a distance. The teal of Alicia's first model and
  the royal blue of Leo's were made lighter this way; the edges kept a dark line, so both were made again with the colour in
  the picture, and no avatar uses `top` now.
  Tried first, in the shader, by colour only: texels a little off the main colour kept it (speckles on a much lighter top), and
  the outline, the margins and the texels where the top meets the skin stayed dark along the edges.
- Ink outline: back-face hull pushed along smoothed normals, roughly constant on screen, with a noisy width that
  is re-rolled a few times per second ("boiling" hand-drawn line) and fades with distance.
- Hard shadow from one sun that follows the character.

## Intro video (`intro.js`)

`intro.html` shows the video that presents the instructors, with a play button and a time slider; `../render_intro.py` makes the MP4.

- Each instructor is an embedded viewer of its own, and the page puts their pictures together. The viewers' bikes all stand at their
  origin: the camera of each one is moved by 10 m per place in the line.
- `CAST` has the order and the hand each one waves with; `LOOK` and `WAVE`, when they look at the camera and wave, in seconds from when
  it gets to them. The head takes 1.3 s to turn to the camera and 1.45 s to turn back: in 0.45 s it was a jerk. It follows the circle the
  camera makes, not the whip after it. The last one looks at the camera until the end. `clock` is where each one starts in the viewer's time, which sets the blinks: with the same one, they all blinked in the
  middle of the wave. `HOLD` and `WHIP` are the seconds with each one and between them, and `CAMERA` how it goes round.
- Everything depends only on the time of the video, so any moment can be shown on its own.
- Tried and dropped: Leo stood up and Max sat down instead of waving.
- Two instructors are never in the picture: the second nearest is always 39° or more from its middle, and its edge is at 29°.
- Motion blur: each frame is the average, in linear light, of 12 to 120 pictures taken while the shutter is open (half the frame), one
  every 4 pixels of movement. It also smooths the edges. With half floats the whips tinted the background, so it uses 32-bit ones.
- `ride.act` directs the rider on top of the pedalling: `{ lookAt, look, wave: { side, up, t } }`. The head makes 85% of the turn to
  the point and the eyes the rest. To wave, one hand leaves the bar, opens and swings with its palm to that point, while the torso
  straightens up 5° (with 10°, the other hand came up to 14 mm off the bar). The hand goes out before it is as high as the face: straight up, it passed in front of it.

## Recording a clip

`viewer.capture.on = true` (browser console) stops the real-time loop; `viewer.step(dt)` then advances and renders
one frame with a fixed time step, so a clip can be recorded frame by frame at any speed (set `viewer.keys` /
press E between steps to drive her, or `viewer.ride.angle` and `viewer.ride.params` on the bike). The canvas is read with `renderer.domElement.toBlob` (it keeps its alpha) and
the PNG frames are encoded with ffmpeg: over a background for social media, or ProRes 4444 to keep the alpha.
Example output: `../out/alicia/alicia_x.mp4` (1080x1350, walk and dance).
