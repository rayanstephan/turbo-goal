// 3D vehicle models. Forward is +Z and the group origin is the car's physics centre
// (about 1 m above the ground). The Racer uses a real car model (models/ferrari.glb,
// "Ferrari 458 Italia" by vicent091036, CC BY 4.0, via the three.js examples). The other
// vehicles are modelled here from smooth lofted panels with proper tyres, rims and lights.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';

const V3 = THREE.Vector3;
const M = {};
function mat(key, make) { return M[key] || (M[key] = make()); }
const std = (o) => new THREE.MeshStandardMaterial(o);
const tyreM = (k) => mat('tyre' + k, () => std({ color: 0x1a1a1a, roughness: 0.92, metalness: 0, bumpMap: treadTex(k), bumpScale: 6, map: treadTex(k), side: THREE.DoubleSide }));
const chrome = () => mat('chrome', () => std({ color: 0xe8ebef, metalness: 1, roughness: 0.12 }));
const alu = () => mat('alu', () => std({ color: 0xc9ced4, metalness: 0.9, roughness: 0.32, side: THREE.DoubleSide }));
const steelRim = () => mat('steel', () => std({ color: 0xd3d6da, metalness: 0.75, roughness: 0.38, side: THREE.DoubleSide }));
const darkRim = () => mat('drim', () => std({ color: 0x2a2c30, metalness: 0.7, roughness: 0.4, side: THREE.DoubleSide }));
const plastic = () => mat('plastic', () => std({ color: 0x18191b, roughness: 0.7, metalness: 0.05 }));
const rubber = () => mat('rubber', () => std({ color: 0x0f0f10, roughness: 0.95 }));
const metalDark = () => mat('mdark', () => std({ color: 0x3a3d42, roughness: 0.45, metalness: 0.8 }));
const brakeM = () => mat('brake', () => std({ color: 0x8a8d91, roughness: 0.35, metalness: 0.9 }));
const grille = () => mat('grille', () => std({ color: 0x0c0c0d, roughness: 0.5, metalness: 0.4 }));
const white = () => mat('white', () => std({ color: 0xf2f2f0, roughness: 0.35, metalness: 0.1 }));
const glass = () => mat('glass', () => new THREE.MeshPhysicalMaterial({ color: 0x0b1118, metalness: 0.1, roughness: 0.04, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 1.4 }));
const bubble = () => mat('bubble', () => new THREE.MeshPhysicalMaterial({ color: 0x9fc4dd, metalness: 0, roughness: 0.02, transparent: true, opacity: 0.38, clearcoat: 1, envMapIntensity: 1.6, depthWrite: false }));
const lens = () => mat('lens', () => new THREE.MeshPhysicalMaterial({ color: 0xffffff, emissive: 0xfff4dc, emissiveIntensity: 1.8, roughness: 0.05, clearcoat: 1 }));
const tailM = () => mat('tail', () => new THREE.MeshPhysicalMaterial({ color: 0x8a0606, emissive: 0xff1a12, emissiveIntensity: 1.1, roughness: 0.1, clearcoat: 1 }));
const amber = () => mat('amber', () => new THREE.MeshPhysicalMaterial({ color: 0xff9a1a, emissive: 0xff7a00, emissiveIntensity: 0.6, roughness: 0.1, clearcoat: 1 }));
const plate = () => mat('plate', () => std({ color: 0xf4f1e6, roughness: 0.5 }));
const suit = () => mat('suit', () => std({ color: 0x1d1f24, roughness: 0.8 }));

function paint(color, opts = {}) {
  return new THREE.MeshPhysicalMaterial({
    color, metalness: opts.metal ?? 0.55, roughness: opts.rough ?? 0.32, clearcoat: 1, clearcoatRoughness: 0.06,
    envMapIntensity: 0.75,
  });
}

// ------------------------------------------------------------------ textures
const TEX = {};
function treadTex(kind) {
  if (TEX[kind]) return TEX[kind];
  const c = document.createElement('canvas'); c.width = 1024; c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#2a2a2a'; g.fillRect(0, 0, 1024, 128);
  // sidewalls a touch smoother, tread band in the middle (v 0.3 .. 0.7)
  g.fillStyle = '#323232'; g.fillRect(0, 0, 1024, 34); g.fillRect(0, 94, 1024, 34);
  g.fillStyle = '#0a0a0a';
  if (kind === 'road') {
    for (const y of [50, 63, 76]) g.fillRect(0, y, 1024, 4);
    for (let i = 0; i < 64; i++) { const x = i * 16; g.fillRect(x, 38, 3, 12); g.fillRect(x + 8, 80, 3, 12); }
  } else if (kind === 'at') {
    for (let i = 0; i < 36; i++) {
      const x = i * 1024 / 36;
      g.fillRect(x, 36, 6, 56);
      g.fillRect(x + 6, (i % 2 ? 52 : 70), 24, 6);
      g.fillRect(x + 14, 36, 4, 10 + (i % 2) * 6); g.fillRect(x + 14, 82 - (i % 2) * 6, 4, 12);
    }
    g.fillStyle = '#181818';
    for (let i = 0; i < 36; i++) { const x = i * 1024 / 36 + 12; g.fillRect(x, 26, 10, 10); g.fillRect(x, 92, 10, 10); }
  } else if (kind === 'mud') {
    for (let i = 0; i < 22; i++) {
      const x = i * 1024 / 22;
      g.save(); g.translate(x, 64);
      g.beginPath(); g.moveTo(0, -34); g.lineTo(22, -2); g.lineTo(22, 2); g.lineTo(0, 34); g.lineTo(14, 34); g.lineTo(36, 2); g.lineTo(36, -2); g.lineTo(14, -34); g.closePath();
      g.fill(); g.restore();
    }
    g.fillStyle = '#1b1b1b'; for (let i = 0; i < 22; i++) { const x = i * 1024 / 22 + 30; g.fillRect(x, 4, 16, 28); g.fillRect(x, 96, 16, 28); }
  } else { // slick
    g.fillStyle = '#262626'; g.fillRect(0, 34, 1024, 60);
  }
  // sidewall lettering hint
  g.fillStyle = '#3c3c3c'; for (let i = 0; i < 8; i++) { g.fillRect(i * 128 + 20, 10, 60, 6); g.fillRect(i * 128 + 84, 112, 60, 6); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.anisotropy = 4;
  return TEX[kind] = t;
}

// ------------------------------------------------------------------ geometry helpers
const DEF = { w: 1, y0: 0, y1: 1, n: 4, tb: 1, bb: 1, x: 0 };
function cr(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}
// A lofted panel: a series of rounded (superellipse) cross sections along Z.
// st: [{z, w (half width), y0, y1, n (boxiness, 2 = round), tb (top width factor), bb (bottom width factor)}]
function shell(st, mtl, { seg = 5, ring = 40, lin = false, caps = true } = {}) {
  const g = new THREE.Group();
  const n = st.length;
  const get = (i, k) => { const s = st[Math.max(0, Math.min(n - 1, i))]; return s[k] ?? DEF[k]; };
  const sample = (i, f) => {
    const o = {};
    for (const k of ['z', 'w', 'y0', 'y1', 'n', 'tb', 'bb', 'x']) o[k] = lin ? get(i, k) + (get(i + 1, k) - get(i, k)) * f : cr(get(i - 1, k), get(i, k), get(i + 1, k), get(i + 2, k), f);
    return o;
  };
  const ringPts = (s) => {
    const pts = [];
    const b = (s.y1 - s.y0) / 2, cy = (s.y1 + s.y0) / 2, e = 2 / Math.max(1.2, s.n);
    for (let i = 0; i < ring; i++) {
      const t = i / ring * Math.PI * 2;
      const c = Math.cos(t), sn = Math.sin(t);
      const ux = Math.sign(c) * Math.pow(Math.abs(c), e), uy = Math.sign(sn) * Math.pow(Math.abs(sn), e);
      const wf = uy > 0 ? 1 + (s.tb - 1) * uy : 1 + (s.bb - 1) * -uy;
      pts.push(new V3(s.x + ux * s.w * wf, cy + uy * b, s.z));
    }
    return pts;
  };
  const strips = [];
  if (lin) { for (let i = 0; i < n - 1; i++) strips.push([sample(i, 0), sample(i, 1)]); }
  else { const arr = []; for (let i = 0; i < n - 1; i++) for (let j = 0; j < seg; j++) arr.push(sample(i, j / seg)); arr.push(sample(n - 2, 1)); strips.push(arr); }
  const addStrip = (secs) => {
    const rings = secs.map(ringPts);
    const geo = new THREE.BufferGeometry();
    const P = [], I = [];
    rings.forEach(r => r.forEach(p => P.push(p.x, p.y, p.z)));
    for (let a = 0; a < rings.length - 1; a++) for (let i = 0; i < ring; i++) {
      const i2 = (i + 1) % ring, A = a * ring + i, B = a * ring + i2, C = (a + 1) * ring + i, D = (a + 1) * ring + i2;
      I.push(A, C, B, B, C, D);
    }
    geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); geo.setIndex(I);
    orient(geo, rings[0][0], rings[0][Math.floor(ring / 2)]);
    const m = new THREE.Mesh(geo, mtl); m.castShadow = true; m.receiveShadow = true; g.add(m);
    return rings;
  };
  let first = null, last = null;
  for (const s of strips) { const r = addStrip(s); first = first || r[0]; last = r[r.length - 1]; }
  if (caps) for (const [r, other] of [[first, last], [last, first]]) {
    const c = r.reduce((a, p) => a.add(p), new V3()).multiplyScalar(1 / r.length);
    const P = [c.x, c.y, c.z], I = [];
    r.forEach(p => P.push(p.x, p.y, p.z));
    for (let i = 0; i < ring; i++) I.push(0, 1 + i, 1 + (i + 1) % ring);
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); geo.setIndex(I);
    geo.computeVertexNormals();
    const nz = geo.attributes.normal.getZ(0), out = Math.sign(r[0].z - other[0].z) || 1;
    if (nz * out < 0) { flipIdx(geo); geo.computeVertexNormals(); }
    const m = new THREE.Mesh(geo, mtl); m.castShadow = true; g.add(m);
  }
  return g;
}
function flipIdx(geo) { const a = geo.index.array; for (let i = 0; i < a.length; i += 3) { const t = a[i + 1]; a[i + 1] = a[i + 2]; a[i + 2] = t; } geo.index.needsUpdate = true; }
function orient(geo, pRight, pLeft) {
  geo.computeVertexNormals();
  // vertex 0 sits on the +x side of the first ring: its normal should point that way
  const nx = geo.attributes.normal.getX(0);
  if (nx * Math.sign(pRight.x - pLeft.x) < 0) { flipIdx(geo); geo.computeVertexNormals(); }
}

