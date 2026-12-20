// Computer players. Produce the same input object a human would send.
import * as THREE from 'three';

const V = THREE.Vector3, Q = THREE.Quaternion;
const _f = new V(), _u = new V(), _r = new V(), _d = new V(), _q = new Q();
const clamp = (x, a = -1, b = 1) => Math.max(a, Math.min(b, x));

function frame(c) {
  _f.set(0, 0, 1).applyQuaternion(c.q);
  _u.set(0, 1, 0).applyQuaternion(c.q);
  _r.crossVectors(_f, _u);
}

// signed angle to target in the car's driving plane (positive = to the right)
function angleTo(c, target) {
  frame(c);
  const d = _d.copy(target).sub(c.p);
  return Math.atan2(d.dot(_r), d.dot(_f));
}

function airControl(c, out, aimDir) {
  frame(c);
  _q.copy(c.q).invert();
  if (aimDir) {
    const dl = aimDir.clone().applyQuaternion(_q).normalize();
    out.pitch = clamp(-dl.y * 3);
    out.yaw = clamp(-dl.x * 3 * Math.sign(dl.z + 0.3));
    out.roll = clamp(_r.y * 2.5);
  } else {
    out.pitch = clamp(_f.y * 2.5);
    out.roll = _u.y < -0.2 && Math.abs(_r.y) < 0.3 ? 1 : clamp(_r.y * 2.5);
    out.yaw = 0;
  }
  // keep the left stick quiet so a stray press never flips
  out.steer = 0;
}

function pressJump(c, out) { out.jc = (c.in.jc + 1) % 1000; }

export function botInput(sim, c, dt) {
  const m = c.botMem;
  const out = { throttle: 1, steer: 0, pitch: 0, yaw: 0, roll: 0, boost: false, drift: false, jump: false, jc: c.in.jc, ic: c.in.ic, rc: c.in.rc };
  const skill = c.skill; // 0 rookie, 1 pro, 2 all-star
  m.t = (m.t || 0) + dt;
  if (sim.mode === 'race') raceBot(sim, c, out, dt, m, skill);
  else soccerBot(sim, c, out, dt, m, skill);
  // items
  if (c.item && c.roll <= 0) {
    m.itemHold = (m.itemHold || 0) + dt;
    if (wantItem(sim, c, m) && m.itemHold > 0.6 + (2 - skill) * 0.7) { out.ic = (c.in.ic + 1) % 1000; m.itemHold = 0; }
  } else m.itemHold = 0;
  return out;
}

function wantItem(sim, c, m) {
  const it = c.item;
  frame(c);
  const opp = sim.opponents(c);
  const near = (r, front) => opp.some(o => { const d = _d.copy(o.p).sub(c.p); return d.length() < r && (!front || d.normalize().dot(_f) > 0.4); });
  if (sim.mode === 'race') {
    const ahead = sim.carAhead(c);
    const dA = ahead ? ahead.p.distanceTo(c.p) : 1e9;
    switch (it) {
      case 'shell': return dA < 140;
      case 'freeze': return dA < 100;
      case 'magnet': return dA < 120 && dA > 15;
      case 'banana': return opp.some(o => o.place === c.place + 1 && o.p.distanceTo(c.p) < 35) || m.itemHold > 6;
      case 'shield': return m.itemHold > 8 || near(14);
      case 'boost': case 'jump': return c.grounded && m.straight;
      default: return true;
    }
  }
  const b = sim.ball; const db = b.p.distanceTo(c.p);
  switch (it) {
    case 'shell': case 'freeze': return near(90, true);
    case 'banana': return near(30);
    case 'magnet': return db < 40;
    case 'giant': return db < 50;
    case 'boost': return m.attacking && Math.abs(angleTo(c, b.p)) < 0.25 && db < 60;
    case 'jump': return b.p.y > 14 && db < 26;
    case 'shield': return near(18) || m.itemHold > 10;
    default: return true;
  }
}

