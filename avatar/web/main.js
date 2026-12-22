// Character viewer for the avatars, the instructors: loads a rigged GLB, renders it (own textures or toon shader with a
// wobbly ink outline) over a transparent background, and lets you drive it like a game character (walk, run, jump, crouch).
// Procedural layers on top of the clips: lean into turns, forward lean with acceleration, crouch with two-bone
// leg IK, and a procedural walk cycle when the model has no walk clip. On the spin bike (ride.js) the whole pose is
// procedural, driven by the crank angle.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Retargeter, humanoidMap } from './retarget.js';
import { Ride, RIDE_DEFAULTS, setupGrips } from './ride.js';
import { addEyes, blinkAt, eyeUniforms, setupEyes, shapeEyes } from './eyes.js';
import { addMouth, setMouth, setupMouth } from './mouth.js';
import { Speech, SHAPES, guessTimes } from './speech.js';

// Quaternius Universal Animation Library 1 + 2 (CC0), made for its female mannequin. They play directly on
// characters with the mannequin's skeleton and are retargeted (retarget.js) onto other humanoid rigs, such as
// Meshy's or Mixamo's auto-rigs (Alicia). The mannequin is only loaded as the retargeting source.
const MANNEQUIN = '../assets/quaternius/ual2/Mannequin_F.glb';
const UAL = ['../assets/quaternius/ual1/UAL1_Standard_UE.glb', '../assets/quaternius/ual2/UAL2_Standard.glb'];
// Animation roles: [id, panel label, name patterns tried in order].
const ROLES = [
  ['idle', 'Idle', [/^idle_loop$/i, /idle/i]],
  ['walk', 'Walk', [/^walk_loop$/i, /walk/i]],
  ['run', 'Run (Shift)', [/^jog_fwd_loop$/i, /jog|run/i, /sprint/i]],
  ['crouchIdle', 'Crouch idle', [/crouch_idle/i]],
  ['crouchWalk', 'Crouch walk', [/crouch_fwd|crouch_walk/i]],
  ['jumpStart', 'Jump start', [/^jump_start$/i]],
  ['jumpLoop', 'Jump air', [/^jump_loop$/i]],
  ['jumpLand', 'Jump land', [/^jump_land$/i]],
  ['emote', 'Emote (E)', [/^dance_loop$/i, /dance/i]],
];
const ONE_SHOT = new Set(['jumpStart', 'jumpLand']);

// Movement speeds; with clips they are replaced by each clip's own speed so the feet do not slide.
const SPEED = { walk: 1.5, run: 3.8, crouchWalk: 0.9 };
let WALK_SPEED = SPEED.walk, RUN_SPEED = SPEED.run;
const GRAVITY = 14;       // m/s^2
const JUMP_SPEED = 4.6;   // m/s

// ---------------------------------------------------------------------------------------------- renderer
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setClearColor(0x000000, 0);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(35, window.innerWidth / window.innerHeight, 0.05, 200);
camera.position.set(2.6, 1.7, 4.6);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 1.0, 0);
controls.enableDamping = true;
controls.minDistance = 1.2;
controls.maxDistance = 30;
controls.maxPolarAngle = Math.PI * 0.495;

scene.add(new THREE.HemisphereLight(0xffffff, 0xb8a898, 1.1));
const sun = new THREE.DirectionalLight(0xffffff, 2.2);
const SUN_OFFSET = new THREE.Vector3(3, 6, 4);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3, near: 0.5, far: 20 });
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.02;
scene.add(sun, sun.target);

// Ground: only receives the shadow (transparent elsewhere) plus an optional faint grid to read motion.
const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.ShadowMaterial({ opacity: 0.22 }));
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);
const grid = new THREE.GridHelper(200, 200, 0x000000, 0x000000);
grid.material.transparent = true;
grid.material.opacity = 0.08;
grid.position.y = 0.001;
scene.add(grid);

// ---------------------------------------------------------------------------------------------- shared uniforms
const U = {
  uFlatten: { value: 0 }, uPoster: { value: 0 }, uSkin: { value: 0.5 }, uSkinLow: { value: 0.45 }, uSkinHue: { value: 360 },
  uThick: { value: 0.0025 }, uWobble: { value: 0.6 }, uTime: { value: 0 },
  uFadeNear: { value: 8 }, uFadeFar: { value: 14 }, uInk: { value: new THREE.Color('#1c1512') },
};

function makeGradient(bands, shadowTone) {
  const data = new Uint8Array(bands);
  for (let i = 0; i < bands; i++) {
    const v = bands === 1 ? 1 : shadowTone + (1 - shadowTone) * (i / (bands - 1));
    data[i] = Math.round(v * 255);
  }
  const tex = new THREE.DataTexture(data, bands, 1, THREE.RedFormat);
  tex.minFilter = tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}
let gradient = makeGradient(3, 0.55);

function makeToonMaterial(src) {
  const m = new THREE.MeshToonMaterial({
    color: src.color ? src.color.clone() : new THREE.Color(0xffffff),
    map: src.map || null,
    gradientMap: gradient,
    transparent: src.transparent, alphaTest: src.alphaTest, side: src.side,
  });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uFlatten = U.uFlatten;
    shader.uniforms.uPoster = U.uPoster;
    addMouth(shader);
    addEyes(shader);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uFlatten;\nuniform float uPoster;\n' + SKIN_GLSL)
      .replace('#include <map_fragment>', `
#ifdef USE_MAP
  // Sample a blurrier mip level: detail painted into the texture melts into flat colour blocks.
  vec4 sampledDiffuseColor = texture( map, vMapUv, uFlatten );
  sampledDiffuseColor.rgb = moveMouth( moveEyes( skinTone( sampledDiffuseColor.rgb ), uFlatten ), uFlatten );
  if ( uPoster > 0.5 ) sampledDiffuseColor.rgb = floor( sampledDiffuseColor.rgb * uPoster + 0.5 ) / uPoster;
  diffuseColor *= sampledDiffuseColor;
#endif`);
    shader.uniforms.uSkin = U.uSkin;
    shader.uniforms.uSkinLow = U.uSkinLow;
    shader.uniforms.uSkinHue = U.uSkinHue;
  };
  return m;
}

// Skin tone: lightens texels whose colour looks like skin (orange hue, medium saturation, bright), leaving the
// darker brown hair and the clothes alone. uSkin > 0 lightens, < 0 darkens. uSkinLow: how bright a texel must start to be
// skin (0.45; lower for dark skin, `skin_min_brightness` in characters/<id>.json). uSkinHue: the yellowest hue of the skin, in
// degrees (`skin_max_hue`, no limit by default), to leave blond hair alone. It runs before the eyes are drawn,
// which keeps the irises as they are, and eyes.js lightens the eyelids with it.

const SKIN_GLSL = `
uniform float uSkin;
uniform float uSkinLow;
uniform float uSkinHue;
vec3 toSrgb( vec3 c ) { return pow( max( c, 0.0 ), vec3( 1.0 / 2.2 ) ); }
vec3 toLin( vec3 c ) { return pow( max( c, 0.0 ), vec3( 2.2 ) ); }
vec3 skinTone( vec3 c ) {
  if ( abs( uSkin ) < 0.001 ) return c;
  vec3 s = toSrgb( c );
  float mx = max( s.r, max( s.g, s.b ) ), mn = min( s.r, min( s.g, s.b ) );
  float sat = mx > 0.0 ? ( mx - mn ) / mx : 0.0;
  // Dark skin (a low uSkinLow) is redder, and is brightened instead, which keeps its warm brown: the mix below turns it grey.
  float dark = 1.0 - smoothstep( 0.3, 0.45, uSkinLow );
  // orange-ish hue: red highest, blue lowest, green in between
  float hueOk = step( s.b, s.g ) * step( s.g, s.r ) * smoothstep( mix( 0.25, 0.1, dark ), mix( 0.45, 0.25, dark ), ( s.g - s.b ) / max( mx - mn, 1e-4 ) );
  hueOk *= 1.0 - smoothstep( uSkinHue - 2.0, uSkinHue + 2.0, 60.0 * ( s.g - s.b ) / max( mx - mn, 1e-4 ) );
  float w = hueOk * smoothstep( 0.15, 0.25, sat ) * ( 1.0 - smoothstep( 0.75, 0.9, sat ) ) * smoothstep( uSkinLow, uSkinLow + 0.17, mx )
    * ( 1.0 - dark * smoothstep( uSkinLow + 0.35, uSkinLow + 0.5, mx ) );   // dark skin: not the bright clothes
  vec3 lighter = uSkin > 0.0 ? mix( s, vec3( 1.0, 0.93, 0.86 ) * mx, 0.55 * uSkin ) + ( 1.0 - mx ) * 0.6 * uSkin
                             : s * ( 1.0 + 0.6 * uSkin );
  if ( uSkin > 0.0 ) lighter = mix( lighter, s * ( 1.0 + 1.5 * uSkin ), dark );
  s = mix( s, clamp( lighter, 0.0, 1.0 ), w );
  return toLin( s );
}`;

