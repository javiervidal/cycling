// Eye movement and blinking for a face whose eyes are painted into the texture (no eye bones or shape keys). When the model loads,
// the eyes are copied from the front, without the UV seams, and split into layers: the white of the eye with the iris
// painted out, and the iris. The character's shaders put them together again with the iris shifted, inside the opening
// of the eye, so the eyelids stay where they are. To blink, they draw an upper eyelid coming down inside the opening.
import * as THREE from 'three';

const WIDTH = 1024;   // of the copy, pixels
const REACH = 1.9;    // half-width of the area searched for each eye, in iris radii

export const eyeUniforms = {
  uEyeWhite: { value: null },                          // iris painted out; alpha = distance to the opening's outline
  uEyeIris: { value: null },                           // the eyes as they were; alpha = height within the opening
  uEyeBox: { value: new THREE.Vector4(0, 0, 1, 1) },   // x, y, width and height covered by the copy
  uIrises: { value: new THREE.Vector4() },             // centres: left x, y, right x, y
  uIris: { value: new THREE.Vector2() },               // radius (0 = no eyes), lowest z
  uGaze: { value: new THREE.Vector2() },               // shift of the irises, metres
  uBlink: { value: 0 },                                // 0 = open, 1 = closed
  uLid: { value: new THREE.Color() },                  // colour of the eyelids
};

// How closed the eyes are at a given time, 0..1: a blink every 2-5 seconds, sometimes a double one.
const BLINK = { every: 3.4, close: 0.08, hold: 0.04, open: 0.15 };
const random = (i) => { const x = Math.sin(i * 91.7 + 4.3) * 24634.6345; return x - Math.floor(x); };
export function blinkAt(t) {
  const i = Math.floor(t / BLINK.every), start = (i + 0.2 + 0.5 * random(i)) * BLINK.every;
  const one = (s) => THREE.MathUtils.smoothstep(s, 0, BLINK.close) * (1 - THREE.MathUtils.smoothstep(s, BLINK.close + BLINK.hold, BLINK.close + BLINK.hold + BLINK.open));
  return Math.max(one(t - start), random(i + 0.5) < 0.2 ? one(t - start - 0.36) : 0);
}

// The face from the front in the rest pose, unlit, as sRGB pixels with the first row at the bottom.
function copyFace(renderer, mesh, [x0, x1, y0, y1], width, height) {
  const target = new THREE.WebGLRenderTarget(width, height, { samples: 4, colorSpace: THREE.SRGBColorSpace });
  const flat = new THREE.MeshBasicMaterial({ map: mesh.userData.originalMaterial.map, toneMapped: false });
  const face = new THREE.Mesh(mesh.geometry, flat);   // not skinned: the rest pose
  face.frustumCulled = false;
  const before = renderer.getRenderTarget();
  renderer.setRenderTarget(target);
  renderer.render(new THREE.Scene().add(face), new THREE.OrthographicCamera(x0, x1, y1, y0, -10, 10));
  const px = new Uint8Array(width * height * 4);
  renderer.readRenderTargetPixels(target, 0, 0, width, height, px);
  renderer.setRenderTarget(before);
  target.dispose(); flat.dispose();
  return px;
}

function convexHull(pts) {
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (list) => {
    const h = [];
    for (const p of list) {
      while (h.length > 1) {
        const a = h[h.length - 2], b = h[h.length - 1];
        if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 0) break;
        h.pop();
      }
      h.push(p);
    }
    h.pop();
    return h;
  };
  return [...half(pts), ...half([...pts].reverse())];   // counterclockwise
}

// Paints one iris out of `white` and writes to its alpha the distance to the outline of the opening (0.5 = on it, more
// inside; in iris radii), and to the alpha of `iris` the height within the opening (0.1 = lower eyelid, 0.9 = upper).
// Everything in pixels.
// Most saturation of a pixel of the white of the eye (most are 0.01-0.04; the cream whites of Alicia's first model needed more than 0.16).
const WHITE_SATURATION = 0.24;
// Least saturation of the warm skin that ends a column of the eye inside the iris's circle (Ken's light skin: about 0.28).
const SKIN_SATURATION = 0.22;

