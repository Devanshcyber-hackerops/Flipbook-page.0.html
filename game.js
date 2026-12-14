/* SNAKE BOAT SURFERS - a Vallam Kali endless runner.
   Every model, texture and sound is generated here, so there are no asset downloads.
   Sections: settings · audio · geometry helpers · world · player boat · obstacles ·
   pickups · particles · game rules · input & UI · main loop.
   Coordinates: the boat stays near z = 0 and faces -z; the world scrolls towards +z. */
import * as THREE from './vendor/three.module.js';

const LANES = [-3.2, 0, 3.2];
const SPAWN_Z = -190;          // where new things appear (hidden by fog)
const SEG = 40;                // length of one riverbank segment
const START_SPEED = 18, MAX_SPEED = 42;
const GRAVITY = 30, JUMP_V = 12, SLIDE_TIME = 0.9;
const rand = (a, b) => a + Math.random() * (b - a);
const pick = arr => arr[Math.floor(Math.random() * arr.length)];
const clamp = THREE.MathUtils.clamp;
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const $ = id => document.getElementById(id);

/* ---------------- settings & storage ---------------- */
const store = {
  get(k, d) { try { const v = localStorage.getItem('sbs.' + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('sbs.' + k, JSON.stringify(v)); } catch { /* storage blocked */ } }
};
const isTouch = matchMedia('(pointer: coarse)').matches;
const settings = {
  sound: store.get('sound', true),
  music: store.get('music', true),
  quality: store.get('quality', isTouch ? 'medium' : 'high')
};

/* ---------------- audio (Web Audio synthesis) ---------------- */
class Sound {
  constructor() { this.ctx = null; this.step = 0; this.next = 0; this.playing = false; }

  // Browsers only allow audio after a user gesture, so this is called from button/key handlers.
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const c = this.ctx = new AC();
      this.master = c.createGain(); this.master.connect(c.destination);
      this.music = c.createGain(); this.music.connect(this.master);
      const buf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      this.noiseBuf = buf;
      this.loopNoise('lowpass', 520, 0.11, 0.23, 0.05);    // river
      this.loopNoise('bandpass', 1100, 0.022, 0.11, 0.015); // distant crowd
      this.apply();
      setInterval(() => this.schedule(), 80);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }
  apply() {
    if (!this.ctx) return;
    this.master.gain.value = settings.sound ? 0.8 : 0;
    this.music.gain.value = settings.music ? 0.55 : 0;
  }
  loopNoise(type, freq, gain, lfoRate, lfoDepth) {
    const c = this.ctx, src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    const lfo = c.createOscillator(), depth = c.createGain();
    src.buffer = this.noiseBuf; src.loop = true; f.type = type; f.frequency.value = freq; g.gain.value = gain;
    lfo.frequency.value = lfoRate; depth.gain.value = lfoDepth; lfo.connect(depth).connect(g.gain);
    src.connect(f).connect(g).connect(this.master); src.start(); lfo.start();
  }
  tone(freq, dur, { type = 'sine', gain = 0.2, to = null, at = 0, out = null } = {}) {
    if (!this.ctx) return;
    const c = this.ctx, t = at || c.currentTime, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(out || this.master); o.start(t); o.stop(t + dur + 0.02);
  }
  noise(dur, freq, gain, { type = 'bandpass', at = 0, out = null } = {}) {
    if (!this.ctx) return;
    const c = this.ctx, t = at || c.currentTime, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noiseBuf; f.type = type; f.frequency.value = freq;
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(out || this.master); s.start(t, Math.random()); s.stop(t + dur);
  }
  // Background music: an original pentatonic tune over a chenda-style drum pattern.
  schedule() {
    const c = this.ctx;
    if (!c || c.state !== 'running') return;
    const beat = this.playing ? 0.14 : 0.19;
    if (this.next < c.currentTime) this.next = c.currentTime + 0.05;
    const scale = [293.7, 329.6, 370, 440, 493.9, 587.3, 659.3, 740];
    const tune = [0,-1,2,3,-1,3,4,3, 2,-1,1,0,-1,1,2,-1, 3,-1,4,5,-1,5,6,5, 4,3,-1,2,1,-1,0,-1];
    while (this.next < c.currentTime + 0.25) {
      const s = this.step % 32, at = this.next, out = this.music;
      if (tune[s] >= 0) {
        this.tone(scale[tune[s]], beat * 1.7, { type: 'triangle', gain: 0.11, at, out });
        this.tone(scale[tune[s]] * 2.004, beat, { gain: 0.025, at, out });
      }
      if (s % 8 === 0) this.tone(146.8, beat * 6, { type: 'sawtooth', gain: 0.025, at, out });
      if (s % 4 === 0) this.tone(130, 0.16, { to: 55, gain: 0.28, at, out });             // bass drum
      if ([2, 3, 6, 10, 11, 14, 15].includes(s % 16)) this.noise(0.05, 2300, 0.16, { at, out }); // stick
      if (s % 8 === 4) this.noise(0.09, 5200, 0.07, { at, out });                          // cymbal
      this.step++; this.next += beat;
    }
  }
  coin() { this.tone(988, 0.09, { type: 'square', gain: 0.07 }); this.tone(1319, 0.2, { type: 'square', gain: 0.07, at: this.ctx && this.ctx.currentTime + 0.06 }); }
  jump() { this.tone(230, 0.3, { to: 640, type: 'triangle', gain: 0.2 }); this.noise(0.25, 900, 0.15); }
  duck() { this.noise(0.35, 500, 0.3); }
  paddle() { this.noise(0.22, rand(700, 1100), 0.09); }
  splash() { this.noise(0.5, 800, 0.35); }
  crash() { this.noise(0.8, 320, 0.8, { type: 'lowpass' }); this.tone(160, 0.6, { to: 35, type: 'sawtooth', gain: 0.35 }); }
  power() { [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.18, { type: 'triangle', gain: 0.18, at: this.ctx && this.ctx.currentTime + i * 0.07 })); }
  whistle() { this.tone(2100, 0.35, { to: 2500, gain: 0.08 }); }
}
const sound = new Sound();

/* ---------------- geometry helpers ---------------- */
const vMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
const G = {
  box: new THREE.BoxGeometry(1, 1, 1),
  cyl: new THREE.CylinderGeometry(0.5, 0.5, 1, 9),
  taper: new THREE.CylinderGeometry(0.34, 0.5, 1, 7),
  cone: new THREE.ConeGeometry(0.5, 1, 10),
  roof: new THREE.ConeGeometry(0.707, 1, 4).rotateY(Math.PI / 4),
  sph: new THREE.SphereGeometry(0.5, 9, 7),
  dome: new THREE.SphereGeometry(0.5, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2),
  rock: new THREE.DodecahedronGeometry(0.5, 0),
  ring: new THREE.TorusGeometry(0.5, 0.06, 5, 16)
};

/* Collects many coloured primitives and bakes them into ONE mesh, which keeps draw calls low. */
class Builder {
  constructor() { this.pos = []; this.nor = []; this.col = []; }
  add(geo, color, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
    g.applyMatrix4(m);
    const c = new THREE.Color(color), p = g.attributes.position.array, n = g.attributes.normal.array;
    for (let i = 0; i < p.length; i += 3) {
      this.pos.push(p[i], p[i + 1], p[i + 2]); this.nor.push(n[i], n[i + 1], n[i + 2]); this.col.push(c.r, c.g, c.b);
    }
    g.dispose();
    return this;
  }
  // A cylinder stretched between two points.
  rod(color, a, b, r) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), mid = A.add(B).multiplyScalar(0.5);
    const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()));
    return this.add(G.cyl, color, mid.x, mid.y, mid.z, r * 2, d.length(), r * 2, e.x, e.y, e.z);
  }
  mesh(cast = true, receive = true) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, vMat);
    m.castShadow = cast; m.receiveShadow = receive;
    return m;
  }
}

/* ---------------- renderer, camera, lights, sky ---------------- */
const canvas = $('game');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
} catch (err) {
  $('notice').textContent = 'WebGL is not available in this browser.';
  $('notice').classList.remove('hidden');
  throw err;
}
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
const HORIZON = 0xbfe3e8;
scene.fog = new THREE.Fog(HORIZON, 70, 205);
const camera = new THREE.PerspectiveCamera(58, 1, 0.5, 600);
const sunDir = new THREE.Vector3(-0.45, 0.65, -0.35).normalize();

scene.add(new THREE.HemisphereLight(0xd6f1ff, 0x4f6b34, 1.5));
const sun = new THREE.DirectionalLight(0xffe4b0, 2.2);
sun.position.copy(sunDir).multiplyScalar(60).add(new THREE.Vector3(0, 0, -18));
sun.target.position.set(0, 0, -18);
Object.assign(sun.shadow.camera, { left: -32, right: 32, top: 38, bottom: -38, near: 10, far: 130 });
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.bias = -0.0008;
scene.add(sun, sun.target);

