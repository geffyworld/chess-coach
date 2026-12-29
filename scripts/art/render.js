/* Renders every piece of every set to a small picture. See README.md in this folder. */
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const OUT = 224;
const BIG = OUT * 3;
const gl = new T.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
gl.setPixelRatio(1);
gl.setSize(BIG, BIG);
gl.toneMapping = T.ACESFilmicToneMapping;
const env = new T.PMREMGenerator(gl).fromScene(new RoomEnvironment(), 0.03).texture;
const { scene: model } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync('staunton.glb');

/** How much of the square each piece fills: height, and how much wider than the real, very slim one. */
const SIZE = { K: [0.865, 1.42], Q: [0.85, 1.4], B: [0.82, 1.42], N: [0.79, 1.1], R: [0.71, 1.1], P: [0.66, 1.16] };

const wood = (name, tint, more) => {
  const m = model.getObjectByName(name).material.clone();
  m.color.set(tint);
  Object.assign(m, more);
  return m;
};
const real = (color, more = {}) => new T.MeshPhysicalMaterial({ color, roughness: 0.35, metalness: 0, ...more });
const flat = color => new T.MeshBasicMaterial({ color, toneMapped: false });
/** Bands of light instead of smooth shading. */
const steps = new T.DataTexture(new Uint8Array([70, 70, 150, 150, 255, 255]), 6, 1, T.RedFormat);
steps.needsUpdate = true;
const toon = color => new T.MeshToonMaterial({ color, gradientMap: steps, toneMapped: false });

