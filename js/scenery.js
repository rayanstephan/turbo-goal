// Builds the 3D look of stadiums and race tracks from a world definition.
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { rng } from './worlddef.js';
import { TEAM_COLORS } from './vstats.js';

const V = THREE.Vector3;
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

function canvasTex(w, h, draw, repeat) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  return t;
}

function noise(g, w, h, amount, alpha = 0.08) {
  const img = g.getImageData(0, 0, w, h); const d = img.data;
  for (let i = 0; i < d.length; i += 4) { const n = (Math.random() - 0.5) * amount; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
  g.putImageData(img, 0, 0);
}

// Procedural normal map from a tiling value-noise height field.
const _texCache = {};
export function noiseNormal(size = 256, scale = 8, strength = 2.5, seed = 1) {
  const key = [size, scale, strength, seed].join(',');
  if (_texCache[key]) return _texCache[key];
  const nz = makeNoise(seed);
  const H = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    // tileable by blending 4 samples
    const u = x / size, v = y / size;
    const a = nz(u * scale, v * scale, 4), b = nz((u - 1) * scale, v * scale, 4), c = nz(u * scale, (v - 1) * scale, 4), d = nz((u - 1) * scale, (v - 1) * scale, 4);
    H[y * size + x] = (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
  }
  const cv = document.createElement('canvas'); cv.width = cv.height = size;
  const g = cv.getContext('2d'); const img = g.createImageData(size, size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const h = (i, j) => H[((j + size) % size) * size + ((i + size) % size)];
    const dx = (h(x + 1, y) - h(x - 1, y)) * strength * size / 64, dy = (h(x, y + 1) - h(x, y - 1)) * strength * size / 64;
    const l = Math.hypot(dx, dy, 1);
    const k = (y * size + x) * 4;
    img.data[k] = (-dx / l * 0.5 + 0.5) * 255; img.data[k + 1] = (-dy / l * 0.5 + 0.5) * 255; img.data[k + 2] = (1 / l * 0.5 + 0.5) * 255; img.data[k + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  return (_texCache[key] = t);
}
export function detailTex(seed = 3, contrast = 0.25) {
  const key = 'd' + seed + contrast; if (_texCache[key]) return _texCache[key];
  const nz = makeNoise(seed); const size = 256;
  const cv = document.createElement('canvas'); cv.width = cv.height = size;
  const g = cv.getContext('2d'); const img = g.createImageData(size, size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size, sc = 16;
    const a = nz(u * sc, v * sc, 5), b = nz((u - 1) * sc, v * sc, 5), c = nz(u * sc, (v - 1) * sc, 5), d = nz((u - 1) * sc, (v - 1) * sc, 5);
    const n = (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
    const val = 255 * (1 - contrast + contrast * 2 * n) * (0.94 + Math.random() * 0.06);
    const k = (y * size + x) * 4; img.data[k] = img.data[k + 1] = img.data[k + 2] = Math.min(255, val); img.data[k + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return (_texCache[key] = t);
}
function addClouds(scene, r, tint = 0xffffff, count = 34) {
  const tex = canvasTex(256, 128, (g, w, h) => {
    for (let i = 0; i < 26; i++) {
      const x = 40 + Math.random() * (w - 80), y = 50 + Math.random() * 40 - (Math.abs(x - w / 2) / w) * 30, rr = 18 + Math.random() * 30;
      const gr = g.createRadialGradient(x, y, 0, x, y, rr); gr.addColorStop(0, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, rr, 0, Math.PI * 2); g.fill();
    }
  });
  const grp = new THREE.Group();
  for (let i = 0; i < count; i++) {
    const m = new THREE.SpriteMaterial({ map: tex, color: tint, transparent: true, opacity: 0.75 + r() * 0.25, fog: false, depthWrite: false });
    const sp = new THREE.Sprite(m);
    const a = r() * Math.PI * 2, d = 900 + r() * 1600;
    sp.position.set(Math.cos(a) * d, 260 + r() * 380, Math.sin(a) * d);
    const sc = 500 + r() * 700; sp.scale.set(sc, sc * 0.45, 1);
    grp.add(sp);
  }
  scene.add(grp);
  return grp;
}
// Crowd material that bobs and jumps (gl_InstanceID gives each person their own rhythm).
export function crowdMaterial() {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.85 });
  m.userData.uni = { uTime: { value: 0 }, uJump: { value: 0 } };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, m.userData.uni);
    sh.vertexShader = 'uniform float uTime; uniform float uJump;\n' + sh.vertexShader.replace('#include <begin_vertex>',
      `#include <begin_vertex>
       float fid = float(gl_InstanceID);
       transformed.y += sin(uTime * 2.3 + fid * 1.7) * 0.06 + max(0.0, sin(uTime * 9.0 + fid * 2.3)) * uJump * 0.7;`);
  };
  return m;
}

// Cheap value noise for terrain
function makeNoise(seed) {
  const r = rng(seed); const P = new Float32Array(512); for (let i = 0; i < 512; i++) P[i] = r();
  const h = (x, z) => P[((x * 73856093) ^ (z * 19349663)) & 511];
  const n2 = (x, z) => {
    const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi;
    const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
    const a = h(xi, zi), b = h(xi + 1, zi), c = h(xi, zi + 1), d = h(xi + 1, zi + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
  return (x, z, oct = 4) => { let s = 0, a = 1, f = 1, t = 0; for (let i = 0; i < oct; i++) { s += n2(x * f, z * f) * a; t += a; a *= 0.5; f *= 2.03; } return s / t; };
}

function addSky(scene, renderer, opt) {
  if (opt.night) {
    scene.background = new THREE.Color(opt.nightColor || 0x060b1e);
    const n = 1500, pos = new Float32Array(n * 3), r = rng(7);
    for (let i = 0; i < n; i++) {
      const th = r() * Math.PI * 2, ph = Math.acos(r() * 0.9 + 0.1);
      pos.set([Math.sin(ph) * Math.cos(th) * 1800, Math.cos(ph) * 1800, Math.sin(ph) * Math.sin(th) * 1800], i * 3);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    scene.add(new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffffff, size: 2.2, sizeAttenuation: false, fog: false })));
    const moon = new THREE.Mesh(new THREE.SphereGeometry(40, 24, 16), new THREE.MeshBasicMaterial({ color: 0xf4f1e0, fog: false }));
    moon.position.set(-600, 700, -1200); scene.add(moon);
    return;
  }
  const sky = new Sky(); sky.scale.setScalar(5000);
  const u = sky.material.uniforms;
  u.turbidity.value = opt.turbidity ?? 6; u.rayleigh.value = opt.rayleigh ?? 1.6; u.mieCoefficient.value = 0.004; u.mieDirectionalG.value = 0.82;
  const sun = new V().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - opt.elev), THREE.MathUtils.degToRad(opt.azim));
  u.sunPosition.value.copy(sun);
  scene.add(sky);
  // environment for reflections
  const pm = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene(); const sky2 = new Sky(); sky2.scale.setScalar(1000);
  Object.assign(sky2.material.uniforms.sunPosition.value, sun);
  for (const k of ['turbidity', 'rayleigh', 'mieCoefficient', 'mieDirectionalG']) sky2.material.uniforms[k].value = u[k].value;
  envScene.add(sky2);
  scene.environment = pm.fromScene(envScene).texture;
  return sun;
}

