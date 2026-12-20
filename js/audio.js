// Game audio. Engines, tyres, wind, boost and crowd are modelled live with WebAudio so they
// follow the car (revs, gear changes, load, drifting). Impacts use real recorded samples
// (Kenney "Impact Sounds", CC0) in sounds/. Everything runs through a small reverb so it
// sounds like it is happening in a stadium or outdoors instead of inside your headphones.
let ctx = null, master = null, dry = null, verb = null, verbIn = null, noiseBuf = null, brownBuf = null;
let eng = null, crowd = null, loopsOn = false;
const S = {}; // decoded samples by name -> [AudioBuffer]

const SAMPLE_SETS = {
  punch: 'impactPunch_heavy', soft: 'impactSoft_heavy', softm: 'impactSoft_medium', metal: 'impactMetal_heavy',
  metalm: 'impactMetal_medium', plate: 'impactPlate_heavy', platem: 'impactPlate_medium', glass: 'impactGlass_heavy',
};

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { return; }
  master = ctx.createGain(); master.gain.value = 0.55;
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.2;
  master.connect(comp).connect(ctx.destination);
  dry = ctx.createGain(); dry.connect(master);
  verb = ctx.createConvolver(); verb.buffer = impulse(2.2, 2.6);
  verbIn = ctx.createGain(); verbIn.gain.value = 0.32; verbIn.connect(verb); verb.connect(master);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  brownBuf = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
  const b = brownBuf.getChannelData(0); let last = 0;
  for (let i = 0; i < b.length; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; b[i] = last * 3.5; }
  loadSamples();
}

function loadSamples() {
  for (const [key, base] of Object.entries(SAMPLE_SETS)) {
    S[key] = [];
    for (const i of ['000', '001', '002']) {
      fetch(`sounds/${base}_${i}.ogg`).then(r => r.ok ? r.arrayBuffer() : Promise.reject(r.status))
        .then(a => new Promise((res, rej) => ctx.decodeAudioData(a, res, rej)))
        .then(buf => S[key].push(buf)).catch(() => {});
    }
  }
}

function impulse(seconds, decay) {
  const n = Math.floor(ctx.sampleRate * seconds), buf = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < n; i++) { const t = i / n; d[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, decay) * (i < 400 ? i / 400 : 1); }
  }
  return buf;
}

export function setVolume(v) { if (master) master.gain.value = v; }

// ------------------------------------------------------------------ one-shot helpers
function out(node, wet = 0.5) {
  node.connect(dry);
  if (wet > 0) { const g = ctx.createGain(); g.gain.value = wet; node.connect(g).connect(verbIn); }
}
function noiseSrc(buf = noiseBuf, loop = false) { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = loop; s.loopStart = Math.random(); return s; }
function env(g, t, a, peak, dec) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec); }

function tone(type, f0, f1, dur, vol, delay = 0, wet = 0.3) {
  if (!ctx) return;
  const t = ctx.currentTime + delay;
  const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  const g = ctx.createGain(); env(g, t, 0.005, vol, dur); o.connect(g); out(g, wet); o.start(t); o.stop(t + dur + 0.05);
}
function burst(freq, q, dur, vol, type = 'lowpass', delay = 0, wet = 0.4, f1 = null, buf = noiseBuf, attack = 0.005) {
  if (!ctx) return;
  const t = ctx.currentTime + delay;
  const s = noiseSrc(buf); const f = ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
  if (f1) f.frequency.exponentialRampToValueAtTime(f1, t + dur);
  const g = ctx.createGain(); env(g, t, attack, vol, dur); s.connect(f).connect(g); out(g, wet); s.start(t, Math.random() * 2); s.stop(t + dur + attack + 0.1);
}
// play a recorded sample; returns false when it isn't loaded (so a synth fallback can play)
function sample(key, vol, rate = 1, wet = 0.35, delay = 0) {
  const set = S[key]; if (!ctx || !set || !set.length) return false;
  const s = ctx.createBufferSource(); s.buffer = set[Math.floor(Math.random() * set.length)];
  s.playbackRate.value = rate * (0.94 + Math.random() * 0.12);
  const g = ctx.createGain(); g.gain.value = vol; s.connect(g); out(g, wet); s.start(ctx.currentTime + delay);
  return true;
}
function thump(f0, vol, dur = 0.16) { tone('sine', f0, f0 * 0.45, dur, vol, 0, 0.25); }

