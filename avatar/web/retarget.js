// Retarget animation clips between humanoid skeletons with different rest poses and proportions (for example the
// Quaternius clips, made for its T-pose mannequin, onto a character auto-rigged in A-pose by Meshy or Mixamo).
//
// Each target bone is first swung to point like the matching source bone at rest (so an A-pose arm is treated as
// the mannequin's T-pose arm), then takes the source bone's rotation relative to its rest pose, measured in the
// character's frame: world_target = (world_source * rest_source^-1) * align * rest_target. The hips also copy
// the source's hips motion, scaled by the ratio of hip heights. Bones without a match keep their rest pose.
import * as THREE from 'three';

const clean = (n) => n.toLowerCase().replace(/mixamorig\d*[:_]?/, '').replace(/^bip0?1[\s_]?/, '').trim();
function sideOf(n) {
  if (/(^l[\s_.]|left|[\s_.]l$|_l_|\.l$)/.test(n)) return 'L';
  if (/(^r[\s_.]|right|[\s_.]r$|_r_|\.r$)/.test(n)) return 'R';
  return null;
}

// Roles per side; first matching bone (in hierarchy order) wins. Order matters: the more specific tests first.
const LIMB = [
  ['lowerarm', /(lowerarm|lower_arm|forearm)/],
  ['upperarm', /(upperarm|upper_arm|^(left|right)[\s_]?arm$|^arm[\s_.]?[lr]$|^[lr][\s_.]?arm$)/],
  ['clavicle', /(clavicle|shoulder|collar)/],
  ['hand', /(^|[\s_])hand([\s_.]?[lr])?$|^(left|right)[\s_]?hand$/],
  ['calf', /(calf|shin|lowerleg|lower_leg|^(left|right)[\s_]?leg$|^leg[\s_.]?[lr]$|knee)/],
  ['thigh', /(thigh|upleg|upperleg|up_leg)/],
  ['foot', /(^|[\s_])foot([\s_.]?[lr])?$|^(left|right)[\s_]?foot$|ankle/],
  ['toe', /(toe|ball)(base)?([\s_.]?[lr])?$/],
];

export function humanoidMap(model) {
  const bones = [];
  model.traverse((o) => { if (o.isBone) bones.push(o); });
  const map = {};
  for (const b of bones) {
    const n = clean(b.name);
    if (/(_end|end$|twist|leaf|_ik|ik_|pole|helper)/.test(n)) continue;
    if (!map.hips && /(^|[\s_])(hips|pelvis)$/.test(n)) { map.hips = b; continue; }
    if (!map.neck && /neck/.test(n)) { map.neck = b; continue; }
    if (!map.head && /^head$/.test(n)) { map.head = b; continue; }
    const s = sideOf(n);
    if (s) {
      // Finger bones stay unmapped unless both skeletons name them the same way (see fingerKey).
      if (/(thumb|index|middle|ring|pinky|finger)/.test(n)) continue;
      for (const [role, re] of LIMB) {
        if (re.test(n)) { if (!map[role + s]) map[role + s] = b; break; }
      }
    }
  }
  if (!map.hips) map.hips = bones[0];
  // Spine chain: bones between the hips and the neck (or the arms' common parent).
  const spine = [];
  const top = map.neck || (map.clavicleL || map.upperarmL)?.parent;
  for (let b = top && top !== map.neck ? top : top?.parent; b && b !== map.hips; b = b.parent) {
    if (b.isBone) spine.unshift(b);
  }
  map.spine = spine;
  map.fingers = {};
  for (const b of bones) {
    const k = fingerKey(clean(b.name));
    if (k) map.fingers[k] = b;
  }
  return map;
}

// "index_01_l" / "LeftHandIndex1" -> "index1L"
function fingerKey(n) {
  const f = n.match(/(thumb|index|middle|ring|pinky)/);
  const d = n.match(/(\d)(?!.*\d)/);
  const s = sideOf(n);
  return f && d && s ? `${f[1]}${Number(d[1])}${s}` : null;
}