function lights(scene, opt) {
  const hemi = new THREE.HemisphereLight(opt.skyCol ?? 0xbfd9ff, opt.groundCol ?? 0x4a5a3a, opt.hemi ?? 1.0);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(opt.sunCol ?? 0xfff1dc, opt.sunI ?? 2.6);
  const dir = opt.sunDir || new V(0.5, 0.8, 0.3);
  sun.position.copy(dir).normalize().multiplyScalar(220);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const s = opt.shadowSize || 120;
  Object.assign(sun.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: 10, far: 600 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.6;
  scene.add(sun); scene.add(sun.target);
  return { sun, hemi, dir: dir.clone().normalize() };
}

function instanced(geo, mat, list, shadows = true) {
  const m = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length));
  const o = new THREE.Object3D(), col = new THREE.Color();
  list.forEach((it, i) => {
    o.position.set(it.x, it.y, it.z); o.rotation.set(it.rx || 0, it.ry || 0, it.rz || 0);
    o.scale.set(it.sx ?? it.s ?? 1, it.sy ?? it.s ?? 1, it.sz ?? it.s ?? 1); o.updateMatrix(); m.setMatrixAt(i, o.matrix);
    if (it.c != null) m.setColorAt(i, col.set(it.c));
  });
  m.count = list.length;
  m.castShadow = shadows; m.receiveShadow = true;
  return m;
}

// ---------------------------------------------------------------- shared props
export function itemBoxMesh() {
  const tex = canvasTex(128, 128, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, w, h);
    gr.addColorStop(0, '#ff5ec8'); gr.addColorStop(0.33, '#ffd84a'); gr.addColorStop(0.66, '#4ae0ff'); gr.addColorStop(1, '#8a5bff');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 8; g.strokeRect(4, 4, w - 8, h - 8);
    g.fillStyle = '#fff'; g.font = 'bold 92px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.shadowColor = 'rgba(0,0,0,.4)'; g.shadowBlur = 6; g.fillText('?', w / 2, h / 2 + 4);
  });
  const m = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.4, 2.4), new THREE.MeshStandardMaterial({ map: tex, transparent: true, opacity: 0.88, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.55, roughness: 0.2 }));
  m.castShadow = true;
  return m;
}

function padMesh(big) {
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.CylinderGeometry(big ? 2.6 : 1.6, big ? 3.0 : 1.8, 0.25, 24), new THREE.MeshStandardMaterial({ color: 0x333438, metalness: 0.6, roughness: 0.4 }));
  base.position.y = 0.12; base.receiveShadow = true; g.add(base);
  const glowMat = new THREE.MeshStandardMaterial({ color: 0xffa040, emissive: 0xff8a1a, emissiveIntensity: 2 });
  const ring = new THREE.Mesh(new THREE.CylinderGeometry(big ? 2.1 : 1.2, big ? 2.1 : 1.2, 0.3, 24), glowMat); ring.position.y = 0.16; g.add(ring);
  let orb = null;
  if (big) {
    orb = new THREE.Mesh(new THREE.SphereGeometry(1.0, 20, 14), new THREE.MeshStandardMaterial({ color: 0xffc070, emissive: 0xff9a2a, emissiveIntensity: 2.5, transparent: true, opacity: 0.9 }));
    orb.position.y = 1.8; g.add(orb);
  }
  g.userData = { glowMat, orb };
  return g;
}

// ---------------------------------------------------------------- stadiums
const STADIUM_LOOK = {
  park:   { elev: 14, azim: 210, grassA: '#3f8f3a', grassB: '#4b9e43', line: '#ffffff', ground: 0x4f7d3a, fog: 0xbfd3e6, fogD: 0.0011, wall: 0xdfefff, seat: ['#c62828', '#1565c0', '#f9a825', '#eeeeee'], trees: true },
  neon:   { night: true, grassA: '#14303a', grassB: '#183842', line: '#5ff4ff', ground: 0x10151f, fog: 0x0a1024, fogD: 0.0016, wall: 0x7af8ff, seat: ['#311b92', '#4a148c', '#1a237e'], city: true, neonLines: true },
  desert: { elev: 8, azim: 250, turbidity: 9, rayleigh: 2.8, grassA: '#b68a52', grassB: '#c29560', line: '#fff6e4', ground: 0xc08a55, fog: 0xe9c6a0, fogD: 0.0011, wall: 0xffe4c4, seat: ['#8d3b1f', '#e0a43a', '#5d4037'], mesas: true },
  frost:  { elev: 22, azim: 150, grassA: '#dff0fb', grassB: '#d0e6f6', line: '#2a6fd6', ground: 0xf2f7fb, fog: 0xdbe8f4, fogD: 0.0012, wall: 0xe8f6ff, seat: ['#1e88e5', '#e53935', '#fafafa'], peaks: true, snow: true },
};

function fieldTexture(def, look) {
  const S = 2048;
  const xs = def.poly.map(p => p[0]), zs = def.poly.map(p => p[1]);
  const X = Math.max(...xs.map(Math.abs)), Z = Math.max(...zs.map(Math.abs));
  const tex = canvasTex(S, S, (g) => {
    const toC = (x, z) => [(x + X) / (2 * X) * S, (z + Z) / (2 * Z) * S];
    const sx = S / (2 * X), sz = S / (2 * Z);
    g.fillStyle = look.grassA; g.fillRect(0, 0, S, S);
    // mowing stripes
    g.fillStyle = look.grassB;
    const band = 10;
    for (let z = -Z; z < Z; z += band * 2) { const [, cy] = toC(0, z); g.fillRect(0, cy, S, band * sz); }
    noise(g, S, S, 14);
    g.strokeStyle = look.line; g.lineWidth = 0.6 * sx; g.globalAlpha = 0.9;
    if (look.neonLines) { g.shadowColor = look.line; g.shadowBlur = 18; }
    const circle = (x, z, r) => { const [cx, cy] = toC(x, z); g.beginPath(); g.ellipse(cx, cy, r * sx, r * sz, 0, 0, Math.PI * 2); g.stroke(); };
    const line = (a, b) => { g.beginPath(); g.moveTo(...toC(a[0], a[1])); g.lineTo(...toC(b[0], b[1])); g.stroke(); };
    // outline
    g.beginPath(); def.poly.forEach((p, i) => { const [cx, cy] = toC(p[0] * 0.97, p[1] * 0.97); i ? g.lineTo(cx, cy) : g.moveTo(cx, cy); }); g.closePath(); g.stroke();
    circle(0, 0, 14); circle(0, 0, 1.2);
    if (!def.three) line([-X, 0], [X, 0]);
    for (const go of def.goals) {
      const c = go.c, n = go.n, t = go.t;
      const pts = [[-1, 0], [-1, 1], [1, 1], [1, 0]].map(([a, b]) => [c.x + t.x * a * 24 + n.x * b * 20, c.z + t.z * a * 24 + n.z * b * 20]);
      g.beginPath(); pts.forEach((p, i) => { const [cx, cy] = toC(p[0], p[1]); i ? g.lineTo(cx, cy) : g.moveTo(cx, cy); }); g.stroke();
      if (def.three) line([0, 0], [c.x * 0.8, c.z * 0.8]);
      // team tint in front of each goal
      g.save(); g.globalAlpha = 0.16; g.fillStyle = TEAM_COLORS[go.team];
      g.beginPath(); pts.forEach((p, i) => { const [cx, cy] = toC(p[0], p[1]); i ? g.lineTo(cx, cy) : g.moveTo(cx, cy); }); g.fill(); g.restore();
    }
    g.globalAlpha = 1; g.shadowBlur = 0;
  });
  return { tex, X, Z };
}

