"""Clean up the Meshy spin bike for the viewer: repaint, flatten, decimate, scale and place it.

- Repaints it with four flat colours. Labels come from Meshy's texture on the left side (the right side is mirrored
  from it), plus fixes for the places where Meshy's paint bled. They are baked into a new texture.
- Flattens the wavy belt cover, hub discs and flywheel sides, and decimates the mesh.
- Scales it to Alicia (saddle to crank axis = --reach). Floor at 0, origin under the crank axis, front towards +Z
  in the GLB (like Alicia), her left is +X.
- Raises the handlebar and moves it forward (--bar-up, --bar-forward), stretching its post above the teal collar, so
  that Alicia's knees clear it when she stands over the cranks.
- Lowers the saddle along its post (--saddle-down), to fit her legs with the shoes centred on the pedals.
- Adds empty nodes for the rider and the cranks: crank_axis_l / _r (on the hub faces), saddle, bar_l / bar_r (on the
  horizontal part of the handlebar) and grip_l / grip_r (on the horns).

The paint fixes are coordinates measured on this model: another Meshy export needs its own.

Usage:
  blender -b --factory-startup --python-exit-code 1 --python blender/prepare_spin_bike.py -- \
      assets/meshy/spin_bike_meshy.glb assets/meshy/spin_bike.glb
"""
import argparse
import sys

import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.kdtree import KDTree

BLACK, GREY, TEAL, CHARCOAL = range(4)
COLOURS = ["#1b1c1e", "#9aa1a8", "#25b5ad", "#35373a"]
# Side-view landmarks in the model's own units (y = back, z = up).
FLYWHEEL = (-0.438, -0.440)
FLYWHEEL_R, FLYWHEEL_INNER_R = 0.364, 0.272
SADDLE_Y = 0.55
# Plain parts of the handlebar and saddle posts, above their collars: height over the floor in the result, metres.
BAR_POST = (0.640, 0.685)
SADDLE_POST = (0.515, 0.605)
SADDLE_POST_SLOPE = 0.24   # how far back the saddle post goes per metre up


def parse_args():
    p = argparse.ArgumentParser(prog="prepare_spin_bike.py")
    p.add_argument("src")
    p.add_argument("dst")
    p.add_argument("--reach", type=float, default=0.50, help="saddle top to crank axis before lowering the saddle, in metres: sets the scale")
    p.add_argument("--bar-up", type=float, default=0.08, help="raise the handlebar, in metres")
    p.add_argument("--bar-forward", type=float, default=0.07, help="move the handlebar forward, in metres")
    p.add_argument("--saddle-down", type=float, default=0.04, help="lower the saddle along its post, in metres")
    p.add_argument("--faces", type=int, default=80000)
    p.add_argument("--texture", type=int, default=4096)
    return p.parse_args(sys.argv[sys.argv.index("--") + 1:])


def linear(hex_colour):
    c = np.array([int(hex_colour[i:i + 2], 16) for i in (1, 3, 5)]) / 255
    return [*np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4), 1.0]


def read(collection, attr, width):
    a = np.empty(len(collection) * width, np.float32)
    collection.foreach_get(attr, a)
    return a.reshape(-1, width).astype(float)


