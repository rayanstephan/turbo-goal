// Authoritative game simulation. Runs only on the host (or locally in solo games).
import * as THREE from 'three';
import { statsFor, ITEM_IDS } from './vstats.js';
import { botInput } from './bot.js';

const V = THREE.Vector3, Q = THREE.Quaternion;
const UP = new V(0, 1, 0);
const G = 23;
const BALL_R = 3.2, BALL_MASS = 30, BALL_MAX = 125;
// Rocket League steering curvature table: [speed m/s, curvature 1/m]
const CURV = [[0, 0.197], [17.5, 0.114], [35, 0.067], [52.5, 0.039], [61.25, 0.0314], [87.5, 0.0251]];
function curvature(v) { for (let i = 1; i < CURV.length; i++) if (v <= CURV[i][0]) { const [a, ka] = CURV[i - 1], [b, kb] = CURV[i]; return ka + (kb - ka) * (v - a) / (b - a); } return CURV[CURV.length - 1][1]; }
const _a = new V(), _b = new V(), _c = new V(), _d = new V(), _q = new Q(), _q2 = new Q();
const contacts = [];

export const EFFECTS = ['spin', 'frozen', 'shield', 'slow', 'mega', 'mini', 'mush', 'magnet'];

export function emptyInput() {
  return { throttle: 0, steer: 0, pitch: 0, yaw: 0, roll: 0, boost: false, drift: false, jump: false, jc: 0, ic: 0, rc: 0 };
}

export class Sim {
  constructor(cfg, world) {
    this.cfg = cfg;
    this.world = world;
    this.mode = cfg.mode;
    this.t = 0;
    this.events = [];
    this.evId = 0;
    this.cars = [];
    this.teams = cfg.teamCount;
    this.score = new Array(Math.max(this.teams, 1)).fill(0);
    this.clock = cfg.mode === 'soccer' && cfg.matchType === 'time' ? cfg.minutes * 60 : 0;
    this.overtime = false;
    this.projectiles = [];
    this.pid = 1;
    this.boxes = world.boxes.map(p => ({ p, t: 0 }));
    this.pads = world.pads.map(p => ({ ...p, t: 0 }));
    this.goalScale = world.goals ? world.goals.map(() => 0) : [];
    this.giantT = 0;
    this.touches = [];
    this.finishOrder = [];
    this.raceEndT = -1;
    let slot = 0;
    const perTeam = {};
    cfg.players.forEach(p => { perTeam[p.team] = (perTeam[p.team] || 0) + 1; });
    const teamIdx = {};
    for (const pl of cfg.players) {
      const st = statsFor(pl.vehicle, cfg.handling);
      const car = {
        id: pl.id, name: pl.name, team: pl.team, vtype: pl.vehicle, bot: !!pl.bot, skill: pl.skill || 1,
        st, p: new V(), v: new V(), q: new Q(), w: new V(), surfN: new V(0, 1, 0),
        grounded: true, jumped: false, dj: false, jumpT: 0, holdT: 0, airT: 0, flipT: 0, flipAxis: new V(),
        boost: 34, boosting: false, item: null, roll: 0, demoT: 0, upsideT: 0,
        eff: Object.fromEntries(EFFECTS.map(e => [e, 0])),
        in: emptyInput(), lastJc: 0, lastIc: 0, lastRc: 0,
        ti: -1, lap: 0, prog: 0, lastS: 0, finished: false, place: 0, goals: 0, botMem: {},
        slot: slot++, teamI: teamIdx[pl.team] = (teamIdx[pl.team] ?? -1) + 1, teamN: perTeam[pl.team],
      };
      this.cars.push(car);
    }
    this.ball = this.mode === 'soccer' ? { p: new V(), v: new V(), r: BALL_R, q: new Q() } : null;
    this.resetPositions();
    this.phase = 'countdown';
    this.phaseT = 3.5;
    if (this.mode === 'race') this.cars.forEach(c => { c.boost = 50; });
  }

  ev(type, data) { this.events.push({ id: ++this.evId, type, t: this.t, ...data }); if (this.events.length > 60) this.events.shift(); }

  resetPositions() {
    const w = this.world;
    for (const c of this.cars) {
      let sp;
      if (this.mode === 'soccer') sp = w.spawn(c.team, c.teamI, c.teamN);
      else { sp = w.spawn(c.slot); c.ti = sp.i; c.lastS = w.samples[sp.i].s; c.prog = c.lastS - w.length; c.lap = 0; c.finished = false; }
      c.p.copy(sp.p); c.v.set(0, 0, 0); c.w.set(0, 0, 0);
      c.q.setFromAxisAngle(UP, sp.yaw);
      c.grounded = true; c.surfN.set(0, 1, 0); c.jumped = c.dj = false; c.flipT = 0; c.demoT = 0; c.drift = null;
      if (this.mode === 'race' && w.samples[sp.i]) {
        const s = w.samples[sp.i];
        c.surfN.copy(s.N);
        _q.setFromUnitVectors(UP, s.N); c.q.premultiply(_q);
      }
      if (this.mode === 'soccer') c.boost = 34;
      for (const e of EFFECTS) c.eff[e] = 0;
    }
    if (this.ball) { this.ball.p.copy(w.ballSpawn); this.ball.v.set(0, 0, 0); this.touches = []; }
    this.projectiles = this.projectiles.filter(p => p.type === 'banana' && this.mode === 'race');
  }

  setInput(id, inp) { const c = this.cars.find(c => c.id === id); if (c) Object.assign(c.in, inp); }
  removeCar(id) { this.cars = this.cars.filter(c => c.id !== id); }

