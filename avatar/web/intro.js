// The video that presents the instructors: one after another along a line, 10 m apart, each on the bike. The camera goes round
// each one from their right to their left while they do their part, and whips to the right to the next one.
// Each instructor is a viewer of its own (an embedded index.html), and this page puts their pictures together. Everything
// depends only on the time of the video, so any moment can be shown on its own, and rendering twice gives the same video.
// Opened by ../render_intro.py (?render), it sends every frame to it; opened on its own, it plays the video.

const FPS = 30, WIDTH = 1920, HEIGHT = 1080;
const BACKGROUND = [0xf4, 0xf4, 0xf4];   // neutral: H.264 turned the viewer's bluish #f3f5f6 pink where the floor fades into it
const APART = 10;      // m between instructors
const HOLD = 2.84;     // s with each one
const WHIP = 0.55;     // s from one to the next
const SETTLE = 0.8;    // s the camera takes to stop at the end
const SHUTTER = 0.5;   // part of each frame the shutter is open: the motion blur
const CAMERA = { angle: 36, radius: 3.55, height: 1.5, target: [0.84, 0.05], fov: 35 };   // degrees to each side, m, target up and forward

// In order of appearance. hand: the one they wave with. clock: where they start in the viewer's time, which sets the blinks:
// chosen so that nobody blinks while waving.
const CAST = [
  { id: 'alicia', clock: 1.2, cadence: 84, hand: 'R' },
  { id: 'leo', clock: 8.8, cadence: 78, hand: 'L' },
  { id: 'zoe', clock: 12.1, cadence: 90, hand: 'R' },
  { id: 'max', clock: 25.6, cadence: 80, hand: 'L' },
  { id: 'naomi', clock: 32.7, cadence: 86, hand: 'R' },
  { id: 'ken', clock: 41.5, cadence: 82, hand: 'R' },
];
// Seconds from the moment the camera gets to them: when they start to do it, when it is done, when they start to stop and
// when they are back. The head takes its time to turn, above all to turn back: in 0.45 s it was a jerk.
const LOOK = [-0.5, 0.8, 1.85, 3.3];      // at the camera; the last one goes on until the end
const WAVE = [0.45, 0.95, 1.85, 2.4];     // with the hand off the handlebar

// The video starts half-way through a whip, so that the first one comes in like the rest.
const START = WHIP / 2;
const arrival = (i) => START + i * (HOLD + WHIP);
export const DURATION = arrival(CAST.length - 1) + HOLD + SETTLE / 2;

const rad = (d) => d * Math.PI / 180, mix = (a, b, k) => a + (b - a) * k, clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
// 0 up to a, 1 from b to c, 0 from d.
const during = ([a, b, c, d], t) => Math.min(clamp((t - a) / (b - a)), clamp((d - t) / (d - c)));

// ---------------------------------------------------------------------------------------------- camera
// Going round instructor i, u seconds after getting there: [x, z, where it points (0 = -z, positive = right)].
function around(i, u) {
  if (i === CAST.length - 1) {     // the last one: it stops
    const left = HOLD - SETTLE / 2;
    if (u > left) { const x = Math.min(u - left, SETTLE); u = left + x - x * x / (2 * SETTLE); }
  }
  const a = rad(CAMERA.angle) * (2 * u / HOLD - 1);
  return [i * APART + CAMERA.radius * Math.sin(a), CAMERA.target[1] + CAMERA.radius * Math.cos(a), -a];
}
// From a to b with the speeds va and vb at the ends and no jolt: the quintic with no acceleration there; k in 0..1.
function whip(a, b, va, vb, k) {
  const k3 = k ** 3, d = b - a;
  return a + va * k + k3 * ((10 * d - 6 * va - 4 * vb) + k * ((-15 * d + 8 * va + 7 * vb) + k * (6 * d - 3 * va - 3 * vb)));
}
// Where the camera is, and who is nearest. Nobody is in view when that changes, half-way through a whip.
function shot(t) {
  const n = Math.floor((t - START) / (HOLD + WHIP)), i = clamp(n, -1, CAST.length - 1), u = t - arrival(i);
  if (i >= 0 && (u <= HOLD || i === CAST.length - 1)) return { i, at: around(i, u) };
  const e = 1e-3, from = around(i, HOLD), to = around(i + 1, 0);
  const before = around(i, HOLD - e), after = around(i + 1, e), k = (u - HOLD) / WHIP;
  return { i: k < 0.5 ? i : i + 1, at: from.map((a, j) => whip(a, to[j], (a - before[j]) / e * WHIP, (after[j] - to[j]) / e * WHIP, k)) };
}