function mesh(geo, m, x = 0, y = 0, z = 0) { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; return o; }
function box(w, h, l, m, x = 0, y = 0, z = 0) { return mesh(new THREE.BoxGeometry(w, h, l), m, x, y, z); }
function rbox(w, h, l, r, m, x = 0, y = 0, z = 0) {
  const s = new THREE.Shape(), hl = l / 2, hh = h / 2;
  r = Math.min(r, hh * 0.99, hl * 0.99, w / 2 * 0.99);
  s.moveTo(-hl + r, -hh); s.lineTo(hl - r, -hh); s.quadraticCurveTo(hl, -hh, hl, -hh + r);
  s.lineTo(hl, hh - r); s.quadraticCurveTo(hl, hh, hl - r, hh); s.lineTo(-hl + r, hh);
  s.quadraticCurveTo(-hl, hh, -hl, hh - r); s.lineTo(-hl, -hh + r); s.quadraticCurveTo(-hl, -hh, -hl + r, -hh);
  const d = Math.max(0.001, w - r * 2);
  const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: true, bevelThickness: r, bevelSize: r * 0.92, bevelSegments: 3, curveSegments: 5 });
  g.translate(0, 0, -d / 2); g.rotateY(Math.PI / 2);
  return mesh(g, m, x, y, z);
}
// a disc facing along z (lights, lamps)
function lamp(r, depth, m, x, y, z) { return mesh(new THREE.CylinderGeometry(r, r, depth, 20).rotateX(Math.PI / 2), m, x, y, z); }
// a bar between two points
function strut(a, b, tx, ty, m) {
  a = new V3(...a); b = new V3(...b);
  const len = a.distanceTo(b);
  const o = new THREE.Mesh(new THREE.BoxGeometry(tx, ty, len), m);
  o.position.copy(a).add(b).multiplyScalar(0.5); o.lookAt(b); o.castShadow = true; return o;
}
function rod(a, b, r, m) {
  a = new V3(...a); b = new V3(...b);
  const o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, a.distanceTo(b), 10), m);
  o.position.copy(a).add(b).multiplyScalar(0.5);
  o.quaternion.setFromUnitVectors(new V3(0, 1, 0), b.clone().sub(a).normalize()); o.castShadow = true; return o;
}
function tube(points, r, m, closed = false, seg = 48) {
  const curve = new THREE.CatmullRomCurve3(points.map(p => new V3(...p)), closed, 'catmullrom', 0.2);
  return mesh(new THREE.TubeGeometry(curve, seg, r, 10, closed), m);
}
// mirror an object across x = 0 (works for parts placed with lookAt / quaternions too)
function mirrorX(o) {
  const c = o.clone();
  o.updateMatrix();
  const mm = new THREE.Matrix4().makeScale(-1, 1, 1).multiply(o.matrix);
  mm.decompose(c.position, c.quaternion, c.scale);
  return c;
}
function pair(parent, o) { parent.add(o, mirrorX(o)); }

// thin airfoil panel: chord along z, span along x, thickness y
function airfoil(span, chordRoot, chordTip, thick, m, sweep = 0) {
  const s = new THREE.Shape();
  const N = 16, pts = [];
  for (let i = 0; i <= N; i++) { const t = i / N; const x = (1 - Math.cos(t * Math.PI)) / 2; const y = thick * 5 * (0.2969 * Math.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x ** 3 - 0.1015 * x ** 4); pts.push([x, y]); }
  s.moveTo(0, 0); pts.forEach(([x, y]) => s.lineTo(x, y)); for (let i = N; i >= 0; i--) s.lineTo(pts[i][0], -pts[i][1] * 0.6);
  const g = new THREE.ExtrudeGeometry(s, { depth: span, bevelEnabled: false, curveSegments: 2, steps: 8 });
  // shape x = chord (0 front .. 1 back), shape y = thickness, extrude z = span
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const cx = p.getX(i), ty = p.getY(i), sz = p.getZ(i) / span; // 0..1 along span
    const k = Math.abs(sz - 0.5) * 2;
    const chord = chordRoot + (chordTip - chordRoot) * k;
    p.setXYZ(i, (sz - 0.5) * span, ty * chord, chord * 0.5 - cx * chord - k * sweep);
  }
  g.computeVertexNormals();
  const o = mesh(g, m); o.material.side = THREE.DoubleSide; return o;
}

