// World definitions shared by the simulation (collisions, spawns, rules) and the renderer.
import * as THREE from 'three';

const V = THREE.Vector3;
const UP = new V(0, 1, 0), DOWN = new V(0, -1, 0);

export const STADIUMS = {
  park:   { name: 'Sunset Park',        grip: 1.0,  bounce: 0.62, night: false },
  neon:   { name: 'Neon City Dome',     grip: 1.0,  bounce: 0.66, night: true },
  desert: { name: 'Canyon Bowl',        grip: 0.92, bounce: 0.6,  night: false },
  frost:  { name: 'Frosty Peaks',       grip: 0.62, bounce: 0.78, night: false },
};

export const TRACKS = {
  coast:  { name: 'Seaside Circuit' },
  alpine: { name: 'Alpine Pass' },
  canyon: { name: 'Canyon Rally' },
  city:   { name: 'Neon Night City' },
};

// Deterministic random so host and clients build identical worlds.
export function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

// ---------------------------------------------------------------- arena
export function makeArena(themeId, teamCount) {
  const theme = STADIUMS[themeId] || STADIUMS.park;
  const walls = [], goals = [];
  const H = 40;
  const three = teamCount >= 3;
  const GW = three ? 26 : 30, GH = 12, GD = 12;

  function addWall(nx, nz, px, pz, len, goalTeam) {
    const n = new V(nx, 0, nz).normalize();
    const c = new V(px, 0, pz);
    const w = { n, c, d: -n.dot(c), t: new V(-n.z, 0, n.x), half: len / 2, idx: walls.length, goal: null };
    walls.push(w);
    if (goalTeam != null) {
      const g = { team: goalTeam, wall: w, c, n, t: w.t, w: GW, h: GH, depth: GD, scale: 1 };
      w.goal = g; goals.push(g);
    }
  }

  let poly = [];
  if (!three) {
    const X = 54, Z = 78, ch = 16, s2 = Math.SQRT1_2;
    addWall(0, 1, 0, -Z, 2 * (X - ch), 0);      // team 0 goal at -Z
    addWall(0, -1, 0, Z, 2 * (X - ch), 1);      // team 1 goal at +Z
    addWall(-1, 0, X, 0, 2 * (Z - ch));
    addWall(1, 0, -X, 0, 2 * (Z - ch));
    for (const [sx, sz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]])
      addWall(-sx * s2, -sz * s2, sx * (X - ch / 2), sz * (Z - ch / 2), ch * Math.SQRT2);
    poly = [[X - ch, -Z], [X, -Z + ch], [X, Z - ch], [X - ch, Z], [-X + ch, Z], [-X, Z - ch], [-X, -Z + ch], [-X + ch, -Z]];
  } else {
    const A = 70, side = 2 * A / Math.sqrt(3);
    for (let k = 0; k < 6; k++) {
      const th = -Math.PI / 2 + k * Math.PI / 3;
      const cx = Math.cos(th) * A, cz = Math.sin(th) * A;
      addWall(-Math.cos(th), -Math.sin(th), cx, cz, side, k % 2 === 0 ? k / 2 : null);
    }
    const R = side; // circumradius of hexagon = side length
    for (let k = 0; k < 6; k++) {
      const th = -Math.PI / 2 + k * Math.PI / 3 + Math.PI / 6;
      poly.push([Math.cos(th) * R, Math.sin(th) * R]);
    }
  }

  // Boost pads: big ones near the walls, small ones scattered.
  const pads = [];
  const boxes = [];
  if (!three) {
    for (const [x, z] of [[44, -60], [-44, -60], [44, 60], [-44, 60], [48, 0], [-48, 0]]) pads.push({ x, z, big: true });
    for (const [x, z] of [[0, -40], [0, 40], [22, -20], [-22, -20], [22, 20], [-22, 20], [30, -50], [-30, -50], [30, 50], [-30, 50], [0, -64], [0, 64], [36, 0], [-36, 0], [12, 0], [-12, 0]]) pads.push({ x, z, big: false });
    for (const [x, z] of [[0, -22], [0, 22], [32, -34], [-32, -34], [32, 34], [-32, 34], [42, 0], [-42, 0]]) boxes.push(new V(x, 2.2, z));
  } else {
    for (let k = 0; k < 6; k++) {
      const th = -Math.PI / 2 + k * Math.PI / 3 + Math.PI / 6;
      pads.push({ x: Math.cos(th) * 62, z: Math.sin(th) * 62, big: true });
      pads.push({ x: Math.cos(th) * 30, z: Math.sin(th) * 30, big: false });
      const th2 = th - Math.PI / 6;
      pads.push({ x: Math.cos(th2) * 44, z: Math.sin(th2) * 44, big: false });
      boxes.push(new V(Math.cos(th) * 44, 2.2, Math.sin(th) * 44));
    }
    pads.push({ x: 0, z: 0, big: false });
  }

  const tmpU = new V();
  const def = {
    type: 'arena', themeId, theme, walls, goals, ceil: H, poly, pads, boxes, three,
    ballSpawn: new V(0, 3.2, 0),
    // Inward-facing spawn for kickoff: team, index in team, count in team.
    spawn(team, i, n) {
      const g = goals.find(g => g.team === team) || goals[0];
      const lay = [[34, 0], [44, -16], [44, 16], [56, 0]];
      const [dist, lat] = n === 1 ? lay[0] : lay[Math.min(i, 3)];
      const p = g.c.clone().addScaledVector(g.n, dist).addScaledVector(g.t, lat);
      p.y = 1.1;
      // Face the ball.
      const yaw = Math.atan2(-p.x, -p.z);
      return { p, yaw };
    },
    contacts(p, r, out) {
      out.length = 0;
      if (p.y < r) out.push({ n: UP, depth: r - p.y, climb: true, id: -1 });
      if (p.y > H - r) out.push({ n: DOWN, depth: p.y - (H - r), climb: true, id: -2 });
      for (const w of walls) {
        const dist = w.n.x * p.x + w.n.z * p.z + w.d;
        if (dist >= r) continue;
        const g = w.goal;
        if (g) {
          const u = (p.x - w.c.x) * w.t.x + (p.z - w.c.z) * w.t.z;
          const gw = g.w * g.scale / 2, gh = g.h * g.scale;
          if (Math.abs(u) < gw && p.y < gh) {
            if (dist < 0) {
              if (Math.abs(u) + r > gw) out.push({ n: w.t.clone().multiplyScalar(-Math.sign(u)), depth: Math.abs(u) + r - gw, climb: false, id: 100 });
              if (p.y + r > gh) out.push({ n: DOWN, depth: p.y + r - gh, climb: false, id: 101 });
              if (-dist + r > g.depth) out.push({ n: w.n, depth: -dist + r - g.depth, climb: false, id: 102 });
            } else {
              // Posts and crossbar as round bars at the mouth of the goal.
              const sg = Math.sign(u) || 1;
              const du = u - sg * gw;
              let l = Math.hypot(du, dist);
              if (l < r && l > 1e-4) {
                const n = w.t.clone().multiplyScalar(du / l).addScaledVector(w.n, dist / l);
                out.push({ n, depth: r - l, climb: false, id: 103 });
              }
              const dy = p.y - gh;
              l = Math.hypot(dy, dist);
              if (l < r && l > 1e-4) {
                const n = tmpU.set(0, dy / l, 0).addScaledVector(w.n, dist / l).clone();
                out.push({ n, depth: r - l, climb: false, id: 104 });
              }
            }
            continue;
          }
        }
        out.push({ n: w.n, depth: r - dist, climb: true, id: w.idx });
      }
      return out;
    },
    checkGoal(p, r) {
      for (const g of goals) {
        const w = g.wall;
        const dist = w.n.x * p.x + w.n.z * p.z + w.d;
        if (dist > -r) continue;
        const u = (p.x - w.c.x) * w.t.x + (p.z - w.c.z) * w.t.z;
        if (Math.abs(u) < g.w * g.scale / 2 + 1 && p.y < g.h * g.scale + 1) return g;
      }
      return null;
    },
  };
  return def;
}

