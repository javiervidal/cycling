// Alicia on the spin bike: the bike model, cranks and pedals built in code, and a pedalling pose, seated or standing,
// computed from the crank angle (no clips). Everything is solved in world space with the bike at the origin, facing +Z, starting from
// the rest pose every frame, so the pose depends only on the crank angle, the time, how far up she is (0 = seated,
// 1 = standing) and the settings.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const BIKE = '../assets/meshy/spin_bike.glb';
const TEAL = [0x25, 0xb5, 0xad];   // the accents in its texture, the only saturated colour (COLOURS in blender/prepare_spin_bike.py)
const ACCENT = '#9aa1a8';         // what they are painted in, for every avatar: the grey of the flywheel (also in COLOURS)
const SIDES = [['L', 1], ['R', -1]];   // the character's left is +X
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
const rad = THREE.MathUtils.degToRad;
const mix = THREE.MathUtils.lerp;
const ease = (x) => THREE.MathUtils.smootherstep(x, 0, 1);
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const rot = (axis, angle) => new THREE.Quaternion().setFromAxisAngle(axis, angle);
const worldPos = (o) => o.getWorldPosition(V());
const worldQuat = (o) => o.getWorldQuaternion(new THREE.Quaternion());

const CRANK = { width: 0.034, thick: 0.013, gap: 0.003 };
const PEDAL = { width: 0.10, height: 0.022, length: 0.085 };
// Hand measurements along the fingers, as fractions of the wrist-to-fingertip length.
const HAND = { knuckle: 0.56, middle: 0.76, barAcross: -0.06 };
// The handlebar and the horns are tubes of this radius around their nodes (measured on spin_bike.glb), m.
const BAR_RADIUS = 0.027;
// How fast each joint of a finger closes on the bar, from the knuckle: the base first, as in a hand.
const CURL_LEAD = [1, 0.6, 0.4];
// When each hand moves between the horizontal bar and the horns, as fractions of the way up.
const HAND_CHANGE = { L: [0.1, 0.55], R: [0.45, 0.9] };

const LEAST_KNEE_BEND = 18;   // when standing, degrees
// How far the foot folds up towards the shin, degrees from square to it: free up to the first, never over the second.
const ANKLE_FOLD = [8, 24];
// Waving (`act.wave`): the upper arm goes out and forward and the forearm up, with the palm to whoever is being looked at.
const WAVE = {
  upper: [0.84, 0.0, 0.54],   // direction of the upper arm: out, up, forward
  tilt: 14,                   // of the forearm outwards from upright, degrees
  swing: 17,                  // of the forearm to each side, degrees; the hand adds half as much again
  rate: 2.1,                  // swings a second
  rise: 5,                    // how much the torso straightens up, degrees: with 10, the other hand came up to 14 mm off the bar
};
const HEAD_SHARE = 0.85;      // of the turn towards `act.lookAt`, the part the head makes; the eyes make the rest
const EYE_SHIFT = 0.0123;     // how far the irises move per radian of that rest, m
const GRIP_SLANT = 24;        // how far from square to the bar a hand can hold it, to follow the forearm, degrees

export const RIDE_DEFAULTS = {
  cadence: 85,        // rpm
  crank: 0.13,        // crank length, m
  lean: 50,           // torso lean from vertical when seated, degrees
  seat: 0.13,         // hip joints above the saddle, m
  seatBack: 0.01,     // hip joints behind the saddle node, m
  standing: false,    // get up or sit down, taking `rise` seconds
  rise: 1.2,          // s
  standLean: 26,      // torso lean when standing, degrees
  standUp: 0.61,      // hip joints above the crank axis when standing, m
  standForward: -0.04, // hip joints in front of the crank axis when standing, m
  standToes: 20,      // toes down when standing, degrees: average...
  standAnkling: 5,    // ...and how much more at the bottom and less at the top
  standShoulders: 5,  // shoulders turned forward when standing, degrees
  standGrip: 0.04,    // hands above the grip nodes, along the horns, m
  look: 1,            // looking around with the head and the eyes, 0 = still
  headTurn: 5,        // how far the head turns to each side, degrees
  eyeShift: 0.005,    // how far the irises move to each side, m
  sway: 1,            // upper body movement, 0 = still
  curl: 100,          // most finger curl per joint: each one closes until it touches the bar, degrees
  tipCurl: 90,        // most curl of the last joint, in rigs that have it, degrees
  thumb: 70,          // most each joint of the thumb curls around the bar, until it touches it, degrees
};

// ---------------------------------------------------------------------------------------------- looking around
// She looks at one place for a few seconds and then at another. The eyes jump there and the head follows slowly, while
// the eyes come back towards the centre. Depends only on the time. Positive = her left; both within -1..1.
const GLANCE = 2.8;   // seconds per glance, on average
const random = (i) => { const x = Math.sin(i * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };
const glanceAt = (i) => (i % 3 === 0 ? 0.3 * (random(i) - 0.5) : (i % 2 ? 1 : -1) * (0.55 + 0.45 * random(i)));
const glanceStart = (i) => (i + 0.35 * random(i + 0.5)) * GLANCE;
function lookAround(t) {
  let i = Math.floor(t / GLANCE);
  if (t < glanceStart(i)) i--;
  const from = glanceAt(i), to = glanceAt(i + 1), since = t - glanceStart(i);
  const gaze = mix(from, to, ease(since / 0.14)), head = mix(from, to, ease((since - 0.05) / 1.2));
  return { head, eyes: THREE.MathUtils.clamp(gaze - 0.5 * head, -1, 1) };
}

// ---------------------------------------------------------------------------------------------- bone helpers
function setWorldQuat(bone, q) {
  bone.quaternion.copy(worldQuat(bone.parent).invert().multiply(q));
  bone.updateMatrixWorld(true);
}
function turn(bone, q) { setWorldQuat(bone, q.clone().multiply(worldQuat(bone))); }
function moveTo(bone, p) {
  bone.position.copy(bone.parent.worldToLocal(p.clone()));
  bone.updateMatrixWorld(true);
}
function aim(bone, child, target) {
  const o = worldPos(bone);
  const from = worldPos(child).sub(o).normalize(), to = target.clone().sub(o).normalize();
  turn(bone, new THREE.Quaternion().setFromUnitVectors(from, to));
}
// Two-bone IK with an explicit bend direction. Returns the bend angle left at the joint (0 = straight) and how far
// the target is out of reach.
function solveLimb(upper, lower, end, target, pole) {
  const a = worldPos(upper), b = worldPos(lower), c = worldPos(end);
  const l1 = a.distanceTo(b), l2 = b.distanceTo(c);
  const d = target.clone().sub(a);
  const want = d.length(), dist = THREE.MathUtils.clamp(want, Math.abs(l1 - l2) + 1e-4, (l1 + l2) * 0.999);
  d.normalize();
  const side = pole.clone().addScaledVector(d, -pole.dot(d)).normalize();
  const along = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist);
  const out = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  const joint = a.clone().addScaledVector(d, along).addScaledVector(side, out);
  aim(upper, lower, joint);
  aim(lower, end, a.clone().addScaledVector(d, dist));
  const cos = (l1 * l1 + l2 * l2 - dist * dist) / (2 * l1 * l2);
  return { bend: 180 - THREE.MathUtils.radToDeg(Math.acos(THREE.MathUtils.clamp(cos, -1, 1))), miss: Math.max(0, want - dist) };
}