function splitEye(px, iris, white, width, height, cx, cy, r) {
  const at = (x, y) => (y * width + x) * 4;
  const x0 = Math.max(0, Math.floor(cx - r * REACH)), x1 = Math.min(width - 1, Math.ceil(cx + r * REACH));
  const y0 = Math.max(0, Math.floor(cy - r * 1.2)), y1 = Math.min(height - 1, Math.ceil(cy + r * 1.2));
  const dist = (x, y) => Math.hypot(x - cx, y - cy) / r;
  const isWhite = (x, y) => {
    const i = at(x, y), mx = Math.max(px[i], px[i + 1], px[i + 2]), mn = Math.min(px[i], px[i + 1], px[i + 2]);
    return mx > 150 && (mx - mn) / mx < WHITE_SATURATION;
  };
  // White of the eye: pale pixels connected to the iris, between the lash lines. Each column ends at the first dark pixel
  // above and below the iris, or the middle row: pale skin beyond the lashes is not part of the eye. Where an eyelid covers
  // part of the iris (Ken's almond eyes), the column ends at the skin, even inside the iris's circle.
  const isDark = (x, y) => { const i = at(x, y); return Math.max(px[i], px[i + 1], px[i + 2]) < 90; };
  const isSkin = (x, y) => {
    const i = at(x, y), [R, G, B] = [px[i], px[i + 1], px[i + 2]], mx = Math.max(R, G, B);
    return mx >= 150 && R >= G && R > B && (mx - Math.min(R, G, B)) / mx >= SKIN_SATURATION;
  };
  const limits = [];
  for (let x = x0; x <= x1; x++) {
    const reach = Math.sqrt(Math.max(0, 1.1 ** 2 - ((x - cx) / r) ** 2)) * r;
    const lash = (dir) => {
      let y = Math.round(cy);
      for (; y >= y0 && y <= y1 && Math.abs(y - cy) <= reach; y += dir) if (isSkin(x, y)) return y;
      while (y >= y0 && y <= y1 && !isDark(x, y)) y += dir;
      return y;
    };
    limits.push([lash(-1), lash(1)]);
  }
  const between = (x, y) => { const k = Math.round(x) - x0; return k < 0 || k >= limits.length || (y > limits[k][0] && y < limits[k][1]); };
  const seen = new Set(), queue = [];
  const visit = (x, y) => {
    const k = y * width + x;
    if (x < x0 || x > x1 || y < y0 || y > y1 || seen.has(k) || dist(x, y) < 1.05 || !isWhite(x, y)) return;
    const [low, high] = limits[x - x0];
    if (y <= low || y >= high) return;
    seen.add(k); queue.push([x, y]);
  };
  for (let a = 0; a < 360; a++) visit(Math.round(cx + Math.cos(a * Math.PI / 180) * r * 1.1), Math.round(cy + Math.sin(a * Math.PI / 180) * r * 1.1));
  for (let i = 0; i < queue.length; i++) {
    const [x, y] = queue[i];
    visit(x + 1, y); visit(x - 1, y); visit(x, y + 1); visit(x, y - 1);
  }
  // The opening is the convex outline around the white and the iris.
  const outline = queue.slice();
  for (let a = 0; a < 360; a += 3) {
    const p = [cx + Math.cos(a * Math.PI / 180) * r * 0.98, cy + Math.sin(a * Math.PI / 180) * r * 0.98];
    if (between(...p)) outline.push(p);
  }
  const hull = convexHull(outline);
  const inside = (x, y) => {
    let d = Infinity;
    hull.forEach((a, i) => {
      const b = hull[(i + 1) % hull.length], ex = b[0] - a[0], ey = b[1] - a[1];
      d = Math.min(d, (ex * (y - a[1]) - ey * (x - a[0])) / Math.hypot(ex, ey));
    });
    return d;   // distance to the outline, positive inside
  };
  // Colour of the white at each height, left and right of the iris; rows without any take the nearest row's.
  const sides = [-1, 1].map((dir) => {
    const rows = [];
    for (let y = y0; y <= y1; y++) {
      const c = [0, 0, 0]; let n = 0;
      const edge = Math.sqrt(Math.max(0, 1.14 ** 2 - ((y - cy) / r) ** 2)) * r;
      for (let k = 0; k < r * 0.2; k++) {
        const x = Math.round(cx + dir * (edge + k));
        if (!seen.has(y * width + x)) continue;
        for (let j = 0; j < 3; j++) c[j] += px[at(x, y) + j];
        n++;
      }
      rows.push(n > r * 0.06 ? c.map((v) => v / n) : null);
    }
    const known = rows.map((c, i) => (c ? i : -1)).filter((i) => i >= 0);
    if (!known.length) return null;
    const full = rows.map((c, i) => c || rows[known.reduce((a, b) => (Math.abs(b - i) < Math.abs(a - i) ? b : a))]);
    const blur = Math.round(r * 0.12);
    return full.map((_, i) => [0, 1, 2].map((j) => {
      let s = 0, n = 0;
      for (let k = Math.max(0, i - blur); k <= Math.min(full.length - 1, i + blur); k++) { s += full[k][j]; n++; }
      return s / n;
    }));
  });
  const left = sides[0] || sides[1], right = sides[1] || sides[0];
  if (!left) return;
  const spans = [];
  for (let x = x0; x <= x1; x++) {
    // Where this column crosses the outline; beyond the corners, the nearest column that does.
    const column = THREE.MathUtils.clamp(x, Math.min(...hull.map((p) => p[0])) + 1, Math.max(...hull.map((p) => p[0])) - 1);
    const cross = [];
    hull.forEach((a, i) => {
      const b = hull[(i + 1) % hull.length];
      if ((a[0] <= column) !== (b[0] <= column)) cross.push(a[1] + (b[1] - a[1]) * (column - a[0]) / (b[0] - a[0]));
    });
    spans.push([Math.min(...cross), Math.max(...cross)]);
  }
  for (let x = x0; x <= x1; x++) {
    // Smoothed along the eyelid: the outline has corners.
    const near = spans.slice(Math.max(0, x - x0 - Math.round(r * 0.3)), x - x0 + Math.round(r * 0.3) + 1);
    const [low, high] = [0, 1].map((k) => near.reduce((a, s) => a + s[k], 0) / near.length);
    for (let y = 0; y < height; y++) iris[at(x, y) + 3] = 255 * THREE.MathUtils.clamp(0.1 + 0.8 * (y - low) / Math.max(high - low, 1), 0, 1);
  }
  for (let y = 0; y < height; y++) {
    for (let x = x0; x <= x1; x++) {
      const i = at(x, y), d = inside(x, y);
      white[i + 3] = 255 * THREE.MathUtils.clamp(d / r + 0.5, 0, 1);
      if (y < y0 || y > y1) continue;
      const w = 1 - THREE.MathUtils.smoothstep(dist(x, y), 1.1, 1.18);
      if (d < -3 || w <= 0) continue;
      const t = THREE.MathUtils.clamp((x - cx) / (2 * r) + 0.5, 0, 1);
      for (let j = 0; j < 3; j++) white[i + j] = THREE.MathUtils.lerp(px[i + j], THREE.MathUtils.lerp(left[y - y0][j], right[y - y0][j], t), w);
    }
  }
}