  step(dt) {
    this.t += dt;
    // Phase timers
    if (this.phase === 'countdown') {
      this.phaseT -= dt;
      if (this.phaseT <= 0) { this.phase = 'play'; this.ev('go', {}); }
    } else if (this.phase === 'goal') {
      this.phaseT -= dt;
      if (this.phaseT <= 0) {
        if (this.ended) { this.phase = 'over'; this.ev('over', {}); }
        else { this.resetPositions(); this.phase = 'countdown'; this.phaseT = 3; }
      }
    } else if (this.phase === 'play') {
      if (this.mode === 'soccer' && this.cfg.matchType === 'time' && !this.overtime && !this.cfg.practice) {
        this.clock -= dt;
        if (this.clock <= 0) {
          this.clock = 0;
          const top = Math.max(...this.score);
          if (this.score.filter(s => s === top).length > 1) { this.overtime = true; this.ev('overtime', {}); }
          else { this.phase = 'over'; this.ev('over', {}); }
        }
      }
      if (this.mode === 'race') {
        this.clock += dt;
        if (this.raceEndT > 0) { this.raceEndT -= dt; if (this.raceEndT <= 0) { this.phase = 'over'; this.ev('over', {}); } }
      }
    }
    const frozen = this.phase === 'countdown' || this.phase === 'over';

    for (const c of this.cars) {
      if (c.bot) Object.assign(c.in, botInput(this, c, dt));
      // presses are counted so that short taps survive dropped packets
      c.jumpPress = c.in.jc !== c.lastJc; c.lastJc = c.in.jc;
      c.itemPress = c.in.ic !== c.lastIc; c.lastIc = c.in.ic;
      c.resetPress = c.in.rc !== c.lastRc; c.lastRc = c.in.rc;
      if (frozen) { c.jumpPress = c.itemPress = false; }
      this.stepCar(c, dt, frozen);
    }
    this.stepProjectiles(dt);
    if (this.ball) this.stepBall(dt);
    this.carCar();
    this.pickups(dt);
    if (this.mode === 'race') this.raceProgress();
    for (let i = 0; i < this.goalScale.length; i++) {
      if (this.goalScale[i] > 0) { this.goalScale[i] -= dt; }
      const g = this.world.goals[i]; const target = this.goalScale[i] > 0 ? 0.55 : 1;
      g.scale += (target - g.scale) * Math.min(1, dt * 4);
    }
    if (this.giantT > 0) this.giantT -= dt;
    if (this.ball) { const tr = this.giantT > 0 ? BALL_R * 1.9 : BALL_R; this.ball.r += (tr - this.ball.r) * Math.min(1, dt * 3); }
  }

