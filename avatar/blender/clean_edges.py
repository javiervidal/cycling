"""Clean the edges of the top in a character's texture: where Meshy smeared skin and cloth together, the neckline and the armholes look torn.

    blender -b --python avatar/blender/clean_edges.py -- <in.glb> <out.glb>

Only the base colour texture changes; the rest of the GLB is copied byte by byte. It finds roughly where skin and cloth meet around
the neck and each arm, looks all the way round each of those edges for the line that best parts them, makes it smooth, and paints both
sides of it with the colour they have a little further away. What is neither (hair, leggings) is left alone. Deterministic.
"""
import json
import pathlib
import struct
import sys
import tempfile

import bpy
import numpy as np

VOXEL = 0.003          # m, for the averages over the surface
EDGE = 0.007           # m, how far around a texel counts to find roughly where the edge is
COLOUR = 0.012         # m, the same for the colour of each side
SHARP = 0.0008         # m, half-width of the change of colour at the edge
BAND = 0.015, 0.020    # m on each side of the edge: all painted again up to the first, nothing from the second
BINS = 180             # steps around each edge
SMOOTH = 4             # steps, how smooth the edge is
BUMP = 8               # steps: shorter bumps of the edge are smears
TOP, BOTTOM = 0.16, 0.30   # m over and under the neck joint: where the edges of the top are
GUTTER = 8             # texels around each piece of the texture, which the small mip levels also read


def read_glb(path):
    data = path.read_bytes()
    size = struct.unpack_from("<I", data, 12)[0]
    return json.loads(data[20:20 + size]), data[20 + size + 8:]


def write_glb(path, doc, views):
    """views: the bytes of each buffer view, in order."""
    blob = b""
    for view, content in zip(doc["bufferViews"], views):
        view["byteOffset"], view["byteLength"] = len(blob), len(content)
        blob += content + b"\0" * (-len(content) % 4)
    doc["buffers"][0]["byteLength"] = len(blob)
    text = json.dumps(doc, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    path.write_bytes(struct.pack("<4sII", b"glTF", 2, 28 + len(text) + len(blob)) + struct.pack("<I4s", len(text), b"JSON") + text
                     + struct.pack("<I4s", len(blob), b"BIN\0") + blob)


def accessor(doc, views, i):
    a = doc["accessors"][i]
    kind = {5121: np.uint8, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}[a["componentType"]]
    n = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}[a["type"]]
    view, raw = doc["bufferViews"][a["bufferView"]], views[a["bufferView"]]
    step = view.get("byteStride", n * kind().nbytes)
    raw = np.frombuffer(raw, np.uint8)[a.get("byteOffset", 0):]
    rows = np.lib.stride_tricks.as_strided(raw, (a["count"], n * kind().nbytes), (step, 1))
    return np.ascontiguousarray(rows).view(kind).reshape(a["count"], n)


def rasterize(uv, triangles, attributes, size):
    """The attributes of the surface at each texel, and which texels have some."""
    out, filled = np.zeros((size, size, attributes.shape[1]), np.float32), np.zeros((size, size), bool)
    for t in triangles:
        (ax, ay), (bx, by), (cx, cy) = p = uv[t] * size - 0.5
        area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay)
        if abs(area) < 1e-9:
            continue
        x0, y0 = np.maximum(np.floor(p.min(0)).astype(int), 0)
        x1, y1 = np.minimum(np.ceil(p.max(0)).astype(int) + 1, size)
        x, y = np.meshgrid(np.arange(x0, x1), np.arange(y0, y1))
        b = ((x - ax) * (cy - ay) - (cx - ax) * (y - ay)) / area
        c = ((bx - ax) * (y - ay) - (x - ax) * (by - ay)) / area
        inside = (b >= -1e-3) & (c >= -1e-3) & (b + c <= 1.001)
        w = np.stack([1 - b - c, b, c], -1)[inside]
        out[y[inside], x[inside]] = w @ attributes[t]
        filled[y[inside], x[inside]] = True
    return out, filled