// e: the irises in the rest pose, in the mesh's own coordinates (metres, x = the character's left): left and right (x, y),
// radius and min_z. They are measured by hand for each model (`irises` in its characters/*.json). Without them, the eyes stay still.
// Optional `glint`: x, y and radius of the light in each eye, from the centre of the iris and in iris radii.
export function setupEyes(renderer, e, meshes) {
  const U = eyeUniforms;
  for (const k of ['uEyeWhite', 'uEyeIris']) if (U[k].value) { U[k].value.dispose(); U[k].value = null; }
  U.uGaze.value.set(0, 0);
  U.uIris.value.set(0, 0);
  const mesh = meshes.find((m) => m.isSkinnedMesh && m.userData.originalMaterial.map);
  if (!e || !mesh) return;
  const padX = e.radius * REACH * 1.05, padY = e.radius * 1.4;
  const x0 = e.right[0] - padX, x1 = e.left[0] + padX;
  const y0 = Math.min(e.left[1], e.right[1]) - padY, y1 = Math.max(e.left[1], e.right[1]) + padY;
  const scale = WIDTH / (x1 - x0), height = Math.round((y1 - y0) * scale);
  const px = copyFace(renderer, mesh, [x0, x1, y0, y1], WIDTH, height);
  const white = px.slice(), iris = px.slice();
  for (let i = 3; i < white.length; i += 4) white[i] = 0;
  for (const [x, y] of [e.left, e.right]) splitEye(px, iris, white, WIDTH, height, (x - x0) * scale - 0.5, (y - y0) * scale - 0.5, e.radius * scale);
  // The light in the eyes, for a model whose texture came without it. It moves with the irises.
  if (e.glint) {
    const [dx, dy, size] = e.glint.map((v) => v * e.radius * scale);
    for (const [x, y] of [e.left, e.right]) {
      const cx = (x - x0) * scale - 0.5 + dx, cy = (y - y0) * scale - 0.5 + dy;
      for (let j = Math.floor(cy - size - 1); j <= cy + size + 1; j++) {
        for (let i = Math.floor(cx - size - 1); i <= cx + size + 1; i++) {
          const k = (j * WIDTH + i) * 4, w = THREE.MathUtils.clamp(size - Math.hypot(i - cx, j - cy) + 0.5, 0, 1);
          for (let c = 0; c < 3; c++) iris[k + c] = THREE.MathUtils.lerp(iris[k + c], 245, w);
        }
      }
    }
  }
  const texture = (data) => {
    const t = new THREE.DataTexture(data, WIDTH, height);
    t.colorSpace = THREE.SRGBColorSpace;
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
    t.anisotropy = 8;
    t.needsUpdate = true;
    return t;
  };
  U.uEyeWhite.value = texture(white);
  U.uEyeIris.value = texture(iris);
  // Eyelids: the skin just under the eyes.
  const skin = [0, 0, 0];
  for (const [x, y] of [e.left, e.right]) {
    const i = (Math.round((y - e.radius * 1.3 - y0) * scale) * WIDTH + Math.round((x - x0) * scale)) * 4;
    for (let j = 0; j < 3; j++) skin[j] += px[i + j] / 255 / 2;
  }
  U.uLid.value.setRGB(...skin, THREE.SRGBColorSpace);
  U.uEyeBox.value.set(x0, y0, x1 - x0, y1 - y0);
  U.uIrises.value.set(...e.left, ...e.right);
  U.uIris.value.set(e.radius, e.min_z);
}