// ------------------------------------------------------------------ wheels
// style: { rim: 'steel'|'alloy'|'black'|'beadlock', tread: 'road'|'at'|'mud'|'slick', rimK, spokes }
function wheel(r, w, x, y, z, front, style = {}) {
  const pivot = new THREE.Group(); pivot.position.set(x, y, z);
  const spin = new THREE.Group(); pivot.add(spin);
  const face = new THREE.Group(); spin.add(face);
  if (x < 0) face.scale.x = -1; // rim faces outward on both sides
  const rimR = r * (style.rimK ?? 0.62);
  // tyre: lathe of a rounded section, axis along x
  const sh = Math.min(w * 0.28, (r - rimR) * 0.5);
  const prof = [];
  const hw = w / 2;
  prof.push(new THREE.Vector2(rimR * 0.98, -hw * 0.92));
  prof.push(new THREE.Vector2(rimR + (r - rimR) * 0.5, -hw));
  for (let i = 0; i <= 6; i++) { const a = -Math.PI / 2 + i / 6 * Math.PI / 2; prof.push(new THREE.Vector2(r - sh + Math.cos(a) * sh, -hw + sh + Math.sin(a) * sh)); }
  for (let i = 0; i <= 6; i++) { const a = i / 6 * Math.PI / 2; prof.push(new THREE.Vector2(r - sh + Math.cos(a) * sh, hw - sh + Math.sin(a) * sh)); }
  prof.push(new THREE.Vector2(rimR + (r - rimR) * 0.5, hw));
  prof.push(new THREE.Vector2(rimR * 0.98, hw * 0.92));
  const tg = new THREE.LatheGeometry(prof, 48); tg.rotateZ(-Math.PI / 2);
  face.add(mesh(tg, tyreM(style.tread || 'road')));
  const rm = style.rim === 'steel' ? steelRim() : style.rim === 'black' ? darkRim() : alu();
  // rim barrel + dished face
  const barrel = new THREE.LatheGeometry([new THREE.Vector2(rimR, -hw * 0.9), new THREE.Vector2(rimR * 0.95, -hw * 0.8), new THREE.Vector2(rimR * 0.95, hw * 0.8), new THREE.Vector2(rimR, hw * 0.9)], 32);
  barrel.rotateZ(-Math.PI / 2); face.add(mesh(barrel, rm));
  const fz = hw * 0.55; // face plane offset toward the outside
  if (style.rim === 'steel') {
    const dish = new THREE.LatheGeometry([new THREE.Vector2(0.001, fz), new THREE.Vector2(rimR * 0.3, fz), new THREE.Vector2(rimR * 0.42, fz - 0.05), new THREE.Vector2(rimR * 0.78, fz - 0.06), new THREE.Vector2(rimR * 0.9, fz + 0.02), new THREE.Vector2(rimR, hw * 0.88)], 36);
    dish.rotateZ(-Math.PI / 2); face.add(mesh(dish, rm));
    const holeG = new THREE.CircleGeometry(rimR * 0.1, 14); holeG.rotateY(Math.PI / 2);
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; face.add(mesh(holeG, rubber(), fz - 0.045, Math.cos(a) * rimR * 0.6, Math.sin(a) * rimR * 0.6)); }
    const cap = mesh(new THREE.CylinderGeometry(rimR * 0.2, rimR * 0.24, 0.06, 20).rotateZ(Math.PI / 2), chrome(), fz + 0.02, 0, 0); face.add(cap);
    const nutG = new THREE.CylinderGeometry(0.022, 0.022, 0.05, 6); nutG.rotateZ(Math.PI / 2);
    for (let i = 0; i < 6; i++) { const a = (i + 0.5) / 6 * Math.PI * 2; face.add(mesh(nutG, chrome(), fz + 0.01, Math.cos(a) * rimR * 0.36, Math.sin(a) * rimR * 0.36)); }
  } else {
    const spokes = style.spokes || 5;
    face.add(mesh(new THREE.CylinderGeometry(rimR * 0.22, rimR * 0.26, 0.08, 20).rotateZ(Math.PI / 2), rm, fz, 0, 0));
    for (let i = 0; i < spokes; i++) {
      const a = i / spokes * Math.PI * 2;
      for (const d of [-0.07, 0.07]) {
        const sp = new THREE.Mesh(new THREE.BoxGeometry(0.05, rimR * 0.8, rimR * 0.13), rm);
        sp.position.set(fz - 0.02, Math.cos(a + d) * rimR * 0.56, Math.sin(a + d) * rimR * 0.56); sp.rotation.x = -(a + d); face.add(sp);
      }
    }
    const lip = new THREE.Mesh(new THREE.TorusGeometry(rimR * 0.97, 0.025, 6, 40), rm); lip.rotation.y = Math.PI / 2; lip.position.x = hw * 0.85; face.add(lip);
    face.add(mesh(new THREE.CylinderGeometry(rimR * 0.11, rimR * 0.11, 0.1, 16).rotateZ(Math.PI / 2), chrome(), fz + 0.02, 0, 0));
    if (style.rim === 'beadlock') for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; face.add(mesh(new THREE.SphereGeometry(0.03, 6, 4), chrome(), hw * 0.9, Math.cos(a) * rimR * 0.92, Math.sin(a) * rimR * 0.92)); }
    // brake disc behind the spokes
    face.add(mesh(new THREE.CylinderGeometry(rimR * 0.78, rimR * 0.78, 0.05, 28).rotateZ(Math.PI / 2), brakeM(), -hw * 0.1, 0, 0));
  }
  pivot.userData = { spin, front, r };
  return pivot;
}

function flame(x, y, z, s = 1) {
  const g = new THREE.Group();
  const outer = new THREE.Mesh(new THREE.ConeGeometry(0.28 * s, 1.6 * s, 10, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xff7a1a, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }));
  outer.rotation.x = -Math.PI / 2; outer.position.z = -0.8 * s;
  const inner = new THREE.Mesh(new THREE.ConeGeometry(0.14 * s, 1.0 * s, 8, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xfff2a8, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false }));
  inner.rotation.x = -Math.PI / 2; inner.position.z = -0.5 * s;
  g.add(outer, inner); g.position.set(x, y, z); g.visible = false;
  return g;
}

// ------------------------------------------------------------------ the real car model
let carGLB = null, loadP = null;
export function loadVehicleModels(base = './') {
  if (loadP) return loadP;
  const draco = new DRACOLoader(); draco.setDecoderPath(base + 'vendor/addons/libs/draco/gltf/');
  const loader = new GLTFLoader(); loader.setDRACOLoader(draco);
  loadP = loader.loadAsync(base + 'models/ferrari.glb').then(g => { carGLB = g.scene; }).catch(e => { console.warn('car model failed to load, using built-in model', e); });
  return loadP;
}