function netTexture() {
  return canvasTex(128, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h); g.strokeStyle = 'rgba(255,255,255,0.85)'; g.lineWidth = 3;
    for (let i = 0; i <= w; i += 16) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, h); g.stroke(); g.beginPath(); g.moveTo(0, i); g.lineTo(w, i); g.stroke(); }
  }, true);
}

function adTexture(night) {
  const words = ['COOKEDROCKETLEAGUE', 'BOOST!', 'ITEM BOX', 'SUPER JUMP', 'FLIP RESET', 'GG'];
  return canvasTex(1024, 64, (g, w, h) => {
    g.fillStyle = night ? '#090c22' : '#101318'; g.fillRect(0, 0, w, h);
    g.font = 'bold 40px Arial'; g.textBaseline = 'middle';
    let x = 10; let i = 0;
    while (x < w) { const s = words[i++ % words.length]; g.fillStyle = ['#ffcc00', '#4ae0ff', '#ff5ec8', '#7dff6b'][i % 4]; g.fillText(s, x, h / 2 + 2); x += g.measureText(s).width + 60; }
  }, true);
}

function crowdAndStands(group, def, look, r) {
  const seats = [], people = [], stands = [];
  const standMat = new THREE.MeshStandardMaterial({ color: look.night ? 0x2a2d3a : 0x9a9a9a, roughness: 0.85 });
  const tiers = 9, td = 2.4, th = 1.3;
  for (const w of def.walls) {
    const goalBack = w.goal ? w.goal.depth + 4 : 4;
    const off = goalBack + 2;
    const len = w.half * 2 + (def.three ? 12 : 6);
    for (let k = 0; k < tiers; k++) {
      const d = off + k * td, y = 1 + k * th;
      const cx = w.c.x - w.n.x * d, cz = w.c.z - w.n.z * d;
      const ry = Math.atan2(w.t.x, w.t.z);
      stands.push({ x: cx, y: y / 2, z: cz, ry, sx: 1, sy: y, sz: 1, len, dep: td });
      const n = Math.floor(len / 1.1);
      for (let i = 0; i < n; i++) {
        const u = -len / 2 + (i + 0.5) * (len / n);
        const px = cx + w.t.x * u, pz = cz + w.t.z * u;
        seats.push({ x: px, y: y + 0.25, z: pz, ry, c: look.seat[(k + (w.idx % 2)) % look.seat.length] });
        if (r() < 0.78) {
          const shirt = new THREE.Color().setHSL(r(), 0.65, 0.35 + r() * 0.35);
          people.push({ x: px + (r() - 0.5) * 0.3, y: y + 0.95, z: pz - w.n.z * 0.1, ry, c: shirt, s: 0.85 + r() * 0.3 });
        }
      }
    }
    // roof over the tallest tier
    const d = off + tiers * td * 0.5, y = 1 + tiers * th + 5;
    const roof = new THREE.Mesh(new THREE.BoxGeometry(len, 0.5, tiers * td + 4), new THREE.MeshStandardMaterial({ color: look.night ? 0x1b1e2b : 0xe6e6e6, roughness: 0.6, metalness: 0.3 }));
    roof.position.set(w.c.x - w.n.x * d, y, w.c.z - w.n.z * d); roof.rotation.y = Math.atan2(w.t.x, w.t.z) + Math.PI / 2;
    roof.castShadow = true; group.add(roof);
  }
  // stands as instanced boxes (each tier a long box)
  for (const s of stands) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(s.len, s.sy, s.dep), standMat);
    m.position.set(s.x, s.y, s.z); m.rotation.y = s.ry + Math.PI / 2; m.receiveShadow = true; m.castShadow = false;
    group.add(m);
  }
  const seatM = instanced(new THREE.BoxGeometry(0.8, 0.5, 0.7), new THREE.MeshStandardMaterial({ roughness: 0.7 }), seats, false);
  const cmat = crowdMaterial();
  const body = new THREE.CapsuleGeometry(0.26, 0.55, 3, 8);
  const peopleM = instanced(body, cmat, people, false);
  const head = new THREE.SphereGeometry(0.2, 10, 8); head.translate(0, 0.62, 0);
  const headM = instanced(head, cmat, people.map(p => ({ ...p, c: new THREE.Color().setHSL(0.07, 0.45, 0.35 + (p.s - 0.85) * 1.2) })), false);
  group.add(seatM, peopleM, headM);
  return { peopleM, people, cmat };
}