// Reads the texture from sharper mip levels, as the average of 16 points within the pixel. In the small levels, the pieces of
// Meshy's textures mix with their neighbours, which drew thin light lines along the seams: skin on black hair.
const MAP_GLSL = `
vec4 readMap( sampler2D t, vec2 uv ) {
  vec2 dx = dFdx( uv ), dy = dFdy( uv );
  vec4 sum = vec4( 0.0 );
  for ( int i = 0; i < 16; i ++ ) {
    vec2 o = ( vec2( i % 4, i / 4 ) + 0.5 ) / 4.0 - 0.5;
    sum += textureGrad( t, uv + o.x * dx + o.y * dy, dx / 4.0, dy / 4.0 );
  }
  return sum / 16.0;
}`;

// The original (Meshy) material gets the skin tone control too.
function addSkinTone(m) {
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uSkin = U.uSkin;
    shader.uniforms.uSkinLow = U.uSkinLow;
    shader.uniforms.uSkinHue = U.uSkinHue;
    addMouth(shader);
    addEyes(shader);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + SKIN_GLSL + MAP_GLSL)
      .replace('#include <map_fragment>', `
#ifdef USE_MAP
  vec4 sampledDiffuseColor = readMap( map, vMapUv );
  sampledDiffuseColor.rgb = moveMouth( moveEyes( skinTone( sampledDiffuseColor.rgb ), 0.0 ), 0.0 );
  diffuseColor *= sampledDiffuseColor;
#endif`);
  };
  m.customProgramCacheKey = () => 'skinTone';
  m.needsUpdate = true;
}

const NOISE_GLSL = `
uniform float uThick; uniform float uWobble; uniform float uTime; uniform float uObjScale;
uniform float uFadeNear; uniform float uFadeFar;
attribute vec3 outlineNormal;
float ohash( vec3 p ) { p = fract( p * 0.3183099 + 0.1 ); p *= 17.0; return fract( p.x * p.y * p.z * ( p.x + p.y + p.z ) ); }
float onoise( vec3 x ) {
  vec3 i = floor( x ); vec3 f = fract( x ); f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( mix( ohash( i ), ohash( i + vec3( 1, 0, 0 ) ), f.x ), mix( ohash( i + vec3( 0, 1, 0 ) ), ohash( i + vec3( 1, 1, 0 ) ), f.x ), f.y ),
              mix( mix( ohash( i + vec3( 0, 0, 1 ) ), ohash( i + vec3( 1, 0, 1 ) ), f.x ), mix( ohash( i + vec3( 0, 1, 1 ) ), ohash( i + vec3( 1, 1, 1 ) ), f.x ), f.y ), f.z );
}`;

function makeOutlineMaterial() {
  const m = new THREE.MeshBasicMaterial({ color: U.uInk.value, side: THREE.BackSide });
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      uThick: U.uThick, uWobble: U.uWobble, uTime: U.uTime, uFadeNear: U.uFadeNear, uFadeFar: U.uFadeFar,
      uObjScale: m.userData.objScale,
    });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + NOISE_GLSL)
      .replace('#include <skinning_vertex>', `#include <skinning_vertex>
  vec3 oN = outlineNormal;
  #ifdef USE_SKINNING
    oN = ( skinMatrix * vec4( outlineNormal, 0.0 ) ).xyz;
  #endif
  oN = normalize( oN );
  vec4 oView = modelViewMatrix * vec4( transformed, 1.0 );
  float oDist = -oView.z;
  // Roughly constant on-screen width, uneven like a brush (stepped in time so it "boils"), fading with distance.
  float n = onoise( transformed * uObjScale * 7.0 + floor( uTime ) * 13.17 );
  float w = uThick * oDist * max( 0.0, 1.0 + uWobble * ( n * 2.0 - 1.0 ) );
  w *= 1.0 - smoothstep( uFadeNear, uFadeFar, oDist );
  transformed += oN * w / uObjScale;`);
  };
  m.userData.objScale = { value: 1 };
  return m;
}

// Normals averaged over vertices at the same position: the hull does not crack at UV / hard-edge seams.
function addOutlineNormals(geometry) {
  if (geometry.getAttribute('outlineNormal')) return;
  const pos = geometry.getAttribute('position');
  let nrm = geometry.getAttribute('normal');
  if (!nrm) { geometry.computeVertexNormals(); nrm = geometry.getAttribute('normal'); }
  const key = (i) => `${Math.round(pos.getX(i) * 1e4)},${Math.round(pos.getY(i) * 1e4)},${Math.round(pos.getZ(i) * 1e4)}`;
  const sums = new Map();
  for (let i = 0; i < pos.count; i++) {
    const k = key(i);
    const s = sums.get(k) || [0, 0, 0];
    s[0] += nrm.getX(i); s[1] += nrm.getY(i); s[2] += nrm.getZ(i);
    sums.set(k, s);
  }
  const out = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const s = sums.get(key(i));
    const l = Math.hypot(s[0], s[1], s[2]) || 1;
    out[i * 3] = s[0] / l; out[i * 3 + 1] = s[1] / l; out[i * 3 + 2] = s[2] / l;
  }
  geometry.setAttribute('outlineNormal', new THREE.BufferAttribute(out, 3));
}

// ---------------------------------------------------------------------------------------------- character
const root = new THREE.Group();   // position + facing (yaw)
const pivot = new THREE.Group();  // procedural lean, pivots at the feet
const fit = new THREE.Group();    // scale / offset / flip of the loaded model
root.add(pivot); pivot.add(fit); scene.add(root);

const ch = {
  model: null, meshes: [], outlines: [], bones: {}, restPose: [], mixer: null, clips: [],
  actions: {}, flip: false, height: 1.7, phase: 0,
};

const loader = new GLTFLoader();
const ride = new Ride(scene);
const statusEl = document.getElementById('status');
const loadingEl = document.getElementById('loading');    // the status of an embedded viewer, which has no panel
const setStatus = (t) => { statusEl.textContent = loadingEl.textContent = t; };
// Tells the page around an embedded viewer that the model, the bike or the position changed.
const changed = () => window.dispatchEvent(new Event('viewerchange'));

function clean(name) {
  return name.toLowerCase().replace(/mixamorig\d*[:_]?/, '').replace(/^bip0?1[\s_]?/, '').trim();
}
function sideOf(n) {
  if (/(^l[\s_.]|left|[\s_.]l$|_l_)/.test(n)) return 'L';
  if (/(^r[\s_.]|right|[\s_.]r$|_r_)/.test(n)) return 'R';
  return null;
}
function childBone(b) {
  return b.children.find((c) => c.isBone) || null;
}

function findBones(model) {
  const all = [];
  model.traverse((o) => { if (o.isBone) all.push(o); });
  const B = {};
  for (const b of all) {
    const n = clean(b.name);
    const s = sideOf(n);
    if (!B.hips && /(^|[\s_])(hips|pelvis)$/.test(n)) B.hips = b;
    if (s && !B['thigh' + s] && /(thigh|upleg|upperleg|up_leg)/.test(n)) B['thigh' + s] = b;
    if (s && !B['upperarm' + s] && /(upperarm|upper_arm|^leftarm$|^rightarm$|^arm[_.]?[lr]$)/.test(n) && !/(fore|lower|twist)/.test(n)) B['upperarm' + s] = b;
  }
  if (!B.hips) B.hips = all.find((b) => /hip|pelvis/i.test(b.name)) || all[0] || null;
  for (const s of ['L', 'R']) {
    if (B['thigh' + s]) { B['calf' + s] = childBone(B['thigh' + s]); B['foot' + s] = B['calf' + s] && childBone(B['calf' + s]); }
    if (B['upperarm' + s]) B['lowerarm' + s] = childBone(B['upperarm' + s]);
  }
  B.spine = all.filter((b) => /spine|chest/i.test(b.name));
  B.head = all.find((b) => /(^|[\s_])head$/.test(clean(b.name))) || null;
  return B;
}

function disposeModel() {
  if (!ch.model) return;
  fit.remove(ch.model);
  for (const o of ch.outlines) o.parent && o.parent.remove(o);
  ch.model.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
  ch.mixer && ch.mixer.stopAllAction();
  Object.assign(ch, { model: null, meshes: [], outlines: [], bones: {}, grips: null, restPose: [], animPose: null, mixer: null, clips: [], actions: {}, retargeted: false });
}

