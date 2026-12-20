// Keyboard, mouse and gamepad -> one input object. Bindings can be changed and are saved.
export const ACTIONS = [
  ['forward', 'Drive forward / nose down'],
  ['back', 'Reverse / nose up'],
  ['left', 'Steer left'],
  ['right', 'Steer right'],
  ['boost', 'Boost'],
  ['jump', 'Jump, double jump, flip (also flips you back over)'],
  ['drift', 'Powerslide (in air: roll with steer)'],
  ['rollL', 'Air roll left'],
  ['rollR', 'Air roll right'],
  ['item', 'Use item'],
  ['ballcam', 'Ball cam on/off'],
  ['reset', 'Flip car upright / reset (race) / drop ball (practice)'],
  ['pause', 'Pause menu'],
];
const DEFAULT_KEYS = {
  forward: ['KeyW', 'ArrowUp'], back: ['KeyS', 'ArrowDown'], left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'],
  boost: ['ShiftLeft', 'Mouse0'], jump: ['Space', 'Mouse2'], drift: ['KeyX', 'KeyZ'], rollL: ['KeyQ', ''], rollR: ['KeyE', ''],
  item: ['KeyF', 'Enter'], ballcam: ['KeyC', ''], reset: ['KeyR', ''], pause: ['Escape', 'KeyP'],
};
// standard gamepad button numbers; -1 = none. Throttle/steer use triggers and left stick.
const DEFAULT_PAD = { forward: 7, back: 6, left: 14, right: 15, boost: 1, jump: 0, drift: 2, rollL: 4, rollR: -1, item: 5, ballcam: 3, reset: 8, pause: 9 };
export const PAD_NAMES = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'Back', 'Start', 'L-stick', 'R-stick', 'D-up', 'D-down', 'D-left', 'D-right', 'Home'];

const load = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ? { ...d, ...v } : JSON.parse(JSON.stringify(d)); } catch { return JSON.parse(JSON.stringify(d)); } };
export const binds = { keys: load('tg-keys', DEFAULT_KEYS), pad: load('tg-pad', DEFAULT_PAD) };
// Clean up any old saved bindings where one key or button was given to two actions.
(function dedupe() {
  const seenK = new Set(), seenP = new Set();
  for (const [act] of ACTIONS) {
    binds.keys[act] = (binds.keys[act] || ['', '']).map(c => { if (!c || seenK.has(c)) return ''; seenK.add(c); return c; });
    const pb = binds.pad[act]; if (pb >= 0) { if (seenP.has(pb)) binds.pad[act] = -1; else seenP.add(pb); }
  }
})();
export function saveBinds() { try { localStorage.setItem('tg-keys', JSON.stringify(binds.keys)); localStorage.setItem('tg-pad', JSON.stringify(binds.pad)); } catch { } rebuild(); }
export function resetBinds() { binds.keys = JSON.parse(JSON.stringify(DEFAULT_KEYS)); binds.pad = { ...DEFAULT_PAD }; saveBinds(); }

let codeToActions = new Map();
function rebuild() {
  codeToActions = new Map();
  for (const [a, codes] of Object.entries(binds.keys)) for (const c of codes) if (c) { if (!codeToActions.has(c)) codeToActions.set(c, []); codeToActions.get(c).push(a); }
}
rebuild();

export function keyLabel(code) {
  if (!code) return '—';
  if (code === 'Mouse0') return 'Left mouse'; if (code === 'Mouse2') return 'Right mouse'; if (code === 'Mouse1') return 'Middle mouse';
  return code.replace(/^Key/, '').replace(/^Digit/, '').replace('Arrow', 'Arrow ').replace('Left', ' L').replace('Right', ' R').replace('Space', 'Space').trim();
}

const held = new Set(); // action names currently held via keyboard/mouse
const counts = { jc: 0, ic: 0, rc: 0 };
const listeners = { ballcam: [], pause: [], scores: [], reset: [] };
let prevPad = {};
let enabled = false;
let capture = null; // rebinding callback

export function onInput(ev, fn) { listeners[ev].push(fn); }
export function setGameInput(on) { enabled = on; if (!on) held.clear(); }
export function captureNext(fn) { capture = fn; }

function press(code, down) {
  const acts = codeToActions.get(code) || [];
  for (const a of acts) {
    if (down) {
      if (held.has(a)) continue;
      held.add(a);
      if (a === 'jump') counts.jc++;
      if (a === 'item') counts.ic++;
      if (a === 'reset') { counts.rc++; listeners.reset.forEach(f => f()); }
      if (a === 'ballcam') listeners.ballcam.forEach(f => f());
    } else held.delete(a);
  }
  return acts.length > 0;
}