  // ------------------------------------------------------------ cars
  stepCar(c, dt, frozen) {
    const st = c.st, e = c.eff, inp = c.in;
    for (const k of EFFECTS) if (e[k] > 0) e[k] = Math.max(0, e[k] - dt);
    if (c.roll > 0) { c.roll -= dt; if (c.roll <= 0) { c.roll = 0; c.item = this.pickItem(c); this.ev('item', { car: c.id, item: c.item }); } }
    if (c.demoT > 0) {
      c.demoT -= dt;
      if (c.demoT <= 0) this.respawn(c);
      return;
    }
    if (frozen) { c.v.set(0, 0, 0); c.w.set(0, 0, 0); c.boosting = false; return; }
    if (c.resetPress && this.mode === 'race') { this.respawn(c); return; }
    if (c.resetPress && this.cfg.practice && this.ball) {
      // practice: drop the ball in front of the car
      const f = new V(0, 0, 1).applyQuaternion(c.q); f.y = 0; if (f.lengthSq() < 0.01) f.set(0, 0, 1); f.normalize();
      this.ball.p.copy(c.p).addScaledVector(f, 30); this.ball.p.y = 14;
      const lim = 40; this.ball.p.x = Math.max(-lim, Math.min(lim, this.ball.p.x)); this.ball.p.z = Math.max(-60, Math.min(60, this.ball.p.z));
      this.ball.v.set(0, 0, 0); this.ev('reset', {});
    }
    if (this.cfg.practice) c.boost = 100;

    const ctrl = e.spin <= 0 && e.frozen <= 0;
    const slowMul = (e.slow > 0 ? 0.6 : 1) * (e.mini > 0 ? 0.72 : 1) * (e.mega > 0 ? 1.08 : 1);
    const fwd = _a.set(0, 0, 1).applyQuaternion(c.q);
    const up = _b.set(0, 1, 0).applyQuaternion(c.q);
    const right = _c.crossVectors(fwd, up);
    const boostCap = st.boostMax * slowMul * (e.mush > 0 ? 1.22 : 1);
    c.boosting = false;
    const wantBoost = ctrl && inp.boost && (c.boost > 0 || e.mush > 0);

    if (c.itemPress && c.item && c.roll <= 0 && ctrl) this.useItem(c);
    if (e.mush > 0) { c.v.addScaledVector(fwd, 30 * dt); c.boosting = true; }

    if (c.grounded) {
      const n = c.surfN;
      let vf = c.v.dot(fwd), vl = c.v.dot(right);
      const vn = c.v.dot(n);
      const max = st.maxSpeed * slowMul;
      const kart = this.cfg.physics !== 'rocket';
      if (ctrl) {
        const th = inp.throttle;
        if (th !== 0) {
          if (vf * th < 0) vf += th * (kart ? 95 : 122) * dt;
          else {
            const lim = th > 0 ? max : max * 0.55;
            const x = Math.abs(vf) / lim;
            // kart: punchy launch that eases into top speed; rocket: Rocket League's throttle curve
            const a = kart ? st.accel * 1.55 * (1 - 0.55 * x * x) : st.accel / 34 * (x < 0.993 ? 56 - 50.4 * x : 0);
            if (x < 1) vf += th * a * dt;
          }
        } else if (!wantBoost) vf -= Math.sign(vf) * Math.min(Math.abs(vf), (kart ? 11 : 18.4) * dt);
        if (wantBoost) {
          vf += st.boostAccel * dt;
          c.boosting = true;
          if (e.mush <= 0) c.boost = Math.max(0, c.boost - 33.3 * dt);
        }
        if (!c.boosting && vf > max && (kart || inp.throttle <= 0)) vf -= (vf - max) * (kart ? 1.4 : 0.9) * dt;
      } else {
        vf *= Math.exp(-2.2 * dt);
      }
      vf = Math.min(vf, boostCap);
      // Mario Kart style drift: hop in while steering, hold to charge a mini-turbo, release to fire it
      if (kart) {
        if (ctrl && inp.drift && !c.drift && Math.abs(inp.steer) > 0.3 && vf > 14) {
          c.drift = { dir: Math.sign(inp.steer), t: 0, stage: 0 };
          c.v.addScaledVector(n, 3.6); this.ev('hop', { car: c.id });
        }
        if (c.drift && (!inp.drift || vf < 9 || !ctrl)) {
          const st2 = c.drift.stage; c.drift = null;
          if (st2 > 0 && ctrl) { e.mush = Math.max(e.mush, [0, 0.5, 0.95, 1.45][st2]); this.ev('miniturbo', { car: c.id, stage: st2 }); }
        }
      }
      const drift = ctrl && inp.drift;
      const grip = st.grip * this.world.theme.grip;
      vl *= Math.exp(-(c.drift ? 3.2 : drift && !kart ? 1.2 : (kart ? 19 : 13) * grip) * dt);
      c.v.copy(fwd).multiplyScalar(vf).addScaledVector(right, vl).addScaledVector(n, vn);
      // steering
      if (ctrl) {
        const sp = Math.abs(vf);
        let rate, steer = inp.steer;
        if (c.drift) {
          const d = c.drift; d.t += dt * (0.65 + 0.45 * Math.max(0, steer * d.dir));
          d.stage = d.t > 2.3 ? 3 : d.t > 1.25 ? 2 : d.t > 0.55 ? 1 : 0;
          steer = d.dir * (0.55 + 0.45 * Math.max(-1, Math.min(1, steer * d.dir + 0.25)));
          rate = 2.7 * (st.turnLow / 3.1);
        } else if (kart) {
          rate = (st.turnLow * 0.92 + (st.turnHigh * 1.15 - st.turnLow * 0.92) * Math.min(1, sp / st.boostMax)) * Math.min(1, sp / 4);
        } else {
          rate = sp * curvature(sp) * (st.turnLow / 3.1) * (drift ? 1.45 : 1);
        }
        const ang = -steer * rate * dt * (vf >= -0.5 ? 1 : -1);
        _q.setFromAxisAngle(n, ang); c.q.premultiply(_q);
        c.v.lerp(_d.copy(c.v).applyQuaternion(_q), c.drift ? 0.55 : drift && !kart ? 0.2 : 0.9);
      } else if (e.spin > 0) {
        _q.setFromAxisAngle(n, 14 * dt); c.q.premultiply(_q);
      }
      // keep wheels on the surface
      _d.set(0, 1, 0).applyQuaternion(c.q);
      _q.setFromUnitVectors(_d, n); _q2.identity().slerp(_q, Math.min(1, dt * 18)); c.q.premultiply(_q2);
      if (n.y < 0.95) c.v.addScaledVector(n, -15 * dt); // stick to walls
      c.v.y -= G * dt;
      if (n.y < 0.3 && c.v.length() < 9) { c.grounded = false; c.v.addScaledVector(n, 3); c.airT = 0; c.jumped = true; c.jumpT = 2; }
      if (ctrl && c.jumpPress && c.grounded) {
        c.v.addScaledVector(n, st.jump * (e.mega > 0 ? 1.15 : 1));
        c.grounded = false; c.jumped = true; c.dj = false; c.jumpT = 0; c.holdT = 0.2; c.airT = 0;
        this.ev('jump', { car: c.id });
      }
      c.w.set(0, 0, 0);
    } else if (ctrl && (c.jumpPress || c.resetPress) && c.onBack) {
      // upside down or on its side: jump (or reset) flips the car back onto its wheels
      this.rightCar(c); this.ev('jump', { car: c.id });
    } else {
      c.airT += dt; c.jumpT += dt;
      if (c.holdT > 0) { if (inp.jump && ctrl) c.v.addScaledVector(up, st.jumpHold * dt); c.holdT -= dt; if (!inp.jump) c.holdT = 0; }
      // second jump / flip
      if (ctrl && c.jumpPress && !c.dj && (c.jumped ? c.jumpT < 1.4 : c.airT < 1.4)) {
        c.dj = true;
        const sx = inp.steer, sy = inp.pitch;
        const mag = Math.hypot(sx, sy);
        if (mag > 0.45) {
          const fh = _d.set(fwd.x, 0, fwd.z);
          if (fh.lengthSq() < 0.01) fh.set(c.v.x, 0, c.v.z);
          fh.normalize();
          const rh = new V().crossVectors(fh, UP);
          const dir = fh.clone().multiplyScalar(sy / mag).addScaledVector(rh, sx / mag);
          c.v.addScaledVector(dir, st.flip);
          if (c.v.y < 0) c.v.y = 0;
          c.flipAxis.set(sy / mag, 0, sx / mag).normalize();
          c.flipT = 0.62;
          this.ev('flip', { car: c.id });
        } else {
          c.v.addScaledVector(up, st.dj);
          this.ev('jump', { car: c.id });
        }
      }
      // rotation
      if (ctrl && inp.throttle) c.v.addScaledVector(fwd, 2.3 * inp.throttle * dt);
      if (c.flipT > 0) {
        c.flipT -= dt;
        // flip cancel: pull the stick against a front/back flip to stop the rotation
        if (c.flipAxis.x !== 0 && inp.pitch * Math.sign(c.flipAxis.x) < -0.5) c.flipAxis.x *= Math.exp(-8 * dt);
        c.w.copy(c.flipAxis).multiplyScalar(9.5).applyQuaternion(c.q);
        if (c.flipT <= 0) c.w.multiplyScalar(0.25);
      } else if (ctrl) {
        _q.copy(c.q).invert();
        const wl = _d.copy(c.w).applyQuaternion(_q);
        const a = st.air;
        let pi = inp.pitch, yi = -inp.yaw, ri = inp.roll;
        if (inp.drift && !ri && !c.drift) { ri = inp.steer; yi = 0; }
        wl.x += (12.1 * a * pi - 2.8 * (1 - Math.abs(pi)) * wl.x) * dt;
        wl.y += (8.9 * a * yi - 1.9 * (1 - Math.abs(yi)) * wl.y) * dt;
        wl.z += (36 * a * ri - 4.5 * wl.z) * dt;
        if (this.cfg.physics !== 'rocket') {
          // kart feel: the car rights itself in the air so it lands on its wheels
          const upL = _a.set(0, 1, 0).applyQuaternion(_q); // world up in car space
          const k = (Math.abs(pi) + Math.abs(ri) + Math.abs(yi) > 0.3 ? 2.5 : 7);
          wl.x += (-upL.z * k - wl.x * 2.2) * dt * (c.airT > 0.12 ? 1 : 0);
          wl.z += (upL.x * k - wl.z * 2.2) * dt * (c.airT > 0.12 ? 1 : 0);
        }
        const m = wl.length(); if (m > 5.5) wl.multiplyScalar(5.5 / m);
        c.w.copy(wl).applyQuaternion(c.q);
      } else if (e.spin > 0) {
        c.w.set(0, 14, 0);
      } else c.w.multiplyScalar(Math.exp(-2 * dt));
      if (wantBoost) {
        c.v.addScaledVector(fwd, st.boostAccel * 1.05 * dt);
        c.boosting = true;
        if (e.mush <= 0) c.boost = Math.max(0, c.boost - 33.3 * dt);
      }
      c.v.y -= G * st.grav * dt;
      const wm = c.w.length();
      if (wm > 1e-5) { _q.setFromAxisAngle(_d.copy(c.w).divideScalar(wm), wm * dt); c.q.premultiply(_q).normalize(); }
    }
    // magnet in race: pull towards car ahead
    if (e.magnet > 0 && this.mode === 'race') {
      const t = this.carAhead(c);
      if (t) { _d.copy(t.p).sub(c.p); const l = _d.length(); if (l < 140 && l > 4) c.v.addScaledVector(_d, 18 * dt / l); }
    }
    const sp = c.v.length(), cap = boostCap * 1.05;
    if (sp > cap) c.v.multiplyScalar(cap / sp);
    if (this.mode === 'race' && e.mush <= 0) c.boost = Math.min(100, c.boost + 5 * dt);
    if (e.frozen > 0) { c.v.x *= Math.exp(-4 * dt); c.v.z *= Math.exp(-4 * dt); }

    c.p.addScaledVector(c.v, dt);
    this.carWorld(c, dt);
  }

