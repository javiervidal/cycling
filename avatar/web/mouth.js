// The mouth of a face that was modelled closed, without shape keys or anything inside (Meshy). When the model loads, the lower
// part of the face is copied from the front. To open the mouth, the character's shaders split the face along the line where the
// lips meet: they draw the lower lip further down and the upper one a little up, from the copy, and the dark of the mouth and
// the tongue between them. The chin goes down with it. Same idea as the eyes (eyes.js), whose varyings this uses.
import * as THREE from 'three';

const COPY = 1024;                          // width of the copy, pixels
const AROUND = { x: 2, up: 1.1, down: 2 };  // what the copy covers from the middle of the mouth, in half-widths of the mouth

export const mouthUniforms = {
  uMouthCopy: { value: null },
  uMouthBox: { value: new THREE.Vector4(0, 0, 1, 1) },   // x, y, width and height covered by the copy
  uMouthAt: { value: new THREE.Vector4() },              // middle of the line between the lips (x, y), half-width (0 = no mouth), lowest z
  uMouthLine: { value: new THREE.Vector2() },            // how the line goes up to the corners: at both alike, and more at the left one
  uMouth: { value: new THREE.Vector3(0, 0.8, 0) },       // now: how far it is open, m; how much of the lips part, 0..1; how much they pucker
};

// m: where the lips meet, in the rest pose and in the mesh's own coordinates (metres, x = the character's left): the corners `left` and
// `right` (x, y) and the height of the line in the `middle`. Measured by hand for each model (`mouth` in its characters/*.json); without it, the
// mouth stays closed. `pucker` (1 by default) is how much of the puckering to do: little with a beard, which would come in with the skin.
let copy = null, puckers = 1;
export function setupMouth(renderer, m, meshes) {
  const U = mouthUniforms;
  if (copy) { copy.dispose(); copy = null; U.uMouthCopy.value = null; }
  U.uMouthAt.value.set(0, 0, 0, 0);
  setMouth([0, 0.8, 0]);
  puckers = m?.pucker ?? 1;
  const mesh = meshes.find((o) => o.isSkinnedMesh && o.userData.originalMaterial.map);
  if (!m || !mesh) return;
  const x = (m.left[0] + m.right[0]) / 2, w = (m.left[0] - m.right[0]) / 2;
  const box = [x - AROUND.x * w, x + AROUND.x * w, m.middle - AROUND.down * w, m.middle + AROUND.up * w];
  const height = Math.round(COPY * (box[3] - box[2]) / (box[1] - box[0]));
  copy = new THREE.WebGLRenderTarget(COPY, height, { samples: 4, colorSpace: THREE.SRGBColorSpace, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 8 });
  const flat = new THREE.MeshBasicMaterial({ map: mesh.userData.originalMaterial.map, toneMapped: false });
  const face = new THREE.Mesh(mesh.geometry, flat);   // not skinned: the rest pose
  face.frustumCulled = false;
  const before = renderer.getRenderTarget();
  renderer.setRenderTarget(copy);
  renderer.render(new THREE.Scene().add(face), new THREE.OrthographicCamera(box[0], box[1], box[3], box[2], -10, 10));
  renderer.setRenderTarget(before);
  flat.dispose();
  U.uMouthCopy.value = copy.texture;
  U.uMouthBox.value.set(box[0], box[2], box[1] - box[0], box[3] - box[2]);
  U.uMouthAt.value.set(x, m.middle, w, 0.05);
  U.uMouthLine.value.set((m.left[1] + m.right[1]) / 2 - m.middle, (m.left[1] - m.right[1]) / 2);
}

// shape: [open, in half-widths of the mouth; how much of the lips part, 0..1; how much they pucker, 0..1], as in speech.js.
export function setMouth([open, part, pucker]) {
  mouthUniforms.uMouth.value.set(open * mouthUniforms.uMouthAt.value.z, part, pucker * puckers);
}

const UNIFORMS_GLSL = `
uniform vec4 uMouthAt; uniform vec2 uMouthLine; uniform vec3 uMouth;
// How far below the line between the lips a point is, m (negative above), with the corners at t = -1 and 1.
float belowLips( float y, float t ) { t = clamp( t, -1.0, 1.0 ); return uMouthAt.y + uMouthLine.x * t * t + uMouthLine.y * t - y; }`;