async function loadModel(url, label, clipUrls = [], { irises = null, eye_shape: eyeShape = null, proportions = null, mouth = null } = {}) {
  loadingEl.classList.remove('done');
  setStatus(`Loading ${label}…`);
  let gltf;
  try { gltf = await loader.loadAsync(url); } catch (e) { setStatus(`Could not load ${label}: ${e.message || e}`); return; }
  disposeModel();
  const model = gltf.scene;
  ch.model = model;
  model.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = o.receiveShadow = true;
    o.frustumCulled = false;
    const src = Array.isArray(o.material) ? o.material[0] : o.material;
    if (src.map) { src.map.generateMipmaps = true; src.map.minFilter = THREE.LinearMipmapLinearFilter; }
    addSkinTone(src);
    o.userData.originalMaterial = src;
    o.userData.toonMaterial = makeToonMaterial(src);
    ch.meshes.push(o);
  });
  setupEyes(renderer, irises, ch.meshes);
  setupMouth(renderer, mouth, ch.meshes);
  shapeEyes(irises, eyeShape, ch.meshes);
  fit.add(model);
  ch.bones = findBones(model);
  ch.grips = setupGrips(model, ch.meshes, ch.bones);
  model.traverse((o) => { if (o.isBone) ch.restPose.push([o, o.position.clone(), o.quaternion.clone()]); });
  reshapeBody(proportions);

  // Ink outline: a back-face hull per mesh, sharing the skeleton of skinned meshes.
  for (const m of ch.meshes) {
    addOutlineNormals(m.geometry);
    const mat = makeOutlineMaterial();
    let hull;
    if (m.isSkinnedMesh) {
      hull = new THREE.SkinnedMesh(m.geometry, mat);
      hull.bind(m.skeleton, m.bindMatrix);
      hull.position.copy(m.position); hull.quaternion.copy(m.quaternion); hull.scale.copy(m.scale);
      m.parent.add(hull);
    } else {
      hull = new THREE.Mesh(m.geometry, mat);
      m.add(hull);
    }
    hull.frustumCulled = false;
    hull.userData.source = m;
    ch.outlines.push(hull);
  }

  ch.mixer = new THREE.AnimationMixer(model);
  applyFit();
  applyShader();
  addClips(gltf.animations, gltf.animations.length > 1 ? '' : label);
  await addLibrary(clipUrls);
  const b = ch.bones;
  const legs = b.thighL && b.calfL && b.footL && b.thighR && b.calfR && b.footR;
  setStatus(`${label}\n${ch.meshes.length} mesh(es), ${ch.restPose.length} bones, ${ch.clips.length} clips` +
    (legs ? ', leg IK ready' : ch.restPose.length ? ', legs not found (no IK)' : ', no skeleton (static)') +
    `\n${ch.speedInfo || ''}`);
  // A-pose models without clips look better walking with the arms down.
  setRange('armsDown', !ch.actions.walk && !ch.actions.idle && ch.restPose.length ? 55 : 0);
  setRange('armsFwd', ch.retargeted ? 10 : 0);
  setRange('headUp', ch.retargeted ? 10 : 0);
  loadingEl.classList.add('done');
  changed();
}

// Corrects a model that Meshy did not make in Alicia's proportions (`proportions` in characters/<id>.json): `legs` lengthens
// the thighs and the shins (the knees and ankles move away along the bones, and the skin stretches with them), `arms` the
// upper arms and the forearms in the same way, `head` scales the head with its hair. Changed in the rest pose, before the
// model is fitted to its height, so the feet stay on the floor.
function reshapeBody(p) {
  if (!p) return;
  const B = ch.bones, legs = [B.calfL, B.calfR, B.footL, B.footR];
  const arms = [B.lowerarmL, B.lowerarmR].filter(Boolean).flatMap((b) => [b, b.children.find((c) => c.isBone)]);
  for (const [b, position] of ch.restPose) {
    if (legs.includes(b)) position.multiplyScalar(p.legs ?? 1);
    if (arms.includes(b)) position.multiplyScalar(p.arms ?? 1);
  }
  if (B.head) B.head.scale.setScalar(p.head ?? 1);
  restPose();
}

function restPose() { for (const [b, p, q] of ch.restPose) { b.position.copy(p); b.quaternion.copy(q); } }

const ueRig = (m) => !!(m && m.getObjectByName('pelvis') && m.getObjectByName('upperarm_l'));
const humanoid = (m) => { const h = m && humanoidMap(m); return !!(h && h.thighL && h.thighR && h.upperarmL && h.upperarmR); };

// Add the clips of a library made for the Quaternius mannequin: directly on its skeleton, retargeted otherwise.
async function addLibrary(urls) {
  if (!urls.length || !ch.model) return;
  let rt = null;
  if (!ueRig(ch.model)) {
    if (!humanoid(ch.model)) { setStatus('Skeleton not recognised: no clips added'); return; }
    setStatus('Retargeting clips…');
    const src = (await loader.loadAsync(MANNEQUIN)).scene;
    restPose();     // she may be riding already, and the clips are measured from the rest pose
    rt = new Retargeter(src, ch.model);
    ch.retargeted = true;
    console.info(`retarget: ${rt.mapped} bones mapped`, rt.pairs.map(([t, s]) => `${t.name}<-${s.name}`).join(', '));
  }
  for (const cu of urls) {
    setStatus(`Loading clips ${cu.split('/').pop()}…`);
    try {
      const anims = (await loader.loadAsync(cu)).animations;
      addClips(rt ? anims.map((a) => rt.retarget(a)) : anims, '');
    } catch (e) { console.warn('clips', cu, e); }
  }
}

// Remove horizontal root motion from the hips/root tracks (the controller moves the character), keeping the
// vertical bob. "Horizontal" is measured in the parent bone's space, whatever its axes are.
function prepareClip(clip) {
  clip.userData = { label: clip.name.replace(/^.*\|/, '') };
  if (!ch.model) return clip;
  // Bind tracks to bones case-insensitively ("Head" vs "head") and drop tracks with no target bone.
  const byLower = new Map();
  ch.model.traverse((o) => { if (o.name) byLower.set(o.name.toLowerCase(), o.name); });
  // Also drop position tracks below the hips: in the Quaternius clips they only repeat the mannequin's bone
  // offsets, and other characters have their own joint positions.
  clip.tracks = clip.tracks.filter((t) => {
    const dot = t.name.lastIndexOf('.');
    const target = byLower.get(t.name.slice(0, dot).toLowerCase());
    if (target) t.name = target + t.name.slice(dot);
    const hips = /(^|[\s_])(hips|pelvis|root)$/.test(clean(t.name.slice(0, dot)));
    return !!target && (hips || !t.name.endsWith('.position'));
  });
  if (!document.getElementById('inPlace').checked) return clip;
  ch.model.updateMatrixWorld(true);
  const modelQ = ch.model.getWorldQuaternion(new THREE.Quaternion()).invert();
  for (const t of clip.tracks) {
    if (!t.name.endsWith('.position')) continue;
    const nodeName = t.name.slice(0, -'.position'.length);
    if (!/(^|[\s_])(hips|pelvis|root)$/.test(clean(nodeName))) continue;
    const node = ch.model.getObjectByName(nodeName);
    if (!node || !node.parent) continue;
    const pq = modelQ.clone().multiply(node.parent.getWorldQuaternion(new THREE.Quaternion()));
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(pq.invert()).normalize();
    const v = t.values, n = v.length / 3;
    const v0 = new THREE.Vector3(v[0], v[1], v[2]), p = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      const rise = p.set(v[i * 3], v[i * 3 + 1], v[i * 3 + 2]).sub(v0).dot(up);
      p.copy(v0).addScaledVector(up, rise);
      v[i * 3] = p.x; v[i * 3 + 1] = p.y; v[i * 3 + 2] = p.z;
    }
  }
  return clip;
}

// Ground speed of an in-place locomotion clip, from how far the feet travel back during the stance phase.
function measureSpeed(clip, stanceFraction) {
  const B = ch.bones;
  if (!B.footL || !B.footR) return 0;
  const m = new THREE.AnimationMixer(ch.model);
  const a = m.clipAction(clip).play();
  const pts = [];
  const steps = 48;
  for (let i = 0; i <= steps; i++) {
    m.setTime((clip.duration * i) / steps);
    ch.model.updateMatrixWorld(true);
    for (const f of [B.footL, B.footR]) pts.push(fit.worldToLocal(f.getWorldPosition(new THREE.Vector3())));
  }
  a.stop(); m.uncacheRoot(ch.model);
  const range = (k) => Math.max(...pts.map((p) => p[k])) - Math.min(...pts.map((p) => p[k]));
  const stride = Math.max(range('x'), range('z')) * fit.scale.x;
  return stride / Math.max(stanceFraction * clip.duration, 1e-3);
}

