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

### Prompt: spin bike (pending)

Made in Meshy in the same style, without cranks or pedals (they are added in code and turn with the cadence).
Save it as `assets/meshy/spin_bike.glb`.

```
Stylized 3D game asset of an indoor cycling spin bike, in a chunky toy-like cartoon style matching a cute
big-headed character: thick simple shapes, smooth surfaces, rounded edges, flat bold colours (matte black frame
with teal accents, light grey details), soft toon shading, no logos, no text.
Heavy front flywheel with a closed cover, sturdy frame, adjustable seat post with a comfortable saddle,
handlebar with upward horns, wide stable base feet. NO crank arms and NO pedals: leave a plain round bottom
bracket hub on each side where the cranks would attach. No screen, no console, no bottle holder.
Side view emphasised, plain light grey background, even lighting.
```