def load(src):
    """Import the model, front towards -Y and left towards +X, with one colour per vertex and welded seams."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=src)
    ob = next(o for o in bpy.context.scene.objects if o.type == "MESH")
    ob.parent = None
    me = ob.data
    me.transform(Matrix.Rotation(np.pi / 2, 4, "Z") @ ob.matrix_world)
    ob.matrix_world = Matrix.Identity(4)
    bsdf = next(n for n in me.materials[0].node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    img = bsdf.inputs["Base Color"].links[0].from_node.image
    w, h = img.size
    px = np.empty(w * h * 4, np.float32)
    img.pixels.foreach_get(px)
    px = px.reshape(h, w, 4)
    loops = np.empty(len(me.loops), np.int32)
    me.loops.foreach_get("vertex_index", loops)
    uv = np.zeros((len(me.vertices), 2))
    uv[loops] = read(me.uv_layers[0].data, "uv", 2)
    ij = (uv * [w, h]).astype(int).clip(0, [w - 1, h - 1])
    attr = me.color_attributes.new("meshy", "FLOAT_COLOR", "POINT")
    attr.data.foreach_set("color", px[ij[:, 1], ij[:, 0]].ravel())
    me.materials.clear()
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.remove_doubles(threshold=1e-5)
    bpy.ops.object.mode_set(mode="OBJECT")
    if me.has_custom_normals:
        bpy.ops.mesh.customdata_custom_splitnormals_clear()
    me.shade_smooth()
    return ob


def smoother(me):
    """Return f(values, iterations): repeated averaging of a per-vertex array with its neighbours."""
    e = np.empty(len(me.edges) * 2, np.int32)
    me.edges.foreach_get("vertices", e)
    a, b = e.reshape(-1, 2).T
    n = len(me.vertices)
    deg = np.bincount(a, minlength=n) + np.bincount(b, minlength=n)

    def smooth(v, iterations):
        for _ in range(iterations):
            v = 0.5 * v + 0.5 * (np.bincount(a, v[b], n) + np.bincount(b, v[a], n)) / np.maximum(deg, 1)
        return v
    return smooth


def paint_labels(p, nrm, colour):
    # Take the left side's colours on both sides.
    left = np.flatnonzero(p[:, 0] >= -0.002)
    tree = KDTree(len(left))
    for i in left:
        tree.insert(p[i], int(i))
    tree.balance()
    src = np.arange(len(p))
    for i in np.flatnonzero(p[:, 0] < 0):
        src[i] = tree.find((-p[i, 0], p[i, 1], p[i, 2]))[1]
    c = colour[src, :3]
    sat, val = c.max(1) - c.min(1), c.max(1)
    lab = np.where(sat > 0.16, TEAL, np.where(val > 0.38, GREY, BLACK))

    x, y, z = np.abs(p[:, 0]), p[:, 1], p[:, 2]
    ny, nz = nrm[:, 1], nrm[:, 2]

    def box(y0, y1, z0, z1):
        return (y > y0) & (y < y1) & (z > z0) & (z < z1)

    teal = lab == TEAL
    lab[(z > 0.42) & (y < 0.1)] = BLACK                         # handlebar and the top of its post
    lab[teal & box(-0.36, 0.20, -0.36, -0.19)] = BLACK          # edge of the belt cover
    head = box(-0.52, -0.27, 0.0, 0.25) | box(-0.36, -0.27, -0.04, 0.25)
    lab[head & teal & ~((x < 0.042) & (ny < -0.5) & (z > 0.02))] = BLACK      # head tube: keep only the front panel
    lab[teal & box(-0.60, -0.36, -0.10, 0.02) & (x < 0.06)] = BLACK
    lab[box(0.5, 0.9, 0.30, 0.60) & (nz < -0.6)] = BLACK        # under the saddle

    # Teal strips on top of the diagonal tube and the seat strut: fill the greyish patches.
    for (y0, z0), (y1, z1) in (((-0.215, 0.200), (0.070, -0.085)), ((0.115, -0.078), (0.315, 0.005))):
        d = np.array([y1 - y0, z1 - z0])
        length = np.hypot(*d)
        d /= length
        up = np.array([-d[1], d[0]])
        s = (y - y0) * d[0] + (z - z0) * d[1]
        t = (y - y0) * up[0] + (z - z0) * up[1]
        top = ny * up[0] + nz * up[1] > 0.75
        lab[top & (s > 0) & (s < length) & (np.abs(t) < 0.05) & (x < 0.05)] = TEAL
    lab[(lab == GREY) & box(0.05, 0.35, -0.15, 0.03) & (x < 0.05)] = TEAL
    # Resistance knob: everything above the diagonal tube.
    above = (z - 0.215) + 1.07 * (y + 0.203)
    lab[box(-0.225, -0.05, 0.10, 0.33) & (above > 0.018)] = GREY

    r = np.hypot(y - FLYWHEEL[0], z - FLYWHEEL[1])
    wheel = (x < 0.052) & (r < FLYWHEEL_R)
    lab[wheel] = np.where(r[wheel] < FLYWHEEL_INNER_R, CHARCOAL, GREY)
    return lab


def fade(d, width):
    """0 at the edge of a region, 1 from `width` inwards."""
    t = (d / width).clip(0, 1)
    return t * t * (3 - 2 * t)


def flatten(p, nrm, hub):
    """Push the wavy flat sides onto planes, fading out towards their edges. Returns the points and the hub plane."""
    y, z = p[:, 1], p[:, 2]
    r_hub = np.hypot(y - hub[0], z - hub[1])
    r_wheel = np.hypot(y - FLYWHEEL[0], z - FLYWHEEL[1])
    below_top = -0.307 + 0.151 * (y + 0.317) - z       # the cover's two long edges
    above_bottom = z - (-0.547 - 0.165 * (y + 0.463))
    inside = {
        "cover": (np.minimum.reduce([below_top, above_bottom, r_hub - 0.170, y + 0.300]) - 0.012, 0.11, 0.137),
        "hub": (0.146 - r_hub, 0.137, 0.170),
        "flywheel": (0.250 - r_wheel, 0.030, 0.056),
    }
    out = p.copy()
    planes = {}
    for side in (1, -1):
        x = p[:, 0] * side
        for name, (d, x0, x1) in inside.items():
            w = fade(d, 0.035) * ((x > x0) & (x < x1) & (nrm[:, 0] * side > 0.5))
            core = w > 0.9
            if core.sum() < 100:
                raise SystemExit(f"flatten: {name} not found, the landmarks do not match this model")
            planes[name] = np.median(x[core])
            print(f"flatten {name} {side:+d}: {core.sum()} vertices, waviness {np.ptp(x[core]):.4f}")
            out[:, 0] += side * w * (planes[name] - x)
    return out, planes["hub"]


def emission_material(me):
    """Four flat colours from the smoothed label weights, with a crisp threshold."""
    mat = bpy.data.materials.new("labels")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    attr = nt.nodes.new("ShaderNodeAttribute")
    attr.attribute_name = "labels"
    sep = nt.nodes.new("ShaderNodeSeparateColor")
    nt.links.new(attr.outputs["Color"], sep.inputs[0])
    last = None
    for i, label in enumerate((GREY, TEAL, CHARCOAL)):
        gt = nt.nodes.new("ShaderNodeMath")
        gt.operation = "GREATER_THAN"
        gt.inputs[1].default_value = 0.5
        nt.links.new(sep.outputs[i], gt.inputs[0])
        mix = nt.nodes.new("ShaderNodeMixRGB")
        mix.inputs[1].default_value = linear(COLOURS[BLACK])
        mix.inputs[2].default_value = linear(COLOURS[label])
        nt.links.new(gt.outputs[0], mix.inputs[0])
        if last:
            nt.links.new(last.outputs[0], mix.inputs[1])
        last = mix
    em = nt.nodes.new("ShaderNodeEmission")
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    nt.links.new(last.outputs[0], em.inputs[0])
    nt.links.new(em.outputs[0], out.inputs[0])
    me.materials.append(mat)


def bake(high, low, size, distance):
    img = bpy.data.images.new("spin_bike_colour", size, size)
    mat = bpy.data.materials.new("spin_bike")
    mat.use_nodes = True
    nt = mat.node_tree
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = img
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Roughness"].default_value = 0.6
    bsdf.inputs["Metallic"].default_value = 0.0
    nt.nodes.active = tex
    low.data.materials.clear()
    low.data.materials.append(mat)
    s = bpy.context.scene
    s.render.engine = "CYCLES"
    s.cycles.device = "CPU"
    s.cycles.samples = 8
    s.cycles.seed = 0
    bpy.ops.object.select_all(action="DESELECT")
    high.select_set(True)
    low.select_set(True)
    bpy.context.view_layer.objects.active = low
    bpy.ops.object.bake(type="EMIT", use_selected_to_active=True, cage_extrusion=distance,
                        max_ray_distance=distance * 2, margin=16)
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    img.pack()


def main():
    args = parse_args()
    high = load(args.src)
    me = high.data
    p, nrm = read(me.vertices, "co", 3), read(me.vertex_normals, "vector", 3)
    smooth = smoother(me)

    side = p[:, 0] > 0.143   # only the hub discs, handlebar and feet stick out this far
    disc = p[side & (np.abs(p[:, 1] - 0.243) < 0.2) & (np.abs(p[:, 2] + 0.443) < 0.2)]
    hub = (disc.min(0) + disc.max(0))[1:] / 2
    seat = p[(np.abs(p[:, 0]) < 0.03) & (np.abs(p[:, 1] - SADDLE_Y) < 0.01)][:, 2].max()
    scale = args.reach / np.hypot(SADDLE_Y - hub[0], seat - hub[1])
    horn = p[(p[:, 0] > 0.2) & (p[:, 1] < 0) & (np.abs(p[:, 2] - 0.78) < 0.01)]
    grip = (horn.min(0) + horn.max(0)) / 2
    bar = p[(np.abs(p[:, 0] - 0.17) < 0.01) & (p[:, 1] < 0.1) & (p[:, 2] > 0.5)]
    bar = np.array([0.17, *((bar.min(0) + bar.max(0)) / 2)[1:]])
    print("hub", hub, "seat", seat, "bar", bar, "grip", grip, "scale", scale)

    lab = paint_labels(p, nrm, read(me.color_attributes["meshy"].data, "color", 4))
    weights = np.ones((len(p), 4))
    for i, label in enumerate((GREY, TEAL, CHARCOAL)):
        weights[:, i] = smooth((lab == label).astype(float), 20)
    attr = me.color_attributes.new("labels", "FLOAT_COLOR", "POINT")
    attr.data.foreach_set("color", weights.astype(np.float32).ravel())

    p, hub_x = flatten(p, nrm, hub)
    origin = np.array([0.0, hub[0], p[:, 2].min()])

    def place(v):
        return (np.asarray(v) - origin) * scale

    def adjust(v):
        """Placed points, with the handlebar and the saddle moved and their posts stretched or shortened."""
        v = np.array(v, float)
        front, height = v[..., 1] < 0, v[..., 2].copy()
        t = np.where(front, (height - BAR_POST[0]) / (BAR_POST[1] - BAR_POST[0]), 0).clip(0, 1)
        v[..., 1] -= args.bar_forward * t * t * (3 - 2 * t)
        v[..., 2] += args.bar_up * t
        t = np.where(front, 0, (height - SADDLE_POST[0]) / (SADDLE_POST[1] - SADDLE_POST[0])).clip(0, 1)
        v[..., 1] -= args.saddle_down * SADDLE_POST_SLOPE * t
        v[..., 2] -= args.saddle_down * t
        return v

    me.vertices.foreach_set("co", adjust(place(p)).astype(np.float32).ravel())
    me.update()

    low = high.copy()
    low.data = me.copy()
    low.name = low.data.name = "spin_bike"
    bpy.context.collection.objects.link(low)
    emission_material(me)
    bpy.ops.object.select_all(action="DESELECT")
    low.select_set(True)
    bpy.context.view_layer.objects.active = low
    dec = low.modifiers.new("decimate", "DECIMATE")
    dec.ratio = args.faces / len(me.polygons)
    bpy.ops.object.modifier_apply(modifier="decimate")
    while low.data.uv_layers:
        low.data.uv_layers.remove(low.data.uv_layers[0])
    while low.data.color_attributes:
        low.data.color_attributes.remove(low.data.color_attributes[0])
    low.data.uv_layers.new(name="UVMap")
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=np.radians(60), island_margin=0.002)
    bpy.ops.object.mode_set(mode="OBJECT")
    # Weight normals by face area: the long triangles of the flat areas would show otherwise.
    wn = low.modifiers.new("normals", "WEIGHTED_NORMAL")
    wn.mode = "FACE_AREA"
    wn.weight = 100
    bpy.ops.object.modifier_apply(modifier="normals")
    bake(high, low, args.texture, 0.004)
    bpy.data.objects.remove(high)

    for name, at in {
        "crank_axis_l": (hub_x, *hub), "crank_axis_r": (-hub_x, *hub), "saddle": (0, SADDLE_Y, seat),
        "bar_l": bar, "bar_r": bar * [-1, 1, 1], "grip_l": grip, "grip_r": grip * [-1, 1, 1],
    }.items():
        e = bpy.data.objects.new(name, None)
        e.location = Vector(adjust(place(at)))
        e.parent = low
        bpy.context.collection.objects.link(e)
        print("node", name, [round(v, 3) for v in e.location])
    print("faces", len(low.data.polygons), "size", [round(v, 3) for v in low.dimensions])
    bpy.ops.export_scene.gltf(filepath=args.dst, export_format="GLB", export_animations=False)


main()