// ---------------------------------------------------------------- tracks
const TRACK_POINTS = {
  // x, y, z control points (closed loop), metres
  coast: [[0, 0, 0], [0, 0, -220], [40, 4, -330], [160, 10, -360], [280, 14, -300], [320, 10, -180], [260, 4, -90], [250, 2, 20], [330, 6, 120], [300, 12, 240], [170, 16, 280], [60, 10, 230], [-20, 4, 160]],
  alpine: [[0, 0, 0], [-20, 6, -180], [-110, 22, -300], [-250, 36, -290], [-330, 40, -160], [-260, 30, -40], [-150, 26, -60], [-120, 30, 60], [-220, 38, 150], [-180, 30, 280], [-40, 18, 300], [60, 8, 200], [40, 2, 90]],
  canyon: [[0, 0, 0], [10, 0, -260], [110, 6, -340], [220, 2, -260], [180, -2, -140], [280, 4, -60], [360, 12, 60], [280, 10, 180], [160, 6, 140], [100, 10, 260], [-20, 6, 280], [-90, 2, 160], [-40, 0, 80]],
  city:   [[0, 0, 0], [0, 0, -240], [80, 0, -300], [240, 0, -300], [300, 2, -220], [300, 6, -60], [200, 8, 0], [200, 6, 120], [300, 2, 200], [240, 0, 300], [60, 0, 300], [-20, 0, 220], [-20, 0, 100]],
};