// ---------------------------------------------------------------- soccer
function soccerBot(sim, c, out, dt, m, skill) {
  const w = sim.world, b = sim.ball;
  if (c.demoT > 0) return;
  const speed = c.v.length();
  const kickoff = sim.phase === 'countdown' || (b.v.lengthSq() < 0.01 && Math.abs(b.p.x) < 1 && Math.abs(b.p.z) < 1);
  const own = w.goals.find(g => g.team === c.team) || w.goals[0];
  const opps = w.goals.filter(g => g.team !== c.team);
  // predict the ball a little ahead
  const dist = b.p.distanceTo(c.p);
  const tl = clamp(dist / (speed + 30), 0, skill === 0 ? 0.4 : 1.1);
  const bp = b.p.clone().addScaledVector(b.v, tl);
  bp.y = Math.max(b.r, bp.y - 11 * tl * tl);
  const lim = w.three ? 62 : 48;
  if (!w.three) { bp.x = clamp(bp.x, -lim, lim); bp.z = clamp(bp.z, -74, 74); }
  else { const l = Math.hypot(bp.x, bp.z); if (l > lim) { bp.x *= lim / l; bp.z *= lim / l; } }
  let tgoal = opps[0];
  for (const g of opps) if (g.c.distanceTo(bp) < tgoal.c.distanceTo(bp)) tgoal = g;
  const attackDir = tgoal.c.clone().sub(bp); attackDir.y = 0; attackDir.normalize();

  // Team roles: the teammate closest to the ball attacks, others hang back.
  const mates = sim.cars.filter(o => o.team === c.team && o.demoT <= 0);
  let closest = c, cd = 1e9;
  for (const o of mates) { const d = o.p.distanceTo(b.p) + (o.p.distanceTo(own.c) < b.p.distanceTo(own.c) ? 0 : 25); if (d < cd) { cd = d; closest = o; } }
  const ballToOwn = b.p.distanceTo(own.c), meToOwn = c.p.distanceTo(own.c);
  let target;
  m.attacking = false;
  if (kickoff) {
    target = b.p.clone();
  } else if (closest !== c && mates.length > 1) {
    target = own.c.clone().lerp(b.p, 0.38); target.y = 0;
  } else if (ballToOwn < meToOwn - 6 && ballToOwn < 70) {
    // get back goal-side of the ball
    target = own.c.clone().addScaledVector(own.n, 10).addScaledVector(own.t, clamp(b.p.clone().sub(own.c).dot(own.t), -10, 10));
    if (c.p.distanceTo(target) < 14) target = bp.clone();
  } else {
    m.attacking = true;
    const aim = bp.clone().addScaledVector(attackDir, -(b.r + 3));
    const toBall = bp.clone().sub(c.p); toBall.y = 0; toBall.normalize();
    target = (c.p.distanceTo(aim) < 9 || toBall.dot(attackDir) > 0.75) ? bp.clone() : aim;
  }
  if (c.grounded && c.surfN.y < 0.7) target = new V(c.p.x * 0.7, 0, c.p.z * 0.7);

  if (c.grounded) {
    const ang = angleTo(c, target);
    out.steer = clamp(ang * 3.2);
    const td = c.p.distanceTo(target);
    out.throttle = skill === 0 ? 0.85 : 1;
    if (Math.abs(ang) > 1.9 && speed > 12) out.drift = true;
    if (Math.abs(ang) > 2.5 && td < 12 && speed < 10) { out.throttle = -1; out.steer = -out.steer; }
    const boostOk = skill === 0 ? (kickoff || (td > 60 && c.boost > 60)) : skill === 1 ? td > 22 : td > 12;
    out.boost = boostOk && Math.abs(ang) < 0.35 && (sim.phase === 'play' || kickoff);
    // jumps
    const hd = Math.hypot(b.p.x - c.p.x, b.p.z - c.p.z);
    const bh = b.p.y;
    if (!m.seq) {
      if (kickoff && dist < 11 && skill > 0 && sim.phase === 'play') m.seq = { t: 0, kind: 'flip' };
      else if (hd < 7 + speed * 0.12 && bh > 4.6 && bh < 13 && Math.abs(ang) < 0.6) m.seq = { t: 0, kind: bh > 8 && skill > 0 ? 'double' : 'single' };
      else if (skill > 0 && hd < 7.5 && bh < 4.6 && Math.abs(ang) < 0.3 && speed > 14 && m.attacking && Math.random() < 0.5 * skill) m.seq = { t: 0, kind: 'flip' };
      else if (skill === 2 && hd < 30 && bh > 16 && b.v.y < 6 && c.boost > 30 && Math.abs(ang) < 0.3 && m.attacking) m.seq = { t: 0, kind: 'aerial' };
      if (m.seq) { pressJump(c, out); out.jump = true; }
    }
  }
  if (m.seq) {
    const s = m.seq; s.t += dt;
    out.jump = s.t < 0.18;
    if (s.kind === 'flip' && s.t > 0.1 && !s.done) {
      out.pitch = 1; out.steer = clamp(angleTo(c, b.p) * 1.2); pressJump(c, out); s.done = true;
    } else if (s.kind === 'double' && s.t > 0.24 && !s.done) {
      out.pitch = 0; out.steer = 0; pressJump(c, out); s.done = true;
    } else if (!c.grounded) {
      const toB = b.p.clone().sub(c.p).normalize();
      if (s.kind === 'aerial') { airControl(c, out, toB); out.jump = s.t < 0.25; out.boost = c.boost > 0 && toB.dot(_f) > 0.7; if (s.t > 0.3 && !s.done && s.t < 0.5) { pressJump(c, out); s.done = true; } }
      else if (s.done || s.t > 0.3) airControl(c, out, s.t < 1 && s.kind !== 'flip' ? toB : null);
    }
    if ((c.grounded && s.t > 0.4) || s.t > 3) m.seq = null;
  } else if (!c.grounded) {
    airControl(c, out, null);
  }
}