// ---------------------------------------------------------------------------------------------- finger bones
const smooth = THREE.MathUtils.smoothstep;

// The bones that close each hand around the handlebar, and the hand's measurements. A rig with its own fingers uses them.
// One that stops at the wrist (Alicia's first one) gets three bones per hand (knuckles, middle joints, thumb), which share the hand's
// skin weights. At rest they change nothing.
// Call it once per model, in its rest pose and before anything else binds to its skeleton.
const JOINTS = { knuckle: /(index|middle|ring|pinky)_?0?1/i, middle: /(index|middle|ring|pinky)_?0?2/i, tip: /(index|middle|ring|pinky)_?0?3/i, thumb: /thumb_?0?1/i };
export function setupGrips(model, meshes, bones) {
  const grips = {};
  model.updateMatrixWorld(true);
  for (const [s, sign] of SIDES) {
    const fore = bones['lowerarm' + s];
    const hand = fore && fore.children.find((c) => c.isBone);
    const mesh = meshes.find((m) => m.isSkinnedMesh && m.skeleton.bones.includes(hand));
    if (!hand || !mesh) continue;
    const own = new Set();   // the hand with its fingers, if it has them
    hand.traverse((b) => own.add(mesh.skeleton.bones.indexOf(b)));
    const { position, skinIndex, skinWeight } = mesh.geometry.attributes;
    const index = mesh.skeleton.bones.indexOf(hand);
    const wrist = worldPos(hand), verts = [];
    const mid = V();
    for (let i = 0; i < position.count; i++) {
      let w = 0;
      for (let j = 0; j < 4; j++) if (own.has(skinIndex.getComponent(i, j))) w += skinWeight.getComponent(i, j);
      if (w <= 0) continue;
      const p = mesh.localToWorld(mesh.getVertexPosition(i, V())).sub(wrist);
      verts.push([i, p, w]);
      if (w > 0.5) mid.add(p);
    }
    // Hand axes: along the fingers, towards the thumb (forward in an A- or T-pose), out of the back of the hand.
    const along = mid.normalize();
    const across = Z.clone().addScaledVector(along, -Z.dot(along)).normalize();
    const back = V().crossVectors(across, along).multiplyScalar(sign);
    const len = Math.max(...verts.map(([, p]) => p.dot(along)));
    const basis = new THREE.Matrix4().makeBasis(along, across, V().crossVectors(along, across));
    const toLocal = worldQuat(hand).invert();
    const grip = grips[s] = {
      hand, len, sign, along: along.clone().applyQuaternion(toLocal), across: across.clone().applyQuaternion(toLocal), back: back.clone().applyQuaternion(toLocal),
      modelScale: hand.getWorldScale(V()).x,
    };
    if (own.size > 1) {
      for (const [joint, name] of Object.entries(JOINTS)) {
        grip[joint] = [];
        hand.traverse((b) => { if (b !== hand && name.test(b.name)) grip[joint].push(b); });
      }
      fingerChains(grip, mesh);
      continue;
    }
    const addBone = (name, f, n, parent) => {
      const at = wrist.clone().addScaledVector(along, f * len).addScaledVector(back, n * len);
      const b = new THREE.Bone();
      b.name = `grip${name}${s}`;
      const world = new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromRotationMatrix(basis)).setPosition(at);
      const inHand = hand.matrixWorld.clone().invert().multiply(world);
      new THREE.Matrix4().copy(parent.matrixWorld).invert().multiply(world).decompose(b.position, b.quaternion, b.scale);
      parent.add(b);
      b.updateMatrixWorld(true);
      mesh.skeleton.bones.push(b);
      mesh.skeleton.boneInverses.push(inHand.invert().multiply(mesh.skeleton.boneInverses[index]));
      return b;
    };
    const knuckle = addBone('Knuckle', HAND.knuckle, 0, hand);
    const middle = addBone('Middle', HAND.middle, 0.05, knuckle);
    const thumb = addBone('Thumb', 0.18, -0.12, hand);
    const first = mesh.skeleton.bones.length - 3;
    for (const [i, p, w] of verts) {
      const f = p.dot(along) / len, t = p.dot(across) / len, n = p.dot(back) / len;
      const wt = smooth(f, 0.15, 0.36) * smooth(-n, 0.05, 0.14) * smooth(t, -0.08, 0.06);
      const wk = smooth(f, HAND.knuckle - 0.09, HAND.knuckle + 0.07) * (1 - wt);
      const wm = wk * smooth(f, HAND.middle - 0.07, HAND.middle + 0.07);
      const parts = [[first, wk - wm], [first + 1, wm], [first + 2, wt], [index, 1 - wk - wt]].map(([b, k]) => [b, k * w]);
      for (let j = 0; j < 4; j++) {
        if (skinIndex.getComponent(i, j) !== index) parts.push([skinIndex.getComponent(i, j), skinWeight.getComponent(i, j)]);
      }
      const top = parts.sort((a, b) => b[1] - a[1]).slice(0, 4);
      const sum = top.reduce((a, b) => a + b[1], 0);
      for (let j = 0; j < 4; j++) {
        skinIndex.setComponent(i, j, top[j] ? top[j][0] : 0);
        skinWeight.setComponent(i, j, top[j] ? top[j][1] / sum : 0);
      }
    }
    skinIndex.needsUpdate = skinWeight.needsUpdate = true;
    Object.assign(grip, { knuckle: [knuckle], middle: [middle], tip: [], thumb: [thumb] });
    fingerChains(grip, mesh);
  }
  for (const m of meshes) if (m.isSkinnedMesh) m.skeleton.init();
  return grips;
}

