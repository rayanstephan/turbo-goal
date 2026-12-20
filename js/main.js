// App flow: menu -> setup (lobby) -> match -> results. Handles solo, hosting and joining.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GameView, carColor, QUALITY } from './render.js';
import { Sim, emptyInput } from './sim.js';
import { makeArena, makeTrack, STADIUMS, TRACKS } from './worlddef.js';
import { VEHICLES, ITEMS, TEAM_COLORS, TEAM_NAMES } from './vstats.js';
import { buildVehicle, VEHICLE_ORDER, loadVehicleModels } from './vehicles.js';
import { readInput, setGameInput, onInput, ACTIONS, binds, saveBinds, resetBinds, keyLabel, captureNext, pollPadForCapture, PAD_NAMES, pollPadMenus, isTouch, initTouch, setAutoGas, getAutoGas } from './input.js';
import { HostNet, ClientNet, randomCode } from './net.js';
import { initAudio, setVolume } from './audio.js';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const STEP = 1 / 120;
const BOT_NAMES = ['Turbo', 'Blitz', 'Nitro', 'Rocket', 'Dash', 'Sparky', 'Comet', 'Bolt', 'Zoom', 'Vroom', 'Jet', 'Ace'];
const SKILLS = ['Rookie', 'Pro', 'All-Star'];
const MAX_PER_TEAM = 4, MAX_CARS = 8;

// ---------------------------------------------------------------- profile
const store = { get(k, d) { try { const v = localStorage.getItem('tg-' + k); return v == null ? d : JSON.parse(v); } catch { return d; } }, set(k, v) { try { localStorage.setItem('tg-' + k, JSON.stringify(v)); } catch { } } };
const DEFAULT_GFX = isTouch ? 'fast' : 'pretty';
const profile = { name: store.get('name', ''), vehicle: store.get('vehicle', 'racer'), vol: store.get('vol', 0.55) };
if (!VEHICLES[profile.vehicle]) profile.vehicle = 'racer';

const S = { role: null, net: null, myId: null, lobby: null, sim: null, view: null, cfg: null, inGame: false, paused: false, botN: 0, lastSnap: null, results: false };

// ---------------------------------------------------------------- screens
function show(id) {
  for (const s of ['menu', 'lobby', 'hud', 'pause', 'results']) $(s).classList.toggle('hidden', s !== id && !(id === 'pause' && s === 'hud') && !(id === 'results' && s === 'hud'));
  previewActive = id === 'menu';
}
function loading(on, text) { $('loading').classList.toggle('hidden', !on); if (text) $('loading-text').textContent = text; }

// ---------------------------------------------------------------- vehicle preview
let previewActive = true, prevR = null, prevScene, prevCam, prevCar, prevT = 0;
function initPreview() {
  const c = $('preview');
  prevR = new THREE.WebGLRenderer({ canvas: c, antialias: true, alpha: true });
  prevR.setPixelRatio(Math.min(devicePixelRatio, 2));
  prevR.toneMapping = THREE.ACESFilmicToneMapping; prevR.outputColorSpace = THREE.SRGBColorSpace;
  prevR.shadowMap.enabled = true;
  prevScene = new THREE.Scene();
  const pm = new THREE.PMREMGenerator(prevR); prevScene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
  prevCam = new THREE.PerspectiveCamera(32, 1, 0.1, 200); prevCam.position.set(7.4, 3.3, 9); prevCam.lookAt(0, 0.1, 0);
  const plat = new THREE.Mesh(new THREE.CylinderGeometry(5.5, 5.8, 0.5, 64), new THREE.MeshStandardMaterial({ color: 0x1a2550, metalness: 0.6, roughness: 0.35 }));
  plat.position.y = -1.25; plat.receiveShadow = true; prevScene.add(plat);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(5.6, 0.08, 8, 80), new THREE.MeshStandardMaterial({ color: 0xff7a1a, emissive: 0xff7a1a, emissiveIntensity: 2 }));
  ring.rotation.x = Math.PI / 2; ring.position.y = -1.0; prevScene.add(ring);
  const key = new THREE.DirectionalLight(0xffffff, 2.5); key.position.set(5, 10, 6); key.castShadow = true; prevScene.add(key);
  prevScene.add(new THREE.HemisphereLight(0xbfd9ff, 0x223, 0.6));
  setPreviewCar();
}
function setPreviewCar() {
  if (!prevScene) return;
  if (prevCar) prevScene.remove(prevCar);
  prevCar = buildVehicle(profile.vehicle, TEAM_COLORS[0]);
  prevCar.traverse(o => { if (o.isMesh) o.castShadow = true; });
  prevScene.add(prevCar);
  const v = VEHICLES[profile.vehicle];
  $('vname').textContent = v.name; $('vdesc').textContent = v.desc;
}
function renderPreview(dt) {
  if (!previewActive || !prevR) return;
  const c = prevR.domElement; const w = c.clientWidth, h = c.clientHeight;
  if (c.width !== Math.floor(w * prevR.getPixelRatio()) || c.height !== Math.floor(h * prevR.getPixelRatio())) { prevR.setSize(w, h, false); prevCam.aspect = w / h; prevCam.updateProjectionMatrix(); }
  prevT += dt;
  prevCar.rotation.y = prevT * 0.6;
  const ud = prevCar.userData;
  ud.wheels.forEach(wh => { wh.userData.spin.rotation.x -= dt * 3; });
  if (ud.prop) ud.prop.rotation.z += dt * 20;
  ud.flames.forEach(f => { f.visible = Math.sin(prevT * 1.3) > 0.6; f.scale.setScalar(0.9 + Math.random() * 0.3); });
  prevR.render(prevScene, prevCam);
}