// Reshapes the eyes: moves the skin around them in the rest pose, and the openings with it. The irises stay round, partly
// covered by the eyelids. e: the irises, as above. shape (`eye_shape` in characters/*.json), all optional: `narrow`, how much lower
// the opening is (0.2 = 20%); `lengthen`, how much longer; `tilt`, how much the outer corners go up, degrees.
// Call it after setupEyes, which copies the eyes as they are in the model.
export function shapeEyes(e, shape, meshes) {
  const { narrow = 0, lengthen = 0, tilt = 0 } = shape || {}, slope = Math.tan(THREE.MathUtils.degToRad(tilt));
  for (const { geometry } of meshes) {
    const now = geometry.attributes.position;
    if (!geometry.attributes.modelPosition) geometry.setAttribute('modelPosition', now.clone());
    const model = geometry.attributes.modelPosition;
    now.copy(model);
    for (let i = 0; e && i < model.count; i++) {
      const x = model.getX(i), y = model.getY(i), side = x > 0 ? 1 : -1, [cx, cy] = x > 0 ? e.left : e.right;
      const u = (x - cx) * side / e.radius, v = (y - cy) / e.radius;   // u towards the ear
      // Whole over the opening, fading out before the eyebrows, the nose and the ears.
      const far = Math.hypot(u / (u > 0 ? 3.4 : 2.6), v / 2.5);
      const w = (1 - THREE.MathUtils.smoothstep(far, 0.45, 1)) * THREE.MathUtils.smoothstep(model.getZ(i), e.min_z - 0.03, e.min_z);
      if (w <= 0) continue;
      now.setX(i, x + side * e.radius * u * lengthen * w);
      now.setY(i, y + e.radius * (u * slope - v * narrow) * w);
    }
    now.needsUpdate = true;
  }
}