function racerFromModel(body, P, wheels, flames) {
  const S = 1.13, GROUND = -1.0, ZOFF = 0.17;
  const car = carGLB.clone(true);
  const holder = new THREE.Group(); holder.rotation.y = Math.PI; holder.scale.setScalar(S); holder.position.set(0, GROUND, ZOFF * S);
  const glassM = mat('fglass', () => new THREE.MeshPhysicalMaterial({ color: 0x10161c, metalness: 0.2, roughness: 0.03, transparent: true, opacity: 0.55, clearcoat: 1, envMapIntensity: 1.3, depthWrite: false }));
  const detail = mat('fdetail', () => std({ color: 0xd6d9dd, metalness: 1, roughness: 0.25 }));
  car.traverse(o => {
    if (!o.isMesh) return;
    o.castShadow = true;
    const n = o.name;
    if (n === 'body') o.material = P;
    else if (n === 'glass') o.material = glassM;
    else if (n.startsWith('rim_') || n === 'trim') o.material = detail;
  });
  holder.add(car);
  body.add(holder);
  body.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(body.matrixWorld).invert();
  for (const name of ['wheel_fl', 'wheel_fr', 'wheel_rl', 'wheel_rr']) {
    const w = car.getObjectByName(name);
    if (!w) continue;
    const p = new V3(); w.getWorldPosition(p); p.applyMatrix4(inv);
    const pivot = new THREE.Group(); pivot.position.copy(p);
    const spin = new THREE.Group(); pivot.add(spin);
    const inner = new THREE.Group(); inner.rotation.y = Math.PI; inner.scale.setScalar(S); spin.add(inner);
    w.parent.remove(w); w.position.set(0, 0, 0); inner.add(w);
    pivot.userData = { spin, front: name[6] === 'f', r: 0.358 * S };
    wheels.push(pivot); body.add(pivot);
  }
  flames.push(flame(0.42, -0.62, -2.55), flame(-0.42, -0.62, -2.55));
}

// ------------------------------------------------------------------ vehicle builders
function buildRacerProcedural(body, P, W, flames) {
  body.add(shell([
    { z: 2.35, w: 0.9, y0: -0.7, y1: -0.45, n: 3, bb: 0.95 },
    { z: 2.0, w: 1.12, y0: -0.78, y1: -0.25, n: 4 },
    { z: 0.8, w: 1.16, y0: -0.8, y1: -0.05, n: 5 },
    { z: -1.2, w: 1.18, y0: -0.8, y1: 0.0, n: 5 },
    { z: -2.2, w: 1.08, y0: -0.72, y1: -0.05, n: 4 },
    { z: -2.4, w: 0.95, y0: -0.6, y1: -0.15, n: 3 },
  ], P));
  body.add(shell([
    { z: 0.85, w: 0.78, y0: -0.12, y1: -0.05, tb: 0.8, n: 3 },
    { z: 0.0, w: 0.82, y0: -0.12, y1: 0.48, tb: 0.75, n: 3 },
    { z: -0.9, w: 0.82, y0: -0.12, y1: 0.46, tb: 0.75, n: 3 },
    { z: -1.95, w: 0.75, y0: -0.12, y1: -0.02, tb: 0.8, n: 3 },
  ], glass()));
  pair(body, rbox(0.36, 0.1, 0.06, 0.03, lens(), 0.72, -0.4, 2.2)); pair(body, rbox(0.4, 0.1, 0.06, 0.03, tailM(), 0.75, -0.3, -2.3));
  const ws = { rim: 'alloy', tread: 'road' };
  W(0.43, 0.32, 0.92, -0.57, 1.4, true, ws); W(0.43, 0.32, -0.92, -0.57, 1.4, true, ws);
  W(0.45, 0.38, 0.92, -0.55, -1.35, false, ws); W(0.45, 0.38, -0.92, -0.55, -1.35, false, ws);
  flames.push(flame(0.42, -0.62, -2.45), flame(-0.42, -0.62, -2.45));
}