export function buildStadium(def, scene, renderer) {
  const look = STADIUM_LOOK[def.themeId] || STADIUM_LOOK.park;
  const group = new THREE.Group(); scene.add(group);
  const r = rng(42);
  const sunDir = look.night ? new V(-0.3, 1, 0.4) : new V().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - look.elev), THREE.MathUtils.degToRad(look.azim));
  addSky(scene, renderer, look);
  if (!look.night) addClouds(scene, r, def.themeId === 'desert' ? 0xffe2c4 : 0xffffff);
  if (look.night) {
    const pm = new THREE.PMREMGenerator(renderer);
    const es = new THREE.Scene(); es.background = new THREE.Color(0x101830);
    const l1 = new THREE.Mesh(new THREE.SphereGeometry(30), new THREE.MeshBasicMaterial({ color: 0x6af0ff })); l1.position.set(100, 80, 0); es.add(l1);
    const l2 = new THREE.Mesh(new THREE.SphereGeometry(30), new THREE.MeshBasicMaterial({ color: 0xff5ec8 })); l2.position.set(-100, 80, 0); es.add(l2);
    scene.environment = pm.fromScene(es).texture;
  }
  scene.fog = new THREE.FogExp2(look.fog, look.fogD);
  const L = lights(scene, {
    sunDir: look.night ? new V(0.2, 1, 0.3) : sunDir, sunI: look.night ? 1.6 : 2.8, sunCol: look.night ? 0xcfe0ff : 0xfff0d8,
    hemi: look.night ? 0.55 : 0.9, skyCol: look.night ? 0x5070c0 : 0xcfe4ff, groundCol: look.ground, shadowSize: 110,
  });

  // field
  const { tex, X, Z } = fieldTexture(def, look);
  const shape = new THREE.Shape(def.poly.map(p => new THREE.Vector2(p[0], -p[1])));
  const fg = new THREE.ShapeGeometry(shape); fg.rotateX(-Math.PI / 2);
  const pos = fg.attributes.position, uv = fg.attributes.uv;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) + X) / (2 * X), 1 - (pos.getZ(i) + Z) / (2 * Z));
  const fn = noiseNormal(256, 24, def.themeId === 'frost' ? 0.8 : 3.2, 11).clone(); fn.needsUpdate = true; fn.repeat.set(70, 100);
  const fieldMat = new THREE.MeshStandardMaterial({ map: tex, normalMap: fn, normalScale: new THREE.Vector2(0.55, 0.55), roughness: def.themeId === 'frost' ? 0.22 : 0.9, metalness: def.themeId === 'frost' ? 0.15 : 0 });
  const field = new THREE.Mesh(fg, fieldMat); field.receiveShadow = true; group.add(field);

  // surrounding ground
  const ground = new THREE.Mesh(new THREE.CircleGeometry(2500, 64), new THREE.MeshStandardMaterial({ color: look.ground, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.05; ground.receiveShadow = true; group.add(ground);

  // walls
  const H = def.ceil;
  const wallMat = new THREE.MeshPhysicalMaterial({ color: look.wall, transparent: true, opacity: 0.13, roughness: 0.05, metalness: 0, side: THREE.DoubleSide, depthWrite: false });
  const frameMat = new THREE.MeshStandardMaterial({ color: look.night ? 0x1d2233 : 0x3a3f47, metalness: 0.8, roughness: 0.35 });
  const trimMat = new THREE.MeshStandardMaterial({ color: look.night ? 0x5ff4ff : 0xffffff, emissive: look.night ? 0x2ad8ff : 0x000000, emissiveIntensity: look.night ? 1.6 : 0 });
  const adMat = new THREE.MeshStandardMaterial({ map: adTexture(look.night), emissive: 0xffffff, emissiveMap: null, emissiveIntensity: 0 });
  adMat.emissiveMap = adMat.map; adMat.emissiveIntensity = look.night ? 1.2 : 0.35;
  const goalVis = [];
  const netTex = netTexture();
  for (const w of def.walls) {
    const ry = Math.atan2(w.t.x, w.t.z) + Math.PI / 2;
    const addPanel = (u0, u1, y0, y1) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(u1 - u0, y1 - y0), wallMat);
      const uc = (u0 + u1) / 2;
      m.position.set(w.c.x + w.t.x * uc, (y0 + y1) / 2, w.c.z + w.t.z * uc); m.rotation.y = ry; group.add(m);
    };
    const half = w.half;
    if (w.goal) {
      const gw = w.goal.w / 2, gh = w.goal.h;
      addPanel(-half, -gw, 0, H); addPanel(gw, half, 0, H); addPanel(-gw, gw, gh, H);
    } else addPanel(-half, half, 0, H);
    // base board with adverts and top rail
    const ad = new THREE.Mesh(new THREE.BoxGeometry(half * 2, 1.6, 0.3), adMat);
    ad.position.set(w.c.x - w.n.x * 0.2, 0.8, w.c.z - w.n.z * 0.2); ad.rotation.y = ry;
    adMat.map.repeat.set(half / 20, 1);
    if (!w.goal) group.add(ad);
    else for (const sgn of [-1, 1]) {
      const l = half - w.goal.w / 2;
      const a2 = new THREE.Mesh(new THREE.BoxGeometry(l, 1.6, 0.3), adMat);
      const uc = sgn * (w.goal.w / 2 + l / 2);
      a2.position.set(w.c.x + w.t.x * uc - w.n.x * 0.2, 0.8, w.c.z + w.t.z * uc - w.n.z * 0.2); a2.rotation.y = ry; group.add(a2);
    }
    const rail = new THREE.Mesh(new THREE.BoxGeometry(half * 2, 0.5, 0.5), trimMat);
    rail.position.set(w.c.x - w.n.x * 0.25, H, w.c.z - w.n.z * 0.25); rail.rotation.y = ry; group.add(rail);
    // posts at the corners
    const corner = new V().copy(w.c).addScaledVector(w.t, half);
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.8, H, 0.8), frameMat); post.position.set(corner.x, H / 2, corner.z); post.castShadow = true; group.add(post);

    // goals
    if (w.goal) {
      const g = w.goal; const col = new THREE.Color(TEAM_COLORS[g.team]);
      const gg = new THREE.Group();
      gg.position.copy(w.c); gg.rotation.y = Math.atan2(-w.n.x, -w.n.z); // local +z points into the goal
      // local x: across goal (left-handed vs t, fine: symmetric)
      const frame = new THREE.Group(); gg.add(frame);
      const postMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: col, emissiveIntensity: 0.5, roughness: 0.3, metalness: 0.2 });
      const pr = 0.45;
      for (const sx of [-1, 1]) {
        const p = new THREE.Mesh(new THREE.CylinderGeometry(pr, pr, 1, 16), postMat); p.position.set(sx * 0.5, 0.5, 0); p.castShadow = true; p.userData.post = sx; frame.add(p);
      }
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(pr, pr, 1, 16), postMat); bar.rotation.z = Math.PI / 2; bar.userData.bar = true; frame.add(bar);
      const netMat = new THREE.MeshBasicMaterial({ map: netTex, transparent: true, side: THREE.DoubleSide, depthWrite: false, color: 0xffffff });
      const back = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), netMat); back.userData.net = 'back'; frame.add(back);
      const top = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), netMat); top.rotation.x = Math.PI / 2; top.userData.net = 'top'; frame.add(top);
      const sides = [-1, 1].map(sx => { const s = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), netMat); s.rotation.y = Math.PI / 2; s.userData.net = sx; frame.add(s); return s; });
      const floor = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.35, roughness: 0.6 }));
      floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; frame.add(floor);
      const glow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
      frame.add(glow);
      const light = new THREE.PointLight(col, look.night ? 60 : 25, 40, 1.6); light.position.set(0, 6, g.depth * 0.6); gg.add(light);
      // energy barrier that fills the opening when a goal shrinks
      const barMat = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false });
      const fills = [0, 1, 2].map(() => { const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), barMat); m.visible = false; gg.add(m); return m; });
      group.add(gg);
      const set = (s) => {
        const gw2 = g.w * s, gh2 = g.h * s, D = g.depth;
        frame.children.forEach(m => {
          if (m.userData.post) { m.scale.set(1, gh2, 1); m.position.set(m.userData.post * gw2 / 2, gh2 / 2, 0); }
          else if (m.userData.bar) { m.scale.set(1, gw2 + pr * 2, 1); m.position.set(0, gh2, 0); }
          else if (m.userData.net === 'back') { m.scale.set(gw2, gh2, 1); m.position.set(0, gh2 / 2, D); }
          else if (m.userData.net === 'top') { m.scale.set(gw2, D, 1); m.position.set(0, gh2, D / 2); }
          else if (m.userData.net === -1 || m.userData.net === 1) { m.scale.set(D, gh2, 1); m.position.set(m.userData.net * gw2 / 2, gh2 / 2, D / 2); }
          else if (m === floor) { m.scale.set(gw2, D, 1); m.position.set(0, 0.03, D / 2); }
          else if (m === glow) { m.scale.set(gw2, gh2, 1); m.position.set(0, gh2 / 2, 0.2); }
        });
        const show = s < 0.97;
        const fw = (g.w - gw2) / 2;
        fills[0].visible = fills[1].visible = fills[2].visible = show;
        if (show) {
          fills[0].scale.set(fw, g.h, 1); fills[0].position.set(-(gw2 / 2 + fw / 2), g.h / 2, 0);
          fills[1].scale.set(fw, g.h, 1); fills[1].position.set(gw2 / 2 + fw / 2, g.h / 2, 0);
          fills[2].scale.set(gw2, g.h - gh2, 1); fills[2].position.set(0, gh2 + (g.h - gh2) / 2, 0);
        }
      };
      set(1);
      goalVis.push({ set, g, last: 1 });
    }
  }

  const crowd = crowdAndStands(group, def, look, r);

  // floodlight towers
  const towerMat = new THREE.MeshStandardMaterial({ color: 0x777b83, metalness: 0.7, roughness: 0.4 });
  const lampMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfffbe8, emissiveIntensity: look.night ? 4 : 1.2 });
  for (const p of def.poly) {
    const d = Math.hypot(p[0], p[1]); const k = (d + 45) / d;
    const x = p[0] * k, z = p[1] * k;
    const tw = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 1.4, 62, 10), towerMat); tw.position.set(x, 31, z); tw.castShadow = true; group.add(tw);
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(9, 5, 1.2), lampMat); lamp.position.set(x, 63, z); lamp.lookAt(0, 0, 0); group.add(lamp);
  }
  if (look.night) {
    for (const [x, z, c] of [[60, 60, 0x5ff4ff], [-60, -60, 0xff5ec8], [60, -60, 0xffffff], [-60, 60, 0xffffff]]) {
      const pl = new THREE.PointLight(c, 2200, 220, 1.4); pl.position.set(x, 55, z); scene.add(pl);
    }
  }

  // surroundings
  const far = new THREE.Group(); group.add(far);
  if (look.trees) {
    const trees = [];
    for (let i = 0; i < 380; i++) { const a = r() * Math.PI * 2, d = 175 + r() * 500; trees.push({ x: Math.cos(a) * d, y: 0, z: Math.sin(a) * d, s: 0.8 + r() * 0.9, ry: r() * 6, c: new THREE.Color().setHSL(0.25 + r() * 0.08, 0.5, 0.22 + r() * 0.1) }); }
    const trunk = new THREE.CylinderGeometry(0.5, 0.7, 6, 6); trunk.translate(0, 3, 0);
    const crown = new THREE.IcosahedronGeometry(4.5, 1); crown.translate(0, 9, 0);
    far.add(instanced(trunk, new THREE.MeshStandardMaterial({ color: 0x5b4030 }), trees.map(t => ({ ...t, c: null }))));
    far.add(instanced(crown, new THREE.MeshStandardMaterial({ roughness: 0.9, flatShading: true }), trees));
    hills(far, 0x4f7d3a, r, 900, 50);
  }
  if (look.city) {
    const winTex = canvasTex(64, 128, (g, w, h) => {
      g.fillStyle = '#0b0f1c'; g.fillRect(0, 0, w, h);
      for (let y = 4; y < h; y += 8) for (let x = 4; x < w; x += 8) { if (Math.random() < 0.45) { g.fillStyle = ['#ffd98a', '#9fe8ff', '#ffffff'][Math.floor(Math.random() * 3)]; g.fillRect(x, y, 4, 5); } }
    }, true);
    const bm = new THREE.MeshStandardMaterial({ color: 0x222838, map: winTex, emissive: 0xffffff, emissiveMap: winTex, emissiveIntensity: 1.1, roughness: 0.6 });
    const blds = [];
    for (let i = 0; i < 260; i++) { const a = r() * Math.PI * 2, d = 190 + r() * 450; const h = 30 + r() * 140; blds.push({ x: Math.cos(a) * d, y: h / 2, z: Math.sin(a) * d, sx: 14 + r() * 20, sy: h, sz: 14 + r() * 20, ry: r() * 3 }); }
    far.add(instanced(new THREE.BoxGeometry(1, 1, 1), bm, blds, false));
  }
  if (look.mesas) {
    const ms = [];
    for (let i = 0; i < 70; i++) { const a = r() * Math.PI * 2, d = 230 + r() * 700; const h = 30 + r() * 90; ms.push({ x: Math.cos(a) * d, y: h / 2, z: Math.sin(a) * d, sx: 30 + r() * 60, sy: h, sz: 30 + r() * 60, ry: r() * 3, c: new THREE.Color().setHSL(0.04 + r() * 0.03, 0.55, 0.38 + r() * 0.12) }); }
    far.add(instanced(new THREE.CylinderGeometry(0.42, 0.5, 1, 9), new THREE.MeshStandardMaterial({ roughness: 0.95, flatShading: true }), ms));
    const cac = []; for (let i = 0; i < 160; i++) { const a = r() * Math.PI * 2, d = 160 + r() * 300; cac.push({ x: Math.cos(a) * d, y: 0, z: Math.sin(a) * d, s: 0.8 + r() * 0.8, ry: r() * 6 }); }
    const cg = new THREE.CylinderGeometry(0.6, 0.7, 7, 8); cg.translate(0, 3.5, 0);
    far.add(instanced(cg, new THREE.MeshStandardMaterial({ color: 0x4e7a3a }), cac));
  }
  if (look.peaks) {
    hills(far, 0xeef4fa, r, 1100, 260, true);
    const pines = []; for (let i = 0; i < 400; i++) { const a = r() * Math.PI * 2, d = 170 + r() * 450; pines.push({ x: Math.cos(a) * d, y: 0, z: Math.sin(a) * d, s: 0.8 + r() * 1.0, ry: r() * 6 }); }
    pineTiers(far, pines, 1.1);
  }
  const snow = look.snow ? snowfall(scene) : null;

  // pads, boxes
  const pads = def.pads.map(p => { const m = padMesh(p.big); m.position.set(p.x, 0, p.z); group.add(m); return m; });
  const boxes = def.boxes.map(p => { const m = itemBoxMesh(); m.position.copy(p); group.add(m); return m; });

  return {
    group, L, pads, boxes, goalVis, crowd, snow,
    cheer(k) { crowd.cmat.userData.uni.uJump.value = Math.max(crowd.cmat.userData.uni.uJump.value, k); },
    update(dt, t, snap, focus) {
      const u = crowd.cmat.userData.uni; u.uTime.value = t; u.uJump.value = Math.max(0.15, u.uJump.value - dt * 0.25);
      for (const gv of goalVis) { const s = snap && snap.gs ? snap.gs[def.goals.indexOf(gv.g)] ?? 1 : 1; if (Math.abs(s - gv.last) > 0.005) { gv.set(s); gv.last = s; } }
      if (snow) snow.update(dt, focus);
    },
  };
}

