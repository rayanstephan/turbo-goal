// 3D vehicle models built from primitives. Forward is +Z, the group origin is the car's
// physics centre (about 1 m above the ground).
import * as THREE from 'three';

const M = {};
function mat(key, make) { return M[key] || (M[key] = make()); }
const tire = () => mat('tire', () => new THREE.MeshStandardMaterial({ color: 0x1b1b1d, roughness: 0.85 }));
const rim = () => mat('rim', () => new THREE.MeshStandardMaterial({ color: 0xd8dde3, metalness: 0.9, roughness: 0.25 }));
const glass = () => mat('glass', () => new THREE.MeshPhysicalMaterial({ color: 0x15202b, metalness: 0.2, roughness: 0.05, clearcoat: 1 }));
const chrome = () => mat('chrome', () => new THREE.MeshStandardMaterial({ color: 0xbfc5cc, metalness: 1, roughness: 0.18 }));
const dark = () => mat('dark', () => new THREE.MeshStandardMaterial({ color: 0x24262b, roughness: 0.6, metalness: 0.3 }));
const white = () => mat('white', () => new THREE.MeshStandardMaterial({ color: 0xf4f4f4, roughness: 0.4 }));
const headl = () => mat('head', () => new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff6d8, emissiveIntensity: 2.2 }));
const taill = () => mat('tail', () => new THREE.MeshStandardMaterial({ color: 0xff2020, emissive: 0xff1010, emissiveIntensity: 1.6 }));
const skin = () => mat('skin', () => new THREE.MeshStandardMaterial({ color: 0xf1c27d, roughness: 0.7 }));

function paint(color) {
  return new THREE.MeshPhysicalMaterial({ color, metalness: 0.25, roughness: 0.38, clearcoat: 0.8, clearcoatRoughness: 0.1, envMapIntensity: 0.55 });
}

function box(w, h, l, m, x = 0, y = 0, z = 0) {
  const g = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), m);
  g.position.set(x, y, z); g.castShadow = true; return g;
}
function rbox(w, h, l, r, m, x = 0, y = 0, z = 0) {
  // rounded box via extruded rounded rectangle (profile in the side view)
  const s = new THREE.Shape();
  const hw = l / 2, hh = h / 2;
  s.moveTo(-hw + r, -hh); s.lineTo(hw - r, -hh); s.quadraticCurveTo(hw, -hh, hw, -hh + r);
  s.lineTo(hw, hh - r); s.quadraticCurveTo(hw, hh, hw - r, hh); s.lineTo(-hw + r, hh);
  s.quadraticCurveTo(-hw, hh, -hw, hh - r); s.lineTo(-hw, -hh + r); s.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
  const g = new THREE.ExtrudeGeometry(s, { depth: w - r * 2, bevelEnabled: true, bevelThickness: r, bevelSize: r * 0.9, bevelSegments: 3, curveSegments: 6 });
  g.translate(0, 0, -(w - r * 2) / 2);
  g.rotateY(Math.PI / 2);
  const mesh = new THREE.Mesh(g, m); mesh.position.set(x, y, z); mesh.castShadow = true; return mesh;
}

function wheel(r, w, x, y, z, front) {
  const g = new THREE.Group();
  const t = new THREE.Mesh(new THREE.CylinderGeometry(r, r, w, 24), tire());
  t.rotation.z = Math.PI / 2; t.castShadow = true; g.add(t);
  const rr = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.6, r * 0.6, w + 0.02, 12), rim());
  rr.rotation.z = Math.PI / 2; g.add(rr);
  const hub = new THREE.Mesh(new THREE.BoxGeometry(w + 0.04, r * 0.18, r * 1.1), dark());
  g.add(hub);
  const pivot = new THREE.Group(); pivot.position.set(x, y, z); pivot.add(g);
  pivot.userData = { spin: g, front, r };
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