// ---------------------------------------------------------------- menu
function setupMenu() {
  $('name').value = profile.name;
  $('name').addEventListener('input', () => { profile.name = $('name').value.trim(); store.set('name', profile.name); });
  const cycle = d => { const i = VEHICLE_ORDER.indexOf(profile.vehicle); profile.vehicle = VEHICLE_ORDER[(i + d + VEHICLE_ORDER.length) % VEHICLE_ORDER.length]; store.set('vehicle', profile.vehicle); setPreviewCar(); };
  $('vprev').onclick = () => cycle(-1); $('vnext').onclick = () => cycle(1);
  $('btn-solo').onclick = () => { initAudio(); goFullscreen(); startSolo(); };
  $('btn-practice').onclick = () => { initAudio(); goFullscreen(); startSolo(true); };
  $('btn-controls').onclick = () => openControls();
  const embedded = window.self !== window.top;
  if (embedded) {
    // Inside a sandboxed preview, peer-to-peer connections are blocked: solo and practice only.
    $('btn-host').disabled = true; $('btn-join').disabled = true; $('code').disabled = true;
    $('menu-msg').textContent = 'This preview is for solo and practice. Online rooms work from the full game link.';
  }
  $('btn-host').onclick = () => { initAudio(); goFullscreen(); startHost(); };
  $('btn-join').onclick = () => { initAudio(); goFullscreen(); startJoin($('code').value); };
  $('code').addEventListener('keydown', e => { if (e.key === 'Enter') $('btn-join').click(); });
  const code = (location.hash || '').replace('#', '').toUpperCase();
  if (/^[A-Z0-9]{5}$/.test(code)) {
    $('joinbox').classList.remove('hidden'); $('joincode').textContent = code; $('code').value = code;
    $('btn-join-link').onclick = () => { initAudio(); goFullscreen(); startJoin(code); };
  }
}
function myName() { return (profile.name || 'Player').slice(0, 14); }

// ---------------------------------------------------------------- lobby model
function defaultSettings() {
  return Object.assign({ physics: 'kart', mode: 'soccer', format: '2', stadium: 'park', track: 'coast', matchType: 'time', minutes: 5, goalsToWin: 5, laps: 3, handling: 'different', items: true }, store.get('settings', {}));
}
function teamCount(st) { if (st.mode === 'soccer') return st.format === '3' ? 3 : 2; return st.format === 'ffa' ? 1 : +st.format; }

function newLobby(selfId) {
  const settings = defaultSettings();
  if (settings.mode === 'soccer' && settings.format === 'ffa') settings.format = '2';
  return { settings, players: [{ id: selfId, name: myName(), vehicle: profile.vehicle, team: 0, bot: false }] };
}
function fixTeams(lb) {
  const n = teamCount(lb.settings);
  for (const p of lb.players) if (p.team >= n) p.team = leastTeam(lb, n);
}
function leastTeam(lb, n = teamCount(lb.settings)) {
  const c = new Array(n).fill(0); lb.players.forEach(p => { if (p.team < n) c[p.team]++; });
  return c.indexOf(Math.min(...c));
}
function addBot(team) {
  const lb = S.lobby;
  if (lb.players.length >= MAX_CARS) return;
  const used = new Set(lb.players.map(p => p.name));
  const name = BOT_NAMES.find(n => !used.has(n)) || 'CPU ' + (++S.botN);
  lb.players.push({ id: 'cpu' + (++S.botN) + '-' + Math.floor(Math.random() * 1e4), name, vehicle: VEHICLE_ORDER[Math.floor(Math.random() * VEHICLE_ORDER.length)], team, bot: true, skill: store.get('botskill', 1) });
  lobbyChanged();
}
function lobbyChanged() {
  fixTeams(S.lobby);
  store.set('settings', S.lobby.settings);
  if (S.role === 'host') S.net.broadcast({ t: 'lobby', lobby: S.lobby });
  renderLobby();
}