function addClips(clips, label) {
  restPose();
  for (const c of clips) {
    prepareClip(c);
    if (label) c.userData.label += ` (${label})`;
    ch.clips.push(c);
  }
  autoAssign();
}

function buildRoleRows() {
  document.getElementById('roleRows').innerHTML = ROLES.map(([id, label]) =>
    `<div class="row"><label>${label}</label><select id="clip_${id}"></select></div>`).join('');
  for (const [id] of ROLES) {
    document.getElementById('clip_' + id).addEventListener('change', (e) => setRole(id, e.target.value));
  }
}

function autoAssign() {
  const opts = '<option value="">(none)</option>' +
    ch.clips.map((c, i) => `<option value="${i}">${escapeHtml(c.userData.label || 'clip ' + i)}</option>`).join('');
  for (const [role, , patterns] of ROLES) {
    const el = document.getElementById('clip_' + role);
    el.innerHTML = opts;
    let want = ch.actions[role] ? ch.clips.indexOf(ch.actions[role].userData.clip) : -1;
    for (const re of patterns) {
      if (want >= 0) break;
      want = ch.clips.findIndex((c) => re.test(c.userData.label));
    }
    el.value = want >= 0 ? String(want) : '';
    if (!ch.actions[role] || ch.clips.indexOf(ch.actions[role].userData.clip) !== want) setRole(role, el.value);
  }
}

function setRole(role, value) {
  if (!ch.mixer) return;
  if (ch.actions[role]) ch.actions[role].stop();
  delete ch.actions[role];
  if (value === '') { updateSpeeds(); return; }
  const clip = ch.clips[Number(value)];
  // The mixer has one action per clip: a clip that another role already plays needs a copy, to have its own weight.
  const taken = Object.values(ch.actions).some((x) => x.userData.clip === clip);
  const a = ch.mixer.clipAction(taken ? clip.clone() : clip);
  const once = ONE_SHOT.has(role) || (role === 'emote' && !/loop/i.test(clip.userData.label));
  a.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity);
  a.clampWhenFinished = once;
  a.reset().play();
  a.setEffectiveWeight(0);
  a.userData = { w: 0, clip };
  ch.actions[role] = a;
  if (role in SPEED) {
    const s = measureSpeed(clip, role === 'run' ? 0.38 : 0.6);
    a.userData.native = s > 0.3 ? s : SPEED[role];
  }
  updateSpeeds();
}

// Move at the clips' own speeds so they play at 1x and the feet stay planted.
function updateSpeeds() {
  const A = ch.actions;
  WALK_SPEED = A.walk ? THREE.MathUtils.clamp(A.walk.userData.native, 0.8, 2.4) : SPEED.walk;
  RUN_SPEED = A.run ? THREE.MathUtils.clamp(A.run.userData.native, WALK_SPEED + 0.5, 7) : SPEED.run;
  SPEED_CROUCH = A.crouchWalk ? THREE.MathUtils.clamp(A.crouchWalk.userData.native, 0.4, 2) : SPEED.crouchWalk;
  const el = document.getElementById('status');
  ch.speedInfo = `walk ${WALK_SPEED.toFixed(2)} m/s, run ${RUN_SPEED.toFixed(2)} m/s, crouch ${SPEED_CROUCH.toFixed(2)} m/s`;
  if (el && ch.clips.length) el.dataset.speeds = ch.speedInfo;
}
let SPEED_CROUCH = SPEED.crouchWalk;

function escapeHtml(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

function applyFit() {
  if (!ch.model) return;
  // Measure in the character's own space: park root and pivot at the origin while fitting.
  const saved = [root.position.clone(), root.quaternion.clone(), pivot.quaternion.clone()];
  root.position.set(0, 0, 0); root.quaternion.identity(); pivot.quaternion.identity();
  root.updateMatrixWorld(true);
  fit.scale.setScalar(1); fit.position.set(0, 0, 0); fit.rotation.set(0, ch.flip ? Math.PI : 0, 0);
  restPose();
  fit.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(ch.model, true);
  const h = Math.max(box.max.y - box.min.y, 1e-3);
  const s = ch.height / h;
  fit.scale.setScalar(s);
  const c = box.getCenter(new THREE.Vector3());
  fit.position.set(-c.x * s, -box.min.y * s, -c.z * s);
  fit.updateMatrixWorld(true);
  // Object-space to world scale of each hull (the outline width is set in world units).
  const ws = new THREE.Vector3();
  for (const hull of ch.outlines) {
    hull.userData.source.getWorldScale(ws);
    hull.material.userData.objScale.value = (ws.x + ws.y + ws.z) / 3;
  }
  root.position.copy(saved[0]); root.quaternion.copy(saved[1]); pivot.quaternion.copy(saved[2]);
  if (ch.animPose) for (const [b, p, q] of ch.animPose) { b.position.copy(p); b.quaternion.copy(q); }
  root.updateMatrixWorld(true);
}

function applyShader() {
  const toon = document.getElementById('shader').value === 'toon';
  for (const m of ch.meshes) m.material = toon ? m.userData.toonMaterial : m.userData.originalMaterial;
  for (const o of ch.outlines) o.visible = toon && U.uThick.value > 0;
  for (const m of ride.meshes) {
    m.userData.toonMaterial ||= makeToonMaterial(m.userData.originalMaterial);
    m.material = toon ? m.userData.toonMaterial : m.userData.originalMaterial;
  }
}
ride.onMeshes = applyShader;

function setStanding(on) {
  ride.params.standing = on;
  document.getElementById('standing').checked = on;
  changed();
}

// Talking (speech.js): `speech` starts at the moment `from` of the viewer's time (now by default). null = quiet.
let now = 0;
const talking = { speech: null, from: 0, loop: false };
function talk(speech, from = now, loop = false) {
  Object.assign(talking, { speech, from, loop });
  document.getElementById('talking').checked = !!speech;
  changed();
}
// Says a sentence over and over, without sound, to see the mouth move.
const SAMPLE = 'Hello, and welcome to the class! Find your rhythm, relax your shoulders, and breathe. Five more minutes. You can do this!';
function setTalking(on) { talk(on ? new Speech(guessTimes(SAMPLE)) : null, now, true); }

// Play any clip, by its position in ch.clips, as the emote. She gets off the bike.
function playClip(i) {
  if (ride.on) setRiding(false);
  document.getElementById('clip_emote').value = String(i);
  setRole('emote', i);
  state.emote = true;
}

// Get on or off the bike. The bike stands at the origin.
function setRiding(on) {
  ride.on = on;
  setStanding(false);
  ride.up = 0;
  document.getElementById('riding').checked = on;
  ride.group.visible = on;
  root.position.set(0, 0, 0);
  root.rotation.y = 0;
  pivot.rotation.set(0, 0, 0);
  state.vel.set(0, 0, 0);
  Object.assign(state, { yaw: 0, yawRate: 0, vy: 0, y: 0, grounded: true, jump: null, emote: false, bank: 0, pitch: 0, prevSpeed: 0 });
}

// ---------------------------------------------------------------------------------------------- input / controller
const keys = new Set();
const state = {
  vel: new THREE.Vector3(), yaw: 0, yawRate: 0, vy: 0, y: 0, grounded: true,
  crouch: 0, crouchW: 0, tuck: 0, land: 0, bank: 0, pitch: 0, prevSpeed: 0,
  jump: null, jumpT: 0, jumpW: 0, emote: false, emoteW: 0,
};
const hasJumpClips = () => !!(ch.actions.jumpStart || ch.actions.jumpLoop || ch.actions.jumpLand);

function startAction(role) {
  const a = ch.actions[role];
  if (a) a.reset().play();
}
function launch() { state.vy = JUMP_SPEED; state.grounded = false; }

window.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' && e.target.type !== 'range' && e.target.type !== 'checkbox') return;
  if (e.target.tagName === 'SELECT') e.target.blur();
  if (e.repeat) { keys.add(e.code); return; }
  keys.add(e.code);
  if (e.code === 'KeyB') setRiding(!ride.on);
  if (e.code === 'Space') {
    e.preventDefault();
    if (ride.on) { setStanding(!ride.params.standing); return; }
    if (state.grounded && (!state.jump || state.jump === 'land')) {
      state.emote = false;
      if (ch.actions.jumpStart) {
        // Anticipation: the take-off happens a moment into the start clip.
        state.jump = 'start'; state.jumpT = 0; startAction('jumpStart');
      } else { state.jump = 'loop'; startAction('jumpLoop'); launch(); }
    }
  }
  if (e.code === 'KeyE' && ch.actions.emote && !ride.on) { state.emote = !state.emote; if (state.emote) startAction('emote'); }
  if (e.code === 'KeyH') document.getElementById('panel').classList.toggle('hidden');
  if (e.code.startsWith('Arrow')) e.preventDefault();
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => keys.clear());