export function makeTrack(trackId) {
  const pts = (TRACK_POINTS[trackId] || TRACK_POINTS.coast).map(a => new V(a[0], a[1], a[2]));
  const curve = new THREE.CatmullRomCurve3(pts, true, 'centripetal');
  const length = curve.getLength();
  const N = Math.max(400, Math.round(length / 2.5));
  const S = [];
  const raw = curve.getSpacedPoints(N); raw.pop();
  for (let i = 0; i < N; i++) {
    const c = raw[i];
    const nx = raw[(i + 1) % N], pv = raw[(i - 1 + N) % N];
    const T = nx.clone().sub(pv).normalize();
    const L = new V().crossVectors(UP, T).normalize(); // points to the car's left
    const Nn = new V().crossVectors(T, L).normalize();
    S.push({ c, T, L, N: Nn, s: i / N * length });
  }
  // curvature for bots
  for (let i = 0; i < N; i++) {
    const a = S[i].T, b = S[(i + 6) % N].T;
    S[i].k = Math.acos(Math.min(1, a.dot(b))) / 15;
  }
  const hw = 14; // half width of road
  // spatial hash for nearest-sample queries
  const cell = 40, grid = new Map();
  const key = (x, z) => (Math.floor(x / cell) + 1000) * 4000 + (Math.floor(z / cell) + 1000);
  S.forEach((s, i) => { const k = key(s.c.x, s.c.z); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(i); });

  function nearestFull(x, z) {
    let best = 0, bd = 1e18;
    const cx = Math.floor(x / cell), cz = Math.floor(z / cell);
    for (let r = 1; r <= 3; r++) {
      for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) {
        const arr = grid.get((cx + i + 1000) * 4000 + (cz + j + 1000));
        if (!arr) continue;
        for (const idx of arr) { const c = S[idx].c; const d = (c.x - x) ** 2 + (c.z - z) ** 2; if (d < bd) { bd = d; best = idx; } }
      }
      if (bd < (cell * r) ** 2) break;
    }
    if (bd === 1e18) for (let i = 0; i < N; i++) { const c = S[i].c; const d = (c.x - x) ** 2 + (c.z - z) ** 2; if (d < bd) { bd = d; best = i; } }
    return best;
  }
  function nearest(p, hint) {
    if (hint == null || hint < 0) return nearestFull(p.x, p.z);
    let best = hint, bd = 1e18;
    for (let o = -12; o <= 12; o++) {
      const i = (hint + o + N) % N; const c = S[i].c;
      const d = (c.x - p.x) ** 2 + (c.y - p.y) ** 2 * 0.2 + (c.z - p.z) ** 2;
      if (d < bd) { bd = d; best = i; }
    }
    if (bd > 30 * 30) return nearestFull(p.x, p.z);
    return best;
  }

  // Item box rows, dash pads, start grid.
  const boxes = [], dash = [];
  for (const f of [0.18, 0.42, 0.66, 0.86]) {
    const s = S[Math.floor(f * N)];
    for (const u of [-8, -2.7, 2.7, 8]) boxes.push(s.c.clone().addScaledVector(s.L, u).addScaledVector(s.N, 2.2));
  }
  for (const f of [0.3, 0.55, 0.78]) {
    const i = Math.floor(f * N);
    dash.push({ i, u: (i % 3 - 1) * 6 });
  }

  const tmp = new V();
  const def = {
    type: 'track', trackId, theme: { grip: 1, bounce: 0.6 }, samples: S, N, length, hw, curve, boxes, dash, pads: [],
    nearest,
    spawn(slot) {
      // grid behind the line, two wide
      const row = Math.floor(slot / 2), col = slot % 2;
      const i = (N - 4 - row * 4 + N) % N;
      const s = S[i];
      const p = s.c.clone().addScaledVector(s.L, col ? -5 : 5).addScaledVector(s.N, 1.1);
      return { p, yaw: Math.atan2(s.T.x, s.T.z), i };
    },
    contacts(p, r, out, obj) {
      out.length = 0;
      const i = nearest(p, obj ? obj.ti : null);
      if (obj) obj.ti = i;
      const s = S[i];
      tmp.copy(p).sub(s.c);
      const u = tmp.dot(s.L), h = tmp.dot(s.N);
      if (h < r && h > -6) out.push({ n: s.N, depth: r - h, climb: true, id: -1 });
      if (u > hw - r) out.push({ n: s.L.clone().negate(), depth: u - (hw - r), climb: false, id: 1 });
      if (u < -hw + r) out.push({ n: s.L, depth: -hw + r - u, climb: false, id: 2 });
      return out;
    },
  };
  return def;
}
