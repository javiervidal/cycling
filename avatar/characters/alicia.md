# Alicia

The channel's instructor: a chibi / toy-like toon character (big head, chunky shapes, soft toon shading), made in
Meshy (paid plan) and animated with the Quaternius clips retargeted in the viewer.

- Look: around 30, warm tan skin (lightened in the viewer, "Skin lighten" 0.5), green eyes, wavy brown hair in
  big chunky locks above the shoulders, fitted sleeveless teal sports top, black mid-calf leggings, chunky white
  sneakers.
- Files (not in git, `assets/`):
  - `meshy/alicia.glb`: Meshy model, unrigged (A-pose).
  - `meshy/alicia_rigged.glb`: rigged in Meshy ("Rig character": Mixamo-style skeleton, no fingers). This is the
    one the viewer loads.
  - `reference/style_skater.jpg` (style), `reference/comic_woman.jpg` (face and hair): third-party
    images used only as references for the prompt; do not publish them.
- Turnaround of the Meshy model: `out/alicia/alicia_{front,side,back,sheet}.png`.

## How she was made

1. Concept turnaround sheet in an image tool, with three reference images: the style (image 1), the face and hair
   (image 2) and the outfit of an earlier instructor (image 3).
2. Meshy: Image to 3D, multi-view (front, side, back cut from the sheet), symmetry on, texture on, no PBR.
   Meshy returned an A-pose although the prompt asked for a T-pose; the retargeter does not care.
3. Meshy: "Rig character" on the same model, no animations. Download the rigged base character as GLB.
4. Viewer (`web/`): the 88 Quaternius clips are retargeted onto her skeleton (`web/retarget.js`), with "Arms
   forward" and "Head up" at 10° to suit the deep toon torso and big head.

### Prompt: turnaround sheet

```
Character turnaround sheet: front view, side view and back view, side by side, same character in all three.
Create an original stylized 3D game character in the exact art style of image 1: chunky toy-like proportions,
big head (about 1/4 of the body height), large expressive eyes, small simple nose and mouth, slightly oversized
hands and chunky sneakers, thick simple shapes, clean smooth surfaces, flat bold colours with soft toon shading,
no realistic detail, no fine wrinkles.
Face and hair of the woman in image 2, reinterpreted in that style: around 30, warm tan skin, green eyes,
confident friendly smile, wavy brown hair sculpted as a few big solid chunky locks ending above the shoulders
(not touching the neck or shoulders).
Outfit of the indoor-cycling instructor in image 3: fitted sleeveless teal sports top, black mid-calf cycling
leggings, chunky white sneakers. Sporty and athletic, everything close-fitting, no logos, no accessories.
Pose: strict T-pose, arms straight and horizontal at shoulder height, palms down, fingers straight and slightly
apart, legs straight and slightly apart (a clear gap between the thighs), feet flat, looking forward.
Plain light grey background, even flat lighting, no shadows, no text, no labels.
```

## Her spin bike

Same toy-like style, black with teal accents. It has no cranks or pedals: `web/ride.js` adds them and turns them
with the cadence.

- `assets/meshy/spin_bike_meshy.glb`: Meshy export, untouched.
- `assets/meshy/spin_bike.glb`: the one to use, made from it by `blender/prepare_spin_bike.py` (repainted, flattened,
  80k faces, to Alicia's scale, with nodes for the crank axis, saddle and both grips).

How it was made:

1. Side view in Meshy's image tool, simplified over a few rounds, then a left / front / back turnaround sheet from it.
2. The handlebar was too far for Alicia's short arms and prompts would not move it, so it was moved by hand in the
   three cropped views (`out/spin_bike/spin_bike_v3_{left,front,back}.png`).
3. Meshy: Image to 3D, multi-view with those three images (right view empty), texture on, image enhancement off.
4. `prepare_spin_bike.py` raises the handlebar 8 cm and moves it 7 cm forward, to make room for her knees when she
   stands over the cranks, and lowers the saddle 4 cm, to fit her legs with the shoes centred on the pedals. Seated she holds the horizontal bar; standing, the horns.

Proportions, estimated from her skeleton and confirmed with her on the bike (1.70 m tall, 13 cm cranks). Her torso has
to lean 50° instead of the estimated 40° to keep the elbows bent:

| | Target | Model |
|---|---|---|
| Saddle to crank axis | 50 cm | 46 cm (50 cm before lowering the saddle, sets the scale) |
| Saddle to grips, horizontal | 48 cm | 46 cm (bar), 54 cm (horns) |
| Grips above saddle | 10 cm | 12 cm (bar), 22 cm (horns) |
| Handlebar width | 35-40 cm | 35 cm |
| Width at the hubs | as slim as possible | 15 cm |