// ---------------------------------------------------------------- lobby UI
function seg(key, opts, val, enabled) {
  return `<div class="seg" data-key="${key}">${opts.map(([v, l]) => `<button type="button" data-v="${esc(v)}" class="${String(val) === String(v) ? 'on' : ''}" ${enabled ? '' : 'disabled'}>${esc(l)}</button>`).join('')}</div>`;
}
function renderLobby() {
  const lb = S.lobby; if (!lb) return;
  const st = lb.settings; const host = S.role !== 'client';
  const dis = host ? '' : 'disabled';
  let h = `<label>Game ${seg('mode', [['soccer', 'Car soccer'], ['race', 'Race']], st.mode, host)}</label>`;
  if (S.practice) {
    h += `<p class="practice-note">Practice: no clock, unlimited boost. ${st.mode === 'soccer' ? 'Press R (or Back on a gamepad) to drop the ball in front of you.' : 'Drive as many laps as you like; your lap times show on screen.'}</p>`;
    h += st.mode === 'soccer' ? `<label>Stadium <select data-key="stadium">${Object.entries(STADIUMS).map(([k, v]) => `<option value="${k}" ${st.stadium === k ? 'selected' : ''}>${esc(v.name)}</option>`).join('')}</select></label>` : `<label>Track <select data-key="track">${Object.entries(TRACKS).map(([k, v]) => `<option value="${k}" ${st.track === k ? 'selected' : ''}>${esc(v.name)}</option>`).join('')}</select></label>`;
  } else if (st.mode === 'soccer') {
    h += `<label>Teams ${seg('format', [['2', '2 teams'], ['3', '3 teams (3 goals)']], st.format, host)}</label>`;
    h += `<label>Stadium <select data-key="stadium" ${dis}>${Object.entries(STADIUMS).map(([k, v]) => `<option value="${k}" ${st.stadium === k ? 'selected' : ''}>${esc(v.name)}</option>`).join('')}</select></label>`;
    h += `<label>Match ${seg('matchType', [['time', 'Timed'], ['goals', 'First to goals']], st.matchType, host)}</label>`;
    if (st.matchType === 'time') h += `<label>Minutes (tie = golden goal) ${seg('minutes', [[2, '2'], [3, '3'], [5, '5'], [7, '7']], st.minutes, host)}</label>`;
    else h += `<label>Goals to win ${seg('goalsToWin', [[3, '3'], [5, '5'], [7, '7'], [10, '10']], st.goalsToWin, host)}</label>`;
  } else if (!S.practice) {
    h += `<label>Teams ${seg('format', [['ffa', 'Every car for itself'], ['2', '2 teams'], ['3', '3 teams']], st.format, host)}</label>`;
    h += `<label>Track <select data-key="track" ${dis}>${Object.entries(TRACKS).map(([k, v]) => `<option value="${k}" ${st.track === k ? 'selected' : ''}>${esc(v.name)}</option>`).join('')}</select></label>`;
    h += `<label>Laps ${seg('laps', [[2, '2'], [3, '3'], [5, '5']], st.laps, host)}</label>`;
  }
  h += `<label>Driving feel ${seg('physics', [['kart', 'Kart (Mario Kart)'], ['rocket', 'Rocket (car soccer)']], st.physics, host)}</label>`;
  h += `<label>Vehicle handling ${seg('handling', [['fair', 'Fair (all the same)'], ['different', 'Different']], st.handling, host)}</label>`;
  h += `<label>Power-ups ${seg('items', [[true, 'On'], [false, 'Off']], st.items, host)}</label>`;
  $('settings').innerHTML = h;

  const n = S.practice ? 1 : teamCount(st);
  const cols = n === 1 ? [{ team: 0, name: 'Racers', color: '#ffcc00' }] : Array.from({ length: n }, (_, i) => ({ team: i, name: TEAM_NAMES[i], color: TEAM_COLORS[i] }));
  const me = lb.players.find(p => p.id === S.myId);
  $('teams').innerHTML = cols.map(c => {
    const ps = lb.players.filter(p => p.team === c.team);
    return `<div class="team" style="--tc:${c.color}"><h3>${esc(c.name)} <small>${ps.length} / ${MAX_PER_TEAM}</small></h3>
      ${ps.map(p => playerRow(p, host)).join('')}
      ${host && !S.practice && ps.length < MAX_PER_TEAM && lb.players.length < MAX_CARS ? `<button class="add" data-add="${c.team}">+ Add computer</button>` : ''}
      ${n > 1 && me && me.team !== c.team && ps.length < MAX_PER_TEAM ? `<button class="btn small joinbtn" data-jointeam="${c.team}">Join ${esc(c.name)}</button>` : ''}
    </div>`;
  }).join('');
  const humans = lb.players.filter(p => !p.bot).length;
  $('lobby-hint').textContent = host
    ? (S.role === 'host' ? `${humans} ${humans === 1 ? 'person' : 'people'} in the room. Share the link so others can join, add computers, then press Start.` : 'Add computers to any team, then press Start.')
    : 'The host picks the game and starts the match. You can change your vehicle and team.';
  $('btn-start').classList.toggle('hidden', !host);
  $('lobby-title').textContent = S.role === 'client' ? 'Waiting for the host' : S.practice ? 'Practice' : 'Game setup';
}
function playerRow(p, host) {
  const mine = p.id === S.myId;
  const canEdit = mine || (host && p.bot);
  const vsel = canEdit ? `<select data-veh="${esc(p.id)}">${VEHICLE_ORDER.map(v => `<option value="${v}" ${p.vehicle === v ? 'selected' : ''}>${esc(VEHICLES[v].name)}</option>`).join('')}</select>` : `<span class="hint">${esc(VEHICLES[p.vehicle]?.name || '')}</span>`;
  const skill = p.bot ? (host ? `<select data-skill="${esc(p.id)}">${SKILLS.map((s, i) => `<option value="${i}" ${p.skill === i ? 'selected' : ''}>${s}</option>`).join('')}</select>` : `<span class="hint">${SKILLS[p.skill] || ''}</span>`) : '';
  const n = teamCount(S.lobby.settings);
  const move = host && p.bot && n > 1 ? `<button class="x" title="Move to next team" data-move="${esc(p.id)}">&#8644;</button>` : '';
  return `<div class="pl"><span class="nm">${esc(p.name)}</span>${mine ? '<span class="tagme">YOU</span>' : ''}${p.bot ? '<span class="tagcpu">CPU</span>' : ''}${vsel}${skill}${move}${host && p.bot ? `<button class="x" title="Remove" data-del="${esc(p.id)}">&times;</button>` : ''}</div>`;
}
function setupLobby() {
  $('settings').addEventListener('click', e => {
    const b = e.target.closest('.seg button'); if (!b || S.role === 'client') return;
    const key = b.parentElement.dataset.key; let v = b.dataset.v;
    if (v === 'true') v = true; else if (v === 'false') v = false; else if (/^\d+$/.test(v)) v = +v;
    S.lobby.settings[key] = v;
    if (key === 'mode') S.lobby.settings.format = v === 'race' ? 'ffa' : '2';
    lobbyChanged();
  });
  $('settings').addEventListener('change', e => {
    const k = e.target.dataset.key; if (!k || S.role === 'client') return;
    S.lobby.settings[k] = e.target.value; lobbyChanged();
  });
  $('teams').addEventListener('click', e => {
    const t = e.target;
    if (t.dataset.add != null) addBot(+t.dataset.add);
    else if (t.dataset.del) { S.lobby.players = S.lobby.players.filter(p => p.id !== t.dataset.del); lobbyChanged(); }
    else if (t.dataset.move) { const p = S.lobby.players.find(p => p.id === t.dataset.move); const n = teamCount(S.lobby.settings); for (let k = 1; k <= n; k++) { const nt = (p.team + k) % n; if (S.lobby.players.filter(q => q.team === nt).length < MAX_PER_TEAM) { p.team = nt; break; } } lobbyChanged(); }
    else if (t.dataset.jointeam != null) changeMe({ team: +t.dataset.jointeam });
  });
  $('teams').addEventListener('change', e => {
    const t = e.target;
    if (t.dataset.veh) {
      if (t.dataset.veh === S.myId) { profile.vehicle = t.value; store.set('vehicle', t.value); setPreviewCar(); changeMe({ vehicle: t.value }); }
      else if (S.role !== 'client') { const p = S.lobby.players.find(p => p.id === t.dataset.veh); if (p) { p.vehicle = t.value; lobbyChanged(); } }
    }
    if (t.dataset.skill && S.role !== 'client') { const p = S.lobby.players.find(p => p.id === t.dataset.skill); if (p) { p.skill = +t.value; store.set('botskill', p.skill); lobbyChanged(); } }
  });
  $('btn-start').onclick = () => { goFullscreen(); hostStart(); };
  $('btn-leave').onclick = () => leaveAll();
  $('btn-copy').onclick = async () => { try { await navigator.clipboard.writeText($('share-link').value); $('btn-copy').textContent = 'Copied'; setTimeout(() => $('btn-copy').textContent = 'Copy link', 1500); } catch { $('share-link').select(); } };
}
function changeMe(ch) {
  if (S.role === 'client') { S.net.send({ t: 'me', ...ch }); return; }
  const p = S.lobby.players.find(p => p.id === S.myId);
  if (ch.team != null && S.lobby.players.filter(q => q.team === ch.team).length >= MAX_PER_TEAM) return;
  Object.assign(p, ch); lobbyChanged();
}