function explosion(vol = 0.8) {
  burst(1200, 0.6, 0.12, vol * 0.7, 'lowpass', 0, 0.5, 300);
  burst(220, 0.7, 1.6, vol, 'lowpass', 0.01, 0.8, 50, brownBuf, 0.01);
  thump(70, vol * 0.8, 0.5);
  for (let i = 0; i < 6; i++) burst(2500 + Math.random() * 2000, 2, 0.04, vol * 0.15, 'bandpass', 0.05 + Math.random() * 0.5, 0.5);
}
function whoosh(vol, dur = 0.35, f0 = 400, f1 = 2400) { burst(f0, 1.2, dur, vol, 'bandpass', 0, 0.3, f1, noiseBuf, dur * 0.4); }

export const sfx = {
  kick(s = 20) {
    const v = Math.min(1, s / 45);
    if (!sample('punch', 0.35 + v * 0.65, 0.75 + v * 0.35, 0.45)) burst(1800, 0.8, 0.06, 0.25 * v + 0.05);
    thump(95 + v * 40, 0.25 + v * 0.45, 0.2);
    if (v > 0.6) sample('soft', 0.4 * v, 0.6, 0.6);
  },
  bounce(s = 10) { const v = Math.min(1, s / 60); if (!sample('soft', 0.15 + v * 0.5, 0.7 + v * 0.2, 0.5)) thump(80, v * 0.3); thump(70, v * 0.25, 0.14); },
  bump(s = 10) {
    const v = Math.min(1, s / 50);
    if (!sample(v > 0.5 ? 'metal' : 'metalm', 0.2 + v * 0.6, 0.8 + Math.random() * 0.2, 0.35)) burst(500, 1, 0.12, v * 0.4);
    thump(60, v * 0.35, 0.18);
  },
  jump() { sample('softm', 0.25, 0.55, 0.15) || thump(120, 0.12); burst(300, 1, 0.12, 0.05, 'lowpass', 0, 0.1); },
  flip() { whoosh(0.18, 0.32, 300, 2200); },
  land(s) { const v = Math.min(1, s / 50); sample(v > 0.5 ? 'plate' : 'platem', 0.1 + v * 0.35, 0.6, 0.3); thump(55, v * 0.35, 0.2); },
  pad(big) {
    // air hiss of the boost refill and a soft chime
    burst(big ? 2400 : 3200, 1.5, big ? 0.5 : 0.18, big ? 0.12 : 0.06, 'bandpass', 0, 0.3, big ? 6000 : 5000);
    tone('sine', big ? 880 : 1320, big ? 1320 : 1500, big ? 0.3 : 0.1, big ? 0.06 : 0.04, 0, 0.5);
  },
  box() { [0, 1, 2, 3, 4, 5].forEach(i => tone('triangle', 620 + i * 110, 620 + i * 110, 0.05, 0.04, i * 0.11, 0.3)); burst(4000, 2, 0.15, 0.05, 'highpass'); },
  item() { tone('sine', 880, 880, 0.08, 0.1, 0, 0.4); tone('sine', 1320, 1320, 0.16, 0.1, 0.08, 0.4); },
  use(item) {
    switch (item) {
      case 'boost': burst(160, 0.7, 0.8, 0.5, 'lowpass', 0, 0.4, 90, brownBuf, 0.02); whoosh(0.25, 0.6, 600, 3000); break;
      case 'shell': whoosh(0.22, 0.5, 900, 300); tone('sawtooth', 160, 90, 0.4, 0.05); break;
      case 'banana': sample('softm', 0.4, 1.4, 0.2) || tone('sine', 300, 150, 0.2, 0.15); break;
      case 'freeze': sample('glass', 0.6, 1.0, 0.6) || burst(6000, 3, 0.4, 0.1, 'highpass'); burst(5000, 1, 0.8, 0.12, 'highpass', 0.05, 0.6, 9000); break;
      case 'lightning': {
        // sharp crack then long rolling thunder
        burst(4000, 0.4, 0.06, 0.8, 'highpass', 0, 0.6);
        burst(900, 0.5, 0.25, 0.6, 'lowpass', 0.02, 0.7, 200);
        burst(180, 0.6, 2.6, 0.9, 'lowpass', 0.1, 1.0, 50, brownBuf, 0.08);
        thump(50, 0.6, 0.9);
        break;
      }
      case 'jump': burst(200, 0.8, 0.5, 0.4, 'lowpass', 0, 0.4, 80, brownBuf, 0.01); whoosh(0.2, 0.5, 300, 1800); break;
      case 'shield': tone('sine', 300, 600, 0.4, 0.1, 0, 0.7); tone('sine', 450, 900, 0.4, 0.07, 0.04, 0.7); burst(3000, 4, 0.4, 0.05, 'bandpass', 0, 0.6, 6000); break;
      case 'giant': thump(60, 0.5, 0.6); tone('sawtooth', 110, 55, 0.7, 0.06, 0, 0.6); break;
      case 'magnet': tone('sine', 120, 240, 0.7, 0.12, 0, 0.4); tone('sine', 121, 243, 0.7, 0.1, 0, 0.4); break;
      case 'shrink': tone('sine', 900, 250, 0.5, 0.08, 0, 0.5); whoosh(0.1, 0.5, 3000, 500); break;
    }
  },
  hit() { sample('metal', 0.6, 0.9, 0.4) || tone('square', 600, 100, 0.35, 0.12); burst(1200, 1, 0.2, 0.15); },
  demo() { sample('metal', 0.9, 0.7, 0.5); sample('glass', 0.5, 0.9, 0.5, 0.03); explosion(0.85); },
  beep(hi) { tone('sine', hi ? 880 : 440, hi ? 880 : 440, hi ? 0.5 : 0.22, 0.2, 0, 0.5); tone('sine', hi ? 1760 : 880, hi ? 1760 : 880, hi ? 0.5 : 0.22, 0.04, 0, 0.5); },
  goal() {
    explosion(0.7);
    horn();
    crowdCheer(1);
  },
  lap() { tone('sine', 784, 784, 0.12, 0.12, 0, 0.4); tone('sine', 1046, 1046, 0.25, 0.12, 0.13, 0.4); },
  finish() { [523, 659, 784, 1046].forEach((f, i) => tone('triangle', f, f, 0.3, 0.12, i * 0.14, 0.5)); crowdCheer(0.8); horn(); },
  pop() { sample('softm', 0.4, 1.6, 0.3) || tone('sine', 900, 200, 0.15, 0.12); burst(2000, 1, 0.1, 0.2, 'bandpass'); },
};