  carWorld(c, dt) {
    const r = c.st.rad * (c.eff.mega > 0 ? 1.5 : c.eff.mini > 0 ? 0.8 : 1);
    const margin = 0.12;
    this.world.contacts(c.p, r + margin, contacts, c);
    const up = _b.set(0, 1, 0).applyQuaternion(c.q);
    let bestN = null, bestDot = -2, hitFloor = false;
    for (const ct of contacts) {
      const depth = ct.depth - margin;
      const ud = up.dot(ct.n);
      if (ct.climb && ud > 0.45) {
        if (depth > 0) c.p.addScaledVector(ct.n, depth);
        const vn = c.v.dot(ct.n);
        if (vn < 0) c.v.addScaledVector(ct.n, -vn);
        if (ud > bestDot) { bestDot = ud; bestN = ct.n; }
        if (!c.grounded && vn < -6) this.ev('land', { car: c.id, s: -vn });
      } else if (depth > 0) {
        c.p.addScaledVector(ct.n, depth);
        const vn = c.v.dot(ct.n);
        if (ct.climb && c.grounded && vn < -4 && c.surfN.dot(ct.n) < 0.45 && this.mode === 'soccer') {
          // drive up onto the wall (or down onto the floor)
          _q.setFromUnitVectors(c.surfN, ct.n);
          c.q.premultiply(_q); c.v.applyQuaternion(_q);
          bestN = ct.n; bestDot = 1;
          up.set(0, 1, 0).applyQuaternion(c.q);
        } else if (vn < 0) {
          c.v.addScaledVector(ct.n, -vn * 1.25);
          if (ct.climb) hitFloor = true;
          if (vn < -10) this.ev('bonk', { car: c.id, s: -vn });
        }
      }
    }
    if (bestN) {
      if (!c.grounded) { c.jumped = false; c.dj = false; c.flipT = 0; c.w.set(0, 0, 0); }
      c.grounded = true; c.surfN.copy(bestN); c.airT = 0; c.upsideT = 0;
    } else {
      if (c.grounded) { c.grounded = false; c.airT = 0; }
      c.onBack = hitFloor;
      if (hitFloor && c.v.length() < 18) {
        c.upsideT += dt;
        if (c.upsideT > 0.6) { // auto-right when stuck on the roof or side
          const f = _d.set(0, 0, 1).applyQuaternion(c.q); f.y = 0;
          const yaw = Math.atan2(f.x, f.z);
          c.q.setFromAxisAngle(UP, yaw); c.v.set(0, 6, 0); c.upsideT = 0; c.p.y += 0.5;
        }
      } else c.upsideT = 0;
    }
  }