// ---------------------------------------------------------------- roles
function startSolo(practice) {
  leaveNet();
  S.role = 'solo'; S.myId = 'me'; S.lobby = newLobby('me'); S.practice = !!practice;
  if (practice) { if (S.lobby.settings.format === '3') S.lobby.settings.format = S.lobby.settings.mode === 'race' ? 'ffa' : '2'; }
  else if (S.lobby.settings.mode === 'soccer') addBot(1); else { addBot(0); addBot(0); addBot(0); }
  $('share').classList.add('hidden');
  show('lobby'); renderLobby();
}

async function startHost() {
  leaveNet();
  loading(true, 'Creating room');
  const net = new HostNet();
  let code = null;
  for (let i = 0; i < 4 && !code; i++) {
    try { code = await net.start(randomCode()); }
    catch (e) { console.warn(e); net.close(); if (e.type !== 'unavailable-id') { loading(false); $('menu-msg').textContent = 'Could not create a room. Check your internet connection and try again.'; return; } }
  }
  loading(false);
  if (!code) { $('menu-msg').textContent = 'Could not create a room. Try again.'; return; }
  S.net = net; S.role = 'host'; S.myId = 'host'; S.lobby = newLobby('host'); S.practice = false;
  net.handlers.join = id => { net.send(id, { t: 'welcome', id }); };
  net.handlers.leave = id => {
    const p = S.lobby.players.find(p => p.id === id);
    S.lobby.players = S.lobby.players.filter(p => p.id !== id);
    if (p) feed(`${p.name} left`);
    if (S.inGame && S.sim) S.sim.removeCar(id);
    lobbyChanged();
  };
  net.handlers.data = (id, m) => {
    if (m.t === 'in') { if (S.inGame && S.sim) S.sim.setInput(id, sanitizeInput(m.i)); }
    else if (m.t === 'hello') {
      if (S.lobby.players.find(p => p.id === id)) return;
      const humans = S.lobby.players.filter(p => !p.bot);
      if (S.lobby.players.length >= MAX_CARS) { const bot = S.lobby.players.find(p => p.bot); if (bot) S.lobby.players = S.lobby.players.filter(p => p !== bot); else { net.send(id, { t: 'full' }); return; } }
      S.lobby.players.push({ id, name: String(m.name || 'Player').slice(0, 14), vehicle: VEHICLES[m.vehicle] ? m.vehicle : 'racer', team: leastTeam(S.lobby), bot: false });
      feed(`${String(m.name || 'Player').slice(0, 14)} joined`);
      lobbyChanged();
      if (S.inGame) net.send(id, { t: 'wait' });
    } else if (m.t === 'me') {
      const p = S.lobby.players.find(p => p.id === id); if (!p) return;
      if (m.vehicle && VEHICLES[m.vehicle]) p.vehicle = m.vehicle;
      if (Number.isInteger(m.team) && m.team >= 0 && m.team < teamCount(S.lobby.settings) && S.lobby.players.filter(q => q.team === m.team).length < MAX_PER_TEAM) p.team = m.team;
      lobbyChanged();
    }
  };
  const link = location.origin + location.pathname + '#' + code;
  $('room-code').textContent = code; $('share-link').value = link; $('share').classList.remove('hidden');
  show('lobby'); renderLobby();
}

function sanitizeInput(i) {
  const n = (x, a = -1, b = 1) => Math.max(a, Math.min(b, +x || 0));
  return { throttle: n(i.throttle), steer: n(i.steer), pitch: n(i.pitch), yaw: n(i.yaw), roll: n(i.roll), boost: !!i.boost, drift: !!i.drift, jump: !!i.jump, jc: i.jc | 0, ic: i.ic | 0, rc: i.rc | 0 };
}

async function startJoin(code) {
  code = String(code || '').trim().toUpperCase();
  if (!/^[A-Z0-9]{5}$/.test(code)) { $('menu-msg').textContent = 'Enter the 5-letter room code.'; return; }
  leaveNet();
  loading(true, 'Joining room ' + code);
  const net = new ClientNet();
  try { await net.join(code); }
  catch (e) {
    console.warn(e); net.close(); loading(false);
    $('menu-msg').textContent = e.type === 'peer-unavailable' ? `Room ${code} was not found. Check the code, or ask the host to create the room again.` : 'Could not join. Check your internet connection and try again.';
    return;
  }
  loading(false);
  S.net = net; S.role = 'client'; S.myId = net.id; S.practice = false;
  net.handlers.data = m => {
    if (m.t === 's') { if (S.inGame && S.view) { S.view.setSnapshot(m.s, performance.now() / 1000); S.lastSnap = m.s; } }
    else if (m.t === 'lobby') { S.lobby = m.lobby; if (!S.inGame) { show('lobby'); renderLobby(); } }
    else if (m.t === 'start') beginGame(m.cfg);
    else if (m.t === 'tolobby') { endGame(); show('lobby'); renderLobby(); }
    else if (m.t === 'full') { leaveAll(); $('menu-msg').textContent = 'That room is full.'; }
    else if (m.t === 'wait') { $('lobby-msg').textContent = 'A match is in progress. You will join the next one.'; }
  };
  net.handlers.close = () => { if (S.role === 'client') { leaveAll(); $('menu-msg').textContent = 'The host closed the room.'; } };
  net.send({ t: 'hello', name: myName(), vehicle: profile.vehicle });
  $('share').classList.add('hidden');
  show('lobby');
  $('teams').innerHTML = '<p class="hint">Connected. Waiting for the room details...</p>';
}

function leaveNet() {
  if (S.net) { try { S.net.close(); } catch { } }
  S.net = null;
}
function leaveAll() {
  endGame();
  leaveNet();
  S.role = null; S.lobby = null;
  history.replaceState(null, '', location.pathname + location.search);
  show('menu');
}