// Each finger as a chain of joints from the knuckle, in the hand's rest frame: where each joint is, and points of the skin
// that follow it most (at most 60 per joint), and all those of the thumb and of the palm. The bar goes in the
// hand one radius behind the knuckles.
function fingerChains(grip, mesh) {
  const { hand } = grip, bones = mesh.skeleton.bones, { skinIndex, skinWeight } = mesh.geometry.attributes;
  const toHand = hand.matrixWorld.clone().invert();
  const next = [...grip.middle, ...grip.tip];
  grip.fingers = grip.knuckle.map((k) => {
    const chain = [k];
    for (let b = next.find((c) => c.parent === k); b; b = next.find((c) => c.parent === chain.at(-1))) chain.push(b);
    return { bones: chain, pivots: chain.map((b) => worldPos(b).applyMatrix4(toHand)), points: chain.map(() => []) };
  });
  const thumb = [];
  for (let b = grip.thumb[0]; b; b = b.children.find((c) => c.isBone)) thumb.push(b);
  grip.thumbChain = { bones: thumb, pivots: thumb.map((b) => worldPos(b).applyMatrix4(toHand)), points: thumb.map(() => []) };
  const owner = new Map(), palm = [];
  grip.fingers.forEach((f, i) => f.bones.forEach((b, j) => owner.set(bones.indexOf(b), f.points[j])));
  for (let j = thumb.length - 1; j >= 0; j--) thumb[j].traverse((c) => { if (!owner.has(bones.indexOf(c))) owner.set(bones.indexOf(c), grip.thumbChain.points[j]); });
  const own = bones.indexOf(hand);
  for (let i = 0; i < skinIndex.count; i++) {
    let best = -1, most = 0;
    for (let j = 0; j < 4; j++) if (skinWeight.getComponent(i, j) > most) { most = skinWeight.getComponent(i, j); best = skinIndex.getComponent(i, j); }
    if (most < 0.5 || !(owner.has(best) || best === own)) continue;
    const p = mesh.localToWorld(mesh.getVertexPosition(i, V())).applyMatrix4(toHand);
    (best === own ? palm : owner.get(best)).push(p);
  }
  const radius = BAR_RADIUS / grip.modelScale;
  const knuckles = grip.fingers.reduce((a, f) => a + f.pivots[0].dot(grip.along), 0) / grip.fingers.length;
  grip.barAlong = knuckles - radius;
  grip.palmPoints = palm;
  const t = grip.thumbChain;
  // Axes of the curl: z across the hand, the axis the joints turn about; x along the fingers; y the third. Points as [x, y, z].
  const z = grip.across.clone(), x = grip.along.clone().addScaledVector(z, -grip.along.dot(z)).normalize(), y = V().crossVectors(z, x);
  grip.curlAxes = [x, y, z];
  const flat = (p) => [p.dot(x), p.dot(y), p.dot(z)];
  for (const f of grip.fingers) {
    f.points = f.points.map((pts) => pts.filter((_, i) => i % Math.ceil(pts.length / 60) === 0).map(flat));
    f.pivots = f.pivots.map(flat);
  }
}

// How far each joint of each finger curls on a bar, given in the hand's rest frame (a point on its axis, its direction and
// its radius), degrees: all the joints close together, a few degrees at a time (`CURL_LEAD`), and when a part of the finger presses into
// the bar, it and the joints before it stop there, while the joints after it go on. The skin next to a joint can already
// touch the bar (the palm lies on it), so a part presses when it goes 0.5 mm deeper than it was. At most `most`.
function closeOn(grip, centre, dir, radius, most) {
  const [ax, ay, az] = grip.curlAxes, step = 3, slack = 0.0005 / grip.modelScale;
  const c = [centre.dot(ax), centre.dot(ay), centre.dot(az)], d = [dir.dot(ax), dir.dot(ay), dir.dot(az)];
  return grip.fingers.map((f) => {
    const n = f.bones.length, angles = new Array(n).fill(0), stopped = new Array(n).fill(false);
    const top = (j) => most[Math.min(j, most.length - 1)];
    // The deepest a part goes into the bar, with the joints at `angles`: each joint turns the parts after it about its pivot.
    const deepest = (k) => {
      let worst = -Infinity;
      for (const p of f.points[k]) {
        let [px, py] = p;
        for (let j = k; j >= 0; j--) {
          const t = -grip.sign * rad(angles[j]), cs = Math.cos(t), sn = Math.sin(t), [ox, oy] = f.pivots[j];
          const rx = px - ox, ry = py - oy;
          px = ox + rx * cs - ry * sn; py = oy + rx * sn + ry * cs;
        }
        const vx = px - c[0], vy = py - c[1], vz = p[2] - c[2], along = vx * d[0] + vy * d[1] + vz * d[2];
        worst = Math.max(worst, radius - Math.sqrt(Math.max(0, vx * vx + vy * vy + vz * vz - along * along)));
      }
      return worst;
    };
    const limit = f.points.map((_, k) => Math.max(0, deepest(k)) + slack);
    for (let round = 0; round < 60 && stopped.some((x, j) => !x && angles[j] < top(j)); round++) {
      const before = angles.slice();
      for (let j = 0; j < n; j++) if (!stopped[j]) angles[j] = Math.min(angles[j] + step * CURL_LEAD[Math.min(j, CURL_LEAD.length - 1)], top(j));
      for (let k = n - 1; k >= 0; k--) {
        if (deepest(k) <= limit[k]) continue;
        for (let j = 0; j <= k; j++) { angles[j] = before[j]; stopped[j] = true; }
        break;
      }
    }
    return angles;
  });
}