const tmpV = new THREE.Vector3(), tmpV2 = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
function wrapAngle(a) { return Math.atan2(Math.sin(a), Math.cos(a)); }

function updateController(dt) {
  const f = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
  const r = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
  const camF = tmpV.subVectors(controls.target, camera.position).setY(0).normalize();
  const camR = tmpV2.crossVectors(camF, UP).normalize();
  const want = new THREE.Vector3().addScaledVector(camF, f).addScaledVector(camR, r);
  const crouching = keys.has('KeyC') && state.grounded;
  const run = keys.has('ShiftLeft') || keys.has('ShiftRight');
  const maxSpeed = crouching ? SPEED_CROUCH : run ? RUN_SPEED : WALK_SPEED;
  if (want.lengthSq() > 0) { want.normalize().multiplyScalar(maxSpeed); state.emote = false; }
  if (state.emote) want.set(0, 0, 0);

  const accel = state.grounded ? 8 : 2.5;
  state.vel.x += (want.x - state.vel.x) * Math.min(1, accel * dt);
  state.vel.z += (want.z - state.vel.z) * Math.min(1, accel * dt);
  root.position.x += state.vel.x * dt;
  root.position.z += state.vel.z * dt;

  const speed = Math.hypot(state.vel.x, state.vel.z);
  const prevYaw = state.yaw;
  if (speed > 0.15) {
    const target = Math.atan2(state.vel.x, state.vel.z);
    state.yaw += wrapAngle(target - state.yaw) * Math.min(1, 9 * dt);
  }
  state.yawRate += (wrapAngle(state.yaw - prevYaw) / Math.max(dt, 1e-4) - state.yawRate) * Math.min(1, 8 * dt);
  root.rotation.y = state.yaw;

  // Jump state machine: start (anticipation) -> loop (air) -> land -> back to locomotion.
  state.jumpT += dt;
  if (state.jump === 'start' && state.grounded) {
    const dur = ch.actions.jumpStart.getClip().duration;
    if (state.jumpT >= Math.min(0.18, dur * 0.6)) { launch(); }
  }
  if (state.jump === 'start' && !state.grounded && ch.actions.jumpStart) {
    const a = ch.actions.jumpStart;
    if (a.time >= a.getClip().duration - 0.02 && ch.actions.jumpLoop) { state.jump = 'loop'; startAction('jumpLoop'); }
  }
  if (!state.grounded) {
    state.vy -= GRAVITY * dt;
    state.y += state.vy * dt;
    if (state.y <= 0) {
      state.y = 0; state.grounded = true; state.land = Math.min(1, -state.vy / JUMP_SPEED); state.vy = 0;
      if (ch.actions.jumpLand) { state.jump = 'land'; state.jumpT = 0; startAction('jumpLand'); } else state.jump = null;
    }
  }
  if (state.jump === 'land') {
    const dur = ch.actions.jumpLand.getClip().duration;
    // Moving cuts the landing short so running jumps flow back into the run.
    if (state.jumpT >= dur * (speed > 0.5 ? 0.35 : 0.8)) state.jump = null;
  }
  root.position.y = state.y;

  const clipJump = hasJumpClips();
  state.land = Math.max(0, state.land - dt * 3.5);
  const airTuck = state.grounded || clipJump ? 0 : Math.max(0, 1 - Math.abs(state.vy) / JUMP_SPEED) * 0.9 + 0.2;
  state.tuck += (airTuck - state.tuck) * Math.min(1, 12 * dt);
  const clipCrouch = !!(ch.actions.crouchIdle || ch.actions.crouchWalk);
  const crouchTarget = (crouching && !clipCrouch ? 0.75 : 0) + (clipJump ? 0 : state.land * 0.6);
  state.crouch += (Math.min(1, crouchTarget) - state.crouch) * Math.min(1, 10 * dt);
  state.crouchW += ((crouching && clipCrouch ? 1 : 0) - state.crouchW) * Math.min(1, 10 * dt);
  state.jumpW += ((state.jump ? 1 : 0) - state.jumpW) * Math.min(1, 14 * dt);
  state.emoteW += ((state.emote ? 1 : 0) - state.emoteW) * Math.min(1, 6 * dt);

  // Lean into turns (bank) and with acceleration (pitch), scaled by the "Lean" slider.
  const leanK = Number(document.getElementById('lean').value);
  const accelFwd = (speed - state.prevSpeed) / Math.max(dt, 1e-4);
  state.prevSpeed = speed;
  const hasLoco = ch.actions.walk || ch.actions.run;
  const bankT = THREE.MathUtils.clamp(-state.yawRate * speed * 0.06, -0.35, 0.35) * leanK;
  const pitchT = THREE.MathUtils.clamp(accelFwd * 0.025 + (hasLoco ? 0 : speed * 0.018), -0.15, 0.25) * leanK;
  state.bank += (bankT - state.bank) * Math.min(1, 6 * dt);
  state.pitch += (pitchT - state.pitch) * Math.min(1, 6 * dt);
  pivot.rotation.set(state.pitch, 0, state.bank);
  return speed;
}

// ---------------------------------------------------------------------------------------------- procedural layers
const qA = new THREE.Quaternion(), qB = new THREE.Quaternion(), qC = new THREE.Quaternion();
function rotateWorld(bone, axis, angle) {
  if (!bone || !angle) return;
  bone.updateWorldMatrix(true, false);
  const q = qA.setFromAxisAngle(axis, angle);
  const w = bone.getWorldQuaternion(qB);
  const p = bone.parent.getWorldQuaternion(qC).invert();
  bone.quaternion.copy(p.multiply(q).multiply(w));
  bone.updateMatrixWorld(true);
}
function swingBone(bone, right, forwardAngle) { rotateWorld(bone, right, -forwardAngle); }

function armsDown(angle, side) {
  const ua = ch.bones['upperarm' + side], la = ch.bones['lowerarm' + side];
  if (!ua || !la || angle <= 0) return;
  const a = ua.getWorldPosition(new THREE.Vector3());
  const dir = la.getWorldPosition(new THREE.Vector3()).sub(a).normalize();
  const down = new THREE.Vector3(0, -1, 0);
  const axis = new THREE.Vector3().crossVectors(dir, down);
  if (axis.lengthSq() < 1e-6) return;
  const maxA = dir.angleTo(down);
  rotateWorld(ua, axis.normalize(), Math.min(angle, maxA - 0.12));
}

// Two-bone IK (after D. Holden's analytic solver): rotates thigh and calf so the foot reaches `target`.
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _t = new THREE.Vector3();
function solveLeg(thigh, calf, foot, target, fwd) {
  thigh.getWorldPosition(_a); calf.getWorldPosition(_b); foot.getWorldPosition(_c); _t.copy(target);
  const lab = _a.distanceTo(_b), lcb = _b.distanceTo(_c);
  const lat = THREE.MathUtils.clamp(_a.distanceTo(_t), 1e-4, lab + lcb - 1e-4);
  const ac = _c.clone().sub(_a).normalize(), ab = _b.clone().sub(_a).normalize();
  const ba = _a.clone().sub(_b).normalize(), bc = _c.clone().sub(_b).normalize();
  const at = _t.clone().sub(_a).normalize();
  const cl = (x) => THREE.MathUtils.clamp(x, -1, 1);
  const ac_ab_0 = Math.acos(cl(ac.dot(ab))), ba_bc_0 = Math.acos(cl(ba.dot(bc))), ac_at_0 = Math.acos(cl(ac.dot(at)));
  const ac_ab_1 = Math.acos(cl((lcb * lcb - lab * lab - lat * lat) / (-2 * lab * lat)));
  const ba_bc_1 = Math.acos(cl((lat * lat - lab * lab - lcb * lcb) / (-2 * lab * lcb)));
  // Bend plane: the current knee bend if there is one, otherwise knees forward.
  const axis0 = new THREE.Vector3().crossVectors(ac, ab);
  if (axis0.lengthSq() < 1e-4) axis0.crossVectors(ac, fwd);
  axis0.normalize();
  const axis1 = new THREE.Vector3().crossVectors(ac, at);
  const aW = thigh.getWorldQuaternion(new THREE.Quaternion()).invert();
  const bW = calf.getWorldQuaternion(new THREE.Quaternion()).invert();
  const r0 = new THREE.Quaternion().setFromAxisAngle(axis0.clone().applyQuaternion(aW), ac_ab_1 - ac_ab_0);
  const r1 = new THREE.Quaternion().setFromAxisAngle(axis0.clone().applyQuaternion(bW), ba_bc_1 - ba_bc_0);
  thigh.quaternion.multiply(r0);
  if (axis1.lengthSq() > 1e-8) {
    const r2 = new THREE.Quaternion().setFromAxisAngle(axis1.normalize().applyQuaternion(aW), ac_at_0);
    thigh.quaternion.multiply(r2);
  }
  calf.quaternion.multiply(r1);
  thigh.updateMatrixWorld(true);
}