// ---------------------------------------------------------------- match
function hostStart() {
  const lb = S.lobby, st = lb.settings, n = teamCount(st);
  if (st.mode === 'soccer' && !S.practice) {
    for (let t = 0; t < n; t++) if (!lb.players.some(p => p.team === t)) { $('lobby-msg').textContent = `${TEAM_NAMES[t]} team needs at least one car. Add a computer or move someone.`; return; }
  }
  $('lobby-msg').textContent = '';
  const players = (S.practice ? lb.players.filter(p => !p.bot) : lb.players).map((p, i) => ({ id: p.id, name: p.name, vehicle: p.vehicle, bot: p.bot, skill: p.skill ?? 1, team: S.practice ? 0 : st.mode === 'race' && n === 1 ? 100 + i : p.team }));
  const cfg = { practice: !!S.practice, physics: st.physics || 'kart', mode: st.mode, teamCount: n, handling: st.handling, matchType: st.matchType, minutes: st.minutes, goalsToWin: st.goalsToWin, laps: st.laps, items: st.items, stadium: st.stadium, track: st.track, players, seed: Math.floor(Math.random() * 1e9) };
  if (S.role === 'host') S.net.broadcast({ t: 'start', cfg });
  beginGame(cfg);
}

function buildWorld(cfg) { return cfg.mode === 'soccer' ? makeArena(cfg.stadium, cfg.teamCount) : makeTrack(cfg.track); }

function beginGame(cfg) {
  loading(true, 'Building ' + (cfg.mode === 'soccer' ? STADIUMS[cfg.stadium].name : TRACKS[cfg.track].name));
  loadVehicleModels().then(() => setTimeout(() => {
    try {
      S.cfg = cfg;
      const world = buildWorld(cfg);
      if (!S.view) { S.view = new GameView($('game')); S.view.setQuality(store.get('gfx', DEFAULT_GFX)); }
      const inGame = cfg.players.some(p => p.id === S.myId);
      S.view.load(cfg, world, inGame ? S.myId : null);
      S.view.ballCam = cfg.mode === 'soccer' && store.get('ballcam', true);
      if (S.role !== 'client') { S.sim = new Sim(cfg, world); S.view.setSnapshot(S.sim.snapshot(), performance.now() / 1000); }
      S.names = Object.fromEntries(cfg.players.map(p => [p.id, p.name]));
      S.inGame = true; S.paused = false; S.results = false; S.overShown = false;
      $('feed').innerHTML = '';
      $('scorebar').classList.toggle('hidden', cfg.mode !== 'soccer');
      $('raceinfo').classList.toggle('hidden', cfg.mode !== 'race');
      S.lastLap = 0; $('hint').textContent = hintText(); $('hint').style.opacity = 1; setTimeout(() => { $('hint').style.opacity = 0; }, 9000);
      setGameInput(true);
      show('hud');
    } catch (e) { console.error(e); $('lobby-msg').textContent = 'Something went wrong loading the game: ' + e.message; }
    loading(false);
  }, 30));
}

function endGame() {
  S.inGame = false; S.sim = null; S.paused = false;
  setGameInput(false);
  if (S.view) S.view.dispose();
  $('game').getContext && null;
}

function backToSetup() {
  if (S.role === 'host') S.net.broadcast({ t: 'tolobby' });
  endGame(); show('lobby'); renderLobby();
}

function togglePause(force) {
  if (!S.inGame) return;
  S.paused = force != null ? force : !S.paused;
  $('pause').classList.toggle('hidden', !S.paused);
  $('btn-tolobby').classList.toggle('hidden', S.role === 'client');
  $('opt-ballcam').checked = S.view.ballCam;
  setGameInput(!S.paused);
}

function setupOverlays() {
  onInput('pause', () => { if (!$('controls').classList.contains('hidden')) { $('controls').classList.add('hidden'); return; } if (!S.results) togglePause(); });
  onInput('ballcam', () => { if (S.view && S.cfg && S.cfg.mode === 'soccer') { S.view.ballCam = !S.view.ballCam; store.set('ballcam', S.view.ballCam); } });
  onInput('scores', on => { if (S.inGame) { $('tabscores').classList.toggle('hidden', !on); if (on) renderTabScores(); } });
  $('btn-resume').onclick = () => togglePause(false);
  $('opt-autogas').checked = getAutoGas(); $('opt-autogas').onchange = e => setAutoGas(e.target.checked);
  $('opt-ballcam').onchange = e => { S.view.ballCam = e.target.checked; store.set('ballcam', e.target.checked); };
  for (const id of ['opt-gfx', 'menu-gfx']) {
    const el = $(id); el.innerHTML = Object.entries(QUALITY).map(([k, v]) => `<option value="${k}">${v}</option>`).join(''); el.value = store.get('gfx', DEFAULT_GFX);
    el.onchange = e => { store.set('gfx', e.target.value); $('opt-gfx').value = $('menu-gfx').value = e.target.value; if (S.view) S.view.setQuality(e.target.value); };
  }
  $('opt-vol').value = profile.vol; setVolume(profile.vol);
  $('opt-vol').oninput = e => { profile.vol = +e.target.value; setVolume(profile.vol); store.set('vol', profile.vol); };
  $('btn-tolobby').onclick = () => backToSetup();
  $('btn-pcontrols').onclick = () => openControls();
  $('btn-bind-done').onclick = () => { captureNext(null); $('controls').classList.add('hidden'); };
  $('btn-bind-reset').onclick = () => { resetBinds(); renderBinds(); };
  $('bind-table').addEventListener('click', e => {
    const b = e.target.closest('.bindbtn'); if (!b) return;
    document.querySelectorAll('.bindbtn.wait').forEach(x => x.classList.remove('wait'));
    b.classList.add('wait'); b.textContent = b.dataset.pad != null ? 'Press a button' : 'Press a key';
    const a = b.dataset.a;
    setTimeout(() => captureNext(r => {
      // a key or button belongs to one action only: picking it here removes it everywhere else
      if (b.dataset.pad != null) {
        if (r.kind === 'pad') { for (const k in binds.pad) if (binds.pad[k] === r.button) binds.pad[k] = -1; binds.pad[a] = r.button; }
        else if (r.code === 'Backspace' || r.code === 'Delete') binds.pad[a] = -1;
      } else if (r.kind === 'key' && r.code) {
        const slot = +b.dataset.slot;
        if (r.code === 'Backspace' || r.code === 'Delete') binds.keys[a][slot] = '';
        else { for (const k in binds.keys) binds.keys[k] = binds.keys[k].map(c => c === r.code ? '' : c); binds.keys[a][slot] = r.code; }
      }
      saveBinds(); renderBinds();
    }), 50);
  });
  $('btn-quit').onclick = () => leaveAll();
  $('btn-rematch').onclick = () => { $('results').classList.add('hidden'); endGame(); hostStart(); };
  $('btn-setup').onclick = () => backToSetup();
}