  rightCar(c) {
    const f = _d.set(0, 0, 1).applyQuaternion(c.q); f.y = 0; if (f.lengthSq() < 0.01) f.set(0, 0, 1);
    c.q.setFromAxisAngle(UP, Math.atan2(f.x, f.z));
    c.v.y = Math.max(c.v.y, 7); c.p.y += 0.4; c.w.set(0, 0, 0); c.upsideT = 0; c.onBack = false;
    c.jumped = true; c.dj = false; c.jumpT = 0.3; c.flipT = 0;
  }

  respawn(c) {
    c.demoT = 0;
    if (this.mode === 'soccer') {
      const sp = this.world.spawn(c.team, (c.teamI + 3) % 4, 2);
      c.p.copy(sp.p); c.q.setFromAxisAngle(UP, sp.yaw); c.boost = Math.max(c.boost, 34);
    } else {
      const w = this.world; const i = c.ti >= 0 ? c.ti : 0; const s = w.samples[i];
      c.p.copy(s.c).addScaledVector(s.N, 1.4);
      c.q.setFromAxisAngle(UP, Math.atan2(s.T.x, s.T.z));
      _q.setFromUnitVectors(UP, s.N); c.q.premultiply(_q);
    }
    c.v.set(0, 0, 0); c.w.set(0, 0, 0); c.grounded = false; c.jumped = c.dj = false; c.flipT = 0;
    for (const k of EFFECTS) c.eff[k] = 0;
    c.eff.shield = 1.5;
  }

  demolish(c, by) {
    if (c.demoT > 0) return;
    c.demoT = 3; c.v.set(0, 0, 0); c.item = null; c.roll = 0;
    this.ev('demo', { car: c.id, by: by ? by.id : null, p: c.p.toArray() });
  }

  hit(c, kind, by) {
    if (c.demoT > 0) return false;
    if (c.eff.shield > 0) { c.eff.shield = 0; this.ev('shieldpop', { car: c.id }); return false; }
    if (kind === 'freeze') { c.eff.frozen = 2.3; }
    else { c.eff.spin = 1.2; c.v.multiplyScalar(0.35); c.v.addScaledVector(c.grounded ? c.surfN : UP, 7); c.grounded = false; }
    this.ev('hit', { car: c.id, kind, by: by ? by.id : null });
    return true;
  }

  // ------------------------------------------------------------ ball
  stepBall(dt) {
    const b = this.ball;
    if (this.phase === 'goal') { b.v.multiplyScalar(0.96); b.p.addScaledVector(b.v, dt); return; }
    if (this.phase === 'countdown' || this.phase === 'over') return;
    b.v.y -= G * dt;
    b.v.multiplyScalar(1 - 0.03 * dt);
    for (const c of this.cars) {
      if (c.eff.magnet > 0 && c.demoT <= 0) {
        _d.copy(c.p).sub(b.p); const l = _d.length();
        if (l < 90 && l > 1) b.v.addScaledVector(_d, 48 * (1.1 - l / 90) * dt / l);
      }
    }
    const sub = 2, h = dt / sub;
    for (let k = 0; k < sub; k++) {
      b.p.addScaledVector(b.v, h);
      this.world.contacts(b.p, b.r, contacts, b);
      for (const ct of contacts) {
        b.p.addScaledVector(ct.n, ct.depth);
        const vn = b.v.dot(ct.n);
        if (vn < 0) {
          b.v.addScaledVector(ct.n, -vn * (1 + this.world.theme.bounce));
          const vt = _d.copy(b.v).addScaledVector(ct.n, -b.v.dot(ct.n));
          b.v.addScaledVector(vt, -0.04);
          if (vn < -8) this.ev('bounce', { s: -vn });
        }
      }
      for (const c of this.cars) this.carBall(c, b);
    }
    const s = b.v.length(); if (s > BALL_MAX) b.v.multiplyScalar(BALL_MAX / s);
    const g = this.world.checkGoal(b.p, b.r * 0.6);
    if (g && this.phase === 'play') this.goal(g);
  }