function proceduralWalk(speed, right, dt) {
  const B = ch.bones;
  const run01 = THREE.MathUtils.clamp((speed - WALK_SPEED) / (RUN_SPEED - WALK_SPEED), 0, 1);
  const stride = THREE.MathUtils.lerp(1.3, 2.4, run01);           // metres per full cycle
  ch.phase += (speed / stride) * Math.PI * 2 * dt;
  const amp = Math.min(1, speed / WALK_SPEED);
  const legA = THREE.MathUtils.lerp(0.45, 0.75, run01) * amp;
  const knee = THREE.MathUtils.lerp(0.7, 1.4, run01) * amp;
  const armA = THREE.MathUtils.lerp(0.35, 0.7, run01) * amp;
  for (const [s, off] of [['L', 0], ['R', Math.PI]]) {
    const ph = ch.phase + off;
    swingBone(B['thigh' + s], right, Math.sin(ph) * legA);
    swingBone(B['calf' + s], right, -Math.max(0, Math.sin(ph + 1.9)) * knee);
    swingBone(B['upperarm' + s], right, -Math.sin(ph) * armA);
    swingBone(B['lowerarm' + s], right, (0.25 + 0.6 * run01) * amp);
  }
  if (B.hips) {
    const bob = Math.abs(Math.cos(ch.phase)) * 0.03 * amp;
    B.hips.updateWorldMatrix(true, false);
    const p = B.hips.getWorldPosition(new THREE.Vector3());
    p.y += bob - 0.02 * amp;
    B.hips.position.copy(B.hips.parent.worldToLocal(p));
    rotateWorld(B.hips, UP, Math.sin(ch.phase) * 0.12 * amp);
    B.hips.updateMatrixWorld(true);
  }
  if (B.spine[0]) rotateWorld(B.spine[0], UP, -Math.sin(ch.phase) * 0.16 * amp);
}

function applyProcedural(speed, dt, t) {
  const B = ch.bones;
  ch.model.updateMatrixWorld(true);
  const fwd = new THREE.Vector3(Math.sin(state.yaw), 0, Math.cos(state.yaw));
  const right = new THREE.Vector3().crossVectors(fwd, UP).normalize();

  const armsDeg = Number(document.getElementById('armsDown').value);
  armsDown(THREE.MathUtils.degToRad(armsDeg), 'L');
  armsDown(THREE.MathUtils.degToRad(armsDeg), 'R');
  // Arms forward: clips made for a slim body can put the arms behind a deeper (e.g. toon) torso.
  const fwdDeg = Number(document.getElementById('armsFwd').value);
  // Head up: big toon heads on clips made for a smaller head end up looking down.
  const headDeg = Number(document.getElementById('headUp').value);
  if (headDeg && B.head) swingBone(B.head, right, -THREE.MathUtils.degToRad(headDeg));
  if (fwdDeg) for (const s of ['L', 'R']) if (B['upperarm' + s]) swingBone(B['upperarm' + s], right, -THREE.MathUtils.degToRad(fwdDeg));  // hanging down: swing the hand forward

  const hasClips = ch.actions.walk || ch.actions.run || ch.actions.idle;
  if (!hasClips && speed > 0.05) proceduralWalk(speed, right, dt);
  if (!ch.actions.idle && B.spine[1]) swingBone(B.spine[1], right, Math.sin(t * 1.6) * 0.02);  // breathing

  // Crouch / landing squash / jump tuck: lower the hips (or lift the feet) and keep the feet planted with IK.
  const legs = B.thighL && B.calfL && B.footL && B.thighR && B.calfR && B.footR && B.hips;
  if (!legs || (state.crouch < 0.01 && state.tuck < 0.01)) return;
  const legLen = B.thighL.getWorldPosition(_a).distanceTo(B.calfL.getWorldPosition(_b)) + _b.distanceTo(B.footL.getWorldPosition(_c));
  const targets = ['L', 'R'].map((s) => B['foot' + s].getWorldPosition(new THREE.Vector3()));
  const drop = state.crouch * legLen * 0.42;
  const lift = state.tuck * legLen * 0.38;
  const hp = B.hips.getWorldPosition(new THREE.Vector3());
  hp.y -= drop;
  B.hips.position.copy(B.hips.parent.worldToLocal(hp));
  B.hips.updateMatrixWorld(true);
  if (B.spine[0]) swingBone(B.spine[0], right, state.crouch * 0.35 + state.tuck * 0.2);
  ['L', 'R'].forEach((s, i) => {
    const tgt = targets[i];
    tgt.y += lift;
    tgt.addScaledVector(fwd, state.tuck * 0.08);
    solveLeg(B['thigh' + s], B['calf' + s], B['foot' + s], tgt, fwd);
  });
}

function updateAnimation(speed, dt) {
  const A = ch.actions;
  const W = {};
  // Locomotion: idle -> walk -> run by speed.
  let wI = 0, wW = 0, wR = 0;
  if (speed <= WALK_SPEED) { wW = speed / WALK_SPEED; wI = 1 - wW; }
  else { wR = Math.min(1, (speed - WALK_SPEED) / (RUN_SPEED - WALK_SPEED)); wW = 1 - wR; }
  if (!A.run) { wW += wR; wR = 0; }
  if (!A.walk) { if (A.run) wR += wW; else wI += wW; wW = 0; }
  // Crouch layer.
  const c = state.crouchW;
  let cI = 0, cW = 0;
  if (c > 0) {
    cW = A.crouchWalk ? Math.min(1, speed / Math.max(SPEED_CROUCH, 0.1)) : 0;
    cI = 1 - cW;
    if (!A.crouchIdle) { cW += cI; cI = 0; }
  }
  const ground = (1 - state.jumpW) * (1 - state.emoteW);
  W.idle = wI * (1 - c) * ground; W.walk = wW * (1 - c) * ground; W.run = wR * (1 - c) * ground;
  W.crouchIdle = cI * c * ground; W.crouchWalk = cW * c * ground;
  if (hasJumpClips()) {
    const role = state.jump === 'start' ? 'jumpStart' : state.jump === 'land' ? 'jumpLand' : 'jumpLoop';
    W[A[role] ? role : 'jumpLoop'] = state.jumpW * (1 - state.emoteW);
  } else W.idle += state.jumpW * (1 - state.emoteW);
  W.emote = state.emoteW;

  // Smooth every weight so switches cross-fade instead of popping.
  for (const [role, a] of Object.entries(A)) {
    const target = W[role] || 0;
    a.userData.w += (target - a.userData.w) * Math.min(1, 14 * dt);
    a.setEffectiveWeight(a.userData.w);
  }
  if (A.walk) A.walk.timeScale = THREE.MathUtils.clamp(speed / A.walk.userData.native, 0.5, 1.6);
  if (A.run) A.run.timeScale = THREE.MathUtils.clamp(speed / A.run.userData.native, 0.5, 1.6);
  if (A.crouchWalk) A.crouchWalk.timeScale = THREE.MathUtils.clamp(speed / A.crouchWalk.userData.native, 0.5, 1.6);
  // Keep walk and run in step so blending does not cross the legs.
  if (A.walk && A.run && A.walk.userData.w > 0.01 && A.run.userData.w > 0.01) {
    const lead = A.walk.userData.w > A.run.userData.w ? A.walk : A.run, other = lead === A.walk ? A.run : A.walk;
    other.time = (lead.time / lead.getClip().duration) * other.getClip().duration;
  }
  ch.mixer.update(dt);
}

// ---------------------------------------------------------------------------------------------- loop
const clock = new THREE.Clock();
const lastPos = new THREE.Vector3();
// Offline capture: viewer.capture.on = true stops the real-time loop, and viewer.step(dt) advances and renders
// one frame with a fixed time step (used to record videos frame by frame, independent of the browser's speed).
const capture = { on: false, t: 0 };
function frame() {
  if (capture.on) { clock.getDelta(); requestAnimationFrame(frame); return; }
  const dt = Math.min(clock.getDelta(), 1 / 20);
  step(dt, clock.elapsedTime);
  requestAnimationFrame(frame);
}
function captureStep(dt) { capture.t += dt; step(dt, capture.t); }