// Pairs [targetBone, sourceBone].
function pairs(src, tgt) {
  const out = [];
  for (const k of Object.keys(tgt)) {
    if (k === 'spine' || k === 'fingers') continue;
    if (tgt[k] && src[k]) out.push([tgt[k], src[k], k]);
  }
  const n = tgt.spine.length, m = src.spine.length;
  for (let i = 0; i < n && m; i++) out.push([tgt.spine[i], src.spine[n === 1 ? m - 1 : Math.round((i * (m - 1)) / (n - 1))], 'spine' + i]);
  for (const k of Object.keys(tgt.fingers)) if (src.fingers[k]) out.push([tgt.fingers[k], src.fingers[k], 'finger:' + k]);
  return out;
}

// Next joint along each chain, used for bone directions: role -> child role.
function childRole(role, nSpine) {
  const m = role.match(/^(clavicle|upperarm|lowerarm|thigh|calf|foot)([LR])$/);
  if (m) return { clavicle: 'upperarm', upperarm: 'lowerarm', lowerarm: 'hand', thigh: 'calf', calf: 'foot', foot: 'toe' }[m[1]] + m[2];
  if (role === 'hips') return 'spine0';
  if (role.startsWith('spine')) { const i = +role.slice(5); return i + 1 < nSpine ? 'spine' + (i + 1) : 'neck'; }
  if (role === 'neck') return 'head';
  const f = role.match(/^finger:([a-z]+)(\d)([LR])$/);
  if (f) return `finger:${f[1]}${+f[2] + 1}${f[3]}`;
  return null;
}

// Rotation / position of a node relative to the model root, from up-to-date world matrices.
const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3();
function rel(root, o) { _m.copy(root.matrixWorld).invert().multiply(o.matrixWorld).decompose(_p, _q, _s); }
const relQ = (root, o) => { rel(root, o); return _q.clone(); };
const relP = (root, o) => { rel(root, o); return _p.clone(); };

// Facing of a skeleton in its model frame, from the left-right hip axis: forward = left x up.
function facing(root, map) {
  const l = map.thighL || map.upperarmL, r = map.thighR || map.upperarmR;
  if (!l || !r) return 0;
  const f = relP(root, l).sub(relP(root, r)).cross(new THREE.Vector3(0, 1, 0));
  return Math.atan2(f.x, f.z);
}

// Snapshot of a skeleton at rest, relative to its model root.
function restInfo(root, map) {
  root.updateMatrixWorld(true);
  const q = new Map(), p = new Map();
  root.traverse((o) => { q.set(o, relQ(root, o)); p.set(o, relP(root, o)); });
  const feet = [map.footL, map.footR].filter(Boolean).map((f) => relP(root, f).y);
  const floor = feet.length ? Math.min(...feet) : 0;
  return { q, p, hipHeight: Math.max(relP(root, map.hips).y - floor, 1e-3), yaw: facing(root, map) };
}