def grow(values, filled, steps):
    """Gives the empty texels around each piece the attributes of the nearest one."""
    for _ in range(steps):
        for axis, by in ((0, 1), (0, -1), (1, 1), (1, -1)):
            near = np.roll(filled, by, axis) & ~filled
            values[near] = np.roll(values, by, axis)[near]
            filled = filled | near
    return filled


def blur(grid, sigma):
    r = int(3 * sigma / VOXEL) + 1
    k = np.exp(-0.5 * (np.arange(-r, r + 1) * VOXEL / sigma) ** 2).astype(np.float32)
    k /= k.sum()
    for axis in range(3):
        wide = np.moveaxis(np.pad(grid, [(r, r) if a == axis else (0, 0) for a in range(3)]), axis, 0)
        out = np.zeros((grid.shape[axis], *wide.shape[1:]), np.float32)
        for i, w in enumerate(k):
            out += w * wide[i:i + len(out)]
        grid = np.moveaxis(out, 0, axis)
    return grid


class Around:
    """Averages over the surface near each texel. Six grids, by where the surface faces, keep the arm apart from the side of the body."""

    def __init__(self, positions, normals):
        at = (positions - positions.min(0)) / VOXEL + 1
        low = np.floor(at).astype(np.int32)
        part, self.shape, self.count = (at - low).astype(np.float32), tuple(low.max(0) + 3), len(at)
        facing = (np.concatenate([1 + normals, 1 - normals], 1).astype(np.float32) / 2) ** 2
        corners = [(np.ravel_multi_index((low + c).T, self.shape).astype(np.int32), np.prod(np.where(c, part, 1 - part), 1)) for c in np.ndindex(2, 2, 2)]
        self.sides = []         # for each side: the texels that face it, and the voxels around them with their weights
        for side in range(6):
            which = np.flatnonzero(facing[:, side] > 0.01)
            self.sides.append((which, [(i[which], w[which] * facing[which, side]) for i, w in corners]))

    def sum(self, values, sigma):
        out = np.zeros(self.count, np.float32)
        for which, corners in self.sides:
            v, grid = values[which], np.zeros(np.prod(self.shape))
            for i, w in corners:
                grid += np.bincount(i, w * v, len(grid))
            grid = blur(grid.reshape(self.shape).astype(np.float32), sigma).ravel()
            out[which] += sum(w * grid[i] for i, w in corners)
        return out


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def circular(values, sigma):
    """Average with the neighbours around a loop, along the first axis."""
    steps = np.arange(-3 * sigma, 3 * sigma + 1)
    k = np.exp(-0.5 * (steps / sigma) ** 2)
    return sum(w * np.roll(values, i, 0) for i, w in zip(steps, k / k.sum()))


def around_edge(points, all_points, out, inwards):
    """Coordinates around the plane of an edge, for every point: the step of the loop, the distance from its middle, and how far
    it is towards the skin: along `out`, the way the neck or the arm goes, and `inwards` times as much towards the middle."""
    middle = (points.min(0) + points.max(0)) / 2
    _, _, axes = np.linalg.svd(points - points.mean(0), full_matrices=False)
    normal = axes[2] * np.sign(axes[2] @ out)
    u = np.cross(normal, [0.0, 0.0, 1.0] if abs(normal[2]) < 0.8 else [0.0, 1.0, 0.0])
    u /= np.linalg.norm(u)
    v, d = np.cross(normal, u), all_points - middle
    a, b = d @ u, d @ v
    r = np.hypot(a, b)
    return (np.arctan2(b, a) / (2 * np.pi) + 0.5) * BINS % BINS, r, (d @ normal - inwards * r) / np.hypot(1, inwards)


def at_step(values, step):
    i = np.floor(step).astype(int)
    f = step - i
    return values[i % BINS] * (1 - f) + values[(i + 1) % BINS] * f