// ---------------------------------------------------------------------------------------------- instructors
async function open(id) {
  const f = document.createElement('iframe');
  f.src = `index.html?embed&avatar=${id}`;
  f.title = id;
  document.body.append(f);
  const ready = () => {
    const w = f.contentWindow;
    return w.viewer?.ride.on && w.viewer.ch.model && w.document.getElementById('loading').classList.contains('done') ? w.viewer : null;
  };
  while (!ready()) await new Promise((r) => setTimeout(r, 200));
  const v = ready();
  v.capture.on = true;
  v.renderer.setPixelRatio(1);
  v.renderer.setSize(WIDTH, HEIGHT);
  v.controls.enableDamping = false;
  v.camera.fov = CAMERA.fov;
  v.camera.aspect = WIDTH / HEIGHT;
  // The floor fades into the background before the horizon.
  v.scene.fog = new v.THREE.Fog(new v.THREE.Color(`rgb(${BACKGROUND})`), 7, 26);
  v.ride.params.look = 0;             // no glances around: they would add to the turns of the head
  v.grid.material.opacity = 0.2;      // enough to see the floor go by
  return v;
}

// Poses instructor i for a moment of the video and draws them from the camera, moved by a part of a pixel.
function draw(v, i, t, at, [dx, dy]) {
  const me = CAST[i], u = t - arrival(i), { THREE, ride, camera, controls } = v;
  const pitch = Math.atan2(CAMERA.height - CAMERA.target[0], CAMERA.radius);
  camera.position.set(at[0] - i * APART, CAMERA.height, at[1]);
  controls.target.copy(camera.position).add(new THREE.Vector3(Math.sin(at[2]) * Math.cos(pitch), -Math.sin(pitch), -Math.cos(at[2]) * Math.cos(pitch)).multiplyScalar(CAMERA.radius));
  camera.setViewOffset(WIDTH, HEIGHT, dx, dy, WIDTH, HEIGHT);
  ride.params.cadence = me.cadence;
  ride.angle = ((me.cadence / 60 * (u + 10) + 0.13 * i) % 1) * 2 * Math.PI;
  ride.up = 0;
  // They look at where the camera goes round them, not after it: following the whip, the head turned with a jerk.
  const [x, z] = around(i, u);
  ride.act = {
    lookAt: new THREE.Vector3(x - i * APART, CAMERA.height, z), look: during(i === CAST.length - 1 ? [...LOOK.slice(0, 2), 99, 100] : LOOK, u),
    wave: { side: me.hand, up: during(WAVE, u), t: u - WAVE[1] },
  };
  v.capture.t = me.clock + u + 10;
  v.step(0);
}

// ---------------------------------------------------------------------------------------------- putting the pictures together
// Each frame is the average, in linear light, of several pictures taken while the shutter is open: the motion blur.
const canvas = document.getElementById('view');
const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, preserveDrawingBuffer: true });
gl.getExtension('EXT_color_buffer_float');
// With half floats, adding up a whole whip tinted the background a little: only where there is nothing better.
const FLOAT = gl.getExtension('EXT_float_blend') ? gl.RGBA32F : gl.RGBA16F;
function program(fragment) {
  const p = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, `#version 300 es
out vec2 uv; void main() { uv = vec2( gl_VertexID & 1, gl_VertexID >> 1 ) * 2.0; gl_Position = vec4( uv * 2.0 - 1.0, 0.0, 1.0 ); }`], [gl.FRAGMENT_SHADER, `#version 300 es
precision highp float; uniform sampler2D t; uniform float weight; uniform vec3 back; in vec2 uv; out vec4 o;
vec3 toLinear( vec3 c ) { return mix( c / 12.92, pow( ( c + 0.055 ) / 1.055, vec3( 2.4 ) ), step( 0.04045, c ) ); }
vec3 toSrgb( vec3 c ) { return mix( c * 12.92, 1.055 * pow( c, vec3( 1.0 / 2.4 ) ) - 0.055, step( 0.0031308, c ) ); }
void main() { ${fragment} }`]]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  return p;
}
const add = program('vec4 c = texture( t, uv ); o = vec4( toLinear( c.rgb + back * ( 1.0 - c.a ) ) * weight, 1.0 );');
const show = program('o = vec4( toSrgb( texture( t, uv ).rgb ), 1.0 );');
function texture() {
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
  for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
  return t;
}
const picture = texture(), sum = texture();
gl.texStorage2D(gl.TEXTURE_2D, 1, FLOAT, WIDTH, HEIGHT);
const target = gl.createFramebuffer();
gl.bindFramebuffer(gl.FRAMEBUFFER, target);
gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, sum, 0);
gl.bindVertexArray(gl.createVertexArray());
gl.viewport(0, 0, WIDTH, HEIGHT);
gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);