// stadium air horn
function horn() {
  if (!ctx) return;
  const t = ctx.currentTime + 0.15;
  const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.08, t + 0.05); g.gain.setValueAtTime(0.08, t + 1.1); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.5);
  const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1800;
  for (const fr of [233, 277, 349]) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = fr; o.connect(f); o.start(t); o.stop(t + 1.6); }
  f.connect(g); out(g, 0.9);
}

// many voices shouting: formant-filtered noise with a fast random tremolo, swelling and fading
function crowdCheer(level = 1) {
  if (!ctx) return;
  const t = ctx.currentTime;
  for (const [fq, q, v] of [[500, 1.2, 0.5], [900, 1.4, 0.45], [1500, 1.6, 0.3], [2600, 2, 0.18], [260, 1, 0.35]]) {
    const s = noiseSrc(); const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = fq * (0.95 + Math.random() * 0.1); f.Q.value = q;
    const am = ctx.createGain(); am.gain.value = 0.7;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 5 + Math.random() * 6; const lg = ctx.createGain(); lg.gain.value = 0.3; lfo.connect(lg).connect(am.gain);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v * level, t + 0.5); g.gain.setTargetAtTime(v * level * 0.6, t + 1.2, 0.8); g.gain.exponentialRampToValueAtTime(0.0001, t + 5.5);
    s.connect(f).connect(am).connect(g); out(g, 0.9);
    s.start(t, Math.random() * 2); s.stop(t + 5.6); lfo.start(t); lfo.stop(t + 5.6);
  }
  // clapping: dense short clicks
  for (let i = 0; i < 60; i++) burst(1800 + Math.random() * 1500, 1.5, 0.03, 0.05 * level, 'bandpass', 0.6 + Math.random() * 3.5, 0.8);
}