const EYES_GLSL = `
varying vec3 vRestPos;   // in the model as it came: the eyelids
varying vec3 vShapedPos; // with the eyes reshaped: the irises
uniform sampler2D uEyeWhite; uniform sampler2D uEyeIris;
uniform vec4 uEyeBox; uniform vec4 uIrises; uniform vec2 uIris; uniform vec2 uGaze; uniform float uBlink; uniform vec3 uLid;
float eyeOpening = 0.0;   // 1 inside the opening of an eye
vec3 moveEyes( vec3 c, float bias ) {
  vec2 uvW = ( vRestPos.xy - uEyeBox.xy ) / uEyeBox.zw;
  vec4 white = texture( uEyeWhite, uvW, bias );
  vec3 iris = texture( uEyeIris, ( vShapedPos.xy - uGaze - uEyeBox.xy ) / uEyeBox.zw, bias ).rgb;
  float h = ( texture( uEyeIris, uvW ).a - 0.1 ) / 0.8;
  float inner = white.a - 0.5, edge = max( fwidth( inner ) * 0.7, 0.01 );
  vec2 d = vShapedPos.xy - uGaze - ( vRestPos.x > 0.0 ? uIrises.xy : uIrises.zw );
  float r = length( d ), soft = max( fwidth( r ), uIris.x * 0.02 );
  if ( uIris.x <= 0.0 || vRestPos.z < uIris.y || any( greaterThan( abs( uvW - 0.5 ), vec2( 0.5 ) ) ) ) return c;
  eyeOpening = smoothstep( -edge, edge, inner );
  vec3 eye = mix( iris, white.rgb, smoothstep( uIris.x - soft, uIris.x + soft, r ) );
  if ( uBlink > 0.0 ) {
    // Upper eyelid, a little darker towards the brow, with the lashes along its edge.
    float above = h - ( 1.03 - 1.06 * uBlink );
    vec3 lidColour = skinTone( uLid );   // skinTone: in main.js, included before these functions
    vec3 skin = lidColour * mix( 1.0, 0.75, clamp( h, 0.0, 1.0 ) );
    vec3 lid = mix( vec3( 0.012, 0.008, 0.006 ), skin, smoothstep( 0.10, 0.15, above ) );
    eye = mix( eye, lid, smoothstep( -0.015, 0.015, above ) );
    float closed = smoothstep( 0.8, 1.0, uBlink );
    eye = mix( eye, lidColour, closed * ( 1.0 - smoothstep( -0.05, -0.02, h ) ) );
    // The painted upper lashes go down with the eyelid: fade them out, leaving a faint crease.
    float dark = 1.0 - smoothstep( 0.15, 0.6, dot( c, vec3( 1.0 ) ) / max( dot( lidColour, vec3( 1.0 ) ), 1e-4 ) );
    float lashes = smoothstep( 0.45, 0.8, h ) * smoothstep( -0.45, -0.3, inner );
    c = mix( c, skin, 0.88 * dark * lashes * smoothstep( 0.1, 0.6, uBlink ) );
    // Cover the pale rim of the eye too.
    eyeOpening = max( eyeOpening, smoothstep( -0.05, -0.03, inner ) * smoothstep( -0.015, 0.015, above ) );
  }
  return mix( c, eye, eyeOpening );
}`;

// Adds the eyes to a material's shader; call moveEyes( colour, mip bias ) on the colour read from the map.
export function addEyes(shader) {
  Object.assign(shader.uniforms, eyeUniforms);
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nattribute vec3 modelPosition;\nvarying vec3 vRestPos;\nvarying vec3 vShapedPos;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRestPos = modelPosition;\nvShapedPos = position;');
  // The iris is also baked into the normal, roughness and metalness maps: leave them out inside the eyes.
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\n' + EYES_GLSL)
    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix( roughnessFactor, 0.5, eyeOpening );')
    .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mix( metalnessFactor, 0.0, eyeOpening );')
    .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize( mix( normal, nonPerturbedNormal, eyeOpening ) );');
}