// ---------------------------------------------------------------- controls screen
function openControls() { renderBinds(); $('controls').classList.remove('hidden'); }
function renderBinds() {
  $('bind-table').innerHTML = `<tr><th>Action</th><th>Key</th><th>Other key</th><th>Gamepad</th></tr>` + ACTIONS.map(([a, label]) => `<tr><td>${esc(label)}</td>
    <td><button class="bindbtn" data-a="${a}" data-slot="0">${esc(keyLabel(binds.keys[a][0]))}</button></td>
    <td><button class="bindbtn" data-a="${a}" data-slot="1">${esc(keyLabel(binds.keys[a][1]))}</button></td>
    <td><button class="bindbtn" data-a="${a}" data-pad="1">${binds.pad[a] >= 0 ? esc(PAD_NAMES[binds.pad[a]] || 'Button ' + binds.pad[a]) : '—'}</button></td></tr>`).join('');
}
function hintText() {
  if (isTouch) return 'Left thumb steers (pull down to brake) · JUMP twice to double jump, jump + stick to flip · Hold DRIFT to powerslide';
  const k = a => keyLabel(binds.keys[a][0]);
  return `${k('boost')} boost · ${k('jump')} jump · ${k('item')} item · ${k('ballcam')} ball cam · ${k('pause')} menu`;
}

// ---------------------------------------------------------------- HUD
const ICONS = {
  boost: '<svg viewBox="0 0 64 64"><path d="M8 34a24 22 0 0 1 48 0z" fill="#e53935"/><circle cx="22" cy="24" r="5" fill="#fff"/><circle cx="40" cy="20" r="6" fill="#fff"/><circle cx="48" cy="31" r="3.5" fill="#fff"/><rect x="20" y="34" width="24" height="20" rx="7" fill="#fbe3c4"/><circle cx="27" cy="43" r="2.4" fill="#222"/><circle cx="37" cy="43" r="2.4" fill="#222"/></svg>',
  banana: '<svg viewBox="0 0 64 64"><path d="M14 12c2 22 10 36 38 40-4 4-20 6-30-4S8 22 10 12z" fill="#ffd23f" stroke="#a5781c" stroke-width="2.5"/><path d="M11 9l4 4" stroke="#5d4037" stroke-width="4" stroke-linecap="round"/></svg>',
  shell: '<svg viewBox="0 0 64 64"><path d="M8 40a24 24 0 0 1 48 0z" fill="#e53935"/><path d="M20 26l12-8 12 8-4 12H24z" fill="#ff8a80" opacity=".8"/><rect x="6" y="38" width="52" height="8" rx="4" fill="#fff"/></svg>',
  magnet: '<svg viewBox="0 0 64 64"><path d="M14 12v20a18 18 0 0 0 36 0V12H38v20a6 6 0 0 1-12 0V12z" fill="#e53935"/><rect x="14" y="8" width="12" height="9" fill="#cfd8dc"/><rect x="38" y="8" width="12" height="9" fill="#cfd8dc"/></svg>',
  giant: '<svg viewBox="0 0 64 64"><circle cx="32" cy="36" r="22" fill="#eceff1" stroke="#455a64" stroke-width="3"/><path d="M32 22l6 5-2 8h-8l-2-8z" fill="#37474f"/><path d="M32 2l7 9H25z" fill="#ff9800"/></svg>',
  freeze: '<svg viewBox="0 0 64 64" stroke="#4fc3f7" stroke-width="5" stroke-linecap="round"><path d="M32 6v52M9 19l46 26M9 45l46-26"/><path d="M26 10l6 6 6-6M26 54l6-6 6 6" fill="none"/></svg>',
  shrink: '<svg viewBox="0 0 64 64" fill="none" stroke-linecap="round" stroke-width="5"><path d="M12 54V16h40v38" stroke="#fff"/><path d="M6 34h12M58 34H46M14 28l6 6-6 6M50 28l-6 6 6 6" stroke="#8bc34a"/></svg>',
  shield: '<svg viewBox="0 0 64 64"><path d="M32 6l22 8v16c0 14-10 24-22 28C20 54 10 44 10 30V14z" fill="#29b6f6" stroke="#e1f5fe" stroke-width="3"/><path d="M22 32l7 7 13-14" stroke="#fff" stroke-width="5" fill="none" stroke-linecap="round"/></svg>',
  jump: '<svg viewBox="0 0 64 64"><path d="M14 54h36M18 46l28-6M18 40l28-6M18 34l28-6" stroke="#9e9e9e" stroke-width="4"/><path d="M32 4l14 16h-9v8h-10v-8h-9z" fill="#66bb6a"/></svg>',
  lightning: '<svg viewBox="0 0 64 64"><path d="M36 4L12 36h16l-6 24 30-34H34z" fill="#ffee58" stroke="#f9a825" stroke-width="3" stroke-linejoin="round"/></svg>',
};
const RACE_NAMES = { magnet: 'Magnet (pulls you to the car ahead)', giant: 'Mega Car', shrink: 'Shrink Ray' };
const ord = n => n + (['th', 'st', 'nd', 'rd'][(n % 100 - 20) % 10] || ['th', 'st', 'nd', 'rd'][n % 100] || 'th');
const fmtT = s => { s = Math.max(0, s); const m = Math.floor(s / 60), r = Math.floor(s % 60); return `${m}:${String(r).padStart(2, '0')}`; };
let centerMsg = { text: '', until: 0, key: '' };

function setCenter(html, dur, key) {
  const now = performance.now();
  if (centerMsg.key === key && now < centerMsg.until) return;
  centerMsg = { text: html, until: now + dur * 1000, key };
  const el = $('center'); el.innerHTML = html; el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
}
function feed(text) {
  const d = document.createElement('div'); d.textContent = text; $('feed').appendChild(d);
  setTimeout(() => d.remove(), 5000);
  while ($('feed').children.length > 5) $('feed').firstChild.remove();
}

