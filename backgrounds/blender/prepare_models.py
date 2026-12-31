#!/usr/bin/env python3
"""Leave the downloaded models ready for the generator: in real meters, standing on y = 0, centered, and with the front (the door, the bow) towards +z in Godot. The scans also lose the slab of ground they stand on, and most of their faces.

  blender -b --python backgrounds/blender/prepare_models.py                  # all of them
  blender -b --python backgrounds/blender/prepare_models.py -- red_barn      # only some

It reads godot/assets/models/<name>/ (from sketchfab.py) and writes godot/assets/models/<name>_ready/. The originals stay, but Godot skips them.
"""
import math
import pathlib
import sys
import tempfile

import bpy
from mathutils import Matrix, Vector

MODELS = pathlib.Path(__file__).resolve().parent.parent / "godot" / "assets" / "models"
# Measures in the units of the model, with z up. scale: meters per unit. ground: height that stands on the ground (or the water).
# turn: degrees that bring the front to -y. box: what is kept, [x0, x1, y0, y1]; floor: cut below this height, at y0 and at y1.
SETUP = {
    "norwegian_timber_house_17th_century": {"scale": 0.52, "ground": -1.6},
    "red_barn": {"scale": 1.0, "ground": 0.05, "turn": 180},
    "fishing_boat_masterjack20": {"scale": 7.6, "ground": -0.19, "turn": -90},
    "sheep_hendrikreyneke": {"scale": 4.6, "ground": 0.0},
    "cabin_kjone_fra_karlsrud_norsk_folkemuse": {"scale": 0.45, "ground": 2.4, "box": [-5.6, 10.6, -24.0, -4.0], "floor": [4.6, 1.2],
                                                 "faces": 30000, "texture": 2048},
}


def weld(obj):
    """Join the vertices that a scan repeats at each of its pieces: without this, making it lighter tears it."""
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    size = max(obj.dimensions)
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=size * 1e-5)
    bm.to_mesh(obj.data)
    bm.free()


def crumbs(obj):
    """Remove the loose bits of ground that a cut leaves: every piece with less than 1% of the faces."""
    import bmesh
    weld(obj)
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    left, limit = set(bm.faces), len(bm.faces) * 0.01
    while left:
        piece, edge = set(), [left.pop()]
        while edge:
            f = edge.pop()
            piece.add(f)
            for e in f.edges:
                for g in e.link_faces:
                    if g in left:
                        left.remove(g)
                        edge.append(g)
        if len(piece) < limit:
            bmesh.ops.delete(bm, geom=list(piece), context="FACES")
    bm.to_mesh(obj.data)
    bm.free()


def cut(obj, point, normal):
    """Remove what is on the side of the plane that the normal points to."""
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=point, plane_no=normal, clear_outer=True)
    bm.to_mesh(obj.data)
    bm.free()


def prepare(name, cfg):
    src = MODELS / name / f"{name}.gltf"
    if not src.exists():
        sys.exit(f"error: {src} is not there: download it with backgrounds/sketchfab.py")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(src))
    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    for o in meshes:
        world = o.matrix_world.copy()
        o.parent = None
        o.data.transform(world)
        o.matrix_world = Matrix.Identity(4)
    bpy.ops.object.select_all(action="DESELECT")
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    for o in list(bpy.data.objects):
        if o is not obj:
            bpy.data.objects.remove(o)
    if "box" in cfg:
        x0, x1, y0, y1 = cfg["box"]
        for point, normal in (((x0, 0, 0), (-1, 0, 0)), ((x1, 0, 0), (1, 0, 0)), ((0, y0, 0), (0, -1, 0)), ((0, y1, 0), (0, 1, 0))):
            cut(obj, Vector(point), Vector(normal))
        z0, z1 = cfg["floor"]
        cut(obj, Vector((0, y0, z0)), Vector((0, (z1 - z0) / (y1 - y0), -1)).normalized())
        crumbs(obj)
    before = len(obj.data.polygons)
    if before > cfg.get("faces", before):
        obj.modifiers.new("lighter", "DECIMATE").ratio = cfg["faces"] / before
        bpy.ops.object.modifier_apply(modifier="lighter")
    if "texture" in cfg:
        for img in list(bpy.data.images):
            if max(img.size) > cfg["texture"]:
                k = cfg["texture"] / max(img.size)
                img.scale(max(1, int(img.size[0] * k)), max(1, int(img.size[1] * k)))
                small = pathlib.Path(tempfile.mkdtemp()) / f"{img.name.split('.')[0]}.png"
                img.file_format = "PNG"   # Godot does not read the JPEG that Blender writes
                img.save(filepath=str(small))
                img.user_remap(bpy.data.images.load(str(small)))
    xs, ys = [v.co.x for v in obj.data.vertices], [v.co.y for v in obj.data.vertices]
    center = Vector(((min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2, cfg["ground"]))
    obj.data.transform(Matrix.Rotation(math.radians(cfg.get("turn", 0)), 4, "Z") @ Matrix.Scale(cfg["scale"], 4) @ Matrix.Translation(-center))
    out = MODELS / f"{name}_ready"
    out.mkdir(exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=str(out / f"{name}_ready.gltf"), export_format="GLTF_SEPARATE", export_texture_dir="textures",
                              export_animations=False, export_yup=True)
    (MODELS / name / ".gdignore").touch()
    size = [max(v.co[i] for v in obj.data.vertices) - min(v.co[i] for v in obj.data.vertices) for i in range(3)]
    low = min(v.co.z for v in obj.data.vertices)
    print(f"READY {name}: {before} -> {len(obj.data.polygons)} faces, {size[0]:.1f} x {size[1]:.1f} x {size[2]:.1f} m, {-low:.1f} m under the ground,"
          f" materials {[m.name for m in obj.data.materials if m]}")


wanted = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else list(SETUP)
for key in wanted:
    if key not in SETUP:
        sys.exit(f"error: no setup for {key}")
    prepare(key, SETUP[key])