// Toyota LandCruiser 105 series: boxy 4x4 with a silver bullbar, side steps, steel wheels and AT tyres.
function buildCruiser(body, P, W, flames) {
  // lower body (bonnet / beltline level), wheels show below it
  body.add(shell([
    { z: 2.5, w: 0.98, y0: -0.3, y1: 0.06, n: 9, tb: 0.97 },
    { z: 2.42, w: 1.02, y0: -0.34, y1: 0.14, n: 10, tb: 0.98 },
    { z: 1.15, w: 1.03, y0: -0.34, y1: 0.2, n: 10, tb: 0.98 },
    { z: -2.38, w: 1.03, y0: -0.34, y1: 0.22, n: 10, tb: 0.98 },
    { z: -2.48, w: 1.0, y0: -0.3, y1: 0.2, n: 9, tb: 0.97 },
  ], P, { lin: true }));
  // sills between the wheels, underbody
  pair(body, box(0.06, 0.3, 1.9, P, 1.0, -0.47, 0.06));
  body.add(box(1.9, 0.2, 1.9, metalDark(), 0, -0.55, 0.06));
  body.add(box(1.7, 0.25, 5.0, metalDark(), 0, -0.45, 0.0));
  // greenhouse (glass) with painted roof
  body.add(shell([
    { z: 1.12, w: 0.97, y0: 0.18, y1: 0.24, n: 10, tb: 0.95 },
    { z: 0.45, w: 0.93, y0: 0.18, y1: 0.88, n: 10, tb: 0.9 },
    { z: -2.34, w: 0.94, y0: 0.18, y1: 0.9, n: 10, tb: 0.91 },
    { z: -2.44, w: 0.94, y0: 0.18, y1: 0.86, n: 10, tb: 0.91 },
  ], glass(), { lin: true }));
  body.add(shell([
    { z: 0.5, w: 0.86, y0: 0.86, y1: 0.9, n: 10 },
    { z: 0.42, w: 0.875, y0: 0.84, y1: 0.95, n: 10 },
    { z: -2.38, w: 0.885, y0: 0.84, y1: 0.97, n: 10 },
    { z: -2.47, w: 0.88, y0: 0.82, y1: 0.93, n: 10 },
  ], P, { lin: true }));
  // pillars
  pair(body, strut([0.955, 0.2, 1.12], [0.86, 0.88, 0.46], 0.07, 0.09, P));
  for (const z of [-0.32, -1.42]) pair(body, strut([0.94, 0.2, z], [0.86, 0.88, z], 0.05, 0.12, plastic()));
  pair(body, strut([0.95, 0.2, -2.42], [0.875, 0.88, -2.42], 0.06, 0.12, P));
  body.add(box(1.7, 0.08, 0.05, P, 0, 0.17, -2.46));
  // roof rails
  pair(body, box(0.05, 0.05, 2.5, plastic(), 0.72, 1.0, -1.0));
  for (const z of [0.1, -2.1]) pair(body, box(0.08, 0.06, 0.12, plastic(), 0.72, 0.97, z));
  // door seams and handles
  for (const z of [1.0, -0.33, -1.45]) pair(body, box(0.01, 0.52, 0.012, plastic(), 1.033, -0.07, z));
  pair(body, box(0.01, 0.02, 3.6, plastic(), 1.034, -0.3, -0.5));
  for (const z of [0.12, -1.18]) pair(body, box(0.03, 0.04, 0.16, chrome(), 1.04, 0.08, z));
  // mirrors (chrome, as in the photo)
  pair(body, rbox(0.1, 0.22, 0.3, 0.05, chrome(), 1.12, 0.38, 0.92));
  pair(body, box(0.2, 0.04, 0.05, plastic(), 1.03, 0.32, 0.98));
  // grille, badge, lights
  body.add(box(1.0, 0.3, 0.04, grille(), 0, -0.05, 2.52));
  for (let i = 0; i < 4; i++) body.add(box(1.0, 0.02, 0.05, chrome(), 0, -0.17 + i * 0.08, 2.535));
  const badge = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.012, 6, 20), chrome()); badge.scale.set(1.3, 1, 1); badge.position.set(0, -0.02, 2.56); body.add(badge);
  pair(body, rbox(0.4, 0.22, 0.08, 0.03, lens(), 0.73, -0.02, 2.5));
  pair(body, box(0.18, 0.08, 0.06, amber(), 0.78, -0.2, 2.49));
  pair(body, box(0.04, 0.08, 0.14, amber(), 1.03, -0.1, 2.2));
  pair(body, rbox(0.12, 0.5, 0.06, 0.02, tailM(), 0.93, 0.0, -2.5));
  body.add(box(0.5, 0.2, 0.02, plate(), 0, -0.12, -2.51));
  body.add(box(0.5, 0.2, 0.02, plate(), 0, -0.53, 2.81));
  // rear bumper
  body.add(rbox(2.0, 0.24, 0.3, 0.06, plastic(), 0, -0.45, -2.5));
  // silver bullbar: bumper plate plus a hoop around the grille and lights
  body.add(rbox(2.06, 0.32, 0.36, 0.06, alu(), 0, -0.48, 2.62));
  body.add(box(0.6, 0.12, 0.12, plastic(), 0, -0.32, 2.8));
  pair(body, box(0.16, 0.08, 0.06, amber(), 0.62, -0.42, 2.81));
  const bar = alu();
  body.add(tube([[-0.58, -0.32, 2.72], [-0.58, 0.12, 2.72], [-0.5, 0.26, 2.68], [0, 0.28, 2.66], [0.5, 0.26, 2.68], [0.58, 0.12, 2.72], [0.58, -0.32, 2.72]], 0.045, bar));
  pair(body, tube([[0.58, 0.12, 2.72], [0.75, 0.16, 2.7], [0.95, 0.12, 2.66], [1.0, -0.32, 2.6]], 0.04, bar, false, 24));
  body.add(rod([-0.3, -0.32, 2.72], [-0.3, 0.27, 2.67], 0.035, bar)); body.add(rod([0.3, -0.32, 2.72], [0.3, 0.27, 2.67], 0.035, bar));
  // side steps
  pair(body, rbox(0.3, 0.06, 2.0, 0.02, alu(), 1.12, -0.6, 0.07));
  pair(body, box(0.14, 0.04, 0.08, metalDark(), 1.0, -0.6, 0.6));
  pair(body, box(0.14, 0.04, 0.08, metalDark(), 1.0, -0.6, -0.5));
  // wheel arch flares
  for (const z of [1.55, -1.42]) {
    const fl = new THREE.Mesh(new THREE.TorusGeometry(0.52, 0.06, 6, 20, Math.PI), plastic());
    fl.rotation.y = Math.PI / 2; fl.position.set(1.02, -0.5, z); fl.scale.set(1, 1, 1.6); fl.castShadow = true;
    pair(body, fl);
  }
  // mud flaps, exhaust
  for (const z of [0.98, -2.05]) pair(body, box(0.02, 0.3, 0.28, rubber(), 0.95, -0.62, z));
  body.add(rod([-0.55, -0.68, -2.3], [-0.55, -0.68, -2.62], 0.04, metalDark()));
  const ws = { rim: 'steel', tread: 'at', rimK: 0.52 };
  for (const x of [0.87, -0.87]) { W(0.44, 0.36, x, -0.56, 1.55, true, ws); W(0.44, 0.36, x, -0.56, -1.42, false, ws); }
  flames.push(flame(-0.55, -0.68, -2.7, 0.9));
}

// American-style school bus with a nose bonnet, window rows, black rub rails and a white roof.
function buildBus(body, P, W, flames) {
  const G = -1.17;
  // passenger box
  body.add(shell([
    { z: 2.0, w: 1.5, y0: -0.75, y1: 1.62, n: 12, tb: 0.94 },
    { z: -3.15, w: 1.5, y0: -0.75, y1: 1.62, n: 12, tb: 0.94 },
    { z: -3.25, w: 1.47, y0: -0.72, y1: 1.58, n: 12, tb: 0.94 },
  ], P, { lin: true }));
  // white roof
  body.add(shell([{ z: 2.02, w: 1.38, y0: 1.5, y1: 1.72, n: 6 }, { z: -3.2, w: 1.38, y0: 1.5, y1: 1.72, n: 6 }], white(), { lin: true }));
  // bonnet
  body.add(shell([
    { z: 3.25, w: 1.0, y0: -0.6, y1: 0.35, n: 6, tb: 0.9 },
    { z: 3.05, w: 1.08, y0: -0.62, y1: 0.52, n: 7, tb: 0.85 },
    { z: 2.05, w: 1.15, y0: -0.62, y1: 0.66, n: 7, tb: 0.85 },
  ], P));
  // fenders, grille, headlights, bumper
  pair(body, rbox(0.32, 0.5, 1.4, 0.15, plastic(), 1.18, -0.22, 2.55));
  body.add(box(1.5, 0.6, 0.06, grille(), 0, -0.05, 3.27));
  for (let i = 0; i < 6; i++) body.add(box(1.4, 0.025, 0.07, chrome(), 0, -0.3 + i * 0.1, 3.29));
  pair(body, lamp(0.15, 0.08, lens(), 1.18, 0.16, 2.95));
  body.add(rbox(3.08, 0.4, 0.3, 0.1, plastic(), 0, -0.7, 3.4));
  // windows: dark band with pillars
  pair(body, box(0.02, 0.72, 4.9, glass(), 1.505, 0.92, -0.65));
  for (let i = 0; i <= 8; i++) pair(body, box(0.03, 0.74, 0.1, P, 1.51, 0.92, 1.8 - i * 0.6));
  body.add(box(2.7, 0.95, 0.03, glass(), 0, 0.82, 2.02));
  body.add(box(0.08, 0.95, 0.06, P, 0, 0.82, 2.03));
  body.add(box(2.4, 0.7, 0.03, glass(), 0, 0.95, -3.26));
  body.add(box(0.06, 1.9, 0.02, plastic(), 0, 0.3, -3.27));
  // rub rails
  for (const y of [0.42, -0.05, -0.5]) pair(body, box(0.04, 0.08, 5.3, rubber(), 1.52, y, -0.6));
  // warning lamps and stop arm
  for (const z of [2.04, -3.28]) for (const x of [0.5, -0.5, 1.15, -1.15]) body.add(lamp(0.1, 0.06, Math.abs(x) > 1 ? tailM() : amber(), x, 1.45, z + Math.sign(z) * 0.02));
  const stop = mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.03, 8).rotateZ(Math.PI / 2), tailM(), -1.56, 0.65, 1.5); stop.rotation.x = Math.PI / 8; body.add(stop);
  // mirrors on arms
  pair(body, rod([1.15, 0.6, 2.4], [1.6, 0.8, 2.6], 0.025, metalDark()));
  pair(body, rbox(0.12, 0.45, 0.22, 0.05, plastic(), 1.62, 0.65, 2.6));
  // tail lights and bumper
  pair(body, lamp(0.14, 0.06, tailM(), 1.1, -0.15, -3.3));
  pair(body, lamp(0.12, 0.06, amber(), 1.1, 0.2, -3.3));
  body.add(rbox(3.06, 0.35, 0.28, 0.1, plastic(), 0, -0.72, -3.35));
  body.add(box(0.5, 0.25, 0.02, plate(), 0, -0.35, -3.28));
  body.add(box(2.6, 0.25, 6.0, metalDark(), 0, -0.82, -0.4));
  const ws = { rim: 'steel', tread: 'road', rimK: 0.55 };
  for (const x of [1.22, -1.22]) W(0.58, 0.36, x, G + 0.58, 2.55, true, ws);
  for (const x of [1.18, -1.18]) W(0.58, 0.5, x, G + 0.58, -1.95, false, ws);
  flames.push(flame(0.9, -0.75, -3.45, 1.3), flame(-0.9, -0.75, -3.45, 1.3));
}