const sky = new THREE.Mesh(new THREE.SphereGeometry(400, 24, 16), new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false,
  uniforms: { sunDir: { value: new THREE.Vector3(-0.35, 0.22, -0.9).normalize() } },
  vertexShader: `varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: `
    uniform vec3 sunDir; varying vec3 vP;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.7,78.2))) * 43758.5); }
    float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
      return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
    void main(){
      vec3 d = normalize(vP); float h = max(d.y, 0.0);
      vec3 c = mix(vec3(0.52,0.77,0.81), vec3(0.11,0.40,0.72), pow(h, 0.55));
      vec2 uv = d.xz / (h + 0.18) * 1.6;
      float cl = noise(uv) * 0.6 + noise(uv * 2.7) * 0.3 + noise(uv * 6.0) * 0.1;
      c = mix(c, vec3(1.0,0.97,0.92), smoothstep(0.52, 0.8, cl) * smoothstep(0.02, 0.2, h));
      float s = max(dot(d, sunDir), 0.0);
      c += vec3(1.0,0.75,0.4) * (pow(s, 500.0) * 1.2 + pow(s, 12.0) * 0.3);
      gl_FragColor = vec4(c, 1.0);
      #include <colorspace_fragment>
    }`
}));
scene.add(sky);

/* ---------------- water ---------------- */
const reflection = new THREE.WebGLRenderTarget(512, 512);
const mirrorCam = new THREE.PerspectiveCamera();
const water = new THREE.Mesh(new THREE.PlaneGeometry(64, 300, 64, 300).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
  uniforms: {
    uTime: { value: 0 }, uDist: { value: 0 }, uSun: { value: sunDir }, uFog: { value: new THREE.Color(HORIZON) },
    uRefl: { value: reflection.texture }, uMatrix: { value: new THREE.Matrix4() }, uUseRefl: { value: 1 }
  },
  vertexShader: `
    uniform float uTime, uDist; uniform mat4 uMatrix; varying vec3 vW; varying vec4 vR;
    void main(){
      vec4 w = modelMatrix * vec4(position, 1.0);
      float z = w.z - uDist;
      w.y += sin(w.x * 1.3 + uTime * 1.7) * 0.025 + sin(z * 0.9 + uTime * 2.1) * 0.035;
      vW = w.xyz; vR = uMatrix * w;
      gl_Position = projectionMatrix * viewMatrix * w;
    }`,
  fragmentShader: `
    uniform float uTime, uDist, uUseRefl; uniform vec3 uSun, uFog; uniform sampler2D uRefl;
    varying vec3 vW; varying vec4 vR;
    vec2 wave(vec2 p, vec2 dir, float f, float s, float a){ return dir * cos(dot(p, dir) * f + uTime * s) * a; }
    void main(){
      vec2 p = vec2(vW.x, vW.z - uDist);
      vec2 g = wave(p, vec2(0.8,0.6), 1.1, 1.6, 0.07) + wave(p, vec2(-0.6,0.8), 1.9, 2.1, 0.06)
             + wave(p, vec2(0.95,-0.31), 3.7, 3.0, 0.035) + wave(p, vec2(0.2,0.98), 6.3, 4.2, 0.025);
      vec3 n = normalize(vec3(-g.x, 1.0, -g.y));
      vec3 v = normalize(cameraPosition - vW);
      float fres = 0.08 + 0.92 * pow(1.0 - max(dot(n, v), 0.0), 4.0);
      vec3 base = mix(vec3(0.010,0.10,0.11), vec3(0.025,0.22,0.19), 0.5 + 0.5 * n.x * 6.0);
      vec3 refl = vec3(0.24,0.50,0.64);
      if (uUseRefl > 0.5) refl = texture2D(uRefl, vR.xy / vR.w + n.xz * 0.06).rgb;
      vec3 c = mix(base, refl, clamp(fres * 1.5 + 0.12, 0.0, 0.85));
      c += vec3(1.0,0.82,0.5) * pow(max(dot(reflect(-uSun, n), v), 0.0), 90.0) * 1.4;
      float edge = smoothstep(8.6, 10.4, abs(vW.x) + sin(p.y * 1.7 + uTime * 2.0) * 0.3);
      c = mix(c, vec3(0.55,0.68,0.58), edge * 0.55);
      c = mix(c, uFog, smoothstep(70.0, 205.0, length(cameraPosition - vW)));
      gl_FragColor = vec4(c, 1.0);
      #include <colorspace_fragment>
    }`
}));
water.position.z = -125;
scene.add(water);
const shadowPlane = new THREE.Mesh(new THREE.PlaneGeometry(22, 100).rotateX(-Math.PI / 2),
  new THREE.ShadowMaterial({ opacity: 0.3, depthWrite: false }));
shadowPlane.position.set(0, 0.07, -28);
shadowPlane.receiveShadow = true;
scene.add(shadowPlane);

/* Planar reflection: render the scene from a camera mirrored in the water surface. */
const clipWater = [new THREE.Plane(new THREE.Vector3(0, 1, 0), 0.05)];
function renderReflection() {
  const look = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion).add(camera.position);
  mirrorCam.position.set(camera.position.x, -camera.position.y, camera.position.z);
  mirrorCam.up.set(0, 1, 0);
  mirrorCam.lookAt(look.x, -look.y, look.z);
  mirrorCam.projectionMatrix.copy(camera.projectionMatrix);
  mirrorCam.updateMatrixWorld();
  water.material.uniforms.uMatrix.value
    .set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
    .multiply(mirrorCam.projectionMatrix).multiply(mirrorCam.matrixWorldInverse);
  water.visible = shadowPlane.visible = particles.points.visible = false;
  renderer.clippingPlanes = clipWater;
  renderer.setRenderTarget(reflection);
  renderer.render(scene, mirrorCam);
  renderer.setRenderTarget(null);
  renderer.clippingPlanes = [];
  water.visible = shadowPlane.visible = particles.points.visible = true;
}

/* ---------------- world scenery ---------------- */
const FESTIVE = ['#e8413c', '#ffb01f', '#f7e04a', '#2fae66', '#2a8fd6', '#c9409a', '#fff1d6'];
const SKIN = ['#8d5a3b', '#a56d45', '#7a4a30', '#b98259'];

function coconutTree(b, x, z, h) {
  const lean = rand(0.3, 2.2) * -Math.sign(x), lz = rand(-0.8, 0.8);
  let prev = [x, 0.3, z];
  for (let i = 1; i <= 6; i++) {
    const t = i / 6, p = [x + lean * t * t, 0.3 + h * t, z + lz * t * t];
    b.rod(i % 2 ? '#8a6a45' : '#7a5a3a', prev, p, 0.24 - t * 0.09);
    prev = p;
  }
  const [tx, ty, tz] = prev;
  const spin = rand(0, 6);
  for (let i = 0; i < 9; i++) {
    const a = spin + i * Math.PI * 2 / 9, dx = Math.cos(a), dz = Math.sin(a), col = pick(['#2f8a35', '#3fa13b', '#267a33', '#58ad3c']);
    let from = [tx, ty, tz];
    for (let k = 1; k <= 3; k++) {
      const to = [tx + dx * k * 1.05, ty + [0.55, 0.45, -0.45][k - 1], tz + dz * k * 1.05];
      const mid = from.map((v, j) => (v + to[j]) / 2);
      const len = Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]);
      b.add(G.box, col, mid[0], mid[1], mid[2], len * 1.05, 0.04, 1.1 - k * 0.25, 0, -a, Math.atan2(to[1] - from[1], 1.05));
      from = to;
    }
  }
  for (let i = 0; i < 4; i++) b.add(G.sph, '#9a7b25', tx + rand(-0.3, 0.3), ty - 0.3, tz + rand(-0.3, 0.3), 0.45, 0.55, 0.45);
}

function bush(b, x, z) {
  for (let i = 0; i < 3; i++) b.add(G.rock, pick(['#2e7d32', '#43a047', '#1f6b3a']), x + rand(-0.8, 0.8), 0.8, z + rand(-0.8, 0.8), rand(1, 2), rand(0.8, 1.6), rand(1, 2), 0, rand(0, 3));
}

// Traditional house: laterite plinth, white walls, two-tier terracotta roof and a pillared veranda facing the river.
function house(b, x, z) {
  const s = -Math.sign(x), wall = pick(['#f4ead2', '#ffe9b8', '#e9f0e6', '#f6d7b0']);
  b.add(G.box, '#9c4a30', x, 0.8, z, 6, 0.6, 7.4);
  b.add(G.box, wall, x - s * 0.6, 2.35, z, 3.8, 2.5, 6);
  b.add(G.box, '#5a3318', x + s * 1.33, 2.0, z, 0.1, 1.8, 1.1);
  for (const dz of [-2, 2]) b.add(G.box, '#2e5d4b', x + s * 1.33, 2.4, z + dz, 0.1, 0.9, 1);
  for (const dz of [-3.2, -1.1, 1.1, 3.2]) b.add(G.cyl, '#6b3d1f', x + s * 2.6, 2.1, z + dz, 0.22, 2.1, 0.22);
  b.add(G.roof, '#b4472b', x, 4.0, z, 7.4, 1.5, 8.8);
  b.add(G.roof, '#a33c25', x, 5.1, z, 4.2, 1.5, 5.4);
  b.add(G.sph, '#f2bd3d', x, 6.0, z, 0.3, 0.5, 0.3);
}

// Muthukuda: the ornamental festival umbrella.
function umbrella(b, x, y, z, color, size = 1) {
  b.rod('#c9962e', [x, y, z], [x, y + 2.6 * size, z], 0.05);
  b.add(G.dome, color, x, y + 2.3 * size, z, 1.7 * size, 1.1 * size, 1.7 * size);
  b.add(G.ring, '#f2bd3d', x, y + 2.3 * size, z, 1.7 * size, 1.7 * size, 1, Math.PI / 2);
  b.add(G.sph, '#ffd766', x, y + 2.95 * size, z, 0.2, 0.35, 0.2);
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4;
    b.add(G.sph, '#fff1c0', x + Math.cos(a) * 0.85 * size, y + 2.12 * size, z + Math.sin(a) * 0.85 * size, 0.12, 0.28, 0.12);
  }
}

function person(b, x, y, z, face) {
  const shirt = pick(FESTIVE), skin = pick(SKIN);
  b.add(G.taper, pick(['#fff6e0', '#f3efe2', '#2a5d8f']), x, y + 0.42, z, 0.55, 0.85, 0.55);
  b.add(G.taper, shirt, x, y + 1.15, z, 0.62, 0.7, 0.45);
  b.add(G.sph, skin, x, y + 1.68, z, 0.4, 0.44, 0.4);
  b.add(G.dome, '#1d140f', x, y + 1.74, z, 0.44, 0.44, 0.44);
  const up = Math.random() < 0.65; // arms raised to cheer
  for (const s of [-1, 1]) b.rod(skin, [x, y + 1.38, z + s * 0.25], up ? [x + face * 0.15, y + 2.05, z + s * 0.55] : [x + face * 0.2, y + 0.85, z + s * 0.4], 0.07);
}

// One 40-unit stretch of both banks. Several variants are built once and recycled forever.
function buildSegment(kind) {
  const root = new THREE.Group(), b = new Builder(), crowds = [new Builder(), new Builder()];
  for (const s of [-1, 1]) {
    b.add(G.box, '#5c9b3c', s * 41, -0.3, 0, 61, 1.5, SEG);
    b.add(G.box, '#a9896a', s * 10.6, -0.1, 0, 0.6, 1.4, SEG);
    for (let z = -SEG / 2 + 1; z < SEG / 2; z += 2.2) b.add(G.rock, pick(['#8c7a68', '#9d8a74', '#75685a']), s * 10.45, 0.1, z, 0.9, 0.8, 2.3, 0, rand(0, 3));
    const village = (kind + (s > 0 ? 1 : 0)) % 3 !== 0;
    for (let i = 0; i < 9; i++) coconutTree(b, s * rand(village ? 22 : 12.5, 27), rand(-19, 19), rand(5.5, 9.5));
    for (let i = 0; i < 3; i++) coconutTree(b, s * rand(28, 46), rand(-19, 19), rand(7, 11));
    for (let i = 0; i < 9; i++) bush(b, s * rand(village ? 21 : 12, 34), rand(-19, 19));
    if (village) {
      house(b, s * 17, -10 + rand(-2, 2)); house(b, s * rand(17, 19), 9 + rand(-2, 2));
      b.add(G.box, '#8a6240', s * 10.2, 0.45, 0, 2.2, 0.18, 4);        // jetty
      for (const dz of [-1.8, 1.8]) b.add(G.cyl, '#5a3a22', s * 9.3, 0.1, dz, 0.25, 1.2, 0.25);
      for (let i = 0; i < 20; i++) person(pick(crowds), s * rand(11.2, 13.6), 0.45, rand(-18, 18), -s);
    } else {
      for (let i = 0; i < 5; i++) person(pick(crowds), s * rand(11.2, 12), 0.45, rand(-18, 18), -s);
    }
    // festival bunting strung between bamboo poles
    for (let z = -20; z < 20; z += 10) {
      b.rod('#b58b45', [s * 11, 0, z], [s * 11, 4.4, z], 0.08);
      for (let k = 0; k < 10; k++) {
        const t = (k + 0.5) / 10, y = 4.35 - Math.sin(t * Math.PI) * 0.8;
        b.add(G.cone, pick(FESTIVE), s * 11, y - 0.28, z + t * 10, 0.12, 0.55, 0.65, Math.PI);
      }
    }
    for (const z of [-15, 3]) umbrella(b, s * 11.6, 0.45, z + rand(-2, 2), pick(FESTIVE), 1.15);
  }
  root.add(b.mesh());
  root.userData.crowds = crowds.map(c => c.mesh(false, false));
  root.add(...root.userData.crowds);
  return root;
}

const segments = [];
for (let i = 0; i < 7; i++) {
  const s = buildSegment(i);
  s.position.z = 20 - i * SEG;
  scene.add(s);
  segments.push(s);
}

// A tall arched footbridge that the whole boat passes beneath (scenery only).
const arch = (() => {
  const b = new Builder(), at = x => 12.5 - (x * x) / 40;
  for (let x = -16; x <= 16; x += 2) {
    const y = at(x), slope = Math.atan(-x / 20);
    b.add(G.box, '#a8482f', x, y, 0, 2.2, 0.55, 3, 0, 0, slope);
    for (const z of [-1.4, 1.4]) {
      b.rod('#f2e6c8', [x, y, z], [x, y + 1.2, z], 0.1);
      b.add(G.box, '#f2e6c8', x, y + 1.2, z, 2.2, 0.14, 0.14, 0, 0, slope);
    }
    b.add(G.cone, pick(FESTIVE), x, y - 0.6, 1.5, 0.6, 0.7, 0.1, Math.PI);
  }
  for (const s of [-1, 1]) b.add(G.box, '#c9b08a', s * 15, 3.3, 0, 2.2, 6.6, 3.4);
  const m = b.mesh(false, false);
  m.position.z = -150;
  scene.add(m);
  return m;
})();

// Distant Western Ghats ridges.
{
  const b = new Builder();
  for (let i = 0; i < 26; i++) {
    const s = i % 2 ? 1 : -1;
    b.add(G.cone, pick(['#3d6b58', '#4a7a66', '#355f50']), s * rand(75, 170), 8, rand(-270, -40), rand(50, 90), rand(16, 34), rand(50, 80), 0, rand(0, 3));
  }
  scene.add(b.mesh(false, false));
}

/* ---------------- the Chundan Vallam ---------------- */
function woodTexture() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 128;
  const x = c.getContext('2d');
  x.fillStyle = '#3a1c0c'; x.fillRect(0, 0, 512, 128);
  for (let i = 0; i < 260; i++) {
    x.strokeStyle = pick(['rgba(110,55,20,.45)', 'rgba(20,8,2,.45)', 'rgba(150,85,35,.25)']);
    x.lineWidth = rand(0.5, 2.5);
    const y = rand(0, 128);
    x.beginPath(); x.moveTo(rand(-80, 400), y);
    x.bezierCurveTo(150, y + rand(-4, 4), 300, y + rand(-4, 4), rand(250, 600), y); x.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
const woodMat = new THREE.MeshPhongMaterial({ map: woodTexture(), specular: 0x886644, shininess: 60, side: THREE.DoubleSide });
const goldMat = new THREE.MeshStandardMaterial({ color: 0xffc23d, metalness: 0.65, roughness: 0.28, emissive: 0x4a2c00 });

// The hull is lofted from U-shaped cross sections; s runs from bow (0) to stern (1).
const hull = {
  z: s => -5 + s * 9.5,
  width: s => 0.78 * Math.pow(Math.max(0, Math.sin(Math.PI * (s * 0.97 + 0.015))), 0.65),
  rise: s => 1.3 * Math.pow(Math.max(0, (0.3 - s) / 0.3), 2.2) + 1.75 * Math.pow(Math.max(0, (s - 0.72) / 0.28), 2.4)
};
function hullGeometry() {
  const N = 48, M = 10, pos = [], uv = [], idx = [];
  for (let i = 0; i <= N; i++) {
    const s = i / N, w = hull.width(s), top = 0.5 + hull.rise(s), bottom = -0.25 + hull.rise(s) * 0.95;
    for (let j = 0; j <= M; j++) {
      const a = j / M * Math.PI;
      pos.push(-Math.cos(a) * w, top - Math.pow(Math.sin(a), 0.8) * (top - bottom), hull.z(s));
      uv.push(s * 3, j / M);
    }
  }
  for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) {
    const a = i * (M + 1) + j, b = a + M + 1;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
const hullGeo = hullGeometry();
const tube = (fn, r) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: 41 }, (_, i) => fn(i / 40))), 80, r, 6);
const trimGeos = [];
for (const side of [-1, 1]) {
  trimGeos.push(tube(s => new THREE.Vector3(side * hull.width(s), 0.52 + hull.rise(s), hull.z(s)), 0.055));
  trimGeos.push(tube(s => new THREE.Vector3(side * hull.width(s) * 0.99, 0.29 + hull.rise(s), hull.z(s)), 0.022));
}

/* Builds a snake boat with its crew. Used for the player and, simplified, for rival racers. */
function makeSnakeBoat({ rows = 8, shirt = '#fff6e0', band = '#e8413c', umbrellas = true } = {}) {
  const root = new THREE.Group();
  const shell = new THREE.Mesh(hullGeo, woodMat);
  shell.castShadow = true;
  root.add(shell, ...trimGeos.map(g => new THREE.Mesh(g, goldMat)));
  for (const [y, z, sc] of [[1.92, -5.02, 1], [2.38, 4.52, 1.35]]) {   // golden finials
    const f = new THREE.Mesh(G.sph, goldMat);
    f.position.set(0, y, z); f.scale.set(0.2 * sc, 0.3 * sc, 0.2 * sc);
    root.add(f);
  }
  const deck = new Builder();
  deck.add(G.box, '#5b3216', 0, 0.22, -0.2, 1.1, 0.08, 6.6);
  for (let i = 0; i < rows; i++) deck.add(G.box, '#7a4a22', 0, 0.42, -2.75 + i * 5.6 / (rows - 1), 1.3, 0.08, 0.24);
  for (const side of [-1, 1]) for (let i = 0; i < 17; i++) {
    const s = 0.14 + i * 0.045;
    deck.add(G.sph, '#ffcc4d', side * (hull.width(s) * 0.985), 0.4 + hull.rise(s), hull.z(s), 0.07, 0.11, 0.11);
  }
  root.add(deck.mesh());

  const rowers = [];
  for (let i = 0; i < rows; i++) for (const side of [-1, 1]) {
    const skin = pick(SKIN), body = new THREE.Group(), paddle = new THREE.Group();
    const z = -2.75 + i * 5.6 / (rows - 1) + side * 0.12;
    body.add(new Builder()
      .add(G.taper, shirt, 0, 0.42, 0, 0.42, 0.8, 0.34)
      .add(G.box, '#f2bd3d', 0, 0.12, 0, 0.4, 0.09, 0.34)
      .add(G.sph, skin, 0, 1.01, -0.02, 0.31, 0.34, 0.31)
      .add(G.dome, '#17100c', 0, 1.06, 0, 0.34, 0.34, 0.34)
      .add(G.cyl, band, 0, 1.08, -0.01, 0.35, 0.08, 0.35)
      .rod(skin, [side * 0.18, 0.7, 0], [side * 0.34, 0.42, -0.32], 0.065)
      .rod(skin, [-side * 0.15, 0.7, 0], [side * 0.22, 0.6, -0.36], 0.065)
      .mesh(true, false));
    body.position.set(side * 0.3, 0.42, z);
    paddle.add(new Builder()
      .rod('#c58b4a', [-side * 0.12, 0.3, 0], [side * 0.62, -0.7, 0], 0.045)
      .add(G.sph, '#d9a35f', side * 0.73, -0.86, 0, 0.12, 0.55, 0.3, 0, 0, side * 0.62)
      .mesh(true, false));
    paddle.position.set(side * 0.58, 0.9, z - 0.2);
    root.add(body, paddle);
    rowers.push({ body, paddle, side, z });
  }
  // steersman and drummer
  const captain = new THREE.Group();
  const cb = new Builder();
  person(cb, 0, 0, 0, -1);
  captain.add(cb.mesh(true, false));
  captain.position.set(0, 0.3, 3.25); captain.scale.setScalar(0.95);
  root.add(captain);
  let canopy = null;
  if (umbrellas) {
    canopy = new THREE.Group();
    const u = new Builder();
    umbrella(u, -0.2, 0, 3.8, '#e8413c', 0.55);
    umbrella(u, 0.2, 0, 4.15, '#2fae66', 0.45);
    canopy.add(u.mesh(true, false));
    canopy.position.y = 0.55;
    root.add(canopy);
  }
  return {
    root, rowers, captain, canopy,
    // phase drives the stroke; duck (0..1) flattens the crew to slide under bridges
    animate(phase, duck = 0) {
      for (const r of rowers) {
        const p = phase + r.z * 0.12, lift = Math.max(0, -Math.cos(p));
        r.paddle.rotation.x = Math.sin(p) * 0.65;
        r.paddle.position.y = 0.9 + lift * 0.28 - duck * 0.55;
        r.body.rotation.x = -0.18 - Math.sin(p) * 0.22 - duck * 1.15;
        r.body.scale.y = 1 - duck * 0.2;
      }
      captain.scale.y = 0.95 * (1 - duck * 0.55);
      if (canopy) canopy.scale.y = 1 - duck * 0.62;
    }
  };
}

const player = makeSnakeBoat();
scene.add(player.root);
const bubble = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16),
  new THREE.MeshBasicMaterial({ color: 0x66a8ff, transparent: true, opacity: 0.22, depthWrite: false }));
bubble.scale.set(1.6, 2, 5.9);
bubble.position.set(0, 0.8, -0.25);
bubble.visible = false;
player.root.add(bubble);

/* ---------------- particles (splashes, wake, sparkles) ---------------- */
const particles = (() => {
  const N = 900, pos = new Float32Array(N * 3), col = new Float32Array(N * 3), size = new Float32Array(N);
  const vel = new Float32Array(N * 3), life = new Float32Array(N), grav = new Float32Array(N);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('size', new THREE.BufferAttribute(size, 1));
  const points = new THREE.Points(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { uScale: { value: 400 } },
    vertexShader: `attribute float size; attribute vec3 color; varying vec3 vC; uniform float uScale;
      void main(){ vC = color; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_PointSize = size * uScale / -mv.z; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `varying vec3 vC; void main(){ float d = length(gl_PointCoord - 0.5); if (d > 0.5) discard; gl_FragColor = vec4(vC, smoothstep(0.5, 0.2, d) * 0.85); }`
  }));
  points.frustumCulled = false;
  scene.add(points);
  let head = 0;
  const c = new THREE.Color();
  return {
    points,
    emit(x, y, z, count, color, { spread = 1, up = 2, sz = 0.16, ttl = 0.7, g: gr = 12 } = {}) {
      c.set(color);
      for (let k = 0; k < count; k++) {
        const i = head; head = (head + 1) % N;
        pos.set([x + rand(-0.15, 0.15), y, z + rand(-0.15, 0.15)], i * 3);
        vel.set([rand(-spread, spread), rand(up * 0.4, up), rand(-spread, spread)], i * 3);
        col.set([c.r, c.g, c.b], i * 3);
        size[i] = sz * rand(0.6, 1.4); life[i] = ttl * rand(0.6, 1.2); grav[i] = gr;
      }
    },
    update(dt, flow) {
      for (let i = 0; i < N; i++) {
        if (life[i] <= 0) continue;
        life[i] -= dt;
        if (life[i] <= 0) { size[i] = 0; continue; }
        vel[i * 3 + 1] -= grav[i] * dt;
        pos[i * 3] += vel[i * 3] * dt;
        pos[i * 3 + 1] = Math.max(0.05, pos[i * 3 + 1] + vel[i * 3 + 1] * dt);
        pos[i * 3 + 2] += (vel[i * 3 + 2] + flow) * dt;
      }
      for (const k of ['position', 'color', 'size']) g.attributes[k].needsUpdate = true;
    },
    clear() { life.fill(0); size.fill(0); g.attributes.size.needsUpdate = true; }
  };
})();

