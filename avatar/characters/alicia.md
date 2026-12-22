# Alicia

The channel's instructor: a chibi / toy-like toon character, made in Meshy (paid plan) and animated with the Quaternius
clips retargeted in the viewer. Her facts (look, height, rig, files) are in [alicia.json](alicia.json), which the studio
shows on its *Avatars* page with her 3D view. This file covers how she was made.

- `assets/reference/style_skater.jpg` (style) and `comic_woman.jpg` (face and hair) are third-party images used only as
  references for the prompt; do not publish them.
- Turnaround of the Meshy model: `out/alicia/alicia_{front,side,back,sheet}.png`.

## How she was made

1. Concept turnaround sheet in an image tool, with three reference images: the style (image 1), the face and hair
   (image 2) and the outfit of an earlier instructor (image 3).
2. Meshy: Image to 3D, multi-view (front, side, back cut from the sheet), symmetry on, texture on, no PBR.
   Meshy returned an A-pose although the prompt asked for a T-pose; the retargeter does not care.
3. Meshy: "Rig character" on the same model, no animations. Download the rigged base character as GLB. That first rig came
   with 10,000 triangles and no finger bones. In December 2026 the same model was remeshed to 30,000 triangles and rigged again,
   like the rest of the cast: smoother outline, and fingers that close around the handlebar.
4. Viewer (`web/`): the 88 Quaternius clips are retargeted onto her skeleton (`web/retarget.js`), with "Arms
   forward" and "Head up" at 10° to suit the deep toon torso and big head.

5. Later in December 2026 she was made again, with a lighter top and lighter skin: in the viewer the top kept a dark line at its
   edges, and the skin turned a little grey. Meshy's Image page, with `assets/reference/cast_style.png` (her first model from the
   front) as the only reference, and a prompt that changed only the two colours (`assets/reference/alicia.png`). Then
   Image to 3D with the other views made from it, remesh to 30,000 triangles and the rig. She needs no `top` and no
   `skin_lighten`, and legs 1.06 (see [../README.md](../README.md)).

[alicia_prompt.txt](alicia_prompt.txt) describes her as she is now; the prompt of the turnaround sheet is in
the git history of that file.

### Tried and dropped

- Straight hair to the shoulders (December 2026): in that model the top covered only the front, with skin at the sides of the
  body. Later pictures with shorter straight hair kept coming out too long, touching the shoulders.

## Her spin bike

Same toy-like style, black with teal accents, which the viewer paints grey. Every avatar rides the same one. It has no cranks or pedals: `web/ride.js` adds them and turns them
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