/** Veins for marble, painted over the piece by its position. */
function marble(base, vein, more) {
  const m = real(base, { roughness: 0.16, clearcoat: 0.6, clearcoatRoughness: 0.1, ...more });
  m.onBeforeCompile = s => {
    s.uniforms.vein = { value: new T.Color(vein) };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSpot;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSpot = (modelMatrix * vec4(position, 1.)).xyz;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vSpot; uniform vec3 vein;
        float h(vec3 p){return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453);}
        float n(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z);}
        float fb(vec3 p){return n(p)*.5+n(p*2.1)*.25+n(p*4.3)*.125+n(p*8.7)*.0625;}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float w = abs(fb(vSpot*2.6+4.*fb(vSpot*1.4)) - .47);
        diffuseColor.rgb = mix(diffuseColor.rgb, vein, .75*smoothstep(.05,.0,w) + .22*fb(vSpot*3.));`);
  };
  return m;
}

/* tilt: how far the camera looks down, in degrees. line: [colour, width] of an outline. inner: colour of the lines inside. */
const SETS = {
  wood: { tilt: 17, w: () => wood('wK', '#f7c987', { roughness: 0.55 }), b: () => wood('bK', '#c08a6c', { roughness: 0.5 }), line: ['#2a160add', 2.2], blackLine: ['#120804', 2.2], light: 1.25, lift: 1.9 },
  marble: { tilt: 17, w: () => marble('#efece6', '#8a94a1'), b: () => marble('#0a1512', '#5c8a78'), line: ['#26313f', 2.4], blackLine: ['#0a0f16', 2.4], light: 1.0 },
  ivory: { tilt: 17, w: () => real('#f3d9a4', { roughness: 0.38 }), b: () => real('#5a0208', { roughness: 0.34, clearcoat: 0.4 }), line: ['#4a3413', 2.4], blackLine: ['#30050a', 2.4], light: 1.0 },
  metal: { tilt: 17, w: () => real('#ffcf66', { metalness: 1, roughness: 0.2 }), b: () => real('#454c5a', { metalness: 1, roughness: 0.26 }), line: ['#4d3200', 2.4], blackLine: ['#0c0f15', 2.4], light: 1.5 },
  porcelain: { tilt: 17, w: () => real('#fbfcff', { roughness: 0.06, clearcoat: 1 }), b: () => real('#04135c', { roughness: 0.12, clearcoat: 0.7 }), line: ['#1d3266', 2.4], blackLine: ['#0a1637', 2.4], light: 0.95 },
  candy: { tilt: 14, w: () => toon('#ffd766'), b: () => toon('#6a3fa0'), line: ['#5a3200', 5], blackLine: ['#1f0b3a', 5], inner: '#5a3200', blackInner: '#1f0b3a', toon: true },
  bold: { tilt: 4, w: () => flat('#ffffff'), b: () => flat('#22344f'), line: ['#22344f', 4.6], blackLine: ['#22344f', 4.6], inner: '#22344f', blackInner: '#ffffff', shade: ['#dbe4ef', '#14233b'] },
  neon: { tilt: 4, w: () => flat('#eafcff'), b: () => flat('#2a0f3f'), line: ['#00b7d8', 4.6], blackLine: ['#ff4fc3', 4.6], inner: '#00a3c4', blackInner: '#ff7ad3', glow: ['#00d5ff', '#ff3dbb'] }
};
window.sets = Object.keys(SETS);

const canvas = (w = BIG) => Object.assign(document.createElement('canvas'), { width: w, height: w });
const pixels = c => c.getContext('2d').getImageData(0, 0, BIG, BIG);

function shoot(scene, camera, clear = 0) {
  gl.setClearColor(0, clear);
  gl.render(scene, camera);
  const c = canvas();
  c.getContext('2d').drawImage(gl.domElement, 0, 0);
  return c;
}
function tinted(shape, color) {
  const c = canvas();
  const x = c.getContext('2d');
  x.drawImage(shape, 0, 0);
  x.globalCompositeOperation = 'source-in';
  x.fillStyle = color;
  x.fillRect(0, 0, BIG, BIG);
  return c;
}
/** Where the surface turns sharply. */
function creases(scene, camera, group, s) {
  const old = new Map();
  group.traverse(o => o.isMesh && (old.set(o, o.material), (o.material = new T.MeshNormalMaterial({ toneMapped: false }))));
  const p = pixels(shoot(scene, camera));
  for (const [o, m] of old) o.material = m;
  const c = canvas();
  const out = c.getContext('2d').createImageData(BIG, BIG);
  const r = 3;
  for (let y = r; y < BIG - r; y++)
    for (let x = r; x < BIG - r; x++) {
      const i = (y * BIG + x) * 4;
      if (p.data[i + 3] < 250) continue;
      let d = 0;
      let inside = true;
      for (const [dx, dy] of [[r, 0], [0, r]]) {
        const a = i + (dy * BIG + dx) * 4;
        const b = i - (dy * BIG + dx) * 4;
        if (p.data[a + 3] < 250 || p.data[b + 3] < 250) inside = false;
        d = Math.max(d, Math.hypot(p.data[a] - p.data[b], p.data[a + 1] - p.data[b + 1], p.data[a + 2] - p.data[b + 2]));
      }
      if (inside) out.data[i + 3] = Math.max(0, Math.min(255, (d - (s.tilt < 9 ? 46 : 74)) * 4));
    }
  c.getContext('2d').putImageData(out, 0, 0);
  return c;
}

window.draw = (set, side, type) => {
  const s = SETS[set];
  const black = side === 'b';
  const scene = new T.Scene();
  scene.environment = env;
  scene.environmentIntensity = (s.light ?? 1) * (black ? (s.lift ?? 1) : 0.5);
  const key = new T.DirectionalLight('#fff', s.toon ? 2.4 : black ? 2.4 : 2.1);
  key.position.set(-2.4, 3.2, 3);
  scene.add(key);
  if (s.toon) scene.add(new T.AmbientLight('#fff', 1.3));
  const group = model.getObjectByName(side + type).clone(true);
  const material = s[side]();
  group.traverse(o => o.isMesh && (o.material = material));
  const holder = new T.Group();
  holder.add(group);
  scene.add(holder);
  if (type === 'N') group.rotation.y = -Math.PI / 2 + 0.32;
  if (type === 'B') group.rotation.y = 0.5;
  if (type === 'R') group.rotation.y = 0.3;
  holder.updateMatrixWorld(true);
  const box = new T.Box3().setFromObject(holder, true);
  const [tall, wide] = SIZE[type];
  const scale = tall / (box.max.y - box.min.y);
  holder.scale.set(scale * wide, scale, scale * wide);
  holder.position.set((-(box.max.x + box.min.x) / 2) * scale * wide * (type === 'N' ? 1 : 0), 0, 0);
  const camera = new T.OrthographicCamera(-0.5, 0.5, 0.5, -0.5, -5, 5);
  const tilt = (s.tilt * Math.PI) / 180;
  camera.position.set(0, Math.sin(tilt), Math.cos(tilt));
  camera.lookAt(0, 0, 0);
  // The foot of every piece stands on the same line.
  camera.updateMatrixWorld(true);
  const drop = new T.Box3().setFromObject(holder, true).max.z * Math.sin(tilt);
  camera.top = 0.95 - drop;
  camera.bottom = -0.05 - drop;
  camera.updateProjectionMatrix();

  const body = shoot(scene, camera);
  const [line, width] = black ? s.blackLine : s.line;
  const edge = tinted(body, line);
  const all = canvas();
  const x = all.getContext('2d');
  // The outline is the shape again, pushed out all round.
  const w = (width * BIG) / 288;
  for (let a = 0; a < 48; a++) x.drawImage(edge, Math.cos((a * Math.PI) / 24) * w, Math.sin((a * Math.PI) / 24) * w);
  x.drawImage(body, 0, 0);
  if (s.shade) {
    // One flat band of shade down the right side.
    const c = tinted(body, s.shade[black ? 1 : 0]);
    const y = c.getContext('2d');
    y.globalCompositeOperation = 'destination-out';
    y.drawImage(body, -BIG * 0.05, 0);
    x.drawImage(c, 0, 0);
  }
  if (s.inner) x.drawImage(tinted(creases(scene, camera, holder, s), black ? s.blackInner : s.inner), 0, 0);
  const out = canvas(OUT);
  const o = out.getContext('2d');
  o.imageSmoothingQuality = 'high';
  if (s.glow) {
    o.shadowColor = s.glow[black ? 1 : 0];
    o.shadowBlur = 9;
  } else if (!s.inner) {
    o.shadowColor = '#0007';
    o.shadowBlur = 5;
    o.shadowOffsetY = 2;
  }
  o.drawImage(all, 0, 0, OUT, OUT);
  return out.toDataURL('image/webp', 0.9);
};
window.ready = 1;