/* ---------------- obstacles ----------------
   hw/hl = half width / half length, y0..y1 = vertical extent used for collisions. */
const OBSTACLES = {
  log: { jump: true, hw: 1.2, hl: 0.5, y0: 0, y1: 0.8, build(b) {
    b.add(G.cyl, '#7b4a25', 0, 0.3, 0, 0.85, 2.6, 0.85, 0, 0, Math.PI / 2);
    for (const s of [-1, 1]) b.add(G.cyl, '#d8a86a', s * 1.31, 0.3, 0, 0.7, 0.05, 0.7, 0, 0, Math.PI / 2);
    b.rod('#6a3d1e', [0.3, 0.5, 0], [0.7, 1.0, 0.1], 0.1);
  } },
  barrels: { jump: true, hw: 1.15, hl: 0.55, y0: 0, y1: 0.95, build(b) {
    for (const x of [-0.75, 0, 0.75]) {
      const y = 0.38 + (x ? 0 : 0.08);
      b.add(G.cyl, x ? '#b4472b' : '#1f7fa8', x, y, 0, 0.74, 0.95, 0.74);
      for (const h of [-0.28, 0.28]) b.add(G.cyl, '#3b3b3b', x, y + h, 0, 0.78, 0.08, 0.78);
    }
  } },
  platform: { jump: true, hw: 1.25, hl: 1.1, y0: 0, y1: 0.9, build(b) {
    for (let i = -2; i <= 2; i++) b.add(G.cyl, '#c2a14d', i * 0.5, 0.15, 0, 0.48, 2.3, 0.48, Math.PI / 2);
    b.add(G.box, '#8a5a30', 0, 0.42, 0, 2.5, 0.14, 1.9);
    b.add(G.box, '#a9743d', -0.6, 0.68, -0.3, 0.55, 0.42, 0.55, 0, 0.3);
    b.add(G.sph, '#3f9b3a', 0.55, 0.66, 0.2, 0.55, 0.45, 0.55);
  } },
  weeds: { jump: true, hw: 1.25, hl: 0.9, y0: 0, y1: 0.55, build(b) {   // water hyacinth
    for (let i = 0; i < 26; i++) b.add(G.sph, pick(['#3e8e2f', '#55a83a', '#2f7a2c']), rand(-1.1, 1.1), rand(0.05, 0.25), rand(-0.8, 0.8), 0.55, 0.3, 0.55);
    for (let i = 0; i < 6; i++) b.add(G.cone, '#b98ae0', rand(-0.9, 0.9), 0.48, rand(-0.6, 0.6), 0.25, 0.4, 0.25);
  } },
  fishing: { hw: 0.95, hl: 2.1, y0: 0, y1: 3, build(b) {
    b.add(G.sph, '#6b3d1f', 0, 0.3, 0, 1.8, 1.0, 4.4);
    b.add(G.box, '#3a1f0e', 0, 0.62, 0, 1.3, 0.1, 3.2);
    b.add(G.dome, '#c9a75a', 0, 1.15, 0.5, 1.7, 1.9, 2);       // thatched canopy
    for (const [x, z] of [[-0.75, -0.2], [0.75, -0.2], [-0.75, 1.2], [0.75, 1.2]]) b.rod('#8a6240', [x, 0.6, z], [x * 0.9, 1.3, z], 0.06);
    person(b, 0, 0.6, -1.1, 1);
    b.rod('#a9743d', [0.2, 2, -1.1], [0.9, 0.1, -2.6], 0.04);
  } },
  rock: { hw: 1.1, hl: 1.0, y0: 0, y1: 3, build(b) {
    b.add(G.rock, '#6f6a62', 0, 0.6, 0, 2.2, 2.6, 1.8, 0.2, 0.5);
    b.add(G.rock, '#85807a', 0.7, 0.3, 0.5, 1.1, 1.3, 1.1, 0.5, 0.2);
    b.add(G.rock, '#5b8a45', -0.1, 1.65, 0, 0.9, 0.35, 0.8);
    b.rod('#e8413c', [0, 1.7, 0], [0, 2.9, 0], 0.05);
    b.add(G.box, '#e8413c', 0.35, 2.65, 0, 0.65, 0.42, 0.05);
  } },
  racer: { hw: 0.9, hl: 3.6, y0: 0, y1: 3 },
  // spans the whole river: the only way past is to slide
  bridge: { bridge: true, hw: 20, hl: 0.9, y0: 1.85, y1: 3.4, build(b) {
    b.add(G.box, '#8a5530', 0, 2.3, 0, 22, 0.5, 1.8);
    for (let x = -10; x <= 10; x += 1.1) b.add(G.box, '#a46c3c', x, 2.6, 0, 0.95, 0.12, 2);
    for (const z of [-0.9, 0.9]) {
      b.add(G.box, '#f2bd3d', 0, 3.3, z, 22, 0.12, 0.12);
      for (let x = -10; x <= 10; x += 2.5) b.rod('#f2e6c8', [x, 2.6, z], [x, 3.3, z], 0.08);
    }
    for (let x = -4.8; x <= 4.8; x += 0.8) b.add(G.cone, pick(['#ffb01f', '#f7e04a', '#e8413c']), x, 1.98, 0.92, 0.45, 0.34, 0.08, Math.PI);
    for (const x of [-1.6, 1.6]) b.add(G.box, '#fff6df', x, 2.3, 0.93, 0.12, 0.45, 0.05);
    for (const s of [-1, 1]) b.add(G.box, '#c9b08a', s * 10.6, 1.1, 0, 1.4, 3, 2.2);
  } }
};

