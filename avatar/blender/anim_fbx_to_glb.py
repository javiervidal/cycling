"""Convert an FBX animation library (one armature, many actions) to a GLB with one clip per action.

Used for the Unreal version of Quaternius' Universal Animation Library 1, whose GLB ships only with
Rigify-style bone names; the Unreal FBX has the Unreal-mannequin names our characters use.

Usage:
  blender -b --python blender/anim_fbx_to_glb.py -- <in.fbx> <out.glb>
"""
import sys

import bpy

src, dst = sys.argv[sys.argv.index("--") + 1:][:2]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.fbx(filepath=src, automatic_bone_orientation=False)
arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
data = arm.animation_data or arm.animation_data_create()
# One NLA track per action, so every action is exported as its own clip.
for action in bpy.data.actions:
    track = data.nla_tracks.new()
    track.name = action.name
    track.strips.new(action.name, int(action.frame_range[0]), action)
data.action = None
print(arm.name, len(bpy.data.actions), "actions")
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_animations=True,
                          export_animation_mode="NLA_TRACKS", export_force_sampling=True)