// ------------------------------------------------------------------ engine model
// cyl: firing pulses per revolution (cylinders / 2), idle / redline rpm, gear top speeds (m/s),
// harmonic tilt, noise (diesel clatter / intake), base volume
const ENGINES = {
  racer:   { pulses: 4, idle: 1000, red: 8200, gears: [11, 19, 27, 35, 43, 60], tilt: 0.9, noise: 0.25, vol: 0.9, cut: 1.0, burble: 0.5 },
  cruiser: { pulses: 3, idle: 750, red: 4400, gears: [8, 15, 23, 32, 60], tilt: 1.2, noise: 0.6, vol: 1.0, cut: 0.7, burble: 0.25, diesel: true },
  bus:     { pulses: 3, idle: 600, red: 2800, gears: [7, 13, 20, 28, 60], tilt: 1.35, noise: 0.7, vol: 1.1, cut: 0.55, burble: 0.2, diesel: true },
  kart:    { pulses: 1, idle: 2200, red: 14500, gears: [60], tilt: 0.6, noise: 0.3, vol: 0.7, cut: 1.4, burble: 0.0 },
  monster: { pulses: 4, idle: 800, red: 6200, gears: [10, 19, 29, 40, 60], tilt: 1.1, noise: 0.35, vol: 1.15, cut: 0.75, burble: 0.8 },
  plane:   { pulses: 4.5, idle: 900, red: 2900, gears: [60], tilt: 1.0, noise: 0.35, vol: 0.9, cut: 0.8, burble: 0.3, prop: true },
  ufo:     { pulses: 1, idle: 3000, red: 7000, gears: [60], tilt: 2, noise: 0.05, vol: 0.5, cut: 0.6, burble: 0, hum: true },
};

function engineWave(tilt, oddBoost = 1.25) {
  const N = 40, re = new Float32Array(N), im = new Float32Array(N);
  for (let n = 1; n < N; n++) im[n] = (n % 2 ? oddBoost : 1) / Math.pow(n, tilt) * (0.75 + Math.random() * 0.5);
  return ctx.createPeriodicWave(re, im);
}
function shaper(k = 2.5) {
  const ws = ctx.createWaveShaper(), n = 1024, c = new Float32Array(n);
  for (let i = 0; i < n; i++) { const x = i / (n - 1) * 2 - 1; c[i] = Math.tanh(k * x) / Math.tanh(k); }
  ws.curve = c; ws.oversample = '2x'; return ws;
}