const pools = {};
let obstacleSerial = 0;
function getObstacle(type) {
  const pool = pools[type] || (pools[type] = []);
  let o = pool.pop();
  if (!o) {
    let mesh, boat = null;
    if (type === 'racer') {
      boat = makeSnakeBoat({ rows: 5, shirt: pick(['#e8413c', '#2a8fd6', '#ffb01f']), band: '#fff6e0', umbrellas: false });
      mesh = boat.root; mesh.scale.set(0.9, 0.9, 0.75);
    } else {
      const b = new Builder(); OBSTACLES[type].build(b); mesh = b.mesh();
    }
    o = { type, def: OBSTACLES[type], mesh, boat };
    scene.add(mesh);
  }
  o.mesh.visible = true;
  o.mesh.position.set(0, 0, 0); o.mesh.rotation.set(0, 0, 0);
  o.vel = null;
  o.done = false;
  o.id = ++obstacleSerial;
  return o;
}
function releaseObstacle(o) { o.mesh.visible = false; pools[o.type].push(o); }

/* ---------------- coins & power-ups ---------------- */
const coinGeo = (() => {
  const b = new THREE.CylinderGeometry(0.42, 0.42, 0.1, 20).rotateX(Math.PI / 2);
  return b;
})();
const coinRim = new THREE.TorusGeometry(0.3, 0.045, 6, 20);
const coinPool = [];
function getCoin() {
  let m = coinPool.pop();
  if (!m) {
    m = new THREE.Mesh(coinGeo, goldMat);
    for (const z of [-0.06, 0.06]) { const r = new THREE.Mesh(coinRim, goldMat); r.position.z = z; m.add(r); }
    scene.add(m);
  }
  m.visible = true;
  return m;
}
function releaseCoin(m) { m.visible = false; coinPool.push(m); }