function pineTiers(group, list, k) {
  const mat = new THREE.MeshStandardMaterial({ color: 0x24553a, roughness: 0.9, flatShading: true });
  [[4.2, 6, 3.5], [3.2, 5, 7], [2.1, 4.2, 10]].forEach(([rad, h, y]) => {
    const g = new THREE.ConeGeometry(rad * k, h * k, 8); g.translate(0, y * k, 0);
    group.add(instanced(g, mat, list));
  });
  const t = new THREE.CylinderGeometry(0.35, 0.5, 3, 6); t.translate(0, 1.5, 0);
  group.add(instanced(t, new THREE.MeshStandardMaterial({ color: 0x4a3426 }), list));
}

function hills(group, color, r, dist, height, snowy) {
  const geo = new THREE.ConeGeometry(1, 1, 7, 3);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) { if (pos.getY(i) > -0.45 && pos.getY(i) < 0.45) { pos.setX(i, pos.getX(i) * (0.85 + Math.random() * 0.3)); pos.setZ(i, pos.getZ(i) * (0.85 + Math.random() * 0.3)); } }
  geo.computeVertexNormals(); geo.translate(0, 0.5, 0);
  const list = [];
  for (let i = 0; i < 36; i++) { const a = i / 36 * Math.PI * 2 + r() * 0.1; const d = dist + r() * 400; const h = height * (0.5 + r()); list.push({ x: Math.cos(a) * d, y: -2, z: Math.sin(a) * d, sx: h * 1.8, sy: h, sz: h * 1.8, ry: r() * 6 }); }
  group.add(instanced(geo, new THREE.MeshStandardMaterial({ color, roughness: 1, flatShading: true }), list, false));
  if (snowy) {
    const cap = new THREE.ConeGeometry(0.42, 0.42, 7); cap.translate(0, 0.79, 0);
    group.add(instanced(cap, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, flatShading: true }), list.map(l => ({ ...l, y: l.y + 0.5 })), false));
  }
}