const VERTEX_GLSL = `
if ( uMouth.x > 0.0 && modelPosition.z > uMouthAt.w ) {
  // The chin: most just under the lower lip, nothing at the neck and at the sides of the jaw.
  float w = uMouthAt.z, t = ( modelPosition.x - uMouthAt.x ) / w, d = belowLips( modelPosition.y, t ) / w;
  transformed.y -= 0.4 * uMouth.x * smoothstep( 0.0, 0.5, d ) * ( 1.0 - smoothstep( 1.1, 1.9, d ) ) * ( 1.0 - smoothstep( 0.9, 1.9, abs( t ) ) );
}`;

const FRAGMENT_GLSL = `
uniform sampler2D uMouthCopy; uniform vec4 uMouthBox;
float mouthOpening = 0.0;   // 1 inside the mouth
vec3 moveMouth( vec3 c, float bias ) {
  float w = uMouthAt.z;
  if ( w <= 0.0 || vRestPos.z < uMouthAt.w || ( uMouth.x <= 0.0 && uMouth.z <= 0.0 ) ) return c;
  vec2 p = vRestPos.xy - uMouthAt.xy;
  float away = length( p / vec2( 1.7 * w, 0.85 * w ) );
  if ( abs( p.x ) > 1.9 * w || p.y > 1.0 * w || p.y < -1.9 * w ) return c;
  // Puckered: the skin around comes to the middle.
  float x = p.x / ( 1.0 - uMouth.z * ( 1.0 - smoothstep( 0.35, 1.0, away ) ) ), t = x / w;
  float d = belowLips( vRestPos.y, t ), line = vRestPos.y + d, soft = max( fwidth( d ), 1e-5 );
  float wide = t / max( uMouth.y, 0.01 ), open = uMouth.x * pow( max( 1.0 - wide * wide, 0.0 ), 0.42 );
  // The lower lip goes down three quarters of the opening and the upper one up the rest; both fade out, at the chin and under the nose.
  float down = 0.76 * open, up = 0.24 * open, chin = 0.85 * w, nose = 0.3 * w;
  float y = d > 0.0 ? line - ( d > down + chin ? d : max( d - down, 0.0 ) * ( chin + down ) / chin )
                    : line + ( -d > up + nose ? -d : max( -d - up, 0.0 ) * ( nose + up ) / nose );
  vec2 q = vec2( uMouthAt.x + x, y );
  vec3 lips = skinTone( texture( uMouthCopy, ( q - uMouthBox.xy ) / uMouthBox.zw, bias ).rgb );   // skinTone: in main.js, before this
  c = mix( c, lips, smoothstep( 0.0, 0.0006, length( q - vRestPos.xy ) ) );
  if ( open <= 0.0 ) return c;
  // Inside: dark, and the tongue at the bottom. No teeth: painted flat, they looked like a white strip in the mouth.
  float top = d + up, deep = top / open;
  vec3 inside = mix( vec3( 0.05, 0.007, 0.008 ), vec3( 0.36, 0.075, 0.07 ), smoothstep( 0.62, 0.9, deep + 0.25 * wide * wide ) * smoothstep( 0.12 * w, 0.22 * w, open ) );
  mouthOpening = smoothstep( -soft, soft, min( top, down - d ) ) * smoothstep( 0.0, 2.0 * soft, open );
  return mix( c, inside, mouthOpening );
}`;

// Adds the mouth to a material's shader. Call it before addEyes, whose code then goes before this one and has what it uses; and
// moveMouth( colour, mip bias ) on the colour that moveEyes returns.
export function addMouth(shader) {
  Object.assign(shader.uniforms, mouthUniforms);
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\n' + UNIFORMS_GLSL)
    .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + VERTEX_GLSL);
  // The lips are also in the normal, roughness and metalness maps: leave them out inside the mouth.
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\n' + UNIFORMS_GLSL + FRAGMENT_GLSL)
    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix( roughnessFactor, 1.0, mouthOpening );')
    .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mix( metalnessFactor, 0.0, mouthOpening );')
    .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize( mix( normal, nonPerturbedNormal, mouthOpening ) );');
}