const POWERS = {
  magnet: { name: 'Magnet', color: '#ff5d5d', time: 10 },
  boost: { name: 'Boost', color: '#3ee6ff', time: 5 },
  shield: { name: 'Shield', color: '#5b8cff', time: 15 },
  double: { name: 'Double', color: '#d36bff', time: 10 }
};
function makePowerMesh(type) {
  const g = new THREE.Group(), color = POWERS[type].color;
  const mat = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.45, roughness: 0.3, metalness: 0.3 });
  const part = (geo, m = mat, x = 0, y = 0, rz = 0) => { const p = new THREE.Mesh(geo, m); p.position.set(x, y, 0); p.rotation.z = rz; g.add(p); return p; };
  if (type === 'magnet') {
    part(new THREE.TorusGeometry(0.42, 0.17, 8, 18, Math.PI), mat, 0, 0.05);
    const tip = new THREE.MeshStandardMaterial({ color: 0xf1f5f8, metalness: 0.7, roughness: 0.25 });
    for (const x of [-0.42, 0.42]) { part(new THREE.BoxGeometry(0.34, 0.3, 0.34), mat, x, -0.08); part(new THREE.BoxGeometry(0.34, 0.2, 0.34), tip, x, -0.33); }
  } else if (type === 'boost') {
    const bolt = new THREE.Shape([[0.15, 0.75], [-0.4, -0.05], [-0.02, -0.05], [-0.2, -0.75], [0.42, 0.15], [0.03, 0.15]].map(p => new THREE.Vector2(...p)));
    part(new THREE.ExtrudeGeometry(bolt, { depth: 0.18, bevelEnabled: false }).translate(0, 0, -0.09));
  } else if (type === 'shield') {
    const s = new THREE.Shape();
    s.moveTo(0, 0.7); s.lineTo(0.55, 0.45); s.quadraticCurveTo(0.55, -0.35, 0, -0.7);
    s.quadraticCurveTo(-0.55, -0.35, -0.55, 0.45); s.closePath();
    part(new THREE.ExtrudeGeometry(s, { depth: 0.16, bevelEnabled: false }).translate(0, 0, -0.08));
    part(new THREE.BoxGeometry(0.12, 0.75, 0.24), goldMat); part(new THREE.BoxGeometry(0.55, 0.12, 0.24), goldMat, 0, 0.12);
  } else {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const x = c.getContext('2d');
    x.fillStyle = '#8b2fc0'; x.beginPath(); x.arc(64, 64, 60, 0, 7); x.fill();
    x.fillStyle = '#ffe39a'; x.font = 'bold 66px Georgia'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('2×', 64, 68);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    part(new THREE.OctahedronGeometry(0.55)).scale.z = 0.4;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex })); sp.scale.setScalar(0.85); sp.position.z = 0.3; g.add(sp);
  }
  const halo = part(new THREE.TorusGeometry(0.95, 0.045, 6, 32), new THREE.MeshBasicMaterial({ color }));
  g.userData.halo = halo;
  g.visible = false;
  scene.add(g);
  return g;
}
const powerMeshes = Object.fromEntries(Object.keys(POWERS).map(k => [k, makePowerMesh(k)]));

/* ---------------- Race Day: the simulation's boats on the 3D river ---------------- */
// Same pace formula as the simulation, so its sliders mean the same thing here.
const pace = c => c.baseSpeed * (0.85 + (c.spm / 60) * 0.15) * (0.78 + (c.coord / 100) * 0.24);
const RIVAL_EDGE = 1.01;                      // raise for a harder race, lower for an easier one
const fleet = {};                              // rival boats, built on first use
function addFlag(parent, color) {
  const b = new Builder().rod('#c9962e', [0, 1.6, 4.45], [0, 4, 4.45], 0.05).add(G.box, color, 0, 3.6, 4.95, 0.06, 0.75, 1);
  const m = b.mesh(true, false);
  parent.add(m);
  return m;
}
function rivalBoat(cfg) {
  if (!fleet[cfg.id]) {
    const boat = makeSnakeBoat({ rows: 6, shirt: cfg.color, band: '#fff6e0', umbrellas: false });
    addFlag(boat.root, cfg.color);
    // private materials, so this boat alone can turn see-through when it shares your water
    const copies = new Map();
    boat.root.traverse(m => {
      if (!m.isMesh) return;
      if (!copies.has(m.material)) copies.set(m.material, m.material.clone());
      m.material = copies.get(m.material);
    });
    boat.materials = [...copies.values()];
    scene.add(boat.root);
    fleet[cfg.id] = boat;
  }
  return fleet[cfg.id];
}
function setGhost(boat, on) {
  for (const m of boat.materials) {
    if (m.transparent !== on) { m.transparent = on; m.depthWrite = !on; m.needsUpdate = true; }
    m.opacity = on ? 0.3 : 1;
  }
}

/* The AI that steers one rival. It sees the same obstacles you do, at its own position on the river.
   Better coordinated crews (the simulation's slider) make fewer mistakes. */
class RivalAI {
  constructor(cfg, lane) {
    Object.assign(this, { cfg, lane, x: LANES[lane], y: 0, vy: 0, slide: 0, stumble: 0, safe: 0,
      surge: 0, nextSurge: rand(5, 10), row: null, mistake: false });
  }
  get mistakeChance() { return clamp((100 - this.cfg.coord) / 100 * 0.9, 0.02, 0.3); }
  speedFactor() { return this.stumble > 0 ? 0.5 : this.surge > 0 ? 1.2 : 1; }

  // z is where this boat is in the world; returns the obstacle it just hit, if any
  update(dt, z, speed, obstacles, others) {
    this.stumble = Math.max(0, this.stumble - dt);
    this.safe = Math.max(0, this.safe - dt);
    this.surge = Math.max(0, this.surge - dt);
    this.slide = Math.max(0, this.slide - dt);
    if ((this.nextSurge -= dt) <= 0) { this.surge = 1.4; this.nextSurge = rand(7, 12); }

    // 1. look: the nearest row of obstacles that has not gone past the bow
    const ahead = obstacles.filter(o => !o.vel && o.mesh.position.z - o.def.hl < z - 1.2);
    if (ahead.length) {
      const near = ahead.reduce((a, b) => b.mesh.position.z > a.mesh.position.z ? b : a);
      const rowZ = near.mesh.position.z, row = ahead.filter(o => Math.abs(o.mesh.position.z - rowZ) < 1);
      const gap = (z - 4.4) - (rowZ + near.def.hl);       // water between bow and obstacle
      if (gap < speed * 0.75) this.decide(near, row, gap, speed, others);
    }

    // 2. move
    if (this.y > 0 || this.vy > 0) {
      this.vy -= GRAVITY * dt;
      this.y = Math.max(0, this.y + this.vy * dt);
      if (this.y === 0) this.vy = 0;
    }
    this.x = damp(this.x, LANES[this.lane], clamp(14 * this.cfg.coord / 92, 10, 16), dt);

    // 3. collide, with the same boxes used for your boat
    if (this.safe > 0) return null;
    const top = this.y + (this.slide > 0 ? 1.25 : 2.3);
    return obstacles.find(o => {
      const d = o.def, p = o.mesh.position;
      if (o.vel || p.z + d.hl < z - 4.4 || p.z - d.hl - speed * dt > z - 1.2) return false;
      if (!d.bridge && (Math.abs(p.x - this.x) > 0.55 + d.hw || this.y > d.y1 - 0.15)) return false;
      return top >= d.y0;
    }) || null;
  }

  decide(near, row, gap, speed, others) {
    if (this.row !== near.id) {            // think once per row, including whether to fumble it
      this.row = near.id;
      this.mistake = Math.random() < this.mistakeChance;
      this.hop = Math.random() < 0.5;
    }
    if (this.mistake) return;
    if (near.def.bridge) {
      if (gap < speed * 0.3 && this.y === 0) this.slide = SLIDE_TIME;
      return;
    }
    const inLane = l => row.find(o => Math.abs(o.mesh.position.x - LANES[l]) < 1);
    const threat = inLane(this.lane);
    if (!threat) return;
    if (threat.def.jump && this.hop) {     // go over it
      if (gap < speed * 0.2 && this.y === 0) this.vy = JUMP_V;
      return;
    }
    // go around it: prefer the closest free lane that no other boat is using
    const busy = l => others.filter(o => o.lane === l).length;
    const free = [0, 1, 2].filter(l => !inLane(l));
    free.sort((a, b) => (Math.abs(a - this.lane) + busy(a) * 0.6) - (Math.abs(b - this.lane) + busy(b) * 0.6));
    if (free.length) this.lane += Math.sign(free[0] - this.lane);
  }
}