// Aerobatic stunt plane: round cowling, low tapered wings, bubble canopy, spats over the wheels.
function buildPlane(body, P, W, flames, prop) {
  body.add(shell([
    { z: 2.75, w: 0.42, y0: -0.38, y1: 0.42, n: 2.2 },
    { z: 2.5, w: 0.62, y0: -0.55, y1: 0.55, n: 2.3 },
    { z: 1.6, w: 0.68, y0: -0.62, y1: 0.6, n: 2.4 },
    { z: 0.2, w: 0.64, y0: -0.6, y1: 0.55, n: 2.5, tb: 0.9 },
    { z: -1.4, w: 0.38, y0: -0.35, y1: 0.42, n: 2.4 },
    { z: -2.75, w: 0.12, y0: 0.0, y1: 0.32, n: 2.2 },
  ], P, { seg: 6 }));
  // canopy
  body.add(shell([
    { z: 1.0, w: 0.3, y0: 0.42, y1: 0.5, n: 2 },
    { z: 0.4, w: 0.46, y0: 0.42, y1: 1.02, n: 2.2 },
    { z: -0.5, w: 0.42, y0: 0.42, y1: 0.98, n: 2.2 },
    { z: -1.3, w: 0.2, y0: 0.4, y1: 0.55, n: 2 },
  ], bubble(), { seg: 6 }));
  body.add(box(0.5, 0.35, 0.6, suit(), 0, 0.55, -0.1));
  body.add(mesh(new THREE.SphereGeometry(0.2, 18, 12), white(), 0, 0.88, -0.1));
  // cowling front ring, exhaust stubs
  const cowl = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.06, 8, 32), metalDark()); cowl.position.z = 2.74; body.add(cowl);
  pair(body, rod([0.58, -0.35, 1.9], [0.7, -0.45, 1.6], 0.05, metalDark()));
  // wings (low), white tips, aileron lines
  const wing = airfoil(7.4, 1.65, 1.0, 0.13, P, 0.15); wing.position.set(0, -0.42, 0.65); body.add(wing);
  pair(body, box(0.05, 0.12, 1.02, white(), 3.68, -0.4, 0.5));
  pair(body, box(2.6, 0.02, 0.06, plastic(), 2.2, -0.36, 0.08));
  // tail
  const hstab = airfoil(2.8, 0.95, 0.6, 0.1, P, 0.12); hstab.position.set(0, 0.2, -2.35); body.add(hstab);
  const fin = airfoil(1.3, 1.1, 0.6, 0.1, P, 0.35); fin.rotation.z = Math.PI / 2; fin.position.set(0, 0.85, -2.3); body.add(fin);
  body.add(box(0.04, 0.9, 0.3, white(), 0, 0.95, -2.75));
  // landing gear with wheel spats
  pair(body, strut([0.3, -0.55, 1.2], [0.95, -0.72, 1.15], 0.06, 0.18, P));
  const spat = shell([{ z: 1.55, w: 0.05, y0: -0.78, y1: -0.62, n: 2 }, { z: 1.25, w: 0.14, y0: -0.98, y1: -0.52, n: 2 }, { z: 0.9, w: 0.12, y0: -0.92, y1: -0.6, n: 2 }, { z: 0.62, w: 0.03, y0: -0.8, y1: -0.74, n: 2 }], P, { seg: 4 });
  spat.position.x = 1.0; pair(body, spat);
  W(0.3, 0.16, 1.0, -0.72, 1.15, true, { rim: 'alloy', tread: 'slick', rimK: 0.5 }); W(0.3, 0.16, -1.0, -0.72, 1.15, true, { rim: 'alloy', tread: 'slick', rimK: 0.5 });
  body.add(strut([0, -0.1, -2.4], [0, -0.75, -2.55], 0.05, 0.05, metalDark()));
  W(0.15, 0.08, 0, -0.85, -2.58, false, { rim: 'black', tread: 'slick', rimK: 0.5 });
  // propeller with spinner and twisted blades
  prop.add(mesh(new THREE.ConeGeometry(0.3, 0.55, 24).rotateX(Math.PI / 2), white(), 0, 0, 0.25));
  for (let i = 0; i < 3; i++) {
    const arm = new THREE.Group(); arm.rotation.z = i * Math.PI * 2 / 3;
    const blade = rbox(0.05, 1.05, 0.2, 0.02, metalDark(), 0, 0.62, 0.1); blade.rotation.y = 0.35; arm.add(blade);
    const tip = box(0.055, 0.12, 0.2, amber(), 0, 1.1, 0.1); tip.rotation.y = 0.35; arm.add(tip);
    prop.add(arm);
  }
  const disc = new THREE.Mesh(new THREE.CircleGeometry(1.2, 40), new THREE.MeshBasicMaterial({ color: 0x222222, transparent: true, opacity: 0.12, depthWrite: false, side: THREE.DoubleSide }));
  disc.position.z = 0.1; prop.add(disc);
  prop.position.z = 2.78;
  body.add(prop);
  flames.push(flame(0, -0.1, -2.85, 1.0));
}