export class Retargeter {
  // source: a model (scene) the clips were made for, in its rest pose. target: the character, in its rest pose.
  constructor(source, target) {
    this.src = source; this.tgt = target;
    source.updateMatrixWorld(true); target.updateMatrixWorld(true);
    this.srcMap = humanoidMap(source); this.tgtMap = humanoidMap(target);
    this.srcRest = restInfo(source, this.srcMap); this.tgtRest = restInfo(target, this.tgtMap);
    this.pairs = pairs(this.srcMap, this.tgtMap);
    this.bySrc = new Map(this.pairs.map(([t, s]) => [t, s]));
    // Source frame -> target frame (both are Y-up; they may face different ways).
    this.turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), this.tgtRest.yaw - this.srcRest.yaw);
    this.order = [];
    target.traverse((o) => { if (o.isBone) this.order.push(o); });
    // Rest-pose alignment of the arms: the swing that turns each target arm bone to point like its source bone at
    // rest (an A-pose arm up to the mannequin's T-pose). Clip rotations are then applied from that aligned pose.
    // Hands and fingers take their forearm's alignment.
    const byRole = new Map(this.pairs.map(([t, s, r]) => [r, [t, s]]));
    const nSpine = this.pairs.filter(([, , r]) => r.startsWith('spine')).length;
    const align = new Map();
    for (const b of this.order) {
      const role = this.pairs.find(([t]) => t === b)?.[2];
      let q = null;
      // Only the arms differ in what their rest pose means (A-pose vs T-pose); torso, head and legs are standing
      // in both, and forcing the source's bone directions there tilts the head and lifts the toes.
      const c = role && /^(upperarm|lowerarm)/.test(role) && byRole.get(childRole(role, nSpine));
      if (c) {
        const dt = this.tgtRest.p.get(c[0]).clone().sub(this.tgtRest.p.get(b)).normalize();
        const ds = this.srcRest.p.get(c[1]).clone().sub(this.srcRest.p.get(this.bySrc.get(b))).applyQuaternion(this.turn).normalize();
        if (dt.lengthSq() > 0 && ds.lengthSq() > 0) q = new THREE.Quaternion().setFromUnitVectors(dt, ds);
      }
      align.set(b, q || (/^(hand|finger)/.test(role || '') && align.get(b.parent)) || new THREE.Quaternion());
    }
    this.align = align;
    this.restLocal = new Map(this.order.map((b) => [b, b.quaternion.clone()]));
  }

  get mapped() { return this.pairs.length; }

  retarget(clip, fps = 30) {
    const { src, tgt, srcRest, tgtRest, turn } = this;
    if (!this.srcNames) { this.srcNames = new Set(); src.traverse((o) => this.srcNames.add(o.name)); }
    const playable = new THREE.AnimationClip(clip.name, clip.duration,
      clip.tracks.filter((t) => this.srcNames.has(t.name.slice(0, t.name.lastIndexOf('.')))));
    const mixer = new THREE.AnimationMixer(src);
    const action = mixer.clipAction(playable).play();
    const frames = Math.max(2, Math.round(clip.duration * fps) + 1);
    const times = new Float32Array(frames);
    const qv = new Map(this.order.filter((b) => this.bySrc.has(b)).map((b) => [b, new Float32Array(frames * 4)]));
    const hips = this.tgtMap.hips, hv = new Float32Array(frames * 3);
    const hipScale = tgtRest.hipHeight / srcRest.hipHeight;
    const turnInv = turn.clone().invert();
    const hipsParent = hips.parent;
    const parentInv = new THREE.Matrix4().copy(tgt.matrixWorld).invert().multiply(hipsParent.matrixWorld).invert();
    const W = new Map();
    const d = new THREE.Quaternion(), w = new THREE.Quaternion(), l = new THREE.Quaternion(), p = new THREE.Vector3();
    for (let f = 0; f < frames; f++) {
      const t = Math.min(clip.duration, f / fps);
      times[f] = t;
      mixer.setTime(t);
      src.updateMatrixWorld(true);
      W.clear();
      for (const b of this.order) {
        const parentW = W.get(b.parent) || tgtRest.q.get(b.parent);
        const s = this.bySrc.get(b);
        if (s) {
          // delta = turn * (Ws * Ws0^-1) * turn^-1 ; Wt = delta * align * Wt0
          d.copy(relQ(src, s)).multiply(srcRest.q.get(s).clone().invert());
          d.premultiply(turn).multiply(turnInv);
          w.copy(d).multiply(this.align.get(b)).multiply(tgtRest.q.get(b));
          l.copy(parentW).invert().multiply(w);
          qv.get(b).set([l.x, l.y, l.z, l.w], f * 4);
          W.set(b, w.clone());
        } else {
          W.set(b, parentW.clone().multiply(this.restLocal.get(b)));
        }
      }
      // Hips: source displacement from rest, turned and scaled, added to the target's rest position.
      p.copy(relP(src, this.srcMap.hips)).sub(srcRest.p.get(this.srcMap.hips)).applyQuaternion(turn)
        .multiplyScalar(hipScale).add(tgtRest.p.get(hips)).applyMatrix4(parentInv);
      hv.set([p.x, p.y, p.z], f * 3);
    }
    action.stop(); mixer.uncacheRoot(src);
    const tracks = [...qv].map(([b, v]) => new THREE.QuaternionKeyframeTrack(`${b.name}.quaternion`, times, v));
    tracks.push(new THREE.VectorKeyframeTrack(`${hips.name}.position`, times, hv));
    return new THREE.AnimationClip(clip.name, clip.duration, tracks);
  }
}