function snowfall(scene) {
  const n = 2500, pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) pos.set([(Math.random() - 0.5) * 160, Math.random() * 60, (Math.random() - 0.5) * 160], i * 3);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const pts = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffffff, size: 0.35, transparent: true, opacity: 0.9, depthWrite: false }));
  pts.frustumCulled = false; scene.add(pts);
  return {
    update(dt, focus) {
      const a = g.attributes.position.array;
      for (let i = 0; i < n; i++) { a[i * 3 + 1] -= dt * 4; a[i * 3] += Math.sin(i + a[i * 3 + 1] * 0.1) * dt * 0.6; if (a[i * 3 + 1] < 0) a[i * 3 + 1] += 60; }
      g.attributes.position.needsUpdate = true;
      if (focus) pts.position.set(focus.x, 0, focus.z);
    },
  };
}

// ---------------------------------------------------------------- tracks
const TRACK_LOOK = {
  coast:  { elev: 30, azim: 200, grass: [0.25, 0.5, 0.36], rock: 0x8a7d6b, sand: true, sea: -90, fog: 0xcfe2f0, fogD: 0.00035, barrier: ['#e53935', '#ffffff'] },
  alpine: { elev: 25, azim: 140, grass: [0.28, 0.4, 0.3], rock: 0x6f6f72, snowLine: 70, mountains: 260, fog: 0xdfe8f2, fogD: 0.0007, barrier: ['#1e88e5', '#ffffff'] },
  canyon: { elev: 12, azim: 240, turbidity: 9, rayleigh: 2.5, grass: [0.07, 0.55, 0.45], rock: 0xa0522d, mesas: true, fog: 0xe8c39a, fogD: 0.0008, barrier: ['#ffb300', '#3e2723'] },
  city:   { night: true, grass: [0.6, 0.1, 0.12], rock: 0x333333, city: true, fog: 0x0b1020, fogD: 0.0012, barrier: ['#ff2fd0', '#2fe9ff'] },
};