function handleEvents(evs) {
  const nm = id => S.names[id] || '?';
  for (const e of evs) {
    if (e.type === 'goal') {
      const team = e.team != null ? TEAM_NAMES[e.team] : null;
      setCenter(`<span style="color:${e.team != null ? TEAM_COLORS[e.team] : '#fff'}">GOAL!</span><small>${e.scorer ? esc(e.scorer) + ' scores' : ''}${team ? ' for ' + team : ''}</small>`, 3, 'goal' + e.id);
      feed(`${e.scorer || 'Own goal'} scored${team ? ' for ' + team : ''}`);
    } else if (e.type === 'go') setCenter('GO!', 0.9, 'go' + e.id);
    else if (e.type === 'overtime') setCenter('OVERTIME<small>Next goal wins</small>', 2.5, 'ot');
    else if (e.type === 'demo') feed(e.by ? `${nm(e.by)} demolished ${nm(e.car)}` : `${nm(e.car)} was demolished`);
    else if (e.type === 'hit' && e.by) feed(`${nm(e.by)} hit ${nm(e.car)}${e.kind === 'freeze' ? ' with the Freeze Ray' : e.kind === 'shell' ? ' with a Homing Shell' : e.kind === 'crush' ? ' with Mega Car' : ''}`);
    else if (e.type === 'hit' && e.kind === 'banana') feed(`${nm(e.car)} slipped on a banana`);
    else if (e.type === 'lightning') feed(`${nm(e.car)} used Lightning!`);
    else if (e.type === 'use' && e.item === 'shrink' && S.cfg.mode === 'soccer') feed(`${nm(e.car)} shrank their own goal`);
    else if (e.type === 'use' && e.item === 'giant' && S.cfg.mode === 'soccer') feed(`${nm(e.car)} made the ball giant`);
    else if (e.type === 'finish') { feed(`${nm(e.car)} finished ${ord(e.place)}`); if (e.car === S.myId) setCenter(`${ord(e.place)}!<small>Finished</small>`, 3, 'fin'); }
    else if (e.type === 'lap' && e.car === S.myId && S.cfg.practice) { S.lastLap = e.time; setCenter(`LAP ${e.lap + 1}<small>Last lap ${e.time.toFixed(2)}s</small>`, 2, 'lap' + e.id); }
    else if (e.type === 'lap' && e.car === S.myId) setCenter(e.lap === S.cfg.laps - 1 ? 'FINAL LAP' : `LAP ${e.lap + 1}`, 1.6, 'lap' + e.id);
    else if (e.type === 'lightning') { }
  }
}

function updateHud(snap) {
  const cfg = S.cfg;
  if (cfg.mode === 'soccer') {
    const n = cfg.teamCount;
    const clock = cfg.practice ? 'Practice' : cfg.matchType === 'time' ? (snap.ot ? 'OT' : fmtT(Math.ceil(snap.clk))) : `To ${cfg.goalsToWin}`;
    const sub = cfg.practice ? `${keyLabel(binds.keys.reset[0])}: drop ball` : cfg.matchType === 'time' ? (snap.ot ? 'golden goal' : 'time left') : 'goals';
    const box = i => `<div class="sc" style="background:${TEAM_COLORS[i]}">${snap.sc[i] ?? 0}</div>`;
    const html = n === 2 ? `${box(0)}<div class="clk">${clock}<small>${sub}</small></div>${box(1)}` : `${box(0)}${box(1)}${box(2)}<div class="clk">${clock}<small>${sub}</small></div>`;
    if ($('scorebar').dataset.h !== html) { $('scorebar').innerHTML = html; $('scorebar').dataset.h = html; }
  }
  const me = snap.cars.find(c => c[0] === S.myId);
  if (me) {
    const boost = me[11], flags = me[12], item = me[13];
    $('boostnum').textContent = boost;
    $('boostarc').style.strokeDasharray = `${boost / 100 * 235.6} 314.2`;
    const sp = Math.hypot(me[8], me[9], me[10]);
    $('speed').textContent = Math.round(sp * 2.6) + ' km/h';
    const icon = $('itemicon');
    if (flags & 8) { const ids = Object.keys(ICONS); const k = ids[Math.floor(performance.now() / 90) % ids.length]; icon.innerHTML = ICONS[k]; icon.classList.add('rolling'); $('itemname').textContent = ''; }
    else { icon.classList.remove('rolling'); const h = item ? ICONS[item] : ''; if (icon.dataset.i !== (item || '')) { icon.innerHTML = h; icon.dataset.i = item || ''; } $('itemname').textContent = item ? ((cfg.mode === 'race' && RACE_NAMES[item]) || ITEMS[item].name) : ''; }
    if (cfg.mode === 'race') {
      $('rpos').textContent = ord(me[16] || 1);
      $('rlap').textContent = cfg.practice ? `Lap ${Math.max(1, me[15] + 1)}${S.lastLap ? ' · last ' + S.lastLap.toFixed(2) + 's' : ''}` : `Lap ${Math.min(cfg.laps, Math.max(1, me[15] + 1))} / ${cfg.laps}`;
      $('rtime').textContent = fmtT(snap.clk) + '.' + String(Math.floor((snap.clk % 1) * 10));
    }
    if (flags & 4) setCenter('DEMOLISHED<small>Respawning...</small>', 1, 'demo');
  }
  if (snap.ph === 'countdown') {
    const n = Math.ceil(snap.pt);
    if (n >= 1 && n <= 3) setCenter(String(n), 0.9, 'cd' + n);
  }
  if (performance.now() > centerMsg.until && $('center').innerHTML) $('center').innerHTML = '';
  if (snap.ph === 'over' && !S.overShown) { S.overShown = true; setTimeout(() => showResults(S.lastSnap || snap), 1200); }
  if (S.flashT > 0) { S.flashT -= 1 / 60; $('flash').style.opacity = Math.max(0, S.flashT); }
}

function renderTabScores() {
  const snap = S.lastSnap; if (!snap) return;
  const rows = snap.cars.map(c => { const p = S.cfg.players.find(p => p.id === c[0]) || {}; return { p, goals: c[17], place: c[16] }; });
  if (S.cfg.mode === 'race') rows.sort((a, b) => a.place - b.place); else rows.sort((a, b) => a.p.team - b.p.team || b.goals - a.goals);
  $('tabscores').innerHTML = `<table><tr><th>Player</th><th>${S.cfg.mode === 'race' ? 'Place' : 'Goals'}</th></tr>${rows.map(r => `<tr><td><span style="color:${carColor(r.p, S.cfg.teamCount, S.cfg.mode)}">&#9679;</span> ${esc(r.p.name)}${r.p.bot ? ' (CPU)' : ''}</td><td>${S.cfg.mode === 'race' ? ord(r.place) : r.goals}</td></tr>`).join('')}</table>`;
}