// How the thumb holds a bar, given in the hand's rest frame (a point on its axis, its direction and its radius): one turn in
// the hand's rest frame per joint of the thumb, about its pivot. First the thumb turns about the hand's length, towards the
// palm, until it lies across the bar, not along it. Then it turns about the bar, through its base, on the palm's side of
// the bar, as close to it as it can without going in; then each of its other joints curls around the bar until that part
// touches it. At most `most` degrees for each of those.
function wrapThumb(grip, centre, dir, radius, most) {
  const t = grip.thumbChain, n = t.bones.length, slack = 0.0005 / grip.modelScale;
  const depth = (p) => { const d = p.clone().sub(centre); return radius - d.addScaledVector(dir, -d.dot(dir)).length(); };
  const about = (axis, deg) => new THREE.Quaternion().setFromAxisAngle(axis, rad(deg));
  const move = (p, pivot, q) => p.clone().sub(pivot).applyQuaternion(q).add(pivot);
  const [p0] = t.pivots, palmSide = grip.back.clone().negate();
  const tip = t.points.at(-1).length ? t.points.at(-1) : t.points.flat();
  const tipAt = tip.reduce((a, p) => a.add(p), V()).multiplyScalar(1 / tip.length);
  // Across the bar.
  let across = new THREE.Quaternion(), straightest = Infinity;
  for (let deg = -90; deg <= 90; deg += 5) {
    const q = about(grip.along, deg), way = move(tipAt, p0, q).sub(p0).normalize();
    if (way.dot(palmSide) < 0) continue;
    const off = Math.abs(way.dot(dir));
    if (off < straightest) { straightest = off; across = q; }
  }
  // Around the bar, on the palm's side of the line from the base to the bar's axis.
  const flat = (v) => v.addScaledVector(dir, -v.dot(dir)).normalize();
  const toBar = flat(centre.clone().sub(p0)), side = V().crossVectors(dir, toBar);
  if (side.dot(palmSide) < 0) side.negate();
  const all = t.points.flat();
  let first = across, closest = -Infinity, shallowest = Infinity, fallback = across;
  for (let deg = -180; deg < 180; deg += 4) {
    const q = about(dir, deg).multiply(across), way = flat(move(tipAt, p0, q).sub(p0));
    const deepest = Math.max(...all.map((p) => depth(move(p, p0, q))));
    if (deepest < shallowest) { shallowest = deepest; fallback = q; }
    if (way.dot(side) < 0 || deepest > slack) continue;
    if (way.dot(toBar) > closest) { closest = way.dot(toBar); first = q; }
  }
  if (closest === -Infinity) first = fallback;
  // The other joints: about the bar, the way that closes the thumb on it.
  const turns = [first];
  const placed = t.points.map((pts) => pts.map((p) => move(p, p0, first)));
  const pivots = t.pivots.map((p) => move(p, p0, first));
  for (let j = 1; j < n; j++) {
    const way = flat(placed[j].length ? placed[j].reduce((a, p) => a.add(p), V()).multiplyScalar(1 / placed[j].length).sub(pivots[j]) : toBar.clone());
    const sense = Math.sign(V().crossVectors(way, flat(centre.clone().sub(pivots[j]))).dot(dir)) || 1;
    const later = placed.slice(j).flat();
    const deepestAt = (deg) => Math.max(...later.map((p) => depth(move(p, pivots[j], about(dir, sense * deg)))));
    const limit = Math.max(0, deepestAt(0)) + slack;
    let deg = 0;
    while (deg + 3 <= most && deepestAt(deg + 3) <= limit) deg += 3;
    const q = about(dir, sense * deg);
    for (let k = j; k < n; k++) { placed[k] = placed[k].map((p) => move(p, pivots[j], q)); if (k > j) pivots[k] = move(pivots[k], pivots[j], q); }
    turns.push(q);
  }
  return turns;
}

// Sole of each shoe at rest, from the mesh: its centre, which goes on the pedal's, and which way it points.
function measureSoles(meshes, bones) {
  const soles = {};
  for (const [s] of SIDES) {
    const pts = [];
    for (const m of meshes) {
      if (!m.isSkinnedMesh) continue;
      const { position, skinIndex, skinWeight } = m.geometry.attributes;
      const own = new Set();
      bones['foot' + s].traverse((b) => own.add(m.skeleton.bones.indexOf(b)));
      for (let i = 0; i < position.count; i++) {
        let w = 0;
        for (let j = 0; j < 4; j++) if (own.has(skinIndex.getComponent(i, j))) w += skinWeight.getComponent(i, j);
        if (w > 0.5) pts.push(m.localToWorld(m.getVertexPosition(i, V())));
      }
    }
    const floor = Math.min(...pts.map((p) => p.y));
    const sole = pts.filter((p) => p.y < floor + 0.03);
    const mz = sole.reduce((a, p) => a + p.z, 0) / sole.length, mx = sole.reduce((a, p) => a + p.x, 0) / sole.length;
    const yaw = Math.atan(sole.reduce((a, p) => a + (p.x - mx) * (p.z - mz), 0) / sole.reduce((a, p) => a + (p.z - mz) ** 2, 0));
    // Centre of the sole's outline, along and across the shoe.
    const along = V(Math.sin(yaw), 0, Math.cos(yaw)), across = V(Math.cos(yaw), 0, -Math.sin(yaw));
    const range = (axis) => { const d = sole.map((p) => p.dot(axis)); return [Math.min(...d), Math.max(...d)]; };
    const [z0, z1] = range(along), [x0, x1] = range(across);
    const centre = V(0, floor, 0).addScaledVector(along, (z0 + z1) / 2).addScaledVector(across, (x0 + x1) / 2);
    soles[s] = { yaw, half: (x1 - x0) / 2, toAnkle: worldPos(bones['foot' + s]).sub(centre) };
  }
  return soles;
}

// ---------------------------------------------------------------------------------------------- bike
function crankArm(length, material) {
  const r = CRANK.width / 2, shape = new THREE.Shape();
  shape.absarc(0, 0, r * 1.25, Math.PI, 2 * Math.PI, false);
  shape.absarc(0, length, r, 0, Math.PI, false);
  const bevel = 0.003;
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: CRANK.thick - 2 * bevel, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 3, curveSegments: 20,
  });
  g.translate(0, 0, bevel);
  g.rotateY(Math.PI / 2);   // the arm points to +Y, its thickness goes from 0 to +X
  return new THREE.Mesh(g, material);
}