// ---------------------------------------------------------------- race
function raceBot(sim, c, out, dt, m, skill) {
  const w = sim.world, S = w.samples, N = w.N;
  if (c.ti < 0) return;
  const speed = c.v.length();
  if (m.lane == null || m.t > (m.laneT || 0)) { m.lane = (Math.random() * 2 - 1) * 6; m.laneT = m.t + 3 + Math.random() * 4; }
  const la = 12 + speed * 0.5;
  const j = (c.ti + Math.round(la / (w.length / N))) % N;
  // dodge bananas ahead
  let lane = m.lane;
  for (const pr of sim.projectiles) {
    if (pr.type !== 'banana') continue;
    const d = pr.p.distanceTo(c.p);
    if (d < 40) { const u = _d.copy(pr.p).sub(S[j].c).dot(S[j].L); if (Math.abs(u - lane) < 4) lane = u > 0 ? u - 7 : u + 7; }
  }
  const s = S[j];
  const target = s.c.clone().addScaledVector(s.L, clamp(lane, -9, 9));
  let kmax = 0;
  for (let k = 0; k < 40; k += 4) kmax = Math.max(kmax, S[(c.ti + k) % N].k);
  m.straight = kmax < 0.006;
  if (c.grounded) {
    const ang = angleTo(c, target);
    out.steer = clamp(ang * 2.6);
    out.throttle = skill === 0 ? 0.86 : 1;
    if (kmax > 0.02 && speed > 40) out.throttle = 0.4;
    if (kmax > 0.011 && speed > 26 && (Math.abs(ang) > 0.12 || m.drifting) && skill > 0) { out.drift = true; } m.drifting = out.drift;
    out.boost = m.straight && c.boost > (skill === 2 ? 10 : skill === 1 ? 30 : 70) && Math.abs(ang) < 0.2;
  } else airControl(c, out, null);
  // unstick
  if (speed < 4 && sim.phase === 'play') {
    m.stuck = (m.stuck || 0) + dt;
    if (m.stuck > 1.2) { out.throttle = -1; out.steer = -out.steer; }
    if (m.stuck > 3.5) { out.rc = (c.in.rc + 1) % 1000; m.stuck = 0; }
  } else m.stuck = 0;
}