  carBall(c, b) {
    if (c.demoT > 0) return;
    const st = c.st;
    const sc = c.eff.mega > 0 ? 1.5 : c.eff.mini > 0 ? 0.8 : 1;
    _q.copy(c.q).invert();
    const rel = _d.copy(b.p).sub(c.p).applyQuaternion(_q);
    const hx = st.half[0] * sc, hy = st.half[1] * sc, hz = st.half[2] * sc;
    const cx = Math.max(-hx, Math.min(hx, rel.x)), cy = Math.max(-hy, Math.min(hy, rel.y)), cz = Math.max(-hz, Math.min(hz, rel.z));
    let dx = rel.x - cx, dy = rel.y - cy, dz = rel.z - cz;
    let dist = Math.hypot(dx, dy, dz);
    if (dist >= b.r) return;
    if (dist < 1e-4) { dx = rel.x; dy = rel.y + 0.5; dz = rel.z; dist = Math.hypot(dx, dy, dz) || 1; }
    const n = new V(dx / dist, dy / dist, dz / dist).applyQuaternion(c.q);
    const pen = b.r - dist;
    b.p.addScaledVector(n, pen);
    const vrel = new V().subVectors(b.v, c.v);
    const vn = vrel.dot(n);
    if (vn < 0) {
      const mc = st.mass * (c.eff.mega > 0 ? 2 : 1);
      // physical part (almost no bounce), then Rocket League's extra "hit" impulse
      const j = -(1.03) * vn / (1 / BALL_MASS + 1 / mc);
      b.v.addScaledVector(n, j / BALL_MASS);
      c.v.addScaledVector(n, -j / mc);
      const fwd = new V(0, 0, 1).applyQuaternion(c.q);
      const dir = new V().subVectors(b.p, c.p); dir.y *= 0.35; dir.normalize();
      dir.addScaledVector(fwd, -0.35 * dir.dot(fwd)).normalize();
      const rv = Math.min(161, vrel.length());
      const scale = rv <= 17.5 ? 0.65 : rv <= 80.5 ? 0.65 - 0.1 * (rv - 17.5) / 63 : 0.55 - 0.25 * (rv - 80.5) / 80.5;
      b.v.addScaledVector(dir, rv * scale * Math.min(1.6, Math.sqrt(mc / 180)));
      this.touch(c);
      if (-vn > 6) this.ev('kick', { s: -vn, car: c.id });
    }
  }

  touch(c) {
    const last = this.touches[this.touches.length - 1];
    if (!last || last.id !== c.id) { this.touches.push({ id: c.id, team: c.team, t: this.t }); if (this.touches.length > 8) this.touches.shift(); }
    else last.t = this.t;
  }

  goal(g) {
    let scorer = null;
    for (let i = this.touches.length - 1; i >= 0; i--) if (this.touches[i].team !== g.team) { scorer = this.touches[i]; break; }
    let team;
    if (this.teams <= 2) team = 1 - g.team;
    else team = scorer ? scorer.team : null;
    if (team != null && team >= 0) this.score[team]++;
    const sc = scorer ? this.cars.find(c => c.id === scorer.id) : null;
    if (sc) sc.goals++;
    this.ev('goal', { team, against: g.team, scorer: sc ? sc.name : null, p: this.ball.p.toArray() });
    this.phase = 'goal'; this.phaseT = 3.2;
    const top = Math.max(...this.score);
    if (!this.cfg.practice && (this.overtime || (this.cfg.matchType === 'goals' && top >= this.cfg.goalsToWin))) this.ended = true;
    if (this.cfg.practice) this.phaseT = 2;
  }

  // ------------------------------------------------------------ car vs car
  carCar() {
    const cs = this.cars;
    for (let i = 0; i < cs.length; i++) for (let j = i + 1; j < cs.length; j++) {
      const a = cs[i], b = cs[j];
      if (a.demoT > 0 || b.demoT > 0) continue;
      const ra = 1.9 * (a.st.half[2] / 2.15) * (a.eff.mega > 0 ? 1.5 : 1), rb = 1.9 * (b.st.half[2] / 2.15) * (b.eff.mega > 0 ? 1.5 : 1);
      const d = _d.subVectors(b.p, a.p); const l = d.length();
      if (l >= ra + rb || l < 1e-4) continue;
      const n = d.divideScalar(l).clone();
      const pen = ra + rb - l;
      const ma = a.st.mass * (a.eff.mega > 0 ? 3 : 1), mb = b.st.mass * (b.eff.mega > 0 ? 3 : 1);
      a.p.addScaledVector(n, -pen * mb / (ma + mb)); b.p.addScaledVector(n, pen * ma / (ma + mb));
      const vrel = new V().subVectors(b.v, a.v); const vn = vrel.dot(n);
      if (vn >= 0) continue;
      const friendly = this.teams > 1 && a.team === b.team && this.mode === 'soccer';
      // demolitions at supersonic speed
      const demoCheck = (att, vic, dir) => {
        const f = new V(0, 0, 1).applyQuaternion(att.q);
        const spd = att.v.dot(f);
        return !friendly && this.mode === 'soccer' && spd > att.st.boostMax * 0.94 && f.dot(dir) > 0.6 && vic.eff.shield <= 0;
      };
      if (demoCheck(a, b, n)) { this.demolish(b, a); continue; }
      if (demoCheck(b, a, n.clone().negate())) { this.demolish(a, b); continue; }
      const jimp = -(1.3) * vn / (1 / ma + 1 / mb);
      a.v.addScaledVector(n, -jimp / ma); b.v.addScaledVector(n, jimp / mb);
      if (!friendly && -vn > 12) {
        // bump: lighter car gets popped
        if (this.cfg.physics === 'rocket') { if (ma >= mb) { b.v.y += Math.min(9, -vn * 0.18); b.grounded = false; } else { a.v.y += Math.min(9, -vn * 0.18); a.grounded = false; } }
        else { a.v.addScaledVector(n, -Math.min(8, -vn * 0.25) * mb / (ma + mb)); b.v.addScaledVector(n, Math.min(8, -vn * 0.25) * ma / (ma + mb)); }
      }
      if (a.eff.mega > 0 && b.eff.mega <= 0) this.hit(b, 'crush', a);
      if (b.eff.mega > 0 && a.eff.mega <= 0) this.hit(a, 'crush', b);
      if (-vn > 8) this.ev('bump', { s: -vn, car: a.id });
    }
  }