export function buildVehicle(type, color) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const P = paint(color);
  const accent = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 });
  const wheels = [], flames = [];
  let prop = null;
  const W = (r, w, x, y, z, f) => { const wh = wheel(r, w, x, y, z, f); wheels.push(wh); body.add(wh); };

  switch (type) {
    case 'kart': {
      body.add(box(1.9, 0.18, 3.4, dark(), 0, -0.55, 0));
      body.add(rbox(1.5, 0.45, 1.3, 0.15, P, 0, -0.3, 1.25));
      body.add(rbox(2.1, 0.35, 0.5, 0.12, P, 0, -0.45, 1.95));
      body.add(rbox(1.6, 0.5, 1.4, 0.2, P, 0, -0.25, -0.9));
      body.add(box(0.8, 0.5, 0.15, dark(), 0, -0.1, -0.15));
      const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.4, 0.8, 12), P); torso.position.set(0, 0.2, -0.3); torso.castShadow = true; body.add(torso);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.36, 18, 14), skin()); head.position.set(0, 0.8, -0.25); body.add(head);
      const helm = new THREE.Mesh(new THREE.SphereGeometry(0.42, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.6), P); helm.position.set(0, 0.85, -0.28); helm.castShadow = true; body.add(helm);
      const visor = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.16, 0.1), glass()); visor.position.set(0, 0.86, 0.1); body.add(visor);
      const sw = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.04, 6, 16), dark()); sw.position.set(0, 0.15, 0.45); sw.rotation.x = -0.6; body.add(sw);
      W(0.4, 0.4, 1.0, -0.6, 1.25, true); W(0.4, 0.4, -1.0, -0.6, 1.25, true);
      W(0.5, 0.55, 1.05, -0.5, -1.2, false); W(0.5, 0.55, -1.05, -0.5, -1.2, false);
      body.add(box(0.12, 0.12, 0.4, chrome(), 0.3, -0.3, -1.75)); body.add(box(0.12, 0.12, 0.4, chrome(), -0.3, -0.3, -1.75));
      flames.push(flame(0.3, -0.3, -1.95, 0.8), flame(-0.3, -0.3, -1.95, 0.8));
      break;
    }
    case 'bus': {
      body.add(rbox(3.1, 2.3, 6.4, 0.3, P, 0, 0.35, 0));
      body.add(box(3.14, 0.18, 6.3, accent, 0, -0.15, 0));
      body.add(box(3.16, 0.7, 5.2, glass(), 0, 0.85, -0.35));
      body.add(box(2.7, 0.9, 0.06, glass(), 0, 0.75, 3.21));
      body.add(box(3.0, 0.35, 0.3, dark(), 0, -0.6, 3.25));
      body.add(box(3.0, 0.35, 0.3, dark(), 0, -0.6, -3.25));
      body.add(box(1.6, 0.25, 0.08, new THREE.MeshStandardMaterial({ color: 0x111111 }), 0, 1.35, 3.22));
      for (const x of [1.1, -1.1]) { body.add(box(0.45, 0.3, 0.08, headl(), x, -0.25, 3.22)); body.add(box(0.35, 0.35, 0.08, taill(), x, -0.1, -3.22)); }
      for (const x of [1.25, -1.25]) for (const z of [2.1, -1.4, -2.4]) W(0.62, 0.45, x, -0.55, z, z > 0);
      flames.push(flame(0.9, -0.6, -3.3, 1.3), flame(-0.9, -0.6, -3.3, 1.3));
      break;
    }
    case 'plane': {
      const fus = new THREE.Mesh(new THREE.CapsuleGeometry(0.8, 3.4, 8, 16), P); fus.rotation.x = Math.PI / 2; fus.castShadow = true; body.add(fus);
      const cock = new THREE.Mesh(new THREE.SphereGeometry(0.62, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2), glass()); cock.scale.set(1, 0.9, 1.7); cock.position.set(0, 0.55, 0.2); body.add(cock);
      const wing = rbox(7.4, 0.16, 1.6, 0.07, P, 0, -0.15, 0.3); body.add(wing);
      body.add(box(7.2, 0.05, 0.25, accent, 0, -0.05, 0.95));
      body.add(rbox(2.8, 0.12, 0.9, 0.05, P, 0, 0.1, -2.3));
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.3, 1.0), P); fin.position.set(0, 0.75, -2.35); fin.rotation.x = -0.35; fin.castShadow = true; body.add(fin);
      const nose = new THREE.Mesh(new THREE.ConeGeometry(0.35, 0.6, 14), chrome()); nose.rotation.x = Math.PI / 2; nose.position.z = 2.85; body.add(nose);
      prop = new THREE.Group(); prop.position.z = 3.05;
      for (let i = 0; i < 3; i++) { const b = box(0.18, 1.7, 0.06, dark()); b.rotation.z = i * Math.PI * 2 / 3; b.position.set(0, 0, 0); prop.add(b); }
      body.add(prop);
      for (const x of [1.0, -1.0]) body.add(box(0.08, 0.6, 0.08, dark(), x, -0.6, 0.8));
      W(0.36, 0.25, 1.0, -0.75, 0.8, true); W(0.36, 0.25, -1.0, -0.75, 0.8, true); W(0.25, 0.2, 0, -0.85, -2.1, false);
      flames.push(flame(0, -0.1, -2.3, 1.1));
      break;
    }
    case 'monster': {
      body.add(rbox(2.6, 0.9, 3.9, 0.25, P, 0, 0.25, 0.2));
      body.add(rbox(2.3, 0.85, 1.9, 0.25, P, 0, 0.95, -0.25));
      body.add(box(2.34, 0.55, 1.6, glass(), 0, 1.0, -0.2));
      body.add(box(2.7, 0.35, 0.4, chrome(), 0, -0.1, 2.25));
      body.add(box(2.0, 0.3, 0.3, chrome(), 0, 1.45, -0.25));
      for (const x of [0.9, -0.9]) { body.add(box(0.4, 0.22, 0.08, headl(), x, 0.35, 2.17)); body.add(box(0.35, 0.22, 0.08, taill(), x, 0.35, -1.77)); }
      body.add(box(1.8, 0.2, 3.2, dark(), 0, -0.35, 0));
      for (const x of [1.45, -1.45]) for (const z of [1.45, -1.25]) W(0.95, 0.85, x, -0.15, z, z > 0);
      flames.push(flame(0.6, -0.1, -1.9, 1.1), flame(-0.6, -0.1, -1.9, 1.1));
      break;
    }
    case 'ufo': {
      const disc = new THREE.Mesh(new THREE.SphereGeometry(2.1, 32, 16), P); disc.scale.set(1, 0.28, 1); disc.castShadow = true; body.add(disc);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(2.05, 0.09, 8, 48), new THREE.MeshStandardMaterial({ color: 0x9ff, emissive: 0x33ffee, emissiveIntensity: 2 })); ring.rotation.x = Math.PI / 2; body.add(ring);
      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.95, 24, 14, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshPhysicalMaterial({ color: 0xaadfff, transparent: true, opacity: 0.55, roughness: 0.05, metalness: 0.1 })); dome.position.y = 0.4; body.add(dome);
      const alien = new THREE.Mesh(new THREE.SphereGeometry(0.4, 16, 12), new THREE.MeshStandardMaterial({ color: 0x7cff6b, roughness: 0.5 })); alien.position.set(0, 0.65, 0); body.add(alien);
      for (const x of [0.15, -0.15]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), dark()); e.position.set(x, 0.72, 0.33); body.add(e); }
      const glow = new THREE.Mesh(new THREE.CircleGeometry(1.4, 32), new THREE.MeshBasicMaterial({ color: 0x66fff0, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false })); glow.rotation.x = Math.PI / 2; glow.position.y = -0.62; body.add(glow);
      for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; const l = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), i % 2 ? headl() : taill()); l.position.set(Math.cos(a) * 1.75, -0.15, Math.sin(a) * 1.75); body.add(l); }
      flames.push(flame(0, 0, -2.0, 1.1));
      break;
    }
    default: { // racer
      body.add(rbox(2.5, 0.62, 4.4, 0.24, P, 0, -0.28, 0));
      body.add(rbox(1.9, 0.62, 2.1, 0.3, glass(), 0, 0.22, -0.35));
      body.add(rbox(1.75, 0.2, 1.4, 0.08, P, 0, 0.5, -0.55));
      body.add(box(0.5, 0.025, 4.35, accent, 0.35, 0.04, 0)); body.add(box(0.5, 0.025, 4.35, accent, -0.35, 0.04, 0));
      body.add(box(2.4, 0.12, 0.55, P, 0, 0.55, -2.0));
      body.add(box(0.12, 0.45, 0.25, dark(), 0.85, 0.3, -1.95)); body.add(box(0.12, 0.45, 0.25, dark(), -0.85, 0.3, -1.95));
      body.add(box(2.3, 0.22, 0.25, dark(), 0, -0.52, 2.15));
      for (const x of [0.85, -0.85]) { body.add(box(0.5, 0.14, 0.1, headl(), x, -0.12, 2.18)); body.add(box(0.55, 0.14, 0.1, taill(), x, -0.12, -2.2)); }
      W(0.5, 0.42, 1.2, -0.5, 1.35, true); W(0.5, 0.42, -1.2, -0.5, 1.35, true);
      W(0.55, 0.5, 1.2, -0.45, -1.35, false); W(0.55, 0.5, -1.2, -0.45, -1.35, false);
      body.add(box(0.16, 0.16, 0.3, chrome(), 0.45, -0.45, -2.2)); body.add(box(0.16, 0.16, 0.3, chrome(), -0.45, -0.45, -2.2));
      flames.push(flame(0.45, -0.45, -2.4), flame(-0.45, -0.45, -2.4));
    }
  }
  flames.forEach(f => body.add(f));
  body.traverse(o => { if (o.isMesh) { o.castShadow = true; } });

  // effect visuals
  const shield = new THREE.Mesh(new THREE.SphereGeometry(3.4, 32, 20), new THREE.MeshBasicMaterial({ color: 0x4fc3ff, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false }));
  shield.visible = false; root.add(shield);
  const ice = new THREE.Mesh(new THREE.BoxGeometry(4.2, 3.2, 5.6), new THREE.MeshPhysicalMaterial({ color: 0xbfefff, transparent: true, opacity: 0.55, roughness: 0.05, transmission: 0, metalness: 0 }));
  ice.visible = false; root.add(ice);

  root.userData = { body, wheels, flames, prop, shield, ice, type };
  return root;
}

export const VEHICLE_ORDER = ['racer', 'kart', 'bus', 'plane', 'monster', 'ufo'];