export function startLoops(stadium, vehicle = 'racer') {
  if (!ctx) return;
  if (loopsOn) stopLoops();
  loopsOn = true;
  verb.buffer = impulse(stadium ? 2.4 : 1.0, stadium ? 2.4 : 3.5);
  verbIn.gain.value = stadium ? 0.35 : 0.18;
  const E = ENGINES[vehicle] || ENGINES.racer;
  const bus = ctx.createGain(); bus.gain.value = 0;
  // main firing tone + a half-order "burble" an octave down, slightly detuned
  const o1 = ctx.createOscillator(); o1.setPeriodicWave(engineWave(E.tilt));
  const o2 = ctx.createOscillator(); o2.setPeriodicWave(engineWave(E.tilt + 0.3, 1.6));
  const o2g = ctx.createGain(); o2g.gain.value = 0.35 + E.burble * 0.5;
  // amplitude flutter from uneven firing (the lumpy idle of a V8)
  const flut = ctx.createOscillator(); flut.type = 'sine'; const flutG = ctx.createGain(); flutG.gain.value = 0.15 + E.burble * 0.25;
  const am = ctx.createGain(); am.gain.value = 0.8; flut.connect(flutG).connect(am.gain);
  // combustion / intake / diesel clatter noise, gated by the firing rate
  const ns = noiseSrc(noiseBuf, true); const nf = ctx.createBiquadFilter(); nf.type = 'bandpass'; nf.Q.value = 0.9;
  const ng = ctx.createGain(); ng.gain.value = E.noise * 0.5;
  const sat = shaper(E.diesel ? 3.5 : 2.2);
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.8;
  const body = ctx.createBiquadFilter(); body.type = 'peaking'; body.frequency.value = E.diesel ? 90 : 140; body.gain.value = 6; body.Q.value = 1.2;
  o1.connect(am); o2.connect(o2g).connect(am); ns.connect(nf).connect(ng).connect(am);
  am.connect(sat).connect(lp).connect(body).connect(bus);
  bus.connect(dry); const bw = ctx.createGain(); bw.gain.value = 0.12; bus.connect(bw).connect(verbIn);
  o1.start(); o2.start(); flut.start(); ns.start();
  let prop = null;
  if (E.prop) { // propeller blade-pass buzz
    const po = ctx.createOscillator(); po.type = 'sawtooth'; const pf = ctx.createBiquadFilter(); pf.type = 'lowpass'; pf.frequency.value = 700;
    const pg = ctx.createGain(); pg.gain.value = 0.18; po.connect(pf).connect(pg).connect(bus); po.start(); prop = po;
  }
  let hum = null;
  if (E.hum) { const h = ctx.createOscillator(); h.type = 'sine'; const hg = ctx.createGain(); hg.gain.value = 0.5; h.connect(hg).connect(bus); h.start(); hum = h; }
  // tyres: skid squeal + rolling road noise
  const sk = noiseSrc(noiseBuf, true); const skf = ctx.createBiquadFilter(); skf.type = 'bandpass'; skf.frequency.value = 1100; skf.Q.value = 6;
  const skf2 = ctx.createBiquadFilter(); skf2.type = 'bandpass'; skf2.frequency.value = 2300; skf2.Q.value = 5;
  const skg = ctx.createGain(); skg.gain.value = 0; sk.connect(skf).connect(skg); sk.connect(skf2).connect(skg); out(skg, 0.3); sk.start();
  const rd = noiseSrc(brownBuf, true); const rdf = ctx.createBiquadFilter(); rdf.type = 'lowpass'; rdf.frequency.value = 400;
  const rdg = ctx.createGain(); rdg.gain.value = 0; rd.connect(rdf).connect(rdg).connect(dry); rd.start();
  // wind
  const wd = noiseSrc(noiseBuf, true); const wdf = ctx.createBiquadFilter(); wdf.type = 'bandpass'; wdf.frequency.value = 500; wdf.Q.value = 0.5;
  const wdg = ctx.createGain(); wdg.gain.value = 0; wd.connect(wdf).connect(wdg).connect(dry); wd.start();
  // boost: rocket roar (brown noise) + hiss
  const bs = noiseSrc(brownBuf, true); const bsf = ctx.createBiquadFilter(); bsf.type = 'lowpass'; bsf.frequency.value = 600;
  const bh = noiseSrc(noiseBuf, true); const bhf = ctx.createBiquadFilter(); bhf.type = 'bandpass'; bhf.frequency.value = 2600; bhf.Q.value = 0.7;
  const bhg = ctx.createGain(); bhg.gain.value = 0.25;
  const bg = ctx.createGain(); bg.gain.value = 0; bs.connect(bsf).connect(bg); bh.connect(bhf).connect(bhg).connect(bg); out(bg, 0.3); bs.start(); bh.start();
  eng = { E, o1, o2, flut, ns, nf, lp, bus, prop, hum, skg, skf, rdg, wdg, wdf, bg, srcs: [o1, o2, flut, ns, sk, rd, wd, bs, bh, prop, hum].filter(Boolean),
    nodes: [bus, skg, rdg, wdg, bg], rpm: E.idle, gear: 0, lastSpeed: 0, shiftT: 0, load: 0 };
  if (stadium) startCrowd();
}

function startCrowd() {
  // stadium murmur: several voice bands with slow random swells
  const g = ctx.createGain(); g.gain.value = 0.09; out(g, 1.0);
  const srcs = [], lfos = [];
  for (const [fq, q] of [[350, 1], [700, 1.2], [1200, 1.4], [2200, 1.8]]) {
    const s = noiseSrc(noiseBuf, true); const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = fq; f.Q.value = q;
    const am = ctx.createGain(); am.gain.value = 0.6;
    const l = ctx.createOscillator(); l.frequency.value = 0.07 + Math.random() * 0.2; const lg = ctx.createGain(); lg.gain.value = 0.35; l.connect(lg).connect(am.gain);
    const l2 = ctx.createOscillator(); l2.frequency.value = 3 + Math.random() * 4; const lg2 = ctx.createGain(); lg2.gain.value = 0.12; l2.connect(lg2).connect(am.gain);
    s.connect(f).connect(am).connect(g); s.start(0, Math.random() * 2); l.start(); l2.start();
    srcs.push(s, l, l2);
  }
  crowd = { g, srcs };
}