  // ------------------------------------------------------------ items & pads
  pickups(dt) {
    if (this.cfg.items) for (const bx of this.boxes) {
      if (bx.t > 0) { bx.t -= dt; continue; }
      for (const c of this.cars) {
        if (c.demoT > 0 || c.item || c.roll > 0) continue;
        if (c.p.distanceToSquared(bx.p) < 16) { bx.t = 6; c.roll = 1.1; this.ev('box', { car: c.id }); break; }
      }
    }
    for (const pd of this.pads) {
      if (pd.t > 0) { pd.t -= dt; continue; }
      for (const c of this.cars) {
        if (c.demoT > 0 || c.boost >= 100) continue;
        const dx = c.p.x - pd.x, dz = c.p.z - pd.z, rr = pd.big ? 4 : 2.8;
        if (dx * dx + dz * dz < rr * rr && c.p.y < 4) {
          c.boost = Math.min(100, c.boost + (pd.big ? 100 : 12)); pd.t = pd.big ? 10 : 4;
          this.ev('pad', { car: c.id, big: pd.big }); break;
        }
      }
    }
    if (this.mode === 'race') {
      const w = this.world;
      for (const dp of w.dash) for (const c of this.cars) {
        if (c.ti < 0 || c.demoT > 0) continue;
        const diff = Math.abs(c.ti - dp.i);
        if (diff <= 2) {
          const s = w.samples[dp.i]; const u = _d.copy(c.p).sub(s.c).dot(s.L);
          if (Math.abs(u - dp.u) < 4.5 && c.eff.mush < 0.5) { c.eff.mush = 0.9; this.ev('dash', { car: c.id }); }
        }
      }
    }
  }

  pickItem(c) {
    let pool = ITEM_IDS.slice();
    if (this.mode === 'race') {
      // trailing cars get stronger items
      const n = this.cars.length; const place = c.place || 1;
      const frac = n > 1 ? (place - 1) / (n - 1) : 0;
      if (frac < 0.34) pool = ['banana', 'banana', 'shell', 'shield', 'boost', 'jump', 'freeze', 'shrink'];
      else if (frac < 0.7) pool = ITEM_IDS.concat(['shell', 'boost']);
      else pool = ['boost', 'boost', 'shell', 'shell', 'lightning', 'magnet', 'giant', 'freeze', 'shrink'];
    } else if (this.teams > 2 || this.cars.length > 1) {
      pool = ITEM_IDS.concat(['boost', 'shell', 'banana']);
    }
    return pool[Math.floor(Math.random() * pool.length)];
  }

  opponents(c) {
    return this.cars.filter(o => o !== c && o.demoT <= 0 && o.team !== c.team);
  }

  carAhead(c) {
    if (this.mode !== 'race') return null;
    return this.cars.find(o => o.place === c.place - 1) || null;
  }

  useItem(c) {
    const it = c.item; c.item = null;
    const fwd = new V(0, 0, 1).applyQuaternion(c.q);
    const opp = this.opponents(c);
    this.ev('use', { car: c.id, item: it });
    switch (it) {
      case 'boost':
        c.eff.mush = 1.4; c.v.addScaledVector(fwd, 18); c.boost = Math.min(100, c.boost + 40); break;
      case 'banana': {
        const p = c.p.clone().addScaledVector(fwd, -5);
        this.projectiles.push({ id: this.pid++, type: 'banana', p, v: new V(), owner: c.id, life: 45, ti: c.ti });
        break;
      }
      case 'shell': {
        let target = null;
        if (this.mode === 'race') target = this.carAhead(c);
        if (!target) {
          let best = 1e9;
          for (const o of opp) {
            const d = o.p.clone().sub(c.p); const l = d.length();
            const score = l * (d.dot(fwd) > 0 ? 1 : 2.5);
            if (score < best) { best = score; target = o; }
          }
        }
        const p = c.p.clone().addScaledVector(fwd, 4); p.y = Math.max(p.y, 1.2);
        this.projectiles.push({ id: this.pid++, type: 'shell', p, v: fwd.clone().multiplyScalar(Math.max(60, c.v.length() + 25)), owner: c.id, target: target ? target.id : null, life: 7, ti: c.ti });
        break;
      }
      case 'magnet': c.eff.magnet = 5; break;
      case 'giant':
        if (this.mode === 'soccer') this.giantT = 9; else c.eff.mega = 6; break;
      case 'freeze': {
        let target = null, best = 1e9;
        for (const o of opp) {
          const d = o.p.clone().sub(c.p); const l = d.length(); if (l > 150) continue;
          const score = l * (d.dot(fwd) / l > 0.3 ? 1 : 3);
          if (score < best) { best = score; target = o; }
        }
        if (target) { this.hit(target, 'freeze', c); this.ev('beam', { a: c.p.toArray(), b: target.p.toArray() }); }
        else this.ev('beam', { a: c.p.toArray(), b: c.p.clone().addScaledVector(fwd, 80).toArray() });
        break;
      }
      case 'shrink':
        if (this.mode === 'soccer') {
          const gi = this.world.goals.findIndex(g => g.team === c.team);
          if (gi >= 0) this.goalScale[gi] = 12;
        } else for (const o of opp) if (o.eff.shield <= 0) o.eff.mini = 5;
        break;
      case 'shield': c.eff.shield = 7; break;
      case 'jump':
        c.v.addScaledVector(c.grounded ? c.surfN : UP, 26); c.grounded = false; c.jumped = true; c.dj = false; c.jumpT = 0; c.airT = 0; break;
      case 'lightning':
        for (const o of opp) { if (o.eff.shield > 0) { o.eff.shield = 0; continue; } o.eff.slow = 4.5; o.eff.spin = 0.5; o.item = null; o.roll = 0; }
        this.ev('lightning', { car: c.id });
        break;
    }
  }