function step(dt, t) {
  const riding = ride.on && ch.model && ride.canRide(ch);
  const speed = riding ? 0 : updateController(dt);
  if (riding) ride.update(dt, t, ch);
  else if (ch.model) {
    // Start from the mixer's own output of the previous frame, not the rest pose: three.js only writes a bone
    // when its blended value changes, so resetting to rest made static bones flicker back to the T-pose.
    // The procedural layers are applied after the snapshot, so they never accumulate.
    if (!ch.animPose) ch.animPose = ch.restPose.map(([b, p, q]) => [b, p.clone(), q.clone()]);
    for (const [b, p, q] of ch.animPose) { b.position.copy(p); b.quaternion.copy(q); }
    if (ch.mixer) updateAnimation(speed, dt);
    for (const [b, p, q] of ch.animPose) { p.copy(b.position); q.copy(b.quaternion); }
    applyProcedural(speed, dt, t);
  }
  eyeUniforms.uGaze.value.set(riding ? ride.gaze : 0, riding ? ride.gazeUp : 0);
  eyeUniforms.uBlink.value = blinkAt(t);
  now = t;
  setMouth(talking.speech ? talking.speech.at(talking.loop ? (t - talking.from) % (talking.speech.duration + 1) : t - talking.from) : SHAPES.rest);
  const fps = Number(document.getElementById('wobbleFps').value);
  U.uTime.value = fps > 0 ? t * fps : 0;

  // Camera and sun follow the character.
  const delta = tmpV.copy(root.position).setY(0).sub(lastPos);
  camera.position.add(delta);
  controls.target.add(delta);
  lastPos.copy(root.position).setY(0);
  sun.position.copy(lastPos).add(SUN_OFFSET);
  sun.target.position.copy(lastPos);
  controls.update();
  renderer.render(scene, camera);
}

// ---------------------------------------------------------------------------------------------- UI
function bindRange(id, fn, fmt = (v) => v) {
  const el = document.getElementById(id);
  const out = el.parentElement.querySelector('output');
  const upd = () => { if (out) out.textContent = fmt(Number(el.value)); fn(Number(el.value)); };
  el.addEventListener('input', upd);
  upd();
}
function setRange(id, v) {
  const el = document.getElementById(id);
  el.value = v;
  el.dispatchEvent(new Event('input'));
}
function setGradient() {
  gradient = makeGradient(Number(document.getElementById('bands').value), Number(document.getElementById('shadowTone').value));
  for (const m of [...ch.meshes, ...ride.meshes]) {
    if (m.userData.toonMaterial) { m.userData.toonMaterial.gradientMap = gradient; m.userData.toonMaterial.needsUpdate = true; }
  }
}
bindRange('height', (v) => { ch.height = v; applyFit(); }, (v) => v.toFixed(2));
bindRange('armsDown', () => {});
bindRange('armsFwd', () => {});
bindRange('headUp', () => {});
bindRange('lean', () => {}, (v) => v.toFixed(2));
bindRange('cadence', (v) => { ride.params.cadence = v; });
bindRange('rideLean', (v) => { ride.params.lean = v; });
bindRange('standLean', (v) => { ride.params.standLean = v; });
bindRange('rideSeat', (v) => { ride.params.seat = v / 100; }, (v) => v.toFixed(1));
bindRange('crank', (v) => { ride.params.crank = v / 100; }, (v) => v.toFixed(1));
bindRange('sway', (v) => { ride.params.sway = v; }, (v) => v.toFixed(1));
bindRange('look', (v) => { ride.params.look = v; }, (v) => v.toFixed(1));
document.getElementById('riding').addEventListener('change', (e) => setRiding(e.target.checked));
document.getElementById('standing').addEventListener('change', (e) => setStanding(e.target.checked));
document.getElementById('talking').addEventListener('change', (e) => setTalking(e.target.checked));
bindRange('bands', setGradient);
bindRange('shadowTone', setGradient, (v) => v.toFixed(2));
bindRange('flatten', (v) => { U.uFlatten.value = v; }, (v) => v.toFixed(1));
bindRange('skin', (v) => { U.uSkin.value = v; }, (v) => v.toFixed(2));
bindRange('poster', (v) => { U.uPoster.value = v; }, (v) => (v ? v : 'off'));
bindRange('thick', (v) => { U.uThick.value = v / 1000; applyShader(); }, (v) => v.toFixed(1));
bindRange('wobble', (v) => { U.uWobble.value = v; }, (v) => v.toFixed(2));
bindRange('wobbleFps', () => {});
bindRange('fade', (v) => { U.uFadeFar.value = v; U.uFadeNear.value = v * 0.55; }, (v) => v.toFixed(1));
document.getElementById('ink').addEventListener('input', (e) => {
  U.uInk.value.set(e.target.value);
  for (const o of ch.outlines) o.material.color.copy(U.uInk.value);
});
document.getElementById('shader').addEventListener('change', applyShader);
document.getElementById('shadows').addEventListener('change', (e) => { sun.castShadow = e.target.checked; ground.visible = e.target.checked; });
document.getElementById('grid').addEventListener('change', (e) => { grid.visible = e.target.checked; });
document.getElementById('bg').addEventListener('change', (e) => { document.body.className = 'bg-' + e.target.value; });
buildRoleRows();
document.getElementById('btnFlip').addEventListener('click', () => { ch.flip = !ch.flip; applyFit(); });
document.getElementById('btnReset').addEventListener('click', () => {
  const d = tmpV.copy(root.position).setY(0).negate();
  root.position.set(0, 0, 0); state.vel.set(0, 0, 0); state.y = 0; state.vy = 0; state.grounded = true;
  camera.position.add(d); controls.target.add(d); lastPos.set(0, 0, 0);
});
document.getElementById('btnPng').addEventListener('click', () => {
  const g = grid.visible; grid.visible = false;
  renderer.render(scene, camera);
  const a = document.createElement('a');
  a.download = `toon_${Date.now()}.png`;
  a.href = renderer.domElement.toDataURL('image/png');
  a.click();
  grid.visible = g;
});

async function loadFiles(files, asClips) {
  files = [...files].filter((f) => /\.(glb|gltf)$/i.test(f.name));
  if (!files.length) return;
  if (!asClips) {
    const first = files.shift();
    const url = URL.createObjectURL(first);
    // Humanoid characters get the Quaternius clips automatically (retargeted if needed).
    await loadModel(url, first.name);
    URL.revokeObjectURL(url);
    if (!files.length && (ueRig(ch.model) || humanoid(ch.model))) {
      await addLibrary(UAL);
      setStatus(`${first.name}\n${ch.clips.length} clips (Quaternius UAL)\n${ch.speedInfo || ''}`);
    }
  }
  for (const f of files) {
    if (!ch.model) break;
    const url = URL.createObjectURL(f);
    try {
      const g = await loader.loadAsync(url);
      addClips(g.animations, f.name.replace(/\.(glb|gltf)$/i, ''));
      setStatus(statusEl.textContent + `\n+ ${g.animations.length} clip(s) from ${f.name}`);
    } catch (e) { setStatus(statusEl.textContent + `\nCould not read ${f.name}`); }
    URL.revokeObjectURL(url);
  }
}
const fileModel = document.getElementById('fileModel'), fileClips = document.getElementById('fileClips');
document.getElementById('btnModel').addEventListener('click', () => fileModel.click());
document.getElementById('btnClips').addEventListener('click', () => fileClips.click());
fileModel.addEventListener('change', () => { loadFiles(fileModel.files, false); fileModel.value = ''; });
fileClips.addEventListener('change', () => { loadFiles(fileClips.files, true); fileClips.value = ''; });
window.addEventListener('dragover', (e) => { e.preventDefault(); document.body.classList.add('dragging'); });
window.addEventListener('dragleave', (e) => { if (!e.relatedTarget) document.body.classList.remove('dragging'); });
window.addEventListener('drop', (e) => {
  e.preventDefault();
  document.body.classList.remove('dragging');
  loadFiles(e.dataTransfer.files, false);
});
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// Embedded, the wheel scrolls the page around the viewer until you click the character.
if (document.documentElement.classList.contains('embed')) {
  controls.enableZoom = false;
  controls.target.y = 0.85;
  camera.position.set(1.8, 1.35, 3.3);      // closer: the view is small
  window.addEventListener('focus', () => { controls.enableZoom = true; });
  window.addEventListener('blur', () => { controls.enableZoom = false; });
}

window.viewer = { THREE, ch, root, fit, state, keys, camera, controls, sun, scene, renderer, U, grid, ground, capture, step: captureStep, ride, setRiding, setStanding, playClip, talk, setTalking, talking, Speech, guessTimes, setMouth };  // for debugging from the console
for (const [id, v] of [['cadence', RIDE_DEFAULTS.cadence], ['rideLean', RIDE_DEFAULTS.lean], ['standLean', RIDE_DEFAULTS.standLean], ['rideSeat', RIDE_DEFAULTS.seat * 100],
  ['crank', RIDE_DEFAULTS.crank * 100], ['sway', RIDE_DEFAULTS.sway], ['look', RIDE_DEFAULTS.look]]) setRange(id, v);