export function stopLoops() {
  if (!loopsOn) return;
  loopsOn = false;
  if (eng) { eng.srcs.forEach(s => { try { s.stop(); } catch {} }); eng.nodes.forEach(n => n.disconnect()); eng = null; }
  if (crowd) { crowd.srcs.forEach(s => { try { s.stop(); } catch {} }); crowd.g.disconnect(); crowd = null; }
}

// excitement 0..1 (e.g. ball near a goal) raises the crowd
export function setCrowd(ex) { if (crowd) crowd.g.gain.setTargetAtTime(0.07 + ex * 0.12, ctx.currentTime, 0.4); }

export function updateLoops(speed, boosting, grounded, drifting = false, dt = 1 / 60) {
  if (!eng) return;
  const t = ctx.currentTime, E = eng.E;
  // acceleration as a stand-in for throttle load
  const acc = (speed - eng.lastSpeed) / Math.max(dt, 1e-3); eng.lastSpeed = speed;
  eng.load += (Math.max(0, Math.min(1, acc / 12 + (boosting ? 0.6 : 0) + (speed > 2 ? 0.2 : 0))) - eng.load) * Math.min(1, dt * 6);
  // gearbox: pick gear by speed, with a short rev dip on each upshift
  const G = E.gears;
  let gear = 0; while (gear < G.length - 1 && speed > G[gear] * 0.97) gear++;
  if (gear > eng.gear) eng.shiftT = 0.18;
  eng.gear = gear;
  const lo = gear ? G[gear - 1] * 0.97 : 0, hi = G[gear];
  let frac = Math.min(1.05, (speed - lo) / (hi - lo));
  if (gear > 0) frac = 0.42 + frac * 0.58;
  let target = E.idle + (E.red - E.idle) * Math.max(0, frac);
  if (!grounded) target = Math.min(E.red, eng.rpm + (eng.load > 0.3 ? 1500 : -400) * dt * 4 + 0);
  if (eng.shiftT > 0) { eng.shiftT -= dt; target *= 0.86; }
  eng.rpm += (target - eng.rpm) * Math.min(1, dt * (grounded ? 9 : 3));
  const f = eng.rpm / 60 * E.pulses;
  eng.o1.frequency.setTargetAtTime(f, t, 0.03);
  eng.o2.frequency.setTargetAtTime(f * 0.5 * 1.004, t, 0.03);
  eng.flut.frequency.setTargetAtTime(Math.max(2, f / 8), t, 0.05);
  eng.nf.frequency.setTargetAtTime(Math.min(8000, f * (E.diesel ? 9 : 5)), t, 0.05);
  if (eng.prop) eng.prop.frequency.setTargetAtTime(eng.rpm / 60 * 3, t, 0.05);
  if (eng.hum) eng.hum.frequency.setTargetAtTime(90 + speed * 3, t, 0.05);
  const rn = (eng.rpm - E.idle) / (E.red - E.idle);
  eng.lp.frequency.setTargetAtTime((350 + rn * 2200 + eng.load * 1600) * E.cut, t, 0.05);
  eng.bus.gain.setTargetAtTime(E.vol * (0.07 + rn * 0.06 + eng.load * 0.07), t, 0.05);
  // tyres, road, wind, boost
  const slide = drifting && grounded ? Math.min(1, speed / 25) : 0;
  eng.skg.gain.setTargetAtTime(slide * 0.09, t, 0.06);
  eng.skf.frequency.setTargetAtTime(900 + Math.random() * 300, t, 0.05);
  eng.rdg.gain.setTargetAtTime(grounded ? Math.min(0.12, speed / 400) : 0, t, 0.08);
  eng.wdg.gain.setTargetAtTime(Math.min(0.12, speed * speed / 25000), t, 0.1);
  eng.wdf.frequency.setTargetAtTime(300 + speed * 18, t, 0.1);
  eng.bg.gain.setTargetAtTime(boosting ? 0.3 : 0, t, boosting ? 0.03 : 0.12);
}