addEventListener('keydown', e => {
  if (capture) { e.preventDefault(); const f = capture; capture = null; f({ kind: 'key', code: e.code === 'Escape' ? null : e.code }); return; }
  if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT')) return;
  const acts = codeToActions.get(e.code) || [];
  if (acts.includes('pause') && !e.repeat) { listeners.pause.forEach(f => f()); }
  if (!enabled) return;
  if (e.code === 'Tab') { e.preventDefault(); if (!e.repeat) listeners.scores.forEach(f => f(true)); }
  if (acts.length) e.preventDefault();
  if (e.repeat) return;
  press(e.code, true);
});
addEventListener('keyup', e => { press(e.code, false); if (e.code === 'Tab') listeners.scores.forEach(f => f(false)); });
addEventListener('blur', () => held.clear());
addEventListener('mousedown', e => {
  if (capture && e.target && e.target.closest && !e.target.closest('.bindbtn')) return;
  if (capture) { e.preventDefault(); const f = capture; capture = null; f({ kind: 'key', code: 'Mouse' + e.button }); return; }
  if (!enabled || !e.target || e.target.tagName !== 'CANVAS') return;
  press('Mouse' + e.button, true);
});
addEventListener('mouseup', e => press('Mouse' + e.button, false));
addEventListener('contextmenu', e => { if (enabled || capture) e.preventDefault(); });

const dz = v => Math.abs(v) < 0.15 ? 0 : (v - Math.sign(v) * 0.15) / 0.85;

export function pollPadForCapture() {
  if (!capture) return;
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  for (const p of pads) {
    if (!p) continue;
    const prev = prevPad[p.index] || {};
    for (let i = 0; i < p.buttons.length; i++) {
      const on = p.buttons[i].pressed || p.buttons[i].value > 0.5;
      if (on && !prev[i]) { const f = capture; capture = null; f({ kind: 'pad', button: i }); }
    }
    const now = {}; for (let i = 0; i < p.buttons.length; i++) now[i] = p.buttons[i].pressed || p.buttons[i].value > 0.5;
    prevPad[p.index] = now;
  }
}

export function readInput() {
  const h = a => held.has(a);
  let throttle = (h('forward') ? 1 : 0) - (h('back') ? 1 : 0);
  let steer = (h('right') ? 1 : 0) - (h('left') ? 1 : 0);
  let pitch = throttle;
  let roll = (h('rollR') ? 1 : 0) - (h('rollL') ? 1 : 0);
  let boost = h('boost'), drift = h('drift'), jump = h('jump');
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  for (const p of pads) {
    if (!p || !p.connected) continue;
    const bp = binds.pad;
    const b = i => i >= 0 && p.buttons[i] && (p.buttons[i].pressed || p.buttons[i].value > 0.5);
    const bv = i => (i >= 0 && p.buttons[i]) ? p.buttons[i].value : 0;
    const ax = dz(p.axes[0] || 0), ay = dz(p.axes[1] || 0);
    const th = bv(bp.forward) - bv(bp.back);
    if (Math.abs(th) > 0.05) throttle = th;
    if (ax) steer = ax;
    if (ay) pitch = -ay; else if (Math.abs(th) > 0.05 && !ay) pitch = 0;
    if (b(bp.left)) steer = -1; if (b(bp.right)) steer = 1;
    if (b(bp.boost)) boost = true;
    if (b(bp.drift)) drift = true;
    if (b(bp.rollL)) roll = -1; if (b(bp.rollR)) roll = 1;
    if (b(bp.jump)) jump = true;
    const prev = prevPad[p.index] || {};
    const edge = i => b(i) && !prev[i];
    if (enabled) {
      if (edge(bp.jump)) counts.jc++;
      if (edge(bp.item)) counts.ic++;
      if (edge(bp.reset)) { counts.rc++; listeners.reset.forEach(f => f()); }
      if (edge(bp.ballcam)) listeners.ballcam.forEach(f => f());
    }
    if (edge(bp.pause)) listeners.pause.forEach(f => f());
    const now = {}; for (let i = 0; i < p.buttons.length; i++) now[i] = !!(p.buttons[i].pressed || p.buttons[i].value > 0.5);
    prevPad[p.index] = now;
  }
  if (!enabled) { throttle = steer = pitch = roll = 0; boost = drift = jump = false; }
  return { throttle, steer, pitch, yaw: steer, roll, boost, drift, jump, jc: counts.jc % 1000, ic: counts.ic % 1000, rc: counts.rc % 1000 };
}

// Gamepad edges for pause etc. while the game input is off (menus).
export function pollPadMenus() { if (!enabled) readInput(); }