  stepProjectiles(dt) {
    const keep = [];
    for (const pr of this.projectiles) {
      pr.life -= dt;
      if (pr.life <= 0) continue;
      let dead = false;
      if (pr.type === 'shell') {
        const t = pr.target != null ? this.cars.find(c => c.id === pr.target && c.demoT <= 0) : null;
        const sp = pr.v.length();
        if (t) {
          const want = _d.copy(t.p).sub(pr.p).normalize().multiplyScalar(sp);
          pr.v.lerp(want, Math.min(1, dt * 4.5)).setLength(Math.min(95, sp + 20 * dt));
        }
        pr.p.addScaledVector(pr.v, dt);
        // ride along the ground/walls
        this.world.contacts(pr.p, 1.0, contacts, pr);
        for (const ct of contacts) {
          pr.p.addScaledVector(ct.n, ct.depth);
          const vn = pr.v.dot(ct.n); if (vn < 0) pr.v.addScaledVector(ct.n, -vn * (ct.climb ? 1 : 2));
        }
        pr.v.y -= 10 * dt;
        for (const c of this.cars) {
          if (c.demoT > 0 || (c.id === pr.owner && pr.life > 6.5)) continue;
          if (c.p.distanceToSquared(pr.p) < 9) { this.hit(c, 'shell', this.cars.find(o => o.id === pr.owner)); dead = true; break; }
        }
        if (!dead && this.ball && this.ball.p.distanceTo(pr.p) < this.ball.r + 1) {
          this.ball.v.addScaledVector(pr.v.clone().normalize(), 35); this.ball.v.y += 8; dead = true;
          this.ev('kick', { s: 30 });
        }
      } else if (pr.type === 'banana') {
        this.world.contacts(pr.p, 0.6, contacts, pr);
        if (!contacts.length) pr.p.y -= 20 * dt;
        for (const ct of contacts) pr.p.addScaledVector(ct.n, ct.depth);
        for (const c of this.cars) {
          if (c.demoT > 0 || (c.id === pr.owner && pr.life > 44)) continue;
          if (c.p.distanceToSquared(pr.p) < 6.5) { this.hit(c, 'banana'); dead = true; break; }
        }
      }
      if (dead) this.ev('pop', { p: pr.p.toArray(), kind: pr.type });
      else keep.push(pr);
    }
    this.projectiles = keep;
  }

  // ------------------------------------------------------------ race
  raceProgress() {
    const w = this.world, L = w.length;
    for (const c of this.cars) {
      if (c.ti < 0) c.ti = w.nearest(c.p, -1);
      const s = w.samples[c.ti].s;
      let ds = s - c.lastS;
      if (ds < -L / 2) { ds += L; }
      else if (ds > L / 2) { ds -= L; }
      c.prog += ds; c.lastS = s;
      const lap = Math.floor(c.prog / L);
      if (lap > c.lap && !c.finished) {
        c.lap = lap;
        if (c.lap >= this.cfg.laps && !this.cfg.practice) {
          c.finished = true; c.finishTime = this.clock; this.finishOrder.push(c.id);
          this.ev('finish', { car: c.id, place: this.finishOrder.length });
          if (this.raceEndT < 0) this.raceEndT = 25;
          if (this.finishOrder.length === this.cars.length) this.raceEndT = 2;
        } else { this.ev('lap', { car: c.id, lap: c.lap, time: this.clock - (c.lapStart || 0) }); c.lapStart = this.clock; }
      }
    }
    const order = this.cars.slice().sort((a, b) => {
      if (a.finished && b.finished) return this.finishOrder.indexOf(a.id) - this.finishOrder.indexOf(b.id);
      if (a.finished !== b.finished) return a.finished ? -1 : 1;
      return b.prog - a.prog;
    });
    order.forEach((c, i) => { c.place = i + 1; });
  }

  // ------------------------------------------------------------ network snapshot
  snapshot() {
    const r = x => Math.round(x * 1000) / 1000;
    const out = {
      ph: this.phase, pt: r(this.phaseT), clk: r(this.clock), ot: this.overtime ? 1 : 0, sc: this.score.slice(),
      cars: this.cars.map(c => [c.id, r(c.p.x), r(c.p.y), r(c.p.z), r(c.q.x), r(c.q.y), r(c.q.z), r(c.q.w), r(c.v.x), r(c.v.y), r(c.v.z),
        Math.round(c.boost), (c.boosting ? 1 : 0) | (c.grounded ? 2 : 0) | (c.demoT > 0 ? 4 : 0) | (c.roll > 0 ? 8 : 0) | (c.finished ? 16 : 0) | (c.drift ? 32 | (c.drift.stage << 6) | (c.drift.dir > 0 ? 256 : 0) : 0),
        c.item, EFFECTS.map(e => Math.round(c.eff[e] * 10)), c.lap, c.place, c.goals]),
      ball: this.ball ? [r(this.ball.p.x), r(this.ball.p.y), r(this.ball.p.z), r(this.ball.v.x), r(this.ball.v.y), r(this.ball.v.z), r(this.ball.r)] : null,
      pr: this.projectiles.map(p => [p.id, p.type, r(p.p.x), r(p.p.y), r(p.p.z)]),
      bx: this.boxes.map(b => b.t > 0 ? 0 : 1),
      pd: this.pads.map(p => p.t > 0 ? 0 : 1),
      gs: this.world.goals ? this.world.goals.map(g => r(g.scale)) : [],
      fo: this.finishOrder.slice(),
      ev: this.events.filter(e => this.t - e.t < 1.5),
    };
    return out;
  }
}