const finishGate = (() => {
  const b = new Builder();
  for (const s of [-1, 1]) b.rod('#f2bd3d', [s * 10, 0, 0], [s * 10, 7, 0], 0.25);
  for (let i = 0; i < 40; i++) for (let j = 0; j < 2; j++)
    b.add(G.box, (i + j) % 2 ? '#111111' : '#ffffff', -9.75 + i * 0.5, 5.6 + j * 0.5, 0, 0.5, 0.5, 0.15);
  const m = b.mesh();
  m.visible = false;
  scene.add(m);
  return m;
})();
let playerFlag = null;
const ordinal = n => n + (['st', 'nd', 'rd'][n - 1] || 'th');
const boatRow = (r, right) => `<li class="${r.me ? 'me' : ''}"><i style="background:${r.cfg.color}"></i><span>${r.cfg.name}</span><b>${right}</b></li>`;

/* ---------------- game state & rules ---------------- */
const game = {
  state: 'menu',            // menu | playing | paused | crashing | over | finished
  best: store.get('best', 0),
  time: 0, phase: 0,
  obstacles: [], coins: [], pickups: [],

  reset() {
    this.race = null;
    finishGate.visible = false;
    for (const id in fleet) fleet[id].root.visible = false;
    if (playerFlag) { player.root.remove(playerFlag); playerFlag.geometry.dispose(); playerFlag = null; }
    this.obstacles.splice(0).forEach(releaseObstacle);
    this.coins.splice(0).forEach(c => releaseCoin(c.mesh));
    this.pickups.splice(0).forEach(p => { p.mesh.visible = false; });
    particles.clear();
    Object.assign(this, {
      lane: 1, x: 0, y: 0, vy: 0, slide: 0, slideQueued: false, duck: 0,
      speed: START_SPEED, base: START_SPEED, distance: 0, score: 0, coinCount: 0,
      powers: {}, grace: 0, crashT: 0, shake: 0, nextRow: 45, rowsSincePower: 0, strokes: 0, level: 1, newBest: false
    });
    player.root.position.set(0, 0, 0);
    player.root.rotation.set(0, 0, 0);
    bubble.visible = false;
    // populate the river ahead so action starts quickly
    while (this.nextRow < -SPAWN_Z) { this.spawnRow(-this.nextRow); }
  },

  /* Spawns one row of hazards at z, plus the coins leading to the next row.
     Fairness rule: at least one lane in every row is completely free, and rows are
     spaced by reaction TIME, so the gap in metres grows as the boat speeds up. */
  spawnRow(z) {
    const travelled = this.distance + this.nextRow;
    const hard = clamp(travelled / 2500, 0, 1);
    let extra = 0;
    let free = [0, 1, 2];
    if (this.race && travelled > this.race.length - 25) { this.nextRow += 30; return; }
    if (travelled > 180 && Math.random() < 0.16) {
      this.addObstacle('bridge', 0, z);
      extra = 5;
    } else {
      const count = Math.random() < 0.3 + hard * 0.55 ? 2 : 1;
      for (let i = 0; i < count; i++) {
        const lane = free.splice(Math.floor(Math.random() * free.length), 1)[0];
        const type = pick(['log', 'barrels', 'platform', 'weeds', 'fishing', 'rock', 'racer']);
        this.addObstacle(type, lane, z);
        extra = Math.max(extra, OBSTACLES[type].hl * 2);
        if (OBSTACLES[type].jump && Math.random() < 0.35) this.coinArc(lane, z);
      }
    }
    const reaction = THREE.MathUtils.lerp(1.35, 0.9, hard);
    const gap = this.base * reaction + extra;

    // coins and power-ups sit between this row and the next, clear of both
    const start = z - extra / 2 - 3, len = gap - extra - 5;
    const n = Math.floor(len / 2.2);
    this.rowsSincePower++;
    if (this.rowsSincePower > 7 && Math.random() < 0.45) {
      const type = pick(Object.keys(POWERS));
      const mesh = powerMeshes[type];
      if (!this.pickups.some(p => p.type === type)) {
        mesh.visible = true;
        mesh.position.set(LANES[pick([0, 1, 2])], 1.3, start - len / 2);
        this.pickups.push({ type, mesh });
        this.rowsSincePower = 0;
      }
    } else if (n > 2 && Math.random() < 0.7) {
      const from = pick([0, 1, 2]);
      const to = Math.random() < 0.4 ? clamp(from + pick([-1, 1]), 0, 2) : from;   // curved pattern
      for (let i = 0; i < Math.min(n, 9); i++) {
        const t = i / Math.max(1, Math.min(n, 9) - 1), ease = (1 - Math.cos(t * Math.PI)) / 2;
        this.addCoin(THREE.MathUtils.lerp(LANES[from], LANES[to], ease), 0.9, start - i * 2.2);
      }
    }
    this.nextRow += gap;
  },
  addObstacle(type, lane, z) {
    const o = getObstacle(type);
    o.mesh.position.set(type === 'bridge' ? 0 : LANES[lane], 0, z);
    this.obstacles.push(o);
  },
  coinArc(lane, z) {
    for (let i = -2; i <= 2; i++) this.addCoin(LANES[lane], 3.1 - i * i * 0.4, z - i * 2);
  },
  addCoin(x, y, z) {
    const mesh = getCoin();
    mesh.position.set(x, y, z);
    this.coins.push({ mesh });
  },

  // --- player actions ---
  act(name) {
    if (this.state !== 'playing') return;
    if (name === 'left' && this.lane > 0) { this.lane--; sound.paddle(); }
    else if (name === 'right' && this.lane < 2) { this.lane++; sound.paddle(); }
    else if (name === 'jump' && this.y <= 0.01) {
      this.vy = JUMP_V; this.slide = 0; this.slideQueued = false; sound.jump();
      particles.emit(this.x, 0.1, -3, 40, '#e8fbff', { spread: 2, up: 4 });
    } else if (name === 'slide') {
      if (this.y > 0.01) { this.vy = -18; this.slideQueued = true; }   // dive back down, then duck
      else { this.slide = SLIDE_TIME; sound.duck(); }
    }
  },

  multiplier() { return this.level * (this.powers.double > 0 ? 2 : 1); },

  givePower(type) {
    this.powers[type] = POWERS[type].time;
    sound.power();
    toast({ magnet: 'Coin magnet!', boost: 'Speed boost!', shield: 'Shield up!', double: 'Double points!' }[type]);
  },

  // Returns true if the obstacle ends the run.
  hit(o) {
    if (this.powers.boost > 0 || this.powers.shield > 0 || this.grace > 0) {
      if (!(this.powers.boost > 0) && this.powers.shield > 0) {
        delete this.powers.shield; this.grace = 1.2; toast('Shield broken');
      }
      if (!o.def.bridge && !o.vel) { o.vel = new THREE.Vector3(o.mesh.position.x >= this.x ? 9 : -9, 9, -14); sound.splash(); }
      o.done = true;
      this.shake = 0.35;
      particles.emit(this.x, 0.6, -3.5, 60, '#ffffff', { spread: 4, up: 6 });
      return false;
    }
    if (this.race) {
      o.done = true;
      if (!o.def.bridge) o.vel = new THREE.Vector3(o.mesh.position.x >= this.x ? 9 : -9, 9, -14);
      this.race.stumble = 1.6; this.race.surge = 0; this.race.streak = 0;
      this.grace = 1.6; this.shake = 0.7;
      sound.crash(); toast('Crash! The others gain');
      particles.emit(this.x, 0.4, -3, 90, '#dff6ff', { spread: 4, up: 7, sz: 0.25 });
      return false;
    }
    this.state = 'crashing';
    this.crashT = 0; this.shake = 0.8;
    sound.crash(); sound.playing = false;
    particles.emit(this.x, 0.4, -3, 180, '#dff6ff', { spread: 5, up: 9, sz: 0.28, ttl: 1.2 });
    particles.emit(this.x, 0.8, -3.5, 40, '#8a5a30', { spread: 5, up: 7, sz: 0.3 });
    if (navigator.vibrate) navigator.vibrate(150);
    return true;
  },

  update(dt) {
    this.time += dt;
    const playing = this.state === 'playing';
    let flow = playing ? 0 : this.state === 'menu' ? 4 : 0;

    if (playing) {
      this.base = Math.min(MAX_SPEED, this.base + dt * 0.22);
      let target = this.base * (this.powers.boost > 0 ? 1.55 : 1);
      if (this.race) target *= this.race.stumble > 0 ? 0.5 : this.race.surge > 0 ? 1.25 : 1;
      this.speed = damp(this.speed, target, 4, dt);
      flow = this.speed;
      const step = flow * dt;
      this.distance += step;
      this.nextRow -= step;

      for (const k in this.powers) {
        this.powers[k] -= dt;
        if (this.powers[k] <= 0) { delete this.powers[k]; if (k === 'boost') this.grace = 1.2; }
      }
      this.grace = Math.max(0, this.grace - dt);

      const level = Math.min(5, 1 + Math.floor(this.distance / 500));
      if (level > this.level) { this.level = level; toast(`Level ${level} · ×${level} points`); sound.whistle(); }
      this.score += step * this.multiplier();

      // jump / slide physics
      if (this.y > 0 || this.vy > 0) {
        this.vy -= GRAVITY * dt;
        this.y += this.vy * dt;
        if (this.y <= 0) {
          this.y = 0; this.vy = 0; sound.splash();
          particles.emit(this.x, 0.1, -2, 70, '#e8fbff', { spread: 3, up: 5 });
          if (this.slideQueued) { this.slideQueued = false; this.slide = SLIDE_TIME; }
        }
      }
      this.slide = Math.max(0, this.slide - dt);
      // better coordinated crews change lane faster
      this.x = damp(this.x, LANES[this.lane], this.race ? clamp(14 * this.race.me.cfg.coord / 92, 10, 16) : 14, dt);

      while (this.nextRow < -SPAWN_Z) this.spawnRow(-this.nextRow);
    }
    if (this.state === 'finished') flow = this.speed = damp(this.speed, 4, 1.2, dt);

    // boost ducks automatically so a bridge never clips through the crew
    const bridgeNear = this.powers.boost > 0 && this.obstacles.some(o => o.def.bridge && o.mesh.position.z > -14 && o.mesh.position.z < 7);
    this.duck = damp(this.duck, this.slide > 0 || bridgeNear ? 1 : 0, 18, dt);

    this.moveWorld(dt, flow);
    if (this.state === 'playing') { this.checkObstacles(dt); }
    if (this.state === 'playing') { this.collect(dt); }
    this.animateBoat(dt, flow);
    if (this.race) this.updateRace(dt, flow);
    particles.update(dt, flow);
    this.moveCamera(dt);

    if (this.state === 'crashing' && (this.crashT += dt) > 1.3) this.finish();
  },

  moveWorld(dt, flow) {
    const step = flow * dt;
    water.material.uniforms.uDist.value += step;
    water.material.uniforms.uTime.value = this.time;
    for (const s of segments) {
      s.position.z += step;
      if (s.position.z > 20 + SEG) s.position.z -= SEG * segments.length;
      s.userData.crowds.forEach((c, i) => { c.position.y = Math.abs(Math.sin(this.time * 5 + i * 1.6 + s.position.x)) * 0.22; });
    }
    arch.position.z += step;
    if (arch.position.z > 60) arch.position.z = -430;

    for (let i = this.obstacles.length - 1; i >= 0; i--) {
      const o = this.obstacles[i], m = o.mesh;
      m.position.z += step;
      if (o.vel) {                     // knocked aside by shield or boost
        o.vel.y -= 25 * dt;
        m.position.addScaledVector(o.vel, dt);
        m.rotation.x += dt * 5; m.rotation.z += dt * 4;
      } else if (!o.def.bridge) {
        m.position.y = Math.sin(this.time * 2.2 + m.position.x * 3) * 0.05;
      }
      if (o.boat && m.position.z > -90) o.boat.animate(this.time * 7);
      if (m.position.z > 24 || m.position.y < -6) { releaseObstacle(o); this.obstacles.splice(i, 1); }
    }
    for (let i = this.coins.length - 1; i >= 0; i--) {
      const m = this.coins[i].mesh;
      m.position.z += step;
      m.rotation.y += dt * 4;
      if (m.position.z > 14) { releaseCoin(m); this.coins.splice(i, 1); }
    }
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const m = this.pickups[i].mesh;
      m.position.z += step;
      m.position.y = 1.35 + Math.sin(this.time * 3) * 0.2;
      m.rotation.y += dt * 1.8;
      m.userData.halo.rotation.x += dt * 2.5;
      if (m.position.z > 14) { m.visible = false; this.pickups.splice(i, 1); }
    }
  },

  /* Only the front half of the long hull is tested: it keeps jumps and lane changes fair. */
  checkObstacles(dt) {
    const bottom = this.y, top = this.y + (this.duck > 0.55 || this.slide > 0 ? 1.25 : 2.3);
    const sweep = this.speed * dt;               // catches fast obstacles between frames
    for (const o of this.obstacles) {
      if (o.done) continue;
      const d = o.def, p = o.mesh.position;
      if (p.z + d.hl < -4.4 || p.z - d.hl - sweep > -1.2) continue;
      if (!d.bridge && Math.abs(p.x - this.x) > 0.55 + d.hw) continue;
      if (bottom > d.y1 - 0.15 && !d.bridge) continue;
      if (top < d.y0) continue;
      if (this.hit(o)) break;
    }
  },

  collect(dt) {
    const magnet = this.powers.magnet > 0;
    for (let i = this.coins.length - 1; i >= 0; i--) {
      const m = this.coins[i].mesh, p = m.position;
      if (magnet && p.z > -22 && p.z < 4) this.coins[i].pulled = true;
      if (this.coins[i].pulled) {
        p.x = damp(p.x, this.x, 10, dt); p.y = damp(p.y, this.y + 1, 10, dt); p.z = damp(p.z, -2.5, 5, dt);
      }
      if (Math.abs(p.x - this.x) < 1.2 && p.z > -5 && p.z < 1 && Math.abs(p.y - (this.y + 0.9)) < 1.4) {
        this.coinCount++;
        if (this.race && ++this.race.streak >= 15) { this.race.streak = 0; this.race.surge = 1.5; toast('Vanchipattu surge!'); sound.power(); }
        this.score += 10 * this.multiplier();
        sound.coin();
        particles.emit(p.x, p.y, p.z, 8, '#ffd34d', { spread: 2, up: 3, sz: 0.14, ttl: 0.4, g: 6 });
        releaseCoin(m); this.coins.splice(i, 1);
      }
    }
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const { type, mesh } = this.pickups[i], p = mesh.position;
      if (Math.abs(p.x - this.x) < 1.4 && p.z > -5 && p.z < 1) {   // large enough to grab while jumping
        mesh.visible = false;
        this.pickups.splice(i, 1);
        this.givePower(type);
      }
    }
  },

  animateBoat(dt, flow) {
    const r = player.root, moving = ['playing', 'menu', 'finished'].includes(this.state);
    const stroke_ = this.race ? this.race.me.cfg.spm / 60 : 1;
    if (moving) this.phase += dt * (this.state === 'menu' ? 4 : (5 + this.speed * 0.16) * stroke_);
    player.animate(this.phase, this.duck);
    bubble.visible = this.powers.shield > 0;

    if (this.state === 'crashing' || this.state === 'over') {   // capsize
      r.rotation.z = damp(r.rotation.z, 1.25, 2.5, dt);
      r.rotation.x = damp(r.rotation.x, -0.12, 2, dt);
      r.position.y = damp(r.position.y, -0.7, 1.8, dt);
      return;
    }
    const bob = Math.sin(this.time * 2.6) * 0.05;
    r.position.set(this.x || 0, (this.y || 0) + bob - this.duck * 0.3, 0);
    r.rotation.z = ((this.x || 0) - LANES[this.lane ?? 1]) * 0.06;                      // bank into turns
    r.rotation.x = clamp((this.vy || 0) * 0.014, -0.16, 0.16) + Math.sin(this.time * 2.1) * 0.008;

    // paddle splashes, once per stroke
    const stroke = Math.floor(this.phase / (Math.PI * 2));
    if (moving && stroke !== this.strokes && !(this.y > 0.2)) {
      this.strokes = stroke;
      if (this.state === 'playing') sound.paddle();
      for (const rw of player.rowers) particles.emit(r.position.x + rw.side * 1.45, 0.1, rw.z - 0.4, 3, '#e8fbff', { spread: 0.7, up: 2.4, sz: 0.12, ttl: 0.45 });
    }
    if (moving && !(this.y > 0.2)) {   // bow spray and wake
      for (const s of [-1, 1]) {
        particles.emit(r.position.x + s * 0.25, 0.12, -3.6, 1, '#ffffff', { spread: 0.3, up: 1.6, sz: 0.14, ttl: 0.35 });
        particles.emit(r.position.x + s * rand(0.2, 1), 0.09, 3.9, 1, '#cfeee8', { spread: 0.6, up: 0.2, sz: 0.17, ttl: flow > 10 ? 0.45 : 0.9, g: 1 });
      }
    }
    if (this.powers.boost > 0) particles.emit(r.position.x, 0.6, 4.2, 4, '#3ee6ff', { spread: 1, up: 2, sz: 0.28, ttl: 0.4, g: 2 });
    if (this.powers.magnet > 0 && Math.random() < 0.5) particles.emit(r.position.x + rand(-1.5, 1.5), 1.4, rand(-4, 0), 1, '#ff8585', { spread: 0.3, up: 1, g: -1 });
  },

  moveCamera(dt) {
    let tx, ty, tz, lx, ly, lz;
    if (this.state === 'menu') {
      tx = 5.5 + Math.sin(this.time * 0.18) * 2; ty = 4.6; tz = 9.5; lx = camera.aspect > 1.25 ? 3.2 : 0; ly = 1; lz = -3;
    } else {
      tx = this.x * 0.65; ty = 6.6 + this.y * 0.35; tz = 11.8; lx = this.x * 0.45; ly = 1.2 + this.y * 0.2; lz = -9;
    }
    const k = this.state === 'menu' ? 2 : 6;
    camera.position.set(damp(camera.position.x, tx, k, dt), damp(camera.position.y, ty, k, dt), damp(camera.position.z, tz, k, dt));
    this.look = this.look || new THREE.Vector3(lx, ly, lz);
    this.look.set(damp(this.look.x, lx, k, dt), damp(this.look.y, ly, k, dt), damp(this.look.z, lz, k, dt));
    camera.lookAt(this.look);
    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - dt * 1.6);
      camera.position.x += rand(-1, 1) * this.shake * 0.12;
      camera.position.y += rand(-1, 1) * this.shake * 0.12;
    }
    const fov = this.baseFov + (this.powers && this.powers.boost > 0 ? 9 : 0);
    if (Math.abs(camera.fov - fov) > 0.05) { camera.fov = damp(camera.fov, fov, 5, dt); camera.updateProjectionMatrix(); }
    sky.position.copy(camera.position);
  },

  /* The player is boat `id`; the other three follow the simulation's physics. */
  startRace(id = VK.choice()) {
    VK.stop();
    this.start();
    const boats = VK.boats.map((cfg, idx) => ({ cfg, idx, me: cfg.id === id, dist: 0, time: null }));
    boats.filter(b => !b.me).forEach((b, i) => { b.ai = new RivalAI(b.cfg, [0, 2, 1][i]); });
    this.race = { id, length: VK.distance(), boats, me: boats.find(b => b.me), t: 0, stumble: 0, surge: 0, streak: 0 };
    playerFlag = addFlag(player.root, this.race.me.cfg.color);
    finishGate.visible = true;
    toast(`${this.race.me.cfg.name} · ${this.race.length} m`);
  },
  updateRace(dt, flow) {
    const race = this.race, racing = this.state === 'playing';
    if (this.state === 'paused') return;
    race.t += dt;
    race.stumble = Math.max(0, race.stumble - dt);
    race.surge = Math.max(0, race.surge - dt);
    for (const b of race.boats) {
      if (b.me) { if (racing) b.dist = this.distance; continue; }
      const ai = b.ai;
      const wave = Math.sin(race.t * (1.2 + b.idx * 0.37) + b.idx * 2.1) + Math.cos(race.t * (2.6 + b.idx * 0.23)) * 0.5;
      // rivals are a touch quicker than you on open water, because they also lose time to mistakes
      const speed = this.base * RIVAL_EDGE * pace(b.cfg) / pace(race.me.cfg) * (1 + wave * b.cfg.variation / 100 * 0.6) * ai.speedFactor();
      b.dist += speed * dt;
      if (b.time === null && b.dist >= race.length) b.time = race.t - (b.dist - race.length) / speed;

      const z = this.distance - b.dist;
      const others = race.boats.filter(o => o !== b && Math.abs(o.dist - b.dist) < 11).map(o => o.me ? this : o.ai);
      const struck = ai.update(dt, z, speed, this.obstacles, others);
      if (struck) {
        ai.stumble = 1.6; ai.safe = 1.8;
        particles.emit(ai.x, 0.4, z - 3, 60, '#dff6ff', { spread: 3, up: 6, sz: 0.22 });
        if (z > -70 && z < 8) { toast(`${b.cfg.name.split(' ')[0]} crashed!`); sound.splash(); }
      }

      const boat = rivalBoat(b.cfg);
      boat.root.visible = z < 14 && z > -160;
      boat.root.position.set(ai.x, ai.y + Math.sin(this.time * 2.4 + b.idx) * 0.05 - (ai.slide > 0 ? 0.3 : 0), z);
      boat.root.rotation.set(clamp(ai.vy * 0.014, -0.16, 0.16), 0, (ai.x - LANES[ai.lane]) * 0.06);
      boat.animate(this.phase + b.idx * 1.7, ai.slide > 0 ? 1 : 0);
      // see-through whenever it overlaps you, so your boat and the river stay readable
      setGhost(boat, z > -10 && Math.abs(ai.x - this.x) < 2.4);
    }
    finishGate.position.z = -(race.length - this.distance) - 4;
    if (racing && this.distance >= race.length) this.finishRace();
  },
  standings() {
    return this.race.boats.slice().sort((a, b) =>
      (a.time ?? Infinity) - (b.time ?? Infinity) || b.dist - a.dist);
  },
  finishRace() {
    const race = this.race;
    race.me.time = race.t;
    race.me.dist = race.length;
    this.state = 'finished';
    sound.playing = false; sound.whistle(); sound.power();
    // boats still rowing get a projected finishing time
    const rows = race.boats.map(b => ({ ...b, final: b.time ?? race.t + (race.length - b.dist) / (this.base * RIVAL_EDGE * pace(b.cfg) / pace(race.me.cfg)) }))
      .sort((a, b) => a.final - b.final);
    const place = rows.findIndex(r => r.me) + 1;
    race.place = place;
    $('rTitle').textContent = place === 1 ? 'You won the trophy!' : `You finished ${ordinal(place)}`;
    $('rList').innerHTML = rows.map(r => boatRow(r, r.final.toFixed(2) + ' s')).join('');
    show('result');
  },

  start() {
    sound.unlock();
    this.reset();
    this.state = 'playing';
    sound.playing = true;
    sound.whistle();
    show(null);
    toast('Vallam Kali!');
  },
  pause(on) {
    if (on && this.state === 'playing') { this.state = 'paused'; show('pause'); }
    else if (!on && this.state === 'paused') { this.state = 'playing'; show(null); }
  },
  menu() {
    this.reset();
    this.state = 'menu';
    sound.playing = false;
    $('menuBest').textContent = this.best;
    show('menu');
  },
  finish() {
    this.state = 'over';
    const score = Math.floor(this.score);
    this.newBest = score > this.best;
    if (this.newBest) { this.best = score; store.set('best', score); }
    $('overTitle').textContent = this.newBest ? 'New best score!' : 'Capsized!';
    $('oScore').textContent = score;
    $('oDist').textContent = `${Math.floor(this.distance)} m`;
    $('oCoins').textContent = this.coinCount;
    $('oBest').textContent = this.best;
    show('over');
  }
};