// Paints the teal accents of the bike in another colour. At their edges the texture mixes teal with black or grey, so each
// pixel swaps only its share of teal, which is how much green it has over red.
function repaint(texture, colour) {
  const to = [1, 3, 5].map((i) => parseInt(colour.slice(i, i + 2), 16));
  const { width, height } = texture.image;
  const canvas = Object.assign(document.createElement('canvas'), { width, height });
  const g = canvas.getContext('2d', { willReadFrequently: true });
  g.drawImage(texture.image, 0, 0);
  const data = g.getImageData(0, 0, width, height), px = data.data;
  for (let i = 0; i < px.length; i += 4) {
    const teal = Math.min(1, (px[i + 1] - px[i] - 8) / (TEAL[1] - TEAL[0] - 8));
    if (teal > 0) for (let j = 0; j < 3; j++) px[i + j] += teal * (to[j] - TEAL[j]);
  }
  g.putImageData(data, 0, 0);
  texture.image = canvas;
  texture.needsUpdate = true;
}

export class Ride {
  constructor(scene) {
    this.group = new THREE.Group();
    this.group.visible = false;
    scene.add(this.group);
    this.on = false;
    this.angle = Math.PI / 2;   // left crank from the top, forward; pi/2 = cranks level, left foot in front
    this.lower = 0;             // how much lower the hips go when standing, for this avatar's legs, m
    this.up = 0;                // 0 = seated, 1 = standing; moves towards params.standing
    this.params = { ...RIDE_DEFAULTS };
    this.meshes = [];
    this.report = {};
    this.gaze = 0;              // how far the irises are shifted towards her left, m
    this.gazeUp = 0;            // and up, m
    // Directed by a script (intro.js), on top of the pedalling; null = nothing:
    // { lookAt: point in the world, look: 0..1, wave: { side: 'L' | 'R', up: 0..1, t: seconds waving } }
    this.act = null;
  }

  // colour: of the accents of the bike, '#rrggbb'; null keeps its teal.
  async load(loader, colour = ACCENT) {
    const bike = (await loader.loadAsync(BIKE)).scene;
    if (colour) bike.traverse((o) => { if (o.isMesh && o.material.map) repaint(o.material.map, colour); });
    this.group.add(bike);
    bike.updateMatrixWorld(true);
    const at = (n) => {
      const o = bike.getObjectByName(n);
      if (!o) throw new Error(`${BIKE}: node ${n} is missing`);
      return worldPos(o);
    };
    this.nodes = { saddle: at('saddle'), axis: { L: at('crank_axis_l'), R: at('crank_axis_r') }, bar: { L: at('bar_l'), R: at('bar_r') }, grip: { L: at('grip_l'), R: at('grip_r') } };
    const mat = (color, roughness = 0.6) => new THREE.MeshStandardMaterial({ color, roughness, metalness: 0 });
    this.mats = { arm: mat('#c2c7cc', 0.45), pedal: mat('#1b1c1e'), accent: mat(colour ?? '#25b5ad') };
    this.buildCranks();
    this.ready = true;
  }