const radicalInverse = (n, base) => { let x = 0, f = 1 / base; for (; n; n = Math.floor(n / base), f /= base) x += f * (n % base); return x; };

// Draws the frame that starts at t. `quick` takes only one picture, to play it.
function drawFrame(viewers, t, quick = false) {
  // As many pictures as it takes for the scene to move about 4 pixels from one to the next.
  const open = SHUTTER / FPS, [a, b] = [shot(t).at, shot(t + open).at];
  const pixels = HEIGHT / rad(CAMERA.fov) * (Math.abs(b[2] - a[2]) + Math.abs(b[0] - a[0]) / CAMERA.radius);
  const n = quick ? 1 : clamp(Math.ceil(pixels / 4), 12, 120);
  gl.bindFramebuffer(gl.FRAMEBUFFER, target);
  gl.clearColor(0, 0, 0, 1);
  gl.clear(gl.COLOR_BUFFER_BIT);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE);
  gl.useProgram(add);
  gl.uniform1f(gl.getUniformLocation(add, 'weight'), 1 / n);
  gl.uniform3fv(gl.getUniformLocation(add, 'back'), BACKGROUND.map((c) => c / 255));
  gl.bindTexture(gl.TEXTURE_2D, picture);
  for (let k = 0; k < n; k++) {
    const at = t + (k + 0.5) / n * open, s = shot(at);
    draw(viewers[s.i], s.i, at, s.at, quick ? [0, 0] : [radicalInverse(k + 1, 2) - 0.5, radicalInverse(k + 1, 3) - 0.5]);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, viewers[s.i].renderer.domElement);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  gl.disable(gl.BLEND);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.useProgram(show);
  gl.bindTexture(gl.TEXTURE_2D, sum);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  return n;
}

// ---------------------------------------------------------------------------------------------- page
const status = document.getElementById('status'), play = document.getElementById('play'), time = document.getElementById('time');
const tell = (text) => { status.textContent = text; };

async function render(viewers) {
  const frames = Math.round(DURATION * FPS), px = new Uint8Array(WIDTH * HEIGHT * 4);
  const post = async (path, body) => { const r = await fetch(path, { method: 'POST', body }); if (!r.ok) throw new Error(await r.text()); };
  await post('/start', JSON.stringify({ frames, fps: FPS, width: WIDTH, height: HEIGHT }));
  for (let f = 0; f < frames; f++) {
    drawFrame(viewers, f / FPS);
    gl.readPixels(0, 0, WIDTH, HEIGHT, gl.RGBA, gl.UNSIGNED_BYTE, px);
    await post(`/frame/${f}`, px);
    tell(`Rendering: ${f + 1} of ${frames} frames`);
  }
  await post('/end');
  tell('Done');
}

(async () => {
  const viewers = [];
  for (const { id } of CAST) { tell(`Loading ${id}…`); viewers.push(await open(id)); }
  window.intro = { viewers, drawFrame: (t, quick) => drawFrame(viewers, t, quick), shot, arrival, CAST, DURATION, canvas };   // for the console
  if (new URLSearchParams(location.search).has('render')) return render(viewers);
  let since = null;
  const go = (t) => { drawFrame(viewers, t, true); time.value = t; tell(`${t.toFixed(1)} of ${DURATION.toFixed(1)} s`); };
  const tick = (now) => {
    if (since === null) return;
    const t = (now - since) / 1000;
    if (t >= DURATION) { since = null; play.textContent = 'Play'; return; }
    go(t);
    requestAnimationFrame(tick);
  };
  play.onclick = () => {
    if (since !== null) { since = null; play.textContent = 'Play'; return; }
    since = performance.now() - (Number(time.value) >= DURATION - 0.1 ? 0 : Number(time.value) * 1000);
    play.textContent = 'Pause';
    requestAnimationFrame(tick);
  };
  time.max = DURATION - 1 / FPS;
  time.oninput = () => { since = null; play.textContent = 'Play'; go(Number(time.value)); };
  play.disabled = time.disabled = false;
  go(arrival(0) + 0.1);
})().catch((e) => { console.error(e); tell(`Error: ${e.message}`); });