export function buildTrack(def, scene, renderer) {
  const look = TRACK_LOOK[def.trackId] || TRACK_LOOK.coast;
  const group = new THREE.Group(); scene.add(group);
  const r = rng(99 + def.N);
  const nz = makeNoise(5);
  addSky(scene, renderer, look);
  if (look.night) {
    const pm = new THREE.PMREMGenerator(renderer); const es = new THREE.Scene(); es.background = new THREE.Color(0x141a30);
    scene.environment = pm.fromScene(es).texture;
  }
  scene.fog = new THREE.FogExp2(look.fog, look.fogD);
  const sunDir = look.night ? new V(0.3, 1, 0.2) : new V().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - look.elev), THREE.MathUtils.degToRad(look.azim));
  const L = lights(scene, { sunDir, sunI: look.night ? 1.0 : 2.8, hemi: look.night ? 0.6 : 0.95, skyCol: look.night ? 0x4060a0 : 0xcfe4ff, groundCol: 0x404830, shadowSize: 90 });
  const S = def.samples, N = def.N, hw = def.hw;

  // centre of the track for terrain extent
  const bb = new THREE.Box3(); S.forEach(s => bb.expandByPoint(s.c));
  const ctr = bb.getCenter(new V());

  if (!look.night) addClouds(scene, r, def.trackId === 'canyon' ? 0xffe2c4 : 0xffffff);
  let waterN = null;
  // terrain
  const size = 2600, seg = 220;
  const tg = new THREE.PlaneGeometry(size, size, seg, seg); tg.rotateX(-Math.PI / 2); tg.translate(ctr.x, 0, ctr.z);
  const tp = tg.attributes.position; const cols = new Float32Array(tp.count * 3);
  const col = new THREE.Color();
  for (let i = 0; i < tp.count; i++) {
    const x = tp.getX(i), z = tp.getZ(i);
    const ni = def.nearest(new V(x, 0, z), -1); const s = S[ni];
    const d = Math.hypot(x - s.c.x, z - s.c.z);
    const n = nz(x * 0.006, z * 0.006, 5);
    let far = (n - 0.45) * 60;
    if (look.mountains) far += smooth(180, 700, d) * look.mountains * nz(x * 0.003 + 9, z * 0.003, 4) * 1.6;
    if (look.mesas) far += smooth(120, 500, d) * (nz(x * 0.01, z * 0.01, 2) > 0.55 ? 70 : 0) * smooth(0.55, 0.62, nz(x * 0.01, z * 0.01, 2));
    if (look.city) far = 0;
    let h = THREE.MathUtils.lerp(s.c.y - 2.6, s.c.y + far, smooth(hw + 12, hw + 120, d));
    let seaK = 0;
    if (look.sea != null) { seaK = smooth(bb.min.x - 20, bb.min.x - 200, x) * smooth(hw + 30, hw + 120, d); h = THREE.MathUtils.lerp(h, -18, seaK); }
    tp.setY(i, h);
    // colours
    if (look.city) col.setHSL(0.6, 0.05, 0.1 + n * 0.05);
    else if (seaK > 0.05 && h < 1.5) col.set(0xe8d6a5);
    else if (look.snowLine && h > look.snowLine + n * 30) col.set(0xf4f7fb);
    else { const [hh, ss, ll] = look.grass; col.setHSL(hh + (n - 0.5) * 0.05, ss, ll * (0.8 + n * 0.4)); }
    cols.set([col.r, col.g, col.b], i * 3);
  }
  tg.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  tg.computeVertexNormals();
  const tdet = detailTex(4, look.city ? 0.15 : 0.3).clone(); tdet.needsUpdate = true; tdet.repeat.set(260, 260);
  const tnorm = noiseNormal(256, 16, 3, 8).clone(); tnorm.needsUpdate = true; tnorm.repeat.set(260, 260);
  const terrain = new THREE.Mesh(tg, new THREE.MeshStandardMaterial({ vertexColors: true, map: tdet, normalMap: tnorm, normalScale: new THREE.Vector2(0.8, 0.8), roughness: 0.95 }));
  terrain.receiveShadow = true; group.add(terrain);
  if (look.sea != null) {
    waterN = noiseNormal(256, 6, 4, 21).clone(); waterN.needsUpdate = true; waterN.repeat.set(120, 120);
    const water = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000), new THREE.MeshPhysicalMaterial({ color: 0x14597d, roughness: 0.12, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.05, normalMap: waterN, normalScale: new THREE.Vector2(0.35, 0.35), transparent: true, opacity: 0.94 }));
    water.rotation.x = -Math.PI / 2; water.position.y = -2; group.add(water);
  }

  // road ribbon
  const asphalt = canvasTex(256, 512, (g, w, h) => {
    g.fillStyle = look.night ? '#2a2c33' : '#3b3d42'; g.fillRect(0, 0, w, h); noise(g, w, h, 30);
    g.fillStyle = '#f2f2f2'; g.fillRect(6, 0, 6, h); g.fillRect(w - 12, 0, 6, h);
    g.fillStyle = look.night ? '#ffd23f' : '#ffffff'; for (let y = 0; y < h; y += 128) g.fillRect(w / 2 - 3, y, 6, 64);
  }, true);
  const curbTex = canvasTex(64, 64, (g, w, h) => { g.fillStyle = look.barrier[0]; g.fillRect(0, 0, w, h / 2); g.fillStyle = '#ffffff'; g.fillRect(0, h / 2, w, h / 2); }, true);
  const ribbon = (u0, u1, y0, mat, vScale, lift = 0, y1 = y0) => {
    const pos = [], uv = [], idx = [];
    for (let i = 0; i <= N; i++) {
      const s = S[i % N];
      for (const [k, u] of [[0, u0], [1, u1]]) {
        const p = s.c.clone().addScaledVector(s.L, u).addScaledVector(s.N, (k ? y1 : y0) + lift);
        pos.push(p.x, p.y, p.z); uv.push(k, (i === N ? def.length : s.s) / vScale);
      }
      if (i < N) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat); m.receiveShadow = true; group.add(m); return m;
  };
  const an = noiseNormal(256, 48, 2.2, 31);
  ribbon(hw, -hw, 0.02, new THREE.MeshStandardMaterial({ map: asphalt, normalMap: an, normalScale: new THREE.Vector2(0.6, 0.6), roughness: look.night ? 0.55 : 0.82 }), 24);
  ribbon(hw + 2.2, hw - 0.2, 0.05, new THREE.MeshStandardMaterial({ map: curbTex, roughness: 0.6 }), 6);
  ribbon(-hw + 0.2, -hw - 2.2, 0.05, new THREE.MeshStandardMaterial({ map: curbTex, roughness: 0.6 }), 6);
  // shoulder to blend the road into the terrain
  ribbon(hw + 16, hw + 2.2, -3.2, new THREE.MeshStandardMaterial({ color: look.city ? 0x30333c : 0x6b6a5f, roughness: 1 }), 10, 0, -0.05);
  ribbon(-hw - 2.2, -hw - 16, -0.05, new THREE.MeshStandardMaterial({ color: look.city ? 0x30333c : 0x6b6a5f, roughness: 1 }), 10, 0, -3.2);

  // barriers (vertical walls along both edges)
  const barTex = canvasTex(128, 32, (g, w, h) => { g.fillStyle = look.barrier[0]; g.fillRect(0, 0, w / 2, h); g.fillStyle = look.barrier[1]; g.fillRect(w / 2, 0, w / 2, h); }, true);
  const barMat = new THREE.MeshStandardMaterial({ map: barTex, roughness: 0.5, side: THREE.DoubleSide, emissive: look.night ? 0xffffff : 0, emissiveMap: look.night ? barTex : null, emissiveIntensity: look.night ? 0.6 : 0 });
  for (const sgn of [1, -1]) {
    const pos = [], uv = [], idx = [];
    const u = sgn * (hw + 2.4);
    for (let i = 0; i <= N; i++) {
      const s = S[i % N];
      const b = s.c.clone().addScaledVector(s.L, u);
      pos.push(b.x, b.y - 0.5, b.z, b.x, b.y + 1.4, b.z);
      uv.push(((i === N ? def.length : s.s) / 6), 0, ((i === N ? def.length : s.s) / 6), 1);
      if (i < N) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, barMat); m.castShadow = true; group.add(m);
  }

  // start line + gantry
  const s0 = S[0];
  const check = canvasTex(256, 32, (g, w, h) => { for (let x = 0; x < 16; x++) for (let y = 0; y < 2; y++) { g.fillStyle = (x + y) % 2 ? '#111' : '#fff'; g.fillRect(x * 16, y * 16, 16, 16); } });
  const sl = new THREE.Mesh(new THREE.PlaneGeometry(hw * 2, 3), new THREE.MeshStandardMaterial({ map: check, roughness: 0.6 }));
  sl.position.copy(s0.c).addScaledVector(s0.N, 0.06);
  sl.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(s0.L, s0.T.clone().negate(), s0.N)); group.add(sl);
  const gant = new THREE.Group();
  const gm = new THREE.MeshStandardMaterial({ color: 0x2b2f38, metalness: 0.7, roughness: 0.35 });
  for (const sg of [1, -1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(1.2, 12, 1.2), gm); p.position.set(sg * (hw + 3.5), 6, 0); p.castShadow = true; gant.add(p); }
  const banner = canvasTex(512, 64, (g, w, h) => { g.fillStyle = '#111'; g.fillRect(0, 0, w, h); g.font = 'bold 44px Arial'; g.fillStyle = '#ffcc00'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('START  ·  FINISH', w / 2, h / 2 + 2); });
  const beam = new THREE.Mesh(new THREE.BoxGeometry(hw * 2 + 8, 2.6, 1.2), [gm, gm, gm, gm, new THREE.MeshStandardMaterial({ map: banner, emissive: 0xffffff, emissiveMap: banner, emissiveIntensity: 0.8 }), new THREE.MeshStandardMaterial({ map: banner, emissive: 0xffffff, emissiveMap: banner, emissiveIntensity: 0.8 })]);
  beam.position.y = 12; beam.castShadow = true; gant.add(beam);
  gant.position.copy(s0.c); gant.rotation.y = Math.atan2(s0.T.x, s0.T.z); group.add(gant);

  // dash pads
  const dashTex = canvasTex(64, 128, (g, w, h) => { g.fillStyle = '#ff8a00'; g.fillRect(0, 0, w, h); g.fillStyle = '#ffe14a'; for (let y = 0; y < h; y += 40) { g.beginPath(); g.moveTo(0, y + 30); g.lineTo(w / 2, y); g.lineTo(w, y + 30); g.lineTo(w, y + 42); g.lineTo(w / 2, y + 14); g.lineTo(0, y + 42); g.fill(); } });
  for (const dp of def.dash) {
    const s = S[dp.i];
    const m = new THREE.Mesh(new THREE.PlaneGeometry(6, 9), new THREE.MeshStandardMaterial({ map: dashTex, emissive: 0xff8a00, emissiveMap: dashTex, emissiveIntensity: 1.2 }));
    m.position.copy(s.c).addScaledVector(s.L, dp.u).addScaledVector(s.N, 0.08);
    m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(s.L.clone().negate(), s.T, s.N));
    group.add(m);
  }

  // scenery placement helper
  const place = (count, minD, maxD, fn) => {
    const out = []; let tries = 0;
    while (out.length < count && tries++ < count * 20) {
      const i = Math.floor(r() * N), s = S[i];
      const side = r() < 0.5 ? -1 : 1, d = minD + r() * (maxD - minD);
      const p = s.c.clone().addScaledVector(s.L, side * d);
      const ni = def.nearest(p, -1); const dd = Math.hypot(p.x - S[ni].c.x, p.z - S[ni].c.z);
      if (dd < minD) continue;
      const y = terrainHeight(p.x, p.z);
      if (look.sea != null && y < 0.5) continue;
      p.y = y; const o = fn(p, dd); if (o) out.push(o);
    }
    return out;
  };
  const ray = new THREE.Raycaster();
  function terrainHeight(x, z) {
    ray.set(new V(x, 500, z), new V(0, -1, 0)); const h = ray.intersectObject(terrain)[0]; return h ? h.point.y : 0;
  }

  if (def.trackId === 'coast') {
    const palms = place(220, hw + 10, 140, p => ({ x: p.x, y: p.y, z: p.z, s: 0.9 + r() * 0.5, ry: r() * 6, rz: (r() - 0.5) * 0.25 }));
    const trunk = new THREE.CylinderGeometry(0.35, 0.6, 12, 7); trunk.translate(0, 6, 0);
    group.add(instanced(trunk, new THREE.MeshStandardMaterial({ color: 0x8b6b4a }), palms));
    const leaves = new THREE.ConeGeometry(4.5, 2.5, 7); leaves.translate(0, 12.5, 0);
    group.add(instanced(leaves, new THREE.MeshStandardMaterial({ color: 0x2f8f3a, flatShading: true }), palms));
    const houses = place(40, hw + 25, 160, p => ({ x: p.x, y: p.y + 4, z: p.z, sx: 10 + r() * 6, sy: 8, sz: 10 + r() * 6, ry: r() * 3, c: new THREE.Color().setHSL(r(), 0.35, 0.8) }));
    group.add(instanced(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ roughness: 0.8 }), houses));
    const roofG = new THREE.ConeGeometry(0.8, 0.5, 4); roofG.rotateY(Math.PI / 4); roofG.translate(0, 0.75, 0);
    group.add(instanced(roofG, new THREE.MeshStandardMaterial({ color: 0xb5472f }), houses.map(h => ({ ...h, c: null }))));
    // sailboats
    const boats = []; for (let i = 0; i < 18; i++) boats.push({ x: bb.min.x - 200 - r() * 600, y: -2, z: ctr.z + (r() - 0.5) * 900, ry: r() * 6, s: 1 + r() });
    const hull = new THREE.BoxGeometry(3, 1.2, 9); hull.translate(0, 0.4, 0);
    group.add(instanced(hull, new THREE.MeshStandardMaterial({ color: 0xffffff }), boats));
    const sail = new THREE.ConeGeometry(2.5, 10, 3); sail.translate(0, 6, 0);
    group.add(instanced(sail, new THREE.MeshStandardMaterial({ color: 0xf5f5f5, side: THREE.DoubleSide }), boats));
  }
  if (def.trackId === 'alpine') {
    const pines = place(700, hw + 9, 260, p => ({ x: p.x, y: p.y, z: p.z, s: 0.8 + r() * 0.8, ry: r() * 6 }));
    pineTiers(group, pines, 1);
    const pt = new THREE.CylinderGeometry(0.4, 0.5, 2.5, 5); pt.translate(0, 1.2, 0);
    group.add(instanced(pt, new THREE.MeshStandardMaterial({ color: 0x4a3426 }), pines));
    const rocks = place(120, hw + 8, 200, p => ({ x: p.x, y: p.y, z: p.z, s: 1.5 + r() * 4, ry: r() * 6, c: new THREE.Color().setHSL(0, 0, 0.35 + r() * 0.2) }));
    group.add(instanced(new THREE.DodecahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ flatShading: true }), rocks));
    const cabins = place(16, hw + 20, 80, p => ({ x: p.x, y: p.y + 3, z: p.z, sx: 9, sy: 6, sz: 7, ry: r() * 3 }));
    group.add(instanced(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0x7a4b2a }), cabins));
  }
  if (def.trackId === 'canyon') {
    const cac = place(260, hw + 8, 200, p => ({ x: p.x, y: p.y, z: p.z, s: 0.7 + r() * 0.8, ry: r() * 6 }));
    const cg = new THREE.CylinderGeometry(0.55, 0.65, 7, 8); cg.translate(0, 3.5, 0);
    group.add(instanced(cg, new THREE.MeshStandardMaterial({ color: 0x4e7a3a }), cac));
    const arm = new THREE.CylinderGeometry(0.4, 0.4, 3, 6); arm.rotateZ(Math.PI / 2); arm.translate(1.2, 4, 0);
    group.add(instanced(arm, new THREE.MeshStandardMaterial({ color: 0x4e7a3a }), cac));
    const rocks = place(220, hw + 10, 260, p => ({ x: p.x, y: p.y, z: p.z, sx: 3 + r() * 9, sy: 2 + r() * 8, sz: 3 + r() * 9, ry: r() * 6, c: new THREE.Color().setHSL(0.04 + r() * 0.03, 0.55, 0.35 + r() * 0.15) }));
    group.add(instanced(new THREE.DodecahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ flatShading: true, roughness: 1 }), rocks));
  }
  if (def.trackId === 'city') {
    const winTex = canvasTex(64, 128, (g, w, h) => {
      g.fillStyle = '#0b0f1c'; g.fillRect(0, 0, w, h);
      for (let y = 4; y < h; y += 8) for (let x = 4; x < w; x += 8) if (Math.random() < 0.5) { g.fillStyle = ['#ffd98a', '#9fe8ff', '#ffffff', '#ff9ff0'][Math.floor(Math.random() * 4)]; g.fillRect(x, y, 4, 5); }
    }, true);
    const bm = new THREE.MeshStandardMaterial({ color: 0x252b3b, map: winTex, emissive: 0xffffff, emissiveMap: winTex, emissiveIntensity: 1.2, roughness: 0.5, metalness: 0.3 });
    const blds = place(420, hw + 16, 320, (p) => { const h = 20 + r() * 120; return { x: p.x, y: p.y + h / 2, z: p.z, sx: 12 + r() * 18, sy: h, sz: 12 + r() * 18, ry: 0 }; });
    group.add(instanced(new THREE.BoxGeometry(1, 1, 1), bm, blds, false));
    // street lights
    const lamps = [];
    for (let i = 0; i < N; i += 14) { const s = S[i]; for (const sg of [1, -1]) { const p = s.c.clone().addScaledVector(s.L, sg * (hw + 4)); lamps.push({ x: p.x, y: p.y, z: p.z }); } }
    const pole = new THREE.CylinderGeometry(0.15, 0.2, 9, 6); pole.translate(0, 4.5, 0);
    group.add(instanced(pole, new THREE.MeshStandardMaterial({ color: 0x555a66 }), lamps, false));
    const bulb = new THREE.SphereGeometry(0.6, 10, 8); bulb.translate(0, 9, 0);
    group.add(instanced(bulb, new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffd9a0, emissiveIntensity: 3 }), lamps, false));
    const glowG = new THREE.CircleGeometry(6, 20); glowG.rotateX(-Math.PI / 2); glowG.translate(0, 0.1, 0);
    group.add(instanced(glowG, new THREE.MeshBasicMaterial({ color: 0xffc070, transparent: true, opacity: 0.18, depthWrite: false, blending: THREE.AdditiveBlending }), lamps.map(l => { const ni = def.nearest(new V(l.x, 0, l.z), -1); const s = S[ni]; const d = new V(l.x, 0, l.z).sub(s.c); d.y = 0; return { x: l.x - d.x * 0.25, y: s.c.y + 0.05, z: l.z - d.z * 0.25 }; }), false));
  }
  // grandstand near the start
  {
    const s = S[Math.floor(N * 0.97)]; const st = new THREE.Group();
    for (let k = 0; k < 7; k++) { const b = new THREE.Mesh(new THREE.BoxGeometry(60, 1 + k * 1.2, 2.4), new THREE.MeshStandardMaterial({ color: 0x9a9a9a })); b.position.set(0, (1 + k * 1.2) / 2, k * 2.4); b.receiveShadow = true; st.add(b); }
    const ppl = []; for (let k = 0; k < 7; k++) for (let i = 0; i < 52; i++) if (r() < 0.8) ppl.push({ x: -29 + i * 1.1, y: 1 + k * 1.2 + 0.55, z: k * 2.4, c: new THREE.Color().setHSL(r(), 0.65, 0.45) });
    st.add(instanced(new THREE.BoxGeometry(0.55, 1.1, 0.4), new THREE.MeshStandardMaterial(), ppl, false));
    const roof = new THREE.Mesh(new THREE.BoxGeometry(62, 0.4, 20), new THREE.MeshStandardMaterial({ color: 0xeeeeee, metalness: 0.3 })); roof.position.set(0, 14, 7); roof.castShadow = true; st.add(roof);
    const p = s.c.clone().addScaledVector(s.L, -(hw + 14)); p.y = s.c.y - 0.5;
    st.position.copy(p); group.add(st);
    st.lookAt(new V(s.c.x, p.y, s.c.z)); st.rotateY(Math.PI);
  }

  const boxes = def.boxes.map(p => { const m = itemBoxMesh(); m.position.copy(p); group.add(m); return m; });
  return { group, L, pads: [], boxes, goalVis: [], cheer() {}, update(dt, t) { if (waterN) waterN.offset.set(t * 0.004, t * 0.0025); } };
}