  buildCranks() {
    if (this.cranks) {
      this.cranks.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
      this.group.remove(this.cranks);
    }
    const { axis } = this.nodes, length = this.params.crank;
    this.cranks = new THREE.Group();
    this.cranks.position.set(0, axis.L.y, axis.L.z);
    this.pedals = {};
    this.builtCrank = length;
    for (const [s, sign] of SIDES) {
      const side = new THREE.Group();
      side.rotation.x = s === 'L' ? 0 : Math.PI;
      const arm = crankArm(length, this.mats.arm);
      const inner = axis[s].x * sign + CRANK.gap;
      arm.position.x = sign > 0 ? inner : -inner - CRANK.thick;
      const boss = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, CRANK.thick + 0.008, 32).rotateZ(Math.PI / 2), this.mats.pedal);
      boss.position.x = sign * (inner + CRANK.thick / 2);
      const spindle = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.03, 16).rotateZ(Math.PI / 2), this.mats.arm);
      spindle.position.set(sign * (inner + CRANK.thick + 0.008), length, 0);
      const pedal = new THREE.Group();
      pedal.position.set(0, length, 0);
      const body = new THREE.Mesh(new RoundedBoxGeometry(PEDAL.width, PEDAL.height, PEDAL.length, 4, 0.008), this.mats.pedal);
      const cap = new THREE.Mesh(new RoundedBoxGeometry(0.012, PEDAL.height * 0.7, PEDAL.length * 0.7, 3, 0.004), this.mats.accent);
      cap.position.x = sign * PEDAL.width / 2;
      pedal.add(body, cap);
      side.add(arm, boss, spindle, pedal);
      this.cranks.add(side);
      this.pedals[s] = { pedal, side, outer: inner + CRANK.thick };
    }
    this.group.add(this.cranks);
    this.meshes = [];
    this.group.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = o.receiveShadow = true;
      o.userData.originalMaterial ||= o.material;
      this.meshes.push(o);
    });
    this.onMeshes && this.onMeshes();
  }

  // ch.bones must have hips, spine, head, both arms and both legs.
  canRide(ch) {
    const B = ch.bones;
    return !!(this.ready && B.hips && B.head && B.spine && B.spine.length &&
      SIDES.every(([s]) => ['thigh', 'calf', 'foot', 'upperarm', 'lowerarm'].every((k) => B[k + s])));
  }

  // standUp is for Alicia's legs. Lowers the standing hips for shorter ones, until the knees keep some bend all the way round.
  fitLegs(t, ch) {
    const { angle, up } = this, straightest = () => {
      let bend = 180;
      for (let i = 0; i < 24; i++) {
        this.angle = i / 24 * 2 * Math.PI;
        this.update(0, t, ch);
        bend = Math.min(bend, this.report.kneeL.bend, this.report.kneeR.bend);
      }
      return bend;
    };
    this.up = 1;
    this.lower = 0;
    while (straightest() < LEAST_KNEE_BEND && this.lower < 0.1) this.lower += 0.0025;
    Object.assign(this, { angle, up });
  }

  // The hold each hand keeps on the bar and on the horn (`grip.held`), so that a settled hand and its fingers stay still:
  // the hand lies as it would for the forearm's mean direction over a turn of the cranks, seated and standing.
  learnHolds(t, ch) {
    const { angle, up } = this, grips = Object.values(ch.grips || {});
    this.learning = true;
    for (const g of grips) { g.held = {}; g.forearms = { bar: V(), horn: V() }; }
    for (const u of [0, 1]) {
      this.up = u;
      for (let i = 0; i < 8; i++) { this.angle = i / 8 * 2 * Math.PI; this.update(0, t, ch); }
    }
    for (const g of grips) for (const f of Object.values(g.forearms)) f.normalize();
    Object.assign(this, { angle, up, learning: false });
  }

  update(dt, t, ch) {
    const P = this.params, B = ch.bones, N = this.nodes;
    if (P.crank !== this.builtCrank) this.buildCranks();
    this.angle = (this.angle + (P.cadence / 60) * 2 * Math.PI * dt) % (2 * Math.PI);
    this.up = THREE.MathUtils.clamp(this.up + (P.standing ? 1 : -1) * dt / Math.max(P.rise, 1e-3), 0, 1);
    const up = ease(this.up);
    this.stand = up;

    for (const [b, p, q] of ch.restPose) { b.position.copy(p); b.quaternion.copy(q); }
    ch.model.updateMatrixWorld(true);
    if (this.measured !== ch.model || this.measuredHeight !== ch.height) {
      this.soles = measureSoles(ch.meshes, B);
      this.measured = ch.model; this.measuredHeight = ch.height;
      this.fitLegs(t, ch);
      for (const [b, p, q] of ch.restPose) { b.position.copy(p); b.quaternion.copy(q); }
      ch.model.updateMatrixWorld(true);
    }
    // Again when a parameter changes, but for the cadence and standing.
    const holds = JSON.stringify({ ...P, cadence: 0, standing: 0 }) + this.lower;
    if (!this.learning && (this.heldFor !== holds || this.heldModel !== ch.model)) {
      this.heldFor = holds; this.heldModel = ch.model;
      this.learnHolds(t, ch);
      for (const [b, p, q] of ch.restPose) { b.position.copy(p); b.quaternion.copy(q); }
      ch.model.updateMatrixWorld(true);
    }
    const restHead = worldQuat(B.head);
    const rest = {};
    for (const [s] of SIDES) rest[s] = { foot: worldQuat(B['foot' + s]) };

    // Torso: the pelvis takes part of the lean and the spine bends for the rest. It rocks towards the pushing leg.
    const push = Math.sin(this.angle) * P.sway;          // +1 when the left leg pushes
    const breath = Math.sin(t * 2 * Math.PI * 0.45) * P.sway;
    // She straightens up once the hips are on their way forward, so that the hands can reach.
    const act = this.learning ? null : this.act;
    const lean = rad(mix(P.lean, P.standLean, ease((this.up - 0.25) / 0.75)) - WAVE.rise * ease(act?.wave?.up ?? 0));
    const hipJoints = () => worldPos(B.thighL).add(worldPos(B.thighR)).multiplyScalar(0.5);
    turn(B.hips, rot(Z, rad(mix(-1.6, -5, up)) * push).multiply(rot(Y, rad(mix(-1.2, 3, up)) * push)).multiply(rot(X, lean * 0.45)));
    // Seated, the hips rest on the saddle. Standing, they hang over the pushing leg and rise as it straightens.
    const seated = N.saddle.clone().add(V(0.004 * push, P.seat, -P.seatBack));
    const standing = V(0.04 * push, N.axis.L.y + P.standUp - this.lower + 0.012 * P.sway * Math.cos(2 * this.angle), N.axis.L.z + P.standForward);
    // The pushing side of the pelvis turns back when standing, which keeps the knee off the handlebar.
    // Up first and then forward (the other way round to sit down), to clear the saddle.
    const lift = ease(this.up / 0.85), slide = ease((this.up - 0.08) / 0.92);
    const hipsAt = V(mix(seated.x, standing.x, up), mix(seated.y, standing.y, lift), mix(seated.z, standing.z, slide));
    moveTo(B.hips, worldPos(B.hips).add(hipsAt.sub(hipJoints())));
    const n = B.spine.length;
    for (const b of B.spine) {
      turn(b, rot(Z, rad(mix(-1.2, 7, up)) * push / n).multiply(rot(Y, rad(mix(0, -3, up)) * push / n))
        .multiply(rot(X, (lean * 0.55 + rad(0.8) * breath) / n)));
    }
    // Standing upright, the shoulders reach forward so that the hands stay on the handlebar.
    for (const [s, sign] of SIDES) {
      const clavicle = B['upperarm' + s].parent;
      if (clavicle.isBone && !B.spine.includes(clavicle)) turn(clavicle, rot(Y, -sign * rad(P.standShoulders) * up));
    }
    // Head: level whatever the torso does, with a slight nod at twice the cadence, looking around.
    // `act.lookAt` turns the head and the eyes to a point instead.
    const neck = B.head.parent, to = act?.lookAt ? act.lookAt.clone().sub(worldPos(B.head)) : Z, there = ease(act?.look ?? 0);
    const side = Math.atan2(to.x, to.z), high = Math.atan2(to.y, Math.hypot(to.x, to.z));
    if (neck.isBone && !B.spine.includes(neck)) turn(neck, rot(Y, side * HEAD_SHARE * 0.4 * there).multiply(rot(X, -lean * 0.45)));
    const nod = mix(rad(3), -high * HEAD_SHARE, there) + rad(1.1) * P.sway * Math.cos(2 * this.angle);
    const look = lookAround(t);
    this.gaze = mix(look.eyes * P.eyeShift * P.look, side * (1 - HEAD_SHARE) * EYE_SHIFT, there);
    this.gazeUp = high * (1 - HEAD_SHARE) * EYE_SHIFT * there;
    const turned = look.head * P.look * (1 - there);
    setWorldQuat(B.head, rot(Y, rad(P.headTurn) * turned + side * HEAD_SHARE * there).multiply(rot(Z, rad(0.8) * push - rad(1) * turned)).multiply(rot(X, nod)).multiply(restHead));

    this.cranks.rotation.x = this.angle;
    this.cranks.updateMatrixWorld(true);
    for (const [s, sign] of SIDES) {
      this.report['knee' + s] = this.poseLeg(s, sign, B, rest[s]);
      this.report['elbow' + s] = this.poseArm(s, sign, B, ch.grips && ch.grips[s]);
    }
  }

  poseLeg(s, sign, B, rest) {
    const { pedal, side, outer } = this.pedals[s], sole = this.soles[s];
    const P = this.params;
    const a = this.angle + (s === 'L' ? 0 : Math.PI);    // 0 = top, pi/2 = front
    // Toes down: seated, most on the way up; standing, most at the bottom.
    const wanted = rad(mix(15 - 9 * Math.sin(a), P.standToes - P.standAnkling * Math.cos(a), this.stand));
    const x = outer + 0.004 + sole.half;
    pedal.position.x = sign * x;
    pedal.updateWorldMatrix(true, false);
    const at = worldPos(pedal), thigh = B['thigh' + s], calf = B['calf' + s], foot = B['foot' + s];
    const start = [thigh.quaternion.clone(), calf.quaternion.clone()];
    let r, footTurn;
    // Puts the foot on the pedal, pitched; returns how far it folds up towards the shin.
    const place = (pitch) => {
      thigh.quaternion.copy(start[0]); calf.quaternion.copy(start[1]);
      thigh.updateMatrixWorld(true);
      footTurn = rot(X, pitch).multiply(rot(Y, sign * rad(3) - sole.yaw));
      const ankle = at.clone().add(V(0, PEDAL.height / 2, 0).applyQuaternion(rot(X, pitch))).add(sole.toAnkle.clone().applyQuaternion(footTurn));
      r = solveLimb(thigh, calf, foot, ankle, V(sign * 0.12, 0.25, 1));
      return Math.asin(THREE.MathUtils.clamp(worldPos(calf).sub(worldPos(foot)).normalize().dot(V(0, 0, 1).applyQuaternion(rot(X, pitch))), -1, 1));
    };
    // Ankles only fold so far: past that, the heel comes up instead.
    const fold = place(wanted), [free, most] = ANKLE_FOLD.map(rad);
    let pitch = wanted;
    if (fold > free) {
      const allowed = free + (most - free) * (1 - Math.exp(-(fold - free) / (most - free)));
      let low = wanted, high = wanted + rad(60);
      for (let i = 0; i < 12; i++) {
        pitch = (low + high) / 2;
        if (place(pitch) > allowed) low = pitch; else high = pitch;
      }
    }
    r.ankle = THREE.MathUtils.radToDeg(place(pitch));
    r.toes = THREE.MathUtils.radToDeg(pitch);
    pedal.quaternion.copy(worldQuat(side).invert().multiply(rot(X, pitch)));
    pedal.updateMatrixWorld(true);
    setWorldQuat(foot, footTurn.multiply(rest.foot));
    return r;
  }

  poseArm(s, sign, B, grip) {
    const upper = B['upperarm' + s], fore = B['lowerarm' + s];
    const hand = grip ? grip.hand : fore.children.find((c) => c.isBone);
    if (!hand) return null;
    const P = this.params, N = this.nodes;
    // One hand changes grip and then the other, so that she always holds on. 0 = on the bar, 1 = on the horn.
    const [start, end] = HAND_CHANGE[s];
    const change = ease((this.up - start) / (end - start));
    const off = Math.sin(Math.PI * change);   // off the handlebar, 1 = halfway
    const horn = V(0, 0.9, 0.43).normalize();   // direction of the horns
    const hornAt = N.grip[s].clone().addScaledVector(horn, P.standGrip);
    const pole = V(sign * 0.75, -0.6, -0.25);
    // Off the handlebar, the hand goes around the back of the horn.
    const detour = V(sign * 0.01, 0.03, -0.05).multiplyScalar(off);
    if (!grip) return solveLimb(upper, fore, hand, N.bar[s].clone().lerp(hornAt, change).add(detour), pole);
    const from = new THREE.Matrix4().makeBasis(grip.along, grip.across, V().crossVectors(grip.along, grip.across)).transpose();
    const scale = hand.getWorldScale(V()).x, len = grip.len * (scale / grip.modelScale);
    // Hand around a bar at a point: `bar` is the direction of the bar on the thumb's side. The hand follows the forearm: it
    // turns around the bar as much as it needs, and slants on it up to GRIP_SLANT.
    const hold = (at, bar, forearm) => {
      const square = forearm.clone().addScaledVector(bar, -forearm.dot(bar)).normalize();
      const back = V().crossVectors(bar, square).multiplyScalar(sign);
      const slant = rad(GRIP_SLANT) * Math.tanh(Math.asin(THREE.MathUtils.clamp(forearm.dot(bar), -1, 1)) / rad(GRIP_SLANT));
      const along = square.clone().multiplyScalar(Math.cos(slant)).addScaledVector(bar, Math.sin(slant));
      const thumb = bar.clone().multiplyScalar(Math.cos(slant)).addScaledVector(square, -Math.sin(slant));
      const to = new THREE.Matrix4().makeBasis(along, thumb, V().crossVectors(along, thumb));
      const q = new THREE.Quaternion().setFromRotationMatrix(to.multiply(from)), toHand = q.clone().invert();
      const wrist = at.clone().addScaledVector(along, -grip.barAlong * scale).addScaledVector(thumb, -HAND.barAcross * len);
      return { q, wrist: wrist.addScaledVector(back, palmOn(wrist.clone().sub(at), back, bar, toHand) * scale), at: at.clone(), bar };
    };
    // How far to move the hand along `back` (out of its back), in its rest units, so that the bar lies on the palm without
    // going into it: `offset` is where the wrist would be without moving it, from the bar's point.
    const palmOn = (offset, back, bar, toHand) => {
      const b = back.clone().applyQuaternion(toHand), d = bar.clone().applyQuaternion(toHand);
      const w0 = offset.applyQuaternion(toHand).divideScalar(scale), r2 = (BAR_RADIUS / scale) ** 2;
      const bp = b.clone().addScaledVector(d, -b.dot(d)), bb = bp.lengthSq();
      let most = 0;
      for (const p of grip.palmPoints) {
        const w = w0.clone().add(p);
        w.addScaledVector(d, -w.dot(d));
        const wb = w.dot(bp), disc = wb * wb - bb * (w.lengthSq() - r2);
        if (disc > 0) most = Math.max(most, (-wb + Math.sqrt(disc)) / bb);
      }
      return most;
    };
    // Seated: overhand on the horizontal bar, thumbs inwards. Standing: thumb up along the horn, back of the hand out.
    // The wrist's place depends on the forearm and the forearm on the wrist's: a few rounds settle both.
    // The hold on the bar and on the horn is the same every frame (`learnHolds`): how the hand lies on the bar, its fingers
    // and its thumb. Worked out for each frame, it followed the forearm a little and the fingers jumped between contacts.
    const keep = (place, at, bar) => {
      if (this.learning || !grip.forearms) return null;
      if (!grip.held[place]) grip.held[place] = hold(at, bar, grip.forearms[place]);
      return grip.held[place];
    };
    const keptBar = keep('bar', N.bar[s], V(-sign, 0, 0)), keptHorn = keep('horn', hornAt, horn);
    const relRest = hand.quaternion.clone(), unposed = [upper.quaternion.clone(), fore.quaternion.clone()];
    const forearm = V(0, -0.4, 1).normalize();
    let q, r, low, high;
    for (let i = 0; i < 10; i++) {
      low = keptBar ?? hold(N.bar[s], V(-sign, 0, 0), forearm); high = keptHorn ?? hold(hornAt, horn, forearm);
      q = low.q.clone().slerp(high.q, change);
      upper.quaternion.copy(unposed[0]); fore.quaternion.copy(unposed[1]);
      upper.updateMatrixWorld(true);
      r = solveLimb(upper, fore, hand, low.wrist.clone().lerp(high.wrist, change).add(detour), pole);
      forearm.lerp(worldPos(hand).sub(worldPos(fore)).normalize(), 0.5).normalize();
    }
    // Waving: the hand leaves the bar, back and up first, to clear the horn, and then out before it is as high as the face.
    const wave = !this.learning && this.act?.wave?.side === s && this.act.wave.up > 0 ? this.act.wave : null;
    if (wave) {
      upper.quaternion.copy(unposed[0]); fore.quaternion.copy(unposed[1]);
      upper.updateMatrixWorld(true);
      const shoulder = worldPos(upper), elbow = worldPos(fore), l1 = shoulder.distanceTo(elbow), l2 = elbow.distanceTo(worldPos(hand));
      const swing = rad(WAVE.swing) * Math.sin(2 * Math.PI * WAVE.rate * wave.t);
      const upwards = (angle) => V(sign * Math.sin(angle), Math.cos(angle), 0.1).normalize();
      const out = V(sign * WAVE.upper[0], WAVE.upper[1], WAVE.upper[2]).normalize();
      const to = shoulder.clone().addScaledVector(out, l1).addScaledVector(upwards(rad(WAVE.tilt) + swing), l2);
      const fingers = upwards(rad(WAVE.tilt) * 0.5 + swing * 1.5);
      const palm = this.act.lookAt ? this.act.lookAt.clone().sub(to).setY(0).normalize() : Z.clone();
      const back = palm.negate().addScaledVector(fingers, palm.dot(fingers) * -1).normalize();
      const thumb = V().crossVectors(fingers, back).multiplyScalar(sign);
      const open = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(fingers, thumb, V().crossVectors(fingers, thumb)).multiply(from));
      const start = low.wrist.clone().lerp(high.wrist, change).add(detour);
      const lift = ease(wave.up / 0.95), away = ease((wave.up - 0.12) / 0.5);
      q.slerp(open, ease(wave.up));
      r = solveLimb(upper, fore, hand, V(mix(start.x, to.x, away), mix(start.y, to.y, lift), mix(start.z, to.z, lift)), pole.clone().lerp(out, ease(wave.up)));
    }
    const along = grip.along.clone().applyQuaternion(q);
    // Share the wrist's twist with the forearm, so the skin does not wring at the wrist.
    const rel = worldQuat(fore).invert().multiply(q).multiply(relRest.invert());
    const axis = hand.position.clone().normalize();
    const twist = 2 * Math.atan2(V(rel.x, rel.y, rel.z).dot(axis), rel.w);
    fore.quaternion.multiply(rot(axis, Math.atan2(Math.sin(twist), Math.cos(twist)) * 0.5));
    fore.updateMatrixWorld(true);
    setWorldQuat(hand, q);
    r.wrist = Math.abs(THREE.MathUtils.radToDeg(Math.acos(THREE.MathUtils.clamp(worldPos(hand).sub(worldPos(fore)).normalize().dot(along), -1, 1))));
    // In the hand's axes (along, across and out of it): curl towards the palm, around the one across.
    const axes = q.clone().multiply(new THREE.Quaternion().setFromRotationMatrix(from).invert());
    const bend = (bones, local) => { for (const b of bones) turn(b, axes.clone().multiply(local).multiply(axes.clone().invert())); };
    const curl = (deg) => rot(Y, -sign * rad(deg));
    // Each finger closes until it touches the bar, at the place on the bar and on the horn, and in between as much as at both.
    const closed = (1 - 0.6 * off) * (1 - ease((wave?.up ?? 0) / 0.6)), most = [P.curl, P.curl, P.tipCurl];
    const on = (pose) => {
      const toHand = pose.q.clone().invert();
      const centre = pose.at.clone().sub(pose.wrist).applyQuaternion(toHand).divideScalar(scale);
      return closeOn(grip, centre, pose.bar.clone().applyQuaternion(toHand), (BAR_RADIUS + 0.001) / scale, most);
    };
    // The thumb goes around the bar on the other side from the fingers (`wrapThumb`).
    const thumbOn = (pose) => {
      if (!grip.thumbChain.bones.length) return [];
      const toHand = pose.q.clone().invert();
      const centre = pose.at.clone().sub(pose.wrist).applyQuaternion(toHand).divideScalar(scale);
      return wrapThumb(grip, centre, pose.bar.clone().applyQuaternion(toHand), (BAR_RADIUS + 0.001) / scale, P.thumb);
    };
    // Only the pose in use, and both while the hand changes; once for a hand that is settled.
    const settle = (pose) => pose.fingers ? pose : Object.assign(pose, { fingers: on(pose), thumb: thumbOn(pose) });
    const a = change < 1 ? settle(low) : null, b = change > 0 ? settle(high) : a;
    if (this.learning) grip.forearms[this.up ? 'horn' : 'bar'].add(forearm);
    const [atBar, atHorn] = [(a ?? b).fingers, b.fingers], [atBarT, atHornT] = [(a ?? b).thumb, b.thumb];
    grip.fingers.forEach((f, i) => f.bones.forEach((b, j) => bend([b], curl(mix(atBar[i][j], atHorn[i][j], change) * closed))));
    if (grip.thumbChain.bones.length) {
      const none = new THREE.Quaternion();
      grip.thumbChain.bones.forEach((b, j) => {
        const local = atBarT[j].clone().slerp(atHornT[j], change);
        turn(b, q.clone().multiply(none.clone().slerp(local, closed)).multiply(q.clone().invert()));
      });
    }
    hand.updateMatrixWorld(true);
    return r;
  }
}