// The avatar of the URL (?avatar=leo): its facts are in characters/<id>.json and its model in assets/meshy/<id>_rigged.glb.
async function loadAvatar(id) {
  let facts;
  try {
    const r = await fetch(`../characters/${encodeURIComponent(id)}.json`);
    if (!r.ok) throw new Error(r.status);
    facts = await r.json();
  } catch (e) { setStatus(`Could not read the facts of the avatar “${id}”: ${e.message}`); return; }
  document.title = `${facts.name} viewer`;
  ride.load(loader).then(() => setRiding(true)).catch((e) => { console.error(e); setStatus(`Could not load the bike: ${e.message || e}`); });
  setRange('height', facts.height_m ?? 1.7);
  setRange('skin', facts.skin_lighten ?? 0);
  U.uSkinLow.value = facts.skin_min_brightness ?? 0.45;
  U.uSkinHue.value = facts.skin_max_hue ?? 360;
  await loadModel(`../assets/meshy/${id}_rigged.glb`, facts.name, UAL, facts);
  setTop(facts.top);
}

// The colour of the top (`top` in characters/<id>.json: `from`, as measured on the texture, and `to`, '#rrggbb'). It changes
// the texture once, when the model loads: in the shader, the texels where the top meets the skin, a mix of both, kept the old
// colour, and the darker trims painted along the edges stayed almost black on a much lighter top.
// - The top: texels of its hue and saturation, whatever their brightness, on the triangles below 76% of the height of the
//   model, which leaves out the irises (Leo's are blue like his top), the lips and the hair.
// - Each one moves by the same step from `from` to `to`, which keeps the folds and turns the trims into a darker shade of the
//   new colour.
// - The texels around it, up to 8 away, are a mix of the top and what is next to it: they move by the part that is top. Meshy
//   paints a dark outline up to 8 texels wide between the top and the skin: it moves with the top.
function setTop(top) {
  if (!top) return;
  const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const from = hex(top.from), to = hex(top.to), step = to.map((v, k) => v - from[k]);
  const sum0 = from[0] + from[1] + from[2], chroma0 = from.map((v) => v / sum0);
  const done = new Set();
  for (const mesh of ch.meshes) {
    const map = mesh.userData.originalMaterial.map;
    if (!map || done.has(map)) continue;
    done.add(map);
    const { width: W, height: H } = map.image;
    const canvas = document.createElement('canvas');
    canvas.width = W; canvas.height = H;
    const g = canvas.getContext('2d', { willReadFrequently: true });
    g.drawImage(map.image, 0, 0);
    const img = g.getImageData(0, 0, W, H), px = img.data;
    const body = bodyMask(mesh.geometry, W, H);
    // weight of the top in each texel: 1 for its colour, 0 for others
    const core = new Float32Array(W * H);
    for (let i = 0; i < W * H; i++) {
      if (!body[i * 4]) continue;
      const r = px[i * 4], gr = px[i * 4 + 1], b = px[i * 4 + 2], sum = r + gr + b;
      const mx = Math.max(r, gr, b), sat = mx ? (mx - Math.min(r, gr, b)) / mx : 0;
      if (sum < 0.15 * sum0 || sat < 0.1) continue;   // much darker: Alicia's black leggings, a little teal, turned teal
      const d = Math.hypot(r / sum - chroma0[0], gr / sum - chroma0[1], b / sum - chroma0[2]);
      core[i] = (1 - THREE.MathUtils.smoothstep(d, 0.1, 0.16)) * THREE.MathUtils.smoothstep(sat, 0.1, 0.2)
        * THREE.MathUtils.smoothstep(sum, 0.15 * sum0, 0.3 * sum0);
    }
    const out = new Uint8ClampedArray(px), R = 8, near = nearTop(core, W, H, R);
    // the hue of each texel near the top: its colour over its brightness; -1 for the much darker ones
    const hue = new Float32Array(W * H * 3).fill(-1);
    for (let i = 0; i < W * H; i++) {
      const t = px[i * 4] + px[i * 4 + 1] + px[i * 4 + 2];
      if (near[i] && t >= 0.15 * sum0) for (let k = 0; k < 3; k++) hue[i * 3 + k] = px[i * 4 + k] / t;
    }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x;
      let a = core[i];
      if (a < 0.99 && near[i] && body[i * 4]) {
        // A mix of the top and what is next to it: by hue alone, how far it is from the rest (O, of the texels around, the one
        // farthest in hue from the top) towards the top (C, the average hue of its texels around). Meshy paints an outline
        // between the two that goes from one hue to the other, and is darker than a mix: as a mix of colours, it stayed almost
        // black on a lighter top. Texels much darker than the top (the black gaps between the pieces) take no part.
        const C = [0, 0, 0];
        let nc = 0, O = -1, far = -1;
        if (hue[i * 3] >= 0) {
          for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
            const xx = x + dx, yy = y + dy;
            if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
            const j = yy * W + xx;
            if (core[j] > 0.99 && hue[j * 3] >= 0) { for (let k = 0; k < 3; k++) C[k] += hue[j * 3 + k]; nc++; }
          }
        }
        if (nc) {
          for (let k = 0; k < 3; k++) C[k] /= nc;
          for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
            const xx = x + dx, yy = y + dy;
            if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
            const j = yy * W + xx;
            if (core[j] > 0.01 || hue[j * 3] < 0) continue;
            const dist = (hue[j * 3] - C[0]) ** 2 + (hue[j * 3 + 1] - C[1]) ** 2 + (hue[j * 3 + 2] - C[2]) ** 2;
            if (dist > far) { far = dist; O = j; }
          }
        }
        if (O >= 0) {
          let num = 0, den = 0;
          for (let k = 0; k < 3; k++) { const o = hue[O * 3 + k]; num += (hue[i * 3 + k] - o) * (C[k] - o); den += (C[k] - o) ** 2; }
          if (den > 1e-4) a = Math.max(a, THREE.MathUtils.clamp(num / den, 0, 1));
        }
      }
      if (a > 0) for (let k = 0; k < 3; k++) out[i * 4 + k] = px[i * 4 + k] + a * step[k];
    }
    g.putImageData(new ImageData(out, W, H), 0, 0);
    map.image = canvas;
    map.needsUpdate = true;
  }
}

// 1 where a texel of the top (core 1) is at most R texels away: a square max filter, along the rows and then the columns.
function nearTop(core, W, H, R) {
  const rows = new Uint8Array(W * H), near = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) {
    let last = -1e9;
    for (let x = 0; x < W; x++) { if (core[y * W + x] > 0.99) last = x; if (x - last <= R) rows[y * W + x] = 1; }
    last = 1e9;
    for (let x = W - 1; x >= 0; x--) { if (core[y * W + x] > 0.99) last = x; if (last - x <= R) rows[y * W + x] = 1; }
  }
  for (let x = 0; x < W; x++) {
    let last = -1e9;
    for (let y = 0; y < H; y++) { if (rows[y * W + x]) last = y; if (y - last <= R) near[y * W + x] = 1; }
    last = 1e9;
    for (let y = H - 1; y >= 0; y--) { if (rows[y * W + x]) last = y; if (last - y <= R) near[y * W + x] = 1; }
  }
  return near;
}

// The texels of the triangles below 76% of the height of the model (in the rest pose), in the texture: white, on a canvas.
// The texture of a simplified Meshy model is cut into many small pieces, each with a margin of its colour around it, which the
// 3D view mixes in from a distance: the old colour left a dotted line along the edges of the top. So the triangles are drawn
// 8 texels wider, and then the triangles above (the head) 2 texels wider in black: an eye can be next to a piece of the top.
function bodyMask(geometry, W, H) {
  const pos = geometry.attributes.modelPosition || geometry.attributes.position, uv = geometry.attributes.uv;
  geometry.computeBoundingBox();
  const limit = 0.76 * geometry.boundingBox.max.y, index = geometry.index;
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const g = canvas.getContext('2d', { willReadFrequently: true });
  const n = index ? index.count : pos.count;
  for (const [above, colour, width] of [[false, '#fff', 16], [true, '#000', 4]]) {
    g.fillStyle = g.strokeStyle = colour;
    g.lineWidth = width;
    g.lineJoin = 'round';
    g.beginPath();
    for (let t = 0; t < n; t += 3) {
      const v = [0, 1, 2].map((k) => (index ? index.getX(t + k) : t + k));
      if (v.some((i) => pos.getY(i) > limit) !== above) continue;
      g.moveTo(uv.getX(v[0]) * W, uv.getY(v[0]) * H);
      g.lineTo(uv.getX(v[1]) * W, uv.getY(v[1]) * H);
      g.lineTo(uv.getX(v[2]) * W, uv.getY(v[2]) * H);
      g.closePath();
    }
    g.fill(); g.stroke();
  }
  return g.getImageData(0, 0, W, H).data;
}
loadAvatar(new URLSearchParams(location.search).get('avatar') || 'alicia');
frame();
