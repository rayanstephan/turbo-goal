// Draws a game from snapshots (the host's own sim, or snapshots received over the network).
import * as THREE from 'three';
import { buildVehicle } from './vehicles.js';
import { buildStadium, buildTrack } from './scenery.js';
import { TEAM_COLORS, FFA_COLORS } from './vstats.js';
import { EFFECTS } from './sim.js';
import { sfx, startLoops, stopLoops, updateLoops } from './audio.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';

// Colour grade + vignette, applied in linear light before tone mapping.
const GradeShader = {
  uniforms: { tDiffuse: { value: null }, uSat: { value: 1.12 }, uVig: { value: 0.32 }, uWarm: { value: 0.03 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uSat; uniform float uVig; uniform float uWarm; varying vec2 vUv;
    void main(){ vec4 c = texture2D(tDiffuse, vUv); float l = dot(c.rgb, vec3(0.2126,0.7152,0.0722));
      c.rgb = mix(vec3(l), c.rgb, uSat); c.rgb *= vec3(1.0+uWarm, 1.0, 1.0-uWarm);
      vec2 d = vUv - 0.5; c.rgb *= 1.0 - uVig * smoothstep(0.25, 0.85, dot(d,d)*2.0);
      gl_FragColor = c; }`,
};
export const QUALITY = { fast: 'Fast', pretty: 'Pretty', ultra: 'Ultra' };

function blobTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 4, 64, 64, 62); gr.addColorStop(0, 'rgba(0,0,0,.75)'); gr.addColorStop(0.6, 'rgba(0,0,0,.35)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c);
}

const V = THREE.Vector3, Q = THREE.Quaternion;
const UP = new V(0, 1, 0);

export function carColor(p, teamCount, mode) {
  if (mode === 'race' && p.team >= 100) return FFA_COLORS[(p.team - 100) % FFA_COLORS.length];
  return TEAM_COLORS[p.team] || TEAM_COLORS[0];
}

function ballTexture() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#e9ecef'; g.fillRect(0, 0, 1024, 512);
  // hex-ish panels
  for (let y = 0; y < 8; y++) for (let x = 0; x < 16; x++) {
    const cx = x * 64 + (y % 2) * 32 + 32, cy = y * 64 + 32;
    g.beginPath();
    for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2; g.lineTo(cx + Math.cos(a) * 28, cy + Math.sin(a) * 28 * 0.9); }
    g.closePath();
    g.fillStyle = (x + y) % 3 === 0 ? '#2b2f36' : '#f6f7f8'; g.fill();
    g.strokeStyle = '#9aa1a9'; g.lineWidth = 3; g.stroke();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

function nameTag(text, color) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64;
  const g = c.getContext('2d');
  g.font = 'bold 34px "Outfit", Arial'; g.textAlign = 'center'; g.textBaseline = 'middle';
  const w = Math.min(250, g.measureText(text).width + 30);
  g.fillStyle = 'rgba(10,14,22,.65)'; g.beginPath(); g.roundRect(128 - w / 2, 8, w, 48, 22); g.fill();
  g.fillStyle = color; g.fillRect(128 - w / 2 + 14, 52, w - 28, 3);
  g.fillStyle = '#fff'; g.fillText(text, 128, 33);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true }));
  s.scale.set(6, 1.5, 1); s.renderOrder = 10;
  return s;
}

// ---------------------------------------------------------------- particles
class Particles {
  constructor(scene, n = 3000) {
    this.n = n; this.i = 0;
    this.pos = new Float32Array(n * 3); this.col = new Float32Array(n * 3);
    this.vel = new Float32Array(n * 3); this.life = new Float32Array(n); this.max = new Float32Array(n); this.base = new Float32Array(n * 3);
    this.grav = new Float32Array(n);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    this.geo = g;
    const sprite = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.4, 'rgba(255,255,255,.6)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
    this.points = new THREE.Points(g, new THREE.PointsMaterial({ size: 1.4, map: sprite, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.points.frustumCulled = false;
    scene.add(this.points);
    for (let i = 0; i < n; i++) this.pos[i * 3 + 1] = -9999;
  }
  emit(p, v, color, life, grav = 0) {
    const i = this.i; this.i = (this.i + 1) % this.n;
    this.pos.set([p.x, p.y, p.z], i * 3); this.vel.set([v.x, v.y, v.z], i * 3);
    this.base.set([color.r, color.g, color.b], i * 3); this.life[i] = life; this.max[i] = life; this.grav[i] = grav;
  }
  burst(p, color, count, speed, life, grav = 0) {
    const v = new V(), c = new THREE.Color(color);
    for (let k = 0; k < count; k++) {
      v.set(Math.random() - 0.5, Math.random() - 0.3, Math.random() - 0.5).normalize().multiplyScalar(speed * (0.3 + Math.random() * 0.7));
      this.emit(p, v, c, life * (0.5 + Math.random() * 0.5), grav);
    }
  }
  update(dt) {
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      const k = Math.max(0, this.life[i] / this.max[i]);
      const j = i * 3;
      this.vel[j + 1] -= this.grav[i] * dt;
      this.pos[j] += this.vel[j] * dt; this.pos[j + 1] += this.vel[j + 1] * dt; this.pos[j + 2] += this.vel[j + 2] * dt;
      this.vel[j] *= 0.985; this.vel[j + 1] *= 0.985; this.vel[j + 2] *= 0.985;
      this.col[j] = this.base[j] * k; this.col[j + 1] = this.base[j + 1] * k; this.col[j + 2] = this.base[j + 2] * k;
      if (this.life[i] <= 0) this.pos[j + 1] = -9999;
    }
    this.geo.attributes.position.needsUpdate = true; this.geo.attributes.color.needsUpdate = true;
  }
}

// ---------------------------------------------------------------- game view
export class GameView {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.quality = 'pretty';
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping; this.renderer.toneMappingExposure = 0.82;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.camera = new THREE.PerspectiveCamera(75, 1, 0.3, 6000);
    this.resize();
    addEventListener('resize', () => this.resize());
  }
  setQuality(q) {
    this.quality = QUALITY[q] ? q : 'pretty';
    const dpr = window.devicePixelRatio || 1;
    this.renderer.setPixelRatio(this.quality === 'fast' ? Math.min(dpr, 1) : this.quality === 'pretty' ? Math.min(dpr, 1.5) : Math.min(dpr, 2));
    this.renderer.shadowMap.type = this.quality === 'fast' ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
    if (this.scene) this.setupPost();
    this.resize();
  }
  setupPost() {
    if (this.composer) { this.composer.dispose(); this.composer = null; }
    const L = this.env && this.env.L;
    if (L) {
      const ms = this.quality === 'fast' ? 1024 : this.quality === 'pretty' ? 2048 : 4096;
      if (L.sun.shadow.mapSize.x !== ms) { L.sun.shadow.mapSize.set(ms, ms); if (L.sun.shadow.map) { L.sun.shadow.map.dispose(); L.sun.shadow.map = null; } }
    }
    if (this.quality === 'fast') return;
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 4 });
    const c = this.composer = new EffectComposer(this.renderer, rt);
    c.addPass(new RenderPass(this.scene, this.camera));
    if (this.quality === 'ultra') {
      const ao = new GTAOPass(this.scene, this.camera, size.x, size.y);
      ao.blendIntensity = 0.85; ao.updateGtaoMaterial({ radius: 0.6, distanceExponent: 1.5, thickness: 2, scale: 1 });
      c.addPass(ao);
    }
    const night = this.env && this.env.night;
    this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), night ? 0.7 : 0.22, 0.45, night ? 0.65 : 1.05);
    c.addPass(this.bloom);
    c.addPass(new ShaderPass(GradeShader));
    c.addPass(new OutputPass());
  }
  resize() {
    const w = this.canvas.clientWidth || innerWidth, h = this.canvas.clientHeight || innerHeight;
    this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    if (this.composer) { const s = this.renderer.getDrawingBufferSize(new THREE.Vector2()); this.composer.setSize(w, h); }
  }

  load(cfg, world, localId) {
    this.dispose();
    this.cfg = cfg; this.world = world; this.localId = localId;
    const scene = this.scene = new THREE.Scene();
    this.env = world.type === 'arena' ? buildStadium(world, scene, this.renderer) : buildTrack(world, scene, this.renderer);
    this.parts = new Particles(scene);
    this.cars = new Map();
    for (const p of cfg.players) {
      const color = carColor(p, cfg.teamCount, cfg.mode);
      const mesh = buildVehicle(p.vehicle, color);
      scene.add(mesh);
      const tag = p.id !== localId ? nameTag(p.name + (p.bot ? ' (CPU)' : ''), color) : null;
      if (tag) scene.add(tag);
      const blob = new THREE.Mesh(this.blobGeo || (this.blobGeo = new THREE.PlaneGeometry(1, 1)), new THREE.MeshBasicMaterial({ map: this.blobTex || (this.blobTex = blobTexture()), transparent: true, depthWrite: false, opacity: 0.8 }));
      blob.renderOrder = 1; scene.add(blob);
      this.cars.set(p.id, { mesh, tag, blob, p, color, disp: new V(), q: new Q(), tp: new V(), tv: new V(), tq: new Q(), t: 0, init: false, wheelRot: 0, state: null, grounded: true, boosting: false });
    }
    if (cfg.mode === 'soccer') {
      const mat = new THREE.MeshStandardMaterial({ map: ballTexture(), roughness: 0.35, metalness: 0.1, emissive: 0x223344, emissiveIntensity: 0.2 });
      this.ball = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 28), mat);
      this.ball.castShadow = true; scene.add(this.ball);
      this.ballRing = new THREE.Mesh(new THREE.RingGeometry(0.8, 1.0, 40), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35, depthWrite: false }));
      this.ballRing.rotation.x = -Math.PI / 2; scene.add(this.ballRing);
      this.bState = { disp: new V(0, 3, 0), tp: new V(), tv: new V(), t: 0, r: 3.1, rot: new Q() };
    } else this.ball = null;
    // projectile meshes
    this.prMeshes = new Map();
    this.shellGeo = new THREE.SphereGeometry(1.1, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2);
    this.shellMat = new THREE.MeshStandardMaterial({ color: 0xe53935, roughness: 0.3 });
    this.bananaGeo = new THREE.TorusGeometry(0.8, 0.28, 8, 16, Math.PI * 0.9);
    this.bananaMat = new THREE.MeshStandardMaterial({ color: 0xffd23f, roughness: 0.5 });
    this.beams = [];
    this.camPos = new V(0, 20, -60); this.camDir = new V(0, 0, 1); this.camLook = new V();
    this.ballCam = cfg.mode === 'soccer';
    this.seenEv = 0; this.snap = null; this.snapT = 0; this.t = 0; this.shake = 0;
    this.lastCountdown = -1;
    this.env.night = !!(world.theme && world.theme.night) || world.trackId === 'city';
    this.setupPost();
    startLoops(cfg.mode === 'soccer', (cfg.players.find(p => p.id === localId) || {}).vehicle);
  }

  dispose() {
    stopLoops();
    if (this.scene) {
      this.scene.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) { (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { m.map && m.map.dispose(); m.dispose(); }); } });
      this.renderer.renderLists.dispose();
    }
    this.scene = null;
    if (this.composer) { this.composer.dispose(); this.composer = null; }
    this.blobTex = null; this.blobGeo = null;
  }

  setSnapshot(snap, now) {
    this.snap = snap; this.snapT = now;
    for (const cs of this.cars.values()) cs.seen = false;
    for (const c of snap.cars) {
      const cs = this.cars.get(c[0]); if (!cs) continue;
      cs.seen = true;
      cs.tp.set(c[1], c[2], c[3]); cs.tq.set(c[4], c[5], c[6], c[7]); cs.tv.set(c[8], c[9], c[10]); cs.t = now;
      cs.state = c;
      if (!cs.init) { cs.disp.copy(cs.tp); cs.q.copy(cs.tq); cs.init = true; }
    }
    if (snap.ball && this.bState) {
      const b = snap.ball; this.bState.tp.set(b[0], b[1], b[2]); this.bState.tv.set(b[3], b[4], b[5]); this.bState.r = b[6]; this.bState.t = now;
    }
  }

  // Process events once (sounds, particles). Returns new events for the HUD.
  takeEvents() {
    const out = [];
    if (!this.snap) return out;
    for (const e of this.snap.ev) {
      if (e.id <= this.seenEv) continue;
      this.seenEv = e.id; out.push(e);
      const mine = e.car === this.localId;
      const cs = e.car ? this.cars.get(e.car) : null;
      switch (e.type) {
        case 'kick': sfx.kick(e.s); break;
        case 'bounce': if (e.s > 15) sfx.bounce(e.s); break;
        case 'bump': sfx.bump(e.s); break;
        case 'jump': if (mine) sfx.jump(); break;
        case 'flip': if (mine) sfx.flip(); break;
        case 'land': if (mine) sfx.land(e.s); break;
        case 'pad': if (mine) sfx.pad(e.big); break;
        case 'box': if (mine) sfx.box(); if (cs) this.parts.burst(cs.disp, 0xffffff, 40, 14, 0.7); break;
        case 'item': if (mine) sfx.item(); break;
        case 'use': sfx.use(e.item); break;
        case 'hit': sfx.hit(); if (cs) this.parts.burst(cs.disp, e.kind === 'freeze' ? 0x9fe8ff : 0xffe14a, 50, 12, 0.8); break;
        case 'shieldpop': if (cs) this.parts.burst(cs.disp, 0x4fc3ff, 60, 16, 0.6); sfx.pop(); break;
        case 'pop': sfx.pop(); this.parts.burst(new V(...e.p), 0xffd23f, 30, 10, 0.6, 10); break;
        case 'demo': sfx.demo(); this.parts.burst(new V(...e.p), 0xff7a1a, 160, 30, 1.2, 8); this.parts.burst(new V(...e.p), 0x555555, 80, 12, 2, -2); if (mine) this.shake = 1; break;
        case 'goal': {
          sfx.goal();
          const col = e.team != null ? TEAM_COLORS[e.team] : '#ffffff';
          const p = new V(...e.p);
          this.parts.burst(p, col, 600, 60, 1.6, 6); this.parts.burst(p, 0xffffff, 300, 40, 1.2, 6);
          if (this.bState) this.bState.hidden = 3;
          this.env.cheer && this.env.cheer(1);
          this.shake = 0.8;
          break;
        }
        case 'beam': this.addBeam(new V(...e.a), new V(...e.b)); break;
        case 'lightning': this.flash = 0.6; break;
        case 'lap': if (mine) sfx.lap(); break;
        case 'finish': if (mine) sfx.finish(); break;
        case 'go': sfx.beep(true); break;
        case 'miniturbo': if (mine) sfx.use('boost'); if (cs) this.parts.burst(cs.disp, [0, 0x3ab0ff, 0xff8a1a, 0xc05bff][e.stage], 40, 14, 0.5); break;
        case 'hop': if (mine) sfx.jump(); break;
      }
    }
    return out;
  }

  addBeam(a, b) {
    const d = b.clone().sub(a); const l = d.length();
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, l, 8, 1, true), new THREE.MeshBasicMaterial({ color: 0x9fe8ff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
    m.position.copy(a).addScaledVector(d, 0.5); m.quaternion.setFromUnitVectors(UP, d.normalize());
    this.scene.add(m); this.beams.push({ m, t: 0.5 });
  }

  frame(dt, now, smoothing) {
    if (!this.scene || !this.snap) return;
    this.t += dt;
    const snap = this.snap;
    const age = Math.min(0.12, now - this.snapT);
    const k = smoothing ? Math.min(1, dt * 18) : 1;
    // countdown beeps
    if (snap.ph === 'countdown') { const n = Math.ceil(snap.pt); if (n !== this.lastCountdown && n <= 3 && n > 0) { sfx.beep(false); this.lastCountdown = n; } }
    else this.lastCountdown = -1;

    let local = null;
    for (const [id, cs] of this.cars) {
      const st = cs.state;
      if (!st || !cs.seen) { cs.mesh.visible = false; if (cs.tag) cs.tag.visible = false; continue; }
      const flags = st[12];
      const demo = flags & 4;
      cs.boosting = !!(flags & 1); cs.grounded = !!(flags & 2);
      const target = smoothing ? cs.tp.clone().addScaledVector(cs.tv, age) : cs.tp;
      if (cs.disp.distanceToSquared(target) > 100) cs.disp.copy(target); else cs.disp.lerp(target, k);
      cs.q.slerp(cs.tq, k);
      const m = cs.mesh; m.visible = !demo;
      m.position.copy(cs.disp); m.quaternion.copy(cs.q);
      const eff = st[14];
      const ud = m.userData;
      const scale = eff[EFFECTS.indexOf('mega')] > 0 ? 1.5 : (eff[EFFECTS.indexOf('mini')] > 0 || eff[EFFECTS.indexOf('slow')] > 0) ? 0.7 : 1;
      m.scale.setScalar(THREE.MathUtils.lerp(m.scale.x, scale, Math.min(1, dt * 6)));
      ud.shield.visible = eff[EFFECTS.indexOf('shield')] > 0;
      if (ud.shield.visible) ud.shield.material.opacity = 0.18 + Math.sin(this.t * 10) * 0.06;
      ud.ice.visible = eff[EFFECTS.indexOf('frozen')] > 0;
      const speed = cs.tv.length();
      const fwd = new V(0, 0, 1).applyQuaternion(cs.q);
      const fs = cs.tv.dot(fwd);
      cs.wheelRot += fs * dt / 0.5;
      for (const w of ud.wheels) {
        w.userData.spin.rotation.x = cs.wheelRot;
        if (w.userData.front && id === this.localId) w.rotation.y = -(this.lastSteer || 0) * 0.45;
      }
      if (ud.prop) ud.prop.rotation.z += dt * (10 + speed);
      if (ud.type === 'ufo') ud.body.rotation.y += dt * 1.5;
      ud.body.position.y = ud.type === 'ufo' ? Math.sin(this.t * 3 + cs.p.name.length) * 0.15 : 0;
      for (const f of ud.flames) { f.visible = cs.boosting && !demo; if (f.visible) f.scale.setScalar(0.85 + Math.random() * 0.35); }
      // drift sparks (white -> blue -> orange -> purple) and a sideways body angle
      const drifting = flags & 32; cs.drifting = !!drifting; const stage = (flags >> 6) & 3, ddir = flags & 256 ? 1 : -1;
      ud.body.rotation.y += ((drifting ? -ddir * 0.38 : 0) - ud.body.rotation.y) * Math.min(1, dt * 10);
      if (drifting && !demo) {
        const sc = [0xffffff, 0x3ab0ff, 0xff8a1a, 0xc05bff][stage];
        const col = new THREE.Color(sc);
        const right = new V(-1, 0, 0).applyQuaternion(cs.q), up = new V(0, 1, 0).applyQuaternion(cs.q);
        for (const side of [-1, 1]) {
          const pnt = cs.disp.clone().addScaledVector(fwd, -1.6 * scale).addScaledVector(right, side * 1.2 * scale).addScaledVector(up, -0.85);
          for (let k = 0; k < (stage ? 3 : 1); k++) this.parts.emit(pnt, new V((Math.random() - 0.5) * 6, 2 + Math.random() * 4, (Math.random() - 0.5) * 6).addScaledVector(fwd, -4), col, 0.25 + Math.random() * 0.2, 14);
        }
      }
      if (cs.boosting && !demo) {
        const back = cs.disp.clone().addScaledVector(fwd, -2.4 * scale);
        this.parts.emit(back, fwd.clone().multiplyScalar(-8).add(new V((Math.random() - 0.5) * 2, Math.random(), (Math.random() - 0.5) * 2)), new THREE.Color(0xff8a2a), 0.35);
        if (speed > 70) this.parts.emit(back, new V(0, 0.5, 0), new THREE.Color(0x66ccff), 0.5);
      }
      {
        const up = new V(0, 1, 0).applyQuaternion(cs.q);
        const b = cs.blob; b.visible = !demo && cs.grounded;
        if (b.visible) {
          const st = this.cfg.players.find(p => p.id === id);
          b.position.copy(cs.disp).addScaledVector(up, -0.97); b.quaternion.copy(cs.q).multiply(new Q().setFromAxisAngle(new V(1, 0, 0), -Math.PI / 2));
          const sz = (ud.type === 'bus' ? 1.5 : ud.type === 'plane' ? 1.2 : 1) * m.scale.x;
          b.scale.set(3.6 * sz, 5.6 * sz, 1);
        }
      }
      if (cs.tag) { cs.tag.visible = !demo; cs.tag.position.copy(cs.disp).add(new V(0, 4.2 * scale, 0)); }
      if (id === this.localId) local = cs;
    }

    // ball
    if (this.ball && snap.ball) {
      const bs = this.bState;
      const target = smoothing ? bs.tp.clone().addScaledVector(bs.tv, age) : bs.tp;
      if (bs.disp.distanceToSquared(target) > 200) bs.disp.copy(target); else bs.disp.lerp(target, smoothing ? Math.min(1, dt * 25) : 1);
      this.ball.position.copy(bs.disp); this.ball.scale.setScalar(bs.r);
      const v = bs.tv; const sp = v.length();
      if (sp > 0.1) { const axis = new V(v.z, 0, -v.x).normalize(); bs.rot.premultiply(new Q().setFromAxisAngle(axis, sp * dt / bs.r)); }
      this.ball.quaternion.copy(bs.rot);
      if (bs.hidden > 0) bs.hidden -= dt;
      this.ball.visible = !(snap.ph === 'goal' && bs.hidden > 0);
      this.ballRing.position.set(bs.disp.x, 0.05, bs.disp.z); this.ballRing.scale.setScalar(bs.r * (1 + bs.disp.y / 40));
      this.ballRing.visible = this.ball.visible && bs.disp.y > bs.r + 1;
    }

    // projectiles
    const alive = new Set();
    for (const p of snap.pr) {
      alive.add(p[0]);
      let m = this.prMeshes.get(p[0]);
      if (!m) {
        if (p[1] === 'shell') { m = new THREE.Group(); const top = new THREE.Mesh(this.shellGeo, this.shellMat); m.add(top); const rim = new THREE.Mesh(new THREE.TorusGeometry(1.1, 0.2, 6, 20), new THREE.MeshStandardMaterial({ color: 0xffffff })); rim.rotation.x = Math.PI / 2; m.add(rim); }
        else { m = new THREE.Mesh(this.bananaGeo, this.bananaMat); m.rotation.x = -0.3; }
        m.traverse(o => { o.castShadow = true; });
        this.scene.add(m); this.prMeshes.set(p[0], m);
        m.position.set(p[2], p[3], p[4]);
      }
      m.position.lerp(new V(p[2], p[3], p[4]), smoothing ? Math.min(1, dt * 20) : 1);
      if (p[1] === 'shell') { m.rotation.y += dt * 12; if (Math.random() < 0.5) this.parts.emit(m.position, new V(0, 1, 0), new THREE.Color(0xff4040), 0.3); }
    }
    for (const [id, m] of this.prMeshes) if (!alive.has(id)) { this.scene.remove(m); this.prMeshes.delete(id); }

    // boxes and pads
    this.env.boxes.forEach((b, i) => { b.visible = !!snap.bx[i]; b.rotation.y += dt * 1.2; b.rotation.x = Math.sin(this.t + i) * 0.3; b.position.y = this.world.boxes[i].y + Math.sin(this.t * 2 + i) * 0.3; });
    this.env.pads.forEach((p, i) => { const on = !!snap.pd[i]; p.userData.glowMat.emissiveIntensity = on ? 2 : 0.05; if (p.userData.orb) { p.userData.orb.visible = on; p.userData.orb.position.y = 1.8 + Math.sin(this.t * 3 + i) * 0.25; } });

    for (const b of this.beams) { b.t -= dt; b.m.material.opacity = Math.max(0, b.t * 2); if (b.t <= 0) this.scene.remove(b.m); }
    this.beams = this.beams.filter(b => b.t > 0);
    this.parts.update(dt);
    this.env.update(dt, this.t, snap, local ? local.disp : null);

    // camera
    if (local) {
      const st = local.state;
      const demo = st[12] & 4;
      const fwd = new V(0, 0, 1).applyQuaternion(local.q);
      let dir;
      if (this.ballCam && this.ball && this.ball.visible) { dir = this.bState.disp.clone().sub(local.disp); dir.y = Math.min(dir.y * 0.15, 0); }
      else {
        const v = local.tv.clone();
        if (local.grounded && fwd.y > -0.8 && Math.abs(fwd.y) < 0.85) dir = fwd.clone();
        else dir = v.lengthSq() > 25 ? v : this.camDir.clone();
        dir.y = 0;
      }
      if (dir.lengthSq() < 0.01) dir.copy(this.camDir); dir.y = 0; dir.normalize();
      this.camDir.lerp(dir, Math.min(1, dt * (this.ballCam ? 7 : 5))).normalize();
      const dist = 12.5 * Math.max(1, local.mesh.scale.x), hgt = 4.8 * Math.max(1, local.mesh.scale.x);
      const want = local.disp.clone().addScaledVector(this.camDir, -dist); want.y += hgt;
      if (this.world.type === 'track') { const i = this.world.nearest(want, local.ti ?? -1); local.ti = i; const s = this.world.samples[i]; want.y = Math.max(want.y, s.c.y + 2); }
      else want.y = Math.max(want.y, 1.5);
      if (!demo) this.camPos.lerp(want, Math.min(1, dt * 12));
      let look = local.disp.clone().add(new V(0, 1.6, 0)).addScaledVector(this.camDir, 4);
      if (this.ballCam && this.ball && this.ball.visible) {
        const toBall = this.bState.disp.clone(); look.lerp(toBall, 0.12); look.y = Math.max(look.y, local.disp.y + 1);
      }
      this.camLook.lerp(look, Math.min(1, dt * 14));
      this.camera.position.copy(this.camPos);
      if (this.shake > 0) { this.shake -= dt; this.camera.position.add(new V(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(this.shake * 1.2)); }
      this.camera.lookAt(this.camLook);
      const fov = 74 + (local.boosting ? 6 : 0) + Math.min(6, local.tv.length() / 14);
      this.camera.fov += (fov - this.camera.fov) * Math.min(1, dt * 4); this.camera.updateProjectionMatrix();
      updateLoops(local.tv.length(), local.boosting, local.grounded, local.drifting, dt);
      // shadows follow the player on tracks
      if (this.world.type === 'track') {
        const L = this.env.L; L.sun.target.position.copy(local.disp); L.sun.position.copy(local.disp).addScaledVector(L.dir, 200);
      }
    } else {
      // spectator: orbit the ball / centre
      const c = this.ball ? this.bState.disp : new V(0, 0, 0);
      const a = this.t * 0.1;
      this.camera.position.set(c.x + Math.cos(a) * 90, 50, c.z + Math.sin(a) * 90); this.camera.lookAt(c);
    }
    if (this.composer) this.composer.render(dt); else this.renderer.render(this.scene, this.camera);
  }
}