// Monster truck: lifted pickup with a tube frame, coil-over shocks and huge mud tyres.
function buildMonster(body, P, W, flames) {
  const L = 0.35;
  body.add(shell([
    { z: 2.35, w: 1.0, y0: 0.05 + L, y1: 0.5 + L, n: 6, tb: 0.96 },
    { z: 2.2, w: 1.12, y0: 0.0 + L, y1: 0.66 + L, n: 8 },
    { z: 0.4, w: 1.15, y0: 0.0 + L, y1: 0.76 + L, n: 8 },
    { z: -2.05, w: 1.15, y0: 0.0 + L, y1: 0.78 + L, n: 8 },
    { z: -2.15, w: 1.12, y0: 0.05 + L, y1: 0.76 + L, n: 8 },
  ], P, { lin: true }));
  // cab greenhouse and roof
  body.add(shell([
    { z: 0.55, w: 1.08, y0: 0.74 + L, y1: 0.8 + L, n: 8, tb: 0.95 },
    { z: -0.05, w: 1.04, y0: 0.74 + L, y1: 1.45 + L, n: 8, tb: 0.88 },
    { z: -0.95, w: 1.04, y0: 0.74 + L, y1: 1.45 + L, n: 8, tb: 0.88 },
    { z: -1.0, w: 1.04, y0: 0.74 + L, y1: 1.4 + L, n: 8, tb: 0.88 },
  ], glass(), { lin: true }));
  body.add(shell([{ z: -0.02, w: 0.94, y0: 1.42 + L, y1: 1.52 + L, n: 8 }, { z: -1.02, w: 0.94, y0: 1.42 + L, y1: 1.52 + L, n: 8 }], P, { lin: true }));
  pair(body, strut([1.06, 0.78 + L, 0.54], [0.93, 1.46 + L, -0.04], 0.07, 0.08, P));
  pair(body, strut([1.04, 0.78 + L, -0.98], [0.93, 1.46 + L, -0.98], 0.07, 0.14, P));
  // bed floor and roll bar with lights
  body.add(box(2.0, 0.05, 1.0, plastic(), 0, 0.79 + L, -1.55));
  body.add(tube([[-0.95, 0.8 + L, -1.15], [-0.85, 1.55 + L, -1.15], [0.85, 1.55 + L, -1.15], [0.95, 0.8 + L, -1.15]], 0.05, chrome()));
  for (const x of [0.6, 0.2, -0.2, -0.6]) body.add(lamp(0.1, 0.06, lens(), x, 1.55 + L, -1.1));
  // grille, lights, bumpers, mirrors
  body.add(box(1.4, 0.3, 0.04, grille(), 0, 0.35 + L, 2.36));
  for (let i = 0; i < 3; i++) body.add(box(1.4, 0.03, 0.05, chrome(), 0, 0.25 + L + i * 0.1, 2.38));
  pair(body, rbox(0.34, 0.16, 0.06, 0.04, lens(), 0.82, 0.42 + L, 2.32));
  pair(body, rbox(0.1, 0.3, 0.06, 0.03, tailM(), 1.08, 0.52 + L, -2.15));
  body.add(rbox(2.3, 0.22, 0.25, 0.06, chrome(), 0, 0.05 + L, 2.45));
  body.add(rbox(2.3, 0.22, 0.25, 0.06, chrome(), 0, 0.08 + L, -2.2));
  pair(body, rbox(0.1, 0.18, 0.28, 0.04, plastic(), 1.18, 1.02 + L, 0.5));
  for (const z of [1.45, -1.3]) pair(body, box(0.22, 0.06, 1.5, plastic(), 1.2, 0.02 + L, z));
  // chassis, axles and suspension
  const fr = metalDark();
  const shock = mat('shock', () => std({ color: 0xffc20e, roughness: 0.4, metalness: 0.5 }));
  pair(body, box(0.12, 0.16, 4.2, fr, 0.55, -0.05, 0.05));
  for (const z of [1.45, -1.3]) {
    body.add(rod([-1.3, -0.15, z], [1.3, -0.15, z], 0.09, fr));
    body.add(mesh(new THREE.SphereGeometry(0.22, 16, 10), fr, 0, -0.15, z));
    for (const x of [0.62, -0.62]) {
      body.add(rod([x, -0.15, z], [x * 0.85, 0.42, z + 0.05], 0.07, shock));
      body.add(rod([x * 0.7, -0.15, z], [x * 0.7, 0.0, z - Math.sign(z) * 0.9], 0.04, fr));
    }
  }
  const ws = { rim: 'beadlock', tread: 'mud', rimK: 0.5, spokes: 8 };
  for (const x of [1.45, -1.45]) for (const z of [1.45, -1.3]) W(0.95, 0.85, x, -0.15, z, z > 0, ws);
  // exhaust stacks
  pair(body, rod([0.55, 0.5, -0.85], [0.55, 1.95, -1.0], 0.06, chrome()));
  flames.push(flame(0.6, 0.15, -2.4, 1.1), flame(-0.6, 0.15, -2.4, 1.1));
}

// Racing go-kart: tube chassis, plastic nose, side pods, a driver in race suit and helmet.
function buildKart(body, P, W, flames) {
  const G = -1.0;
  const fr = metalDark();
  // tube chassis
  body.add(tube([[0.45, G + 0.22, 1.6], [0.55, G + 0.22, 0.4], [0.55, G + 0.22, -1.1], [0.35, G + 0.22, -1.5], [-0.35, G + 0.22, -1.5], [-0.55, G + 0.22, -1.1], [-0.55, G + 0.22, 0.4], [-0.45, G + 0.22, 1.6]], 0.04, fr, false, 60));
  body.add(rod([-0.45, G + 0.22, 1.6], [0.45, G + 0.22, 1.6], 0.04, fr));
  body.add(rod([-1.05, G + 0.3, 1.2], [1.05, G + 0.3, 1.2], 0.035, fr));
  body.add(rod([-1.15, G + 0.34, -1.15], [1.15, G + 0.34, -1.15], 0.045, chrome()));
  body.add(box(1.0, 0.03, 1.8, fr, 0, G + 0.2, 0.3));
  // nose fairing
  body.add(shell([
    { z: 2.15, w: 0.55, y0: G + 0.15, y1: G + 0.32, n: 3 },
    { z: 1.85, w: 0.75, y0: G + 0.12, y1: G + 0.45, n: 3.5 },
    { z: 1.25, w: 0.6, y0: G + 0.15, y1: G + 0.62, n: 3.5, tb: 0.7 },
    { z: 0.85, w: 0.4, y0: G + 0.2, y1: G + 0.7, n: 3, tb: 0.6 },
  ], P));
  body.add(mesh(new THREE.PlaneGeometry(0.42, 0.26).rotateX(-0.75), white(), 0, G + 0.62, 1.12));
  // side pods
  const pod = shell([
    { z: 0.75, w: 0.15, y0: G + 0.18, y1: G + 0.35, n: 3 },
    { z: 0.4, w: 0.24, y0: G + 0.16, y1: G + 0.45, n: 3.5 },
    { z: -0.65, w: 0.24, y0: G + 0.16, y1: G + 0.45, n: 3.5 },
    { z: -0.9, w: 0.17, y0: G + 0.18, y1: G + 0.38, n: 3 },
  ], P);
  pod.position.x = 0.9; pair(body, pod);
  // rear bumper
  body.add(rbox(1.9, 0.22, 0.25, 0.08, plastic(), 0, G + 0.35, -1.7));
  // seat
  body.add(shell([
    { z: 0.0, w: 0.3, y0: G + 0.2, y1: G + 0.4, n: 3 },
    { z: -0.35, w: 0.32, y0: G + 0.2, y1: G + 0.45, n: 3 },
    { z: -0.55, w: 0.32, y0: G + 0.25, y1: G + 1.05, n: 3 },
    { z: -0.62, w: 0.28, y0: G + 0.3, y1: G + 1.05, n: 3 },
  ], plastic()));
  // engine, exhaust, chain guard
  body.add(box(0.36, 0.38, 0.42, mat('engine', () => std({ color: 0x9aa0a6, roughness: 0.4, metalness: 0.8 })), 0.6, G + 0.45, -0.95));
  for (let i = 0; i < 5; i++) body.add(box(0.4, 0.02, 0.44, fr, 0.6, G + 0.5 + i * 0.05, -0.95));
  body.add(tube([[0.6, G + 0.5, -0.72], [0.85, G + 0.55, -0.6], [0.9, G + 0.6, -1.2], [0.55, G + 0.62, -1.6]], 0.05, chrome(), false, 24));
  body.add(box(0.08, 0.2, 0.5, plastic(), 0.3, G + 0.3, -1.15));
  // steering column and wheel
  body.add(rod([0, G + 0.3, 1.05], [0, G + 0.78, 0.6], 0.025, fr));
  const sw = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.025, 8, 24), plastic()); sw.position.set(0, G + 0.8, 0.56); sw.rotation.x = -0.9; body.add(sw);
  // driver in a team-colour race suit
  body.add(shell([
    { z: -0.15, w: 0.22, y0: G + 0.35, y1: G + 0.65, n: 2.5 },
    { z: -0.42, w: 0.27, y0: G + 0.38, y1: G + 1.2, n: 2.6 },
    { z: -0.52, w: 0.24, y0: G + 0.45, y1: G + 1.15, n: 2.5 },
  ], P));
  pair(body, rod([0.24, G + 1.05, -0.4], [0.2, G + 0.85, 0.2], 0.07, P));
  pair(body, rod([0.2, G + 0.85, 0.2], [0.13, G + 0.82, 0.52], 0.06, P));
  pair(body, mesh(new THREE.SphereGeometry(0.065, 10, 8), suit(), 0.13, G + 0.82, 0.54));
  pair(body, rod([0.14, G + 0.4, -0.15], [0.17, G + 0.55, 0.55], 0.09, P));
  pair(body, rod([0.17, G + 0.55, 0.55], [0.17, G + 0.35, 1.05], 0.07, P));
  pair(body, box(0.12, 0.14, 0.24, suit(), 0.17, G + 0.32, 1.12));
  const helm = mesh(new THREE.SphereGeometry(0.21, 24, 16), white(), 0, G + 1.4, -0.36); helm.scale.set(1, 1.05, 1.12); body.add(helm);
  const stripe = new THREE.Mesh(new THREE.SphereGeometry(0.213, 24, 16, Math.PI * 0.45, Math.PI * 0.1), P); stripe.position.copy(helm.position); stripe.scale.copy(helm.scale); body.add(stripe);
  const visor = mesh(new THREE.SphereGeometry(0.215, 20, 12, Math.PI * 0.2, Math.PI * 0.6, Math.PI * 0.35, Math.PI * 0.22), glass(), 0, G + 1.4, -0.36); visor.scale.copy(helm.scale); body.add(visor);
  body.add(rod([0, G + 1.15, -0.4], [0, G + 1.25, -0.38], 0.07, suit()));
  const kw = { rim: 'alloy', tread: 'slick', rimK: 0.6, spokes: 6 };
  W(0.3, 0.3, 1.02, G + 0.3, 1.2, true, kw); W(0.3, 0.3, -1.02, G + 0.3, 1.2, true, kw);
  W(0.34, 0.46, 1.08, G + 0.34, -1.15, false, kw); W(0.34, 0.46, -1.08, G + 0.34, -1.15, false, kw);
  flames.push(flame(0.55, G + 0.62, -1.7, 0.8));
}

