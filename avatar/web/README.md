# Character viewer

A browser test bench for Alicia, the instructor (`../characters/alicia.md`), and any other rigged humanoid: it
draws only the character (transparent background, optional floor grid and shadow) and lets you drive it like a
game character.

```bash
python3 -m http.server 8765 --bind 127.0.0.1 --directory avatar
```

Then open http://localhost:8765/web/ (three.js is loaded from the jsDelivr CDN, so it needs internet).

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
  and 8-28° standing.
- Torso: the pelvis takes 45% of the lean and the spine the rest; it rocks slightly towards the pushing leg. The head
  stays level.
- Standing: `params.standing` moves her up or down in `params.rise` seconds (1.2). The hips go 16 cm forward and 4 cm up, from the
  saddle to over the cranks, the torso comes up from 50° to 16° of lean and the body swings over the pushing leg. Higher
  (`standUp`), the feet do not reach the pedals; further forward (`standForward`), the knees
  hit the handlebar. The cadence does not change by itself.
- Grip: seated, overhand on the horizontal bar; standing, on the horns. The left hand changes first and then the right
  one (`HAND_CHANGE`), so one hand always holds on.
- Looking around: every few seconds the eyes jump to one side, the head follows slowly (up to `headTurn`, 5° to each
  side) and the eyes come halfway back. It depends only on the time; `look` scales it (0 = still).
- Eyes (`eyes.js`): they are painted into her texture, so when she loads they are copied and split into the white and
  the iris, and the shaders draw the iris shifted (up to `eyeShift`, 5 mm) behind fixed eyelids. The position of the
  irises is measured by hand per model (`IRISES`): another model, or a new export of Alicia, needs its own. Without
  it, the eyes stay still and do not blink. They only look around on the bike.
- Blinking (`blinkAt` in `eyes.js`): every 2-5 seconds, sometimes twice in a row, on and off the bike. The shaders draw
  an upper eyelid in her skin colour coming down, and fade out the painted upper lashes meanwhile.
- Hands: Alicia's rig has no fingers, so `addGripBones` adds three bones per hand when a model loads (knuckles, middle
  joints, thumb) and shares the hand's skin weights among them. They only move on the bike.
- `viewer.ride.report` has the knee and elbow bend of the last frame, and `miss`: how far a hand or foot was from its
  target (0 = reached).

Checked over a full turn with the default settings, where every target is reached (also halfway between positions):

| | Seated | Standing |
|---|---|---|
| Knee bend | 45-117° | 19-113° |
| Elbow bend | 53-60° | 55-64° |
| Legs to handlebar | 9.8 cm | 2.0 cm |

## Presets

One preset, Alicia (`assets/meshy/alicia_rigged.glb`). It loads the Quaternius animation libraries
(`../README.md`, "Animations"), retargeted onto her Meshy skeleton (see below); a model with the mannequin's own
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
the hips' motion is scaled by the ratio of hip heights. All 88 clips take about 1.5 s. The browser console lists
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
- Skin lighten (both shaders, default 0.5): lightens texels that look like skin (orange hue, medium saturation,
  bright) and leaves hair, clothes and eyes alone; negative values darken.
- Ink outline: back-face hull pushed along smoothed normals, roughly constant on screen, with a noisy width that
  is re-rolled a few times per second ("boiling" hand-drawn line) and fades with distance.
- Hard shadow from one sun that follows the character.

## Recording a clip

`viewer.capture.on = true` (browser console) stops the real-time loop; `viewer.step(dt)` then advances and renders
one frame with a fixed time step, so a clip can be recorded frame by frame at any speed (set `viewer.keys` /
press E between steps to drive her, or `viewer.ride.angle` and `viewer.ride.params` on the bike). The canvas is read with `renderer.domElement.toBlob` (it keeps its alpha) and
the PNG frames are encoded with ffmpeg: over a background for social media, or ProRes 4444 to keep the alpha.
Example output: `../out/alicia/alicia_x.mp4` (1080x1350, walk and dance).