def fit(step, radius, towards, rough, cloth, bare):
    """How far each texel is from the edge, m (more = skin), and how far from it across the loop. rough: the texels near the edge."""
    i = step.astype(int) % BINS
    weight = np.bincount(i[rough], minlength=BINS).astype(float)
    mean = lambda x: circular(np.bincount(i[rough], x[rough], BINS), SMOOTH) / np.maximum(circular(weight, SMOOTH), 1e-6)
    r0, t0 = mean(radius), mean(towards)
    off, across = towards - at_step(t0, step), np.abs(radius - at_step(r0, step))
    # For each step, the place with the least skin on the cloth's side and cloth on the skin's side.
    near = (np.abs(off) < 0.02) & (across < 0.025)
    rows = 80
    count = lambda what: circular(np.bincount(i[near & what] * rows + ((off[near & what] + 0.02) / 0.04 * rows).astype(int), minlength=BINS * rows).reshape(BINS, rows).astype(float), 1)
    c, b = count(cloth), count(bare)
    wrong = np.cumsum(b, 1) + c.sum(1, keepdims=True) - np.cumsum(c, 1)
    best = (wrong.argmin(1) + 1) / rows * 0.04 - 0.02
    best = np.median([np.roll(t0 + best, k) for k in range(-BUMP, BUMP + 1)], 0)
    sure = np.minimum(c.sum(1), b.sum(1)) + 1e-3
    return towards - at_step(circular(best * sure, SMOOTH) / circular(sure, SMOOTH), step), across


def clean(texture, positions, normals, filled, neck):
    """texture: rows x columns x RGB, 0-1. Returns how many texels changed."""
    y = positions[..., 1]
    here = filled & (y < neck[1] + TOP) & (y > neck[1] - BOTTOM) & (np.abs(positions[..., 0]) < 0.32)
    colour, p = texture[here].astype(np.float32), positions[here]
    n = normals[here] / np.maximum(np.linalg.norm(normals[here], axis=1, keepdims=True), 1e-6)
    # The cloth: the middle of the chest. The skin: the front of the neck.
    front = (np.abs(p[:, 0]) < 0.04) & (n[:, 2] > 0.3) & (p[:, 2] > neck[2])      # not the inside of long hair
    cloth = np.median(colour[front & (np.abs(p[:, 1] - neck[1] + 0.17) < 0.03)], 0)
    skin = np.median(colour[front & (np.abs(p[:, 1] - neck[1] - 0.0) < 0.015) & (p[:, 2] < neck[2] + 0.12)], 0)
    axis = cloth - skin
    t = (colour - skin) @ axis / (axis @ axis)
    off = np.linalg.norm(colour - skin - t[:, None] * axis, axis=1)
    known = (t > -0.25) & (t < 1.3) & (off < 0.22)
    print(f"cloth {np.round(cloth * 255)}, skin {np.round(skin * 255)}, neither {1 - known.mean():.0%}")
    around = Around(p, n)
    everything, seen = around.sum(np.ones(len(p), np.float32), EDGE), around.sum(known.astype(np.float32), EDGE)
    part = around.sum((known & (t > 0.5)).astype(np.float32), EDGE) / np.maximum(seen, 1e-6)
    ours = seen > 0.6 * everything
    sides, reach = [], []
    for sure in (known & (t < 0.12), known & (t > 0.88)):
        total = around.sum(sure.astype(np.float32), COLOUR)
        sides.append(np.stack([around.sum(sure * colour[:, k], COLOUR) for k in range(3)], 1) / np.maximum(total, 1e-9)[:, None])
        reach.append(around.sum(sure * np.abs(p[:, 0]), COLOUR) / np.maximum(total, 1e-9))
        ours &= total > 1e-3
    rough = ours & (part > 0.35) & (part < 0.65)
    # At an armhole the skin is further out than the cloth; at the neckline, further in.
    # Smears fool that here and there, so what counts is the distance from the middle of the body that parts both best.
    outwards, x = reach[0] - reach[1], np.abs(p[:, 0])
    limits = np.arange(0.06, 0.16, 0.002)
    arm = rough & (x > min(limits, key=lambda at: (rough & (outwards > 0.003) & (x < at)).sum() + (rough & (outwards < -0.003) & (x >= at)).sum()))
    changed = 0
    for name, edge, out, inwards in (("neck", rough & ~arm, (0, 1, 0), 1.5), ("left arm", arm & (p[:, 0] > 0), (1, 0, 0), 0.5),
                                     ("right arm", arm & (p[:, 0] < 0), (-1, 0, 0), 0.5)):
        if edge.sum() < 2000:
            print(f"{name}: no edge found")
            continue
        step, radius, towards = around_edge(p[edge].astype(np.float64), p.astype(np.float64), np.array(out, float), inwards)
        off, across = fit(step, radius, towards, edge, known & (t > 0.5), known & (t <= 0.5))
        keep = (1 - smoothstep(*BAND, np.abs(off))) * (1 - smoothstep(0.02, 0.03, across)) * ours
        mix = smoothstep(-SHARP, SHARP, -off)[:, None]
        colour += (sides[0] * (1 - mix) + sides[1] * mix - colour) * keep[:, None].astype(np.float32)
        changed += int((keep > 0).sum())
        print(f"{name}: {int((keep > 0).sum())} texels")
    # What is left on the wrong side of the edges, in thin pieces: the colour of what is around.
    t = (colour - skin) @ axis / (axis @ axis)
    part = around.sum((known & (t > 0.5)).astype(np.float32), EDGE) / np.maximum(seen, 1e-6)
    for side, most in ((0, 1 - part), (1, part)):
        keep = smoothstep(0.6, 0.72, most) * smoothstep(0.1, 0.4, t if side == 0 else 1 - t) * ours
        colour += (sides[side] - colour) * keep[:, None].astype(np.float32)
    texture[here] = colour
    return changed