function showResults(snap) {
  if (!S.inGame) return;
  S.results = true;
  const cfg = S.cfg;
  let title, body = '';
  if (cfg.mode === 'soccer') {
    const sc = snap.sc; const top = Math.max(...sc); const winners = sc.map((s, i) => s === top ? i : -1).filter(i => i >= 0);
    title = winners.length === 1 ? `${TEAM_NAMES[winners[0]]} wins!` : 'Draw';
    body += `<p class="winner">${sc.map((s, i) => `<span style="color:${TEAM_COLORS[i]}">${TEAM_NAMES[i]} ${s}</span>`).join(' &nbsp;·&nbsp; ')}</p>`;
    const rows = snap.cars.map(c => ({ p: cfg.players.find(p => p.id === c[0]) || {}, goals: c[17] })).sort((a, b) => b.goals - a.goals);
    body += `<table class="res-table"><tr><th>Player</th><th>Team</th><th>Goals</th></tr>${rows.map(r => `<tr><td>${esc(r.p.name)}${r.p.bot ? ' (CPU)' : ''}</td><td><span class="dot" style="background:${TEAM_COLORS[r.p.team]}"></span>${TEAM_NAMES[r.p.team]}</td><td>${r.goals}</td></tr>`).join('')}</table>`;
  } else {
    const rows = snap.cars.map(c => ({ p: cfg.players.find(p => p.id === c[0]) || {}, place: c[16], fin: !!(c[12] & 16) })).sort((a, b) => a.place - b.place);
    title = rows[0] ? `${rows[0].p.name} wins!` : 'Race over';
    if (cfg.teamCount > 1) {
      const pts = new Array(cfg.teamCount).fill(0); const N = rows.length;
      rows.forEach(r => { pts[r.p.team] += N - r.place + 1; });
      const best = pts.indexOf(Math.max(...pts));
      title = `${TEAM_NAMES[best]} team wins!`;
      body += `<p class="winner">${pts.map((s, i) => `<span style="color:${TEAM_COLORS[i]}">${TEAM_NAMES[i]} ${s} pts</span>`).join(' &nbsp;·&nbsp; ')}</p>`;
    }
    body += `<table class="res-table"><tr><th>Place</th><th>Player</th><th></th></tr>${rows.map(r => `<tr><td>${ord(r.place)}</td><td><span class="dot" style="background:${carColor(r.p, cfg.teamCount, cfg.mode)}"></span>${esc(r.p.name)}${r.p.bot ? ' (CPU)' : ''}</td><td class="hint">${r.fin ? 'finished' : 'did not finish'}</td></tr>`).join('')}</table>`;
  }
  $('res-title').textContent = title; $('res-body').innerHTML = body;
  const host = S.role !== 'client';
  $('btn-rematch').classList.toggle('hidden', !host); $('btn-setup').classList.toggle('hidden', !host);
  $('res-wait').textContent = host ? '' : 'Waiting for the host to start the next match.';
  $('results').classList.remove('hidden');
  setGameInput(false);
}

// ---------------------------------------------------------------- main loop
let last = performance.now(), acc = 0, sendAcc = 0, inAcc = 0;
const neutral = () => { const i = readInput(); return { ...emptyInput(), jc: i.jc, ic: i.ic, rc: i.rc }; };

function hostTick(dt, now) {
  const inp = S.paused || S.results ? neutral() : readInput();
  if (S.view) S.view.lastSteer = inp.steer;
  if (S.role === 'solo' && S.paused) return false;
  S.sim.setInput(S.myId, inp);
  acc += dt; let n = 0;
  while (acc >= STEP && n < 30) { S.sim.step(STEP); acc -= STEP; n++; }
  if (n >= 30) acc = 0;
  const snap = S.sim.snapshot();
  S.lastSnap = snap;
  S.view.setSnapshot(snap, now);
  sendAcc += dt;
  if (S.role === 'host' && sendAcc >= 1 / 45) { sendAcc = 0; S.net.broadcast({ t: 's', s: snap }, true); }
  return true;
}

function loop(t) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.1, (t - last) / 1000); last = t;
  const now = t / 1000;
  renderPreview(dt);
  pollPadForCapture();
  if (!S.inGame) pollPadMenus();
  if (!S.inGame || !S.view || !S.view.scene) return;
  if (S.role === 'client') {
    inAcc += dt;
    if (inAcc >= 1 / 60) { inAcc = 0; const inp = S.paused || S.results ? neutral() : readInput(); S.view.lastSteer = inp.steer; S.net.send({ t: 'in', i: inp }, true); }
  } else if (S.sim) hostTick(dt, now);
  const evs = S.view.takeEvents();
  handleEvents(evs);
  if (evs.some(e => e.type === 'lightning')) S.flashT = 0.7;
  S.view.frame(dt, now, S.role === 'client');
  if (S.lastSnap) updateHud(S.lastSnap);
}

// Keep the host's game running if its tab is hidden for a moment.
setInterval(() => { if (document.hidden && S.inGame && S.role === 'host' && S.sim) { const t = performance.now(); hostTick(Math.min(0.1, (t - last) / 1000), t / 1000); last = t; } }, 20);

// ---------------------------------------------------------------- phones and tablets
// Go full screen and lock to landscape where the browser allows it (Android, iPad).
function goFullscreen() {
  if (!isTouch) return;
  const el = document.documentElement;
  try {
    const r = (el.requestFullscreen || el.webkitRequestFullscreen)?.call(el, { navigationUI: 'hide' });
    if (r && r.then) r.then(() => screen.orientation?.lock?.('landscape').catch(() => {})).catch(() => {});
  } catch { }
}

// ---------------------------------------------------------------- boot
initTouch($('touch'));
setupMenu(); setupLobby(); setupOverlays();
try { initPreview(); } catch (e) { console.error(e); $('menu-msg').textContent = 'Your browser could not start 3D graphics (WebGL). Try Chrome, Edge or Firefox.'; }
show('menu');
loadVehicleModels().then(() => setPreviewCar());
requestAnimationFrame(loop);
window.__tg = S;
