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
const HAND = { knuckle: 0.56, middle: 0.76, barAlong: 0.53, barDepth: 0.23, barAcross: -0.06 };
// When each hand moves between the horizontal bar and the horns, as fractions of the way up.
const HAND_CHANGE = { L: [0.1, 0.55], R: [0.45, 0.9] };

const LEAST_KNEE_BEND = 18;   // when standing, degrees
// How far the foot folds up towards the shin, degrees from square to it: free up to the first, never over the second.
const ANKLE_FOLD = [8, 24];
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
  curl: 72,           // finger curl per joint, degrees
  tipCurl: 40,        // curl of the last joint, in rigs that have it, degrees
  thumb: 20,          // thumb curl, degrees
  thumbDown: 45,      // thumb turned down along the bar, degrees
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
      hand, len, along: along.clone().applyQuaternion(toLocal), across: across.clone().applyQuaternion(toLocal), back: back.clone().applyQuaternion(toLocal),
      modelScale: hand.getWorldScale(V()).x,
    };
    if (own.size > 1) {
      for (const [joint, name] of Object.entries(JOINTS)) {
        grip[joint] = [];
        hand.traverse((b) => { if (b !== hand && name.test(b.name)) grip[joint].push(b); });
      }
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
  }
  for (const m of meshes) if (m.isSkinnedMesh) m.skeleton.init();
  return grips;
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
    const restHead = worldQuat(B.head);
    const rest = {};
    for (const [s] of SIDES) rest[s] = { foot: worldQuat(B['foot' + s]) };

    // Torso: the pelvis takes part of the lean and the spine bends for the rest. It rocks towards the pushing leg.
    const push = Math.sin(this.angle) * P.sway;          // +1 when the left leg pushes
    const breath = Math.sin(t * 2 * Math.PI * 0.45) * P.sway;
    // She straightens up once the hips are on their way forward, so that the hands can reach.
    const lean = rad(mix(P.lean, P.standLean, ease((this.up - 0.25) / 0.75)));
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
    const neck = B.head.parent;
    if (neck.isBone && !B.spine.includes(neck)) turn(neck, rot(X, -lean * 0.45));
    const nod = rad(3) + rad(1.1) * P.sway * Math.cos(2 * this.angle);
    const look = lookAround(t);
    this.gaze = look.eyes * P.eyeShift * P.look;
    const turned = look.head * P.look;
    setWorldQuat(B.head, rot(Y, rad(P.headTurn) * turned).multiply(rot(Z, rad(0.8) * push - rad(1) * turned)).multiply(rot(X, nod)).multiply(restHead));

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
    const len = grip.len * (hand.getWorldScale(V()).x / grip.modelScale);
    // Hand around a bar at a point: `bar` is the direction of the bar on the thumb's side. The hand follows the forearm: it
    // turns around the bar as much as it needs, and slants on it up to GRIP_SLANT.
    const hold = (at, bar, forearm) => {
      const square = forearm.clone().addScaledVector(bar, -forearm.dot(bar)).normalize();
      const back = V().crossVectors(bar, square).multiplyScalar(sign);
      const slant = rad(GRIP_SLANT) * Math.tanh(Math.asin(THREE.MathUtils.clamp(forearm.dot(bar), -1, 1)) / rad(GRIP_SLANT));
      const along = square.clone().multiplyScalar(Math.cos(slant)).addScaledVector(bar, Math.sin(slant));
      const thumb = bar.clone().multiplyScalar(Math.cos(slant)).addScaledVector(square, -Math.sin(slant));
      const to = new THREE.Matrix4().makeBasis(along, thumb, V().crossVectors(along, thumb));
      return {
        q: new THREE.Quaternion().setFromRotationMatrix(to.multiply(from)),
        wrist: at.clone().addScaledVector(along, -HAND.barAlong * len).addScaledVector(thumb, -HAND.barAcross * len).addScaledVector(back, HAND.barDepth * len),
      };
    };
    // Seated: overhand on the horizontal bar, thumbs inwards. Standing: thumb up along the horn, back of the hand out.
    // The wrist's place depends on the forearm and the forearm on the wrist's: a few rounds settle both.
    const relRest = hand.quaternion.clone(), unposed = [upper.quaternion.clone(), fore.quaternion.clone()];
    const forearm = V(0, -0.4, 1).normalize();
    let q, r;
    for (let i = 0; i < 10; i++) {
      const low = hold(N.bar[s], V(-sign, 0, 0), forearm), high = hold(hornAt, horn, forearm);
      q = low.q.slerp(high.q, change);
      upper.quaternion.copy(unposed[0]); fore.quaternion.copy(unposed[1]);
      upper.updateMatrixWorld(true);
      r = solveLimb(upper, fore, hand, low.wrist.lerp(high.wrist, change).add(detour), pole);
      forearm.lerp(worldPos(hand).sub(worldPos(fore)).normalize(), 0.5).normalize();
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
    const closed = 1 - 0.6 * off;
    bend(grip.knuckle, curl(P.curl * closed));
    bend(grip.middle, curl(P.curl * closed));
    bend(grip.tip, curl(P.tipCurl * closed));
    bend(grip.thumb, curl(P.thumb).multiply(rot(Z, -rad(P.thumbDown))));   // and down, along the bar
    hand.updateMatrixWorld(true);
    return r;
  }
}