def main():
    source, target = map(pathlib.Path, sys.argv[sys.argv.index("--") + 1:])
    doc, blob = read_glb(source)
    views = [blob[v.get("byteOffset", 0):v.get("byteOffset", 0) + v["byteLength"]] for v in doc["bufferViews"]]
    primitive = next(m for m in doc["meshes"] if "JOINTS_0" in m["primitives"][0]["attributes"])["primitives"][0]
    get = lambda name: accessor(doc, views, primitive["attributes"][name])
    triangles = accessor(doc, views, primitive["indices"]).reshape(-1, 3)
    material = doc["materials"][primitive["material"]]
    image = doc["images"][doc["textures"][material["pbrMetallicRoughness"]["baseColorTexture"]["index"]]["source"]]
    skin = doc["skins"][0]
    joint = next(i for i, j in enumerate(skin["joints"]) if doc["nodes"][j]["name"].lower().endswith("neck"))
    neck = np.linalg.inv(accessor(doc, views, skin["inverseBindMatrices"])[joint].reshape(4, 4).T)[:3, 3]
    with tempfile.TemporaryDirectory() as tmp:
        file = pathlib.Path(tmp) / ("texture.jpg" if image["mimeType"] == "image/jpeg" else "texture.png")
        file.write_bytes(views[image["bufferView"]])
        picture = bpy.data.images.load(str(file))
        size = picture.size[0]
        pixels = np.empty(size * size * 4, np.float32)
        picture.pixels.foreach_get(pixels)
        pixels = pixels.reshape(size, size, 4)[::-1].copy()       # the first row on top, as in the UVs of glTF
        surface, filled = rasterize(get("TEXCOORD_0").astype(np.float64), triangles, np.hstack([get("POSITION"), get("NORMAL")]).astype(np.float64), size)
        filled = grow(surface, filled, GUTTER)
        colour = pixels[..., :3]
        changed = clean(colour, surface[..., :3], surface[..., 3:], filled, neck)
        if not changed:
            sys.exit("No edge between skin and cloth found")
        picture.pixels.foreach_set(pixels[::-1].ravel())
        picture.filepath_raw, picture.file_format = str(pathlib.Path(tmp) / "clean.png"), "PNG"
        picture.save()
        views[image["bufferView"]] = pathlib.Path(picture.filepath_raw).read_bytes()
    image["mimeType"] = "image/png"
    target.parent.mkdir(parents=True, exist_ok=True)
    write_glb(target, doc, views)
    print(f"{target}: {changed} texels painted again")


try:
    main()
except Exception as error:      # Blender would go on and exit with 0
    import traceback
    traceback.print_exc()
    sys.exit(1)