/* ---------------- UI ---------------- */
const screens = ['menu', 'help', 'settings', 'pause', 'over', 'race', 'result'];
function show(name) {
  screens.forEach(s => $(s).classList.toggle('hidden', s !== name));
  $('hud').classList.toggle('hidden', !['playing', 'paused', 'crashing'].includes(game.state));
  if (name) $(name).querySelector('button.primary')?.focus({ preventScroll: true });
  else document.activeElement?.blur();
}
let toastTimer = 0;
function toast(text) {
  const t = $('toast');
  t.textContent = text;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 1400);
}
const chips = {};
for (const [k, p] of Object.entries(POWERS)) {
  const el = document.createElement('div');
  el.className = 'power hidden';
  el.style.setProperty('--c', p.color);
  el.innerHTML = `${p.name}<div></div>`;
  $('powers').appendChild(el);
  chips[k] = el;
}
function updateHud() {
  $('hScore').textContent = Math.floor(game.score);
  $('hMult').textContent = '×' + game.multiplier();
  const race = game.race;
  $('hDist').textContent = Math.floor(game.distance) + (race ? ` / ${race.length} m` : ' m');
  $('standings').classList.toggle('hidden', !race);
  if (race) $('standings').innerHTML = game.standings().map((r, i) =>
    boatRow(r, r.time !== null ? '🏁' : r.ai?.stumble > 0 ? '💥' : r.me ? ordinal(i + 1) : `${r.dist >= game.distance ? '+' : '−'}${Math.abs(Math.round(r.dist - game.distance))} m`)).join('');
  $('hCoins').textContent = game.coinCount;
  $('hSpeed').textContent = Math.round(game.speed * 1.8) + ' km/h';
  for (const k in chips) {
    const left = game.powers[k];
    chips[k].classList.toggle('hidden', !left);
    if (left) chips[k].lastElementChild.style.transform = `scaleX(${left / POWERS[k].time})`;
  }
}