// Polished metal saucer with a glass dome, a team-colour band and glowing underside.
function buildUfo(body, P) {
  const hull = mat('ufohull', () => std({ color: 0xb8bec6, metalness: 1, roughness: 0.22 }));
  const prof = [[0.01, -0.55], [0.9, -0.52], [1.4, -0.38], [2.05, -0.1], [2.2, 0.0], [2.05, 0.1], [1.5, 0.28], [1.0, 0.38], [0.01, 0.4]].map(([x, y]) => new THREE.Vector2(x, y));
  body.add(mesh(new THREE.LatheGeometry(prof, 64), hull));
  for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; const l = box(0.012, 0.012, 0.9, plastic(), Math.cos(a) * 1.55, 0.25, Math.sin(a) * 1.55); l.rotation.y = -a + Math.PI / 2; body.add(l); }
  const band = new THREE.Mesh(new THREE.TorusGeometry(2.17, 0.07, 10, 72), P); band.rotation.x = Math.PI / 2; body.add(band);
  const ringU = new THREE.Mesh(new THREE.TorusGeometry(1.1, 0.07, 8, 48), mat('ufoglow', () => std({ color: 0x99ffff, emissive: 0x33ffee, emissiveIntensity: 2.2 }))); ringU.rotation.x = Math.PI / 2; ringU.position.y = -0.52; body.add(ringU);
  body.add(mesh(new THREE.CylinderGeometry(0.95, 1.0, 0.12, 48), P, 0, 0.42, 0));
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.9, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), bubble()); dome.position.y = 0.46; body.add(dome);
  body.add(box(0.5, 0.3, 0.4, plastic(), 0, 0.62, -0.15));
  body.add(mesh(new THREE.SphereGeometry(0.2, 16, 12), mat('alien', () => std({ color: 0x8fd18a, roughness: 0.55 })), 0, 0.95, -0.1));
  for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; body.add(mesh(new THREE.SphereGeometry(0.07, 10, 8), i % 2 ? lens() : amber(), Math.cos(a) * 1.85, -0.2, Math.sin(a) * 1.85)); }
  const glow = new THREE.Mesh(new THREE.CircleGeometry(1.0, 40), new THREE.MeshBasicMaterial({ color: 0x66fff0, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false }));
  glow.rotation.x = Math.PI / 2; glow.position.y = -0.58; body.add(glow);
}

// ------------------------------------------------------------------ entry point
export function buildVehicle(type, color) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const col = new THREE.Color(color);
  // the LandCruiser wears a deep metallic version of the team colour (blue team = navy, like the real one)
  const P = type === 'cruiser' ? paint(col.clone().multiplyScalar(0.32), { metal: 0.6, rough: 0.3 }) : paint(col);
  const wheels = [], flames = [];
  let prop = null;
  const W = (r, w, x, y, z, f, style) => { const wh = wheel(r, w, x, y, z, f, style); wheels.push(wh); body.add(wh); };

  switch (type) {
    case 'cruiser': buildCruiser(body, P, W, flames); break;
    case 'kart': buildKart(body, P, W, flames); break;
    case 'bus': buildBus(body, P, W, flames); break;
    case 'plane': prop = new THREE.Group(); buildPlane(body, P, W, flames, prop); break;
    case 'monster': buildMonster(body, P, W, flames); break;
    case 'ufo': buildUfo(body, P); flames.push(flame(0, 0, -2.1, 1.1)); break;
    default:
      if (carGLB) racerFromModel(body, P, wheels, flames);
      else buildRacerProcedural(body, P, W, flames);
  }
  flames.forEach(f => body.add(f));
  body.traverse(o => { if (o.isMesh && !o.material.transparent) o.castShadow = true; });

  // effect visuals
  const shield = new THREE.Mesh(new THREE.SphereGeometry(3.4, 32, 20), new THREE.MeshBasicMaterial({ color: 0x4fc3ff, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false }));
  shield.visible = false; root.add(shield);
  const ice = new THREE.Mesh(new THREE.BoxGeometry(4.2, 3.2, 5.6), new THREE.MeshPhysicalMaterial({ color: 0xbfefff, transparent: true, opacity: 0.55, roughness: 0.05, transmission: 0, metalness: 0 }));
  ice.visible = false; root.add(ice);

  root.userData = { body, wheels, flames, prop, shield, ice, type };
  return root;
}

export const VEHICLE_ORDER = ['racer', 'cruiser', 'kart', 'bus', 'plane', 'monster', 'ufo'];