const click = (id, fn) => $(id).addEventListener('click', () => { sound.unlock(); fn(); });
click('playBtn', () => game.start());
click('restartBtn', () => game.start());
click('homeBtn', () => game.menu());
click('quitBtn', () => game.menu());
click('resumeBtn', () => game.pause(false));
click('pauseBtn', () => game.pause(true));
click('helpBtn', () => show('help'));
click('settingsBtn', () => show('settings'));
document.querySelectorAll('.back').forEach(b => b.addEventListener('click', () => show('menu')));

function applySettings() {
  store.set('sound', settings.sound); store.set('music', settings.music); store.set('quality', settings.quality);
  $('sSound').checked = settings.sound; $('sMusic').checked = settings.music; $('sQuality').value = settings.quality;
  $('pauseSound').textContent = 'Sound: ' + (settings.sound ? 'on' : 'off');
  sound.apply();
}
$('sSound').addEventListener('change', e => { settings.sound = e.target.checked; applySettings(); });
$('sMusic').addEventListener('change', e => { settings.music = e.target.checked; applySettings(); });
$('sQuality').addEventListener('change', e => { settings.quality = e.target.value; applySettings(); applyQuality(); });
click('raceBtn', () => show('race'));
click('vk-btn-back', () => { VK.stop(); show('menu'); });
click('vk-btn-3d', () => game.startRace());
click('rAgain', () => game.startRace(game.race.id));
click('rSim', () => { game.menu(); show('race'); });
click('rHome', () => game.menu());
click('pauseSound', () => { settings.sound = !settings.sound; applySettings(); });

/* ---------------- input ---------------- */
const KEYS = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'jump', KeyW: 'jump', Space: 'jump', ArrowDown: 'slide', KeyS: 'slide' };
addEventListener('keydown', e => {
  if (e.code === 'KeyP' || e.code === 'Escape') { game.pause(game.state === 'playing'); return; }
  if (game.state === 'playing' && KEYS[e.code]) {
    e.preventDefault();
    if (!e.repeat) game.act(KEYS[e.code]);
  }
});
let swipe = null;
canvas.addEventListener('pointerdown', e => { swipe = { x: e.clientX, y: e.clientY }; });
addEventListener('pointermove', e => {
  if (!swipe) return;
  const dx = e.clientX - swipe.x, dy = e.clientY - swipe.y;
  if (Math.max(Math.abs(dx), Math.abs(dy)) < 30) return;
  game.act(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'slide' : 'jump'));
  swipe = null;                              // one action per swipe
});
addEventListener('pointerup', () => { swipe = null; });
addEventListener('pointercancel', () => { swipe = null; });
document.querySelectorAll('#touch button').forEach(b => b.addEventListener('pointerdown', e => {
  e.preventDefault(); sound.unlock(); game.act(b.dataset.act);
}));
document.addEventListener('visibilitychange', () => { if (document.hidden) game.pause(true); });

/* ---------------- quality, resize, main loop ---------------- */
function applyQuality() {
  const q = settings.quality;
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, q === 'high' ? 2 : q === 'medium' ? 1.5 : 1));
  renderer.shadowMap.enabled = sun.castShadow = q !== 'low';
  shadowPlane.visible = q !== 'low';
  water.material.uniforms.uUseRefl.value = q === 'high' ? 1 : 0;
  vMat.needsUpdate = woodMat.needsUpdate = true;
  resize();
}
function resize() {
  const w = innerWidth || 1, h = innerHeight || 1;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  // widen the vertical field of view on portrait screens so all three lanes stay visible
  game.baseFov = clamp(2 * THREE.MathUtils.radToDeg(Math.atan(Math.tan(THREE.MathUtils.degToRad(25)) / camera.aspect)), 55, 88);
  camera.fov = game.baseFov;
  camera.updateProjectionMatrix();
  particles.points.material.uniforms.uScale.value = Math.min(w, h) * renderer.getPixelRatio() * 0.8;
}
addEventListener('resize', resize);

game.reset();
applySettings();
applyQuality();
camera.position.set(5.5, 4.6, 9.5);
game.menu();

let last = performance.now();
renderer.setAnimationLoop(now => {
  const dt = Math.min(0.05, (now - last) / 1000);   // clamp so a stalled tab cannot teleport the boat
  last = now;
  if (game.state !== 'paused') game.update(Math.max(0, dt));
  if (game.state === 'playing') updateHud();
  if (!$('race').classList.contains('hidden')) return;   // the simulation covers the river: skip 3D drawing
  if (settings.quality === 'high') renderReflection();
  renderer.render(scene, camera);
});

window.SBS = { game, renderer };   // handy for debugging in the console
