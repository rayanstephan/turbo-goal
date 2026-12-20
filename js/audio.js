// Synthesized sound effects (no audio files needed).
let ctx = null, master = null, noiseBuf = null;
let engine = null, boostSnd = null, crowd = null;

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { return; }
  master = ctx.createGain(); master.gain.value = 0.55; master.connect(ctx.destination);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
}

export function setVolume(v) { if (master) master.gain.value = v; }

function noiseSrc(loop = false) { const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = loop; return s; }

function env(g, t, a, peak, dec) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec); }

function tone(type, f0, f1, dur, vol, delay = 0) {
  if (!ctx) return;
  const t = ctx.currentTime + delay;
  const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  const g = ctx.createGain(); env(g, t, 0.005, vol, dur); o.connect(g).connect(master); o.start(t); o.stop(t + dur + 0.05);
}

function burst(freq, q, dur, vol, type = 'lowpass', delay = 0) {
  if (!ctx) return;
  const t = ctx.currentTime + delay;
  const s = noiseSrc(); const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
  const g = ctx.createGain(); env(g, t, 0.005, vol, dur); s.connect(f).connect(g).connect(master); s.start(t); s.stop(t + dur + 0.1);
}

export const sfx = {
  kick(s = 20) { const v = Math.min(1, s / 50); tone('sine', 140, 50, 0.18, 0.5 * v + 0.1); burst(1800, 0.8, 0.06, 0.25 * v + 0.05); },
  bounce(s = 10) { tone('sine', 90, 40, 0.15, Math.min(0.3, s / 80)); },
  bump(s = 10) { burst(500, 1, 0.12, Math.min(0.4, s / 60)); tone('square', 80, 40, 0.1, 0.06); },
  jump() { tone('sine', 220, 440, 0.12, 0.1); },
  flip() { burst(2500, 2, 0.18, 0.12, 'bandpass'); },
  land(s) { burst(400, 1, 0.08, Math.min(0.2, s / 80)); },
  pad(big) { tone('triangle', big ? 520 : 700, big ? 1040 : 980, big ? 0.25 : 0.08, 0.12); },
  box() { [0, 1, 2, 3, 4, 5].forEach(i => tone('square', 500 + i * 120, 500 + i * 120, 0.05, 0.05, i * 0.12)); },
  item() { tone('triangle', 660, 660, 0.08, 0.12); tone('triangle', 990, 990, 0.12, 0.12, 0.09); },
  use(item) {
    switch (item) {
      case 'boost': burst(900, 0.7, 0.6, 0.35, 'bandpass'); tone('sawtooth', 200, 600, 0.5, 0.08); break;
      case 'shell': tone('square', 300, 900, 0.25, 0.08); break;
      case 'banana': tone('sine', 300, 150, 0.2, 0.15); break;
      case 'freeze': tone('sine', 1800, 600, 0.5, 0.12); burst(6000, 3, 0.4, 0.1, 'highpass'); break;
      case 'lightning': burst(3000, 0.5, 0.05, 0.6, 'highpass'); burst(200, 0.6, 1.2, 0.6); break;
      case 'jump': tone('sine', 200, 1200, 0.4, 0.18); break;
      case 'shield': tone('sine', 400, 800, 0.3, 0.12); tone('sine', 600, 1200, 0.3, 0.08, 0.05); break;
      case 'giant': tone('sawtooth', 120, 60, 0.6, 0.12); break;
      case 'magnet': tone('sine', 150, 300, 0.6, 0.15); break;
      case 'shrink': tone('square', 900, 200, 0.5, 0.08); break;
    }
  },
  hit() { tone('square', 600, 100, 0.35, 0.12); burst(1200, 1, 0.2, 0.2); },
  demo() { burst(600, 0.5, 0.9, 0.7); tone('sawtooth', 120, 30, 0.8, 0.25); },
  beep(hi) { tone('sine', hi ? 880 : 440, hi ? 880 : 440, hi ? 0.5 : 0.2, 0.25); },
  goal() {
    burst(300, 0.5, 1.5, 0.8); tone('sawtooth', 110, 90, 0.9, 0.2);
    [0, 0.15, 0.3].forEach((d, i) => tone('square', [523, 659, 784][i], [523, 659, 784][i], 0.6, 0.07, d));
    crowdCheer();
  },
  lap() { tone('triangle', 784, 784, 0.12, 0.15); tone('triangle', 1046, 1046, 0.25, 0.15, 0.13); },
  finish() { [523, 659, 784, 1046].forEach((f, i) => tone('triangle', f, f, 0.3, 0.15, i * 0.14)); crowdCheer(); },
  pop() { tone('sine', 900, 200, 0.15, 0.12); },
};

function crowdCheer() {
  if (!ctx) return;
  const t = ctx.currentTime;
  const s = noiseSrc(); const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 0.6;
  const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.5, t + 0.4); g.gain.exponentialRampToValueAtTime(0.0001, t + 3.5);
  s.connect(f).connect(g).connect(master); s.start(t); s.stop(t + 3.6);
}

export function startLoops(stadium) {
  if (!ctx || engine) return;
  const o1 = ctx.createOscillator(); o1.type = 'sawtooth';
  const o2 = ctx.createOscillator(); o2.type = 'square';
  const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 600;
  const g = ctx.createGain(); g.gain.value = 0;
  o1.connect(f); o2.connect(f); f.connect(g).connect(master); o1.start(); o2.start();
  engine = { o1, o2, f, g };
  const bs = noiseSrc(true); const bf = ctx.createBiquadFilter(); bf.type = 'bandpass'; bf.frequency.value = 700; bf.Q.value = 0.8;
  const bg = ctx.createGain(); bg.gain.value = 0; bs.connect(bf).connect(bg).connect(master); bs.start();
  boostSnd = { g: bg, f: bf };
  if (stadium) {
    const cs = noiseSrc(true); const cf = ctx.createBiquadFilter(); cf.type = 'bandpass'; cf.frequency.value = 700; cf.Q.value = 0.4;
    const cg = ctx.createGain(); cg.gain.value = 0.05; cs.connect(cf).connect(cg).connect(master); cs.start();
    crowd = { s: cs, g: cg };
  }
}

export function stopLoops() {
  if (!engine) return;
  for (const o of [engine.o1, engine.o2]) o.stop();
  engine = null;
  boostSnd && boostSnd.g.disconnect(); boostSnd = null;
  if (crowd) { crowd.s.stop(); crowd = null; }
}

export function updateLoops(speed, boosting, grounded) {
  if (!engine) return;
  const t = ctx.currentTime;
  const f = 45 + speed * 2.4 + (grounded ? 0 : 30);
  engine.o1.frequency.setTargetAtTime(f, t, 0.05);
  engine.o2.frequency.setTargetAtTime(f * 0.5, t, 0.05);
  engine.f.frequency.setTargetAtTime(400 + speed * 18, t, 0.05);
  engine.g.gain.setTargetAtTime(0.05 + Math.min(0.06, speed / 900), t, 0.05);
  boostSnd.g.gain.setTargetAtTime(boosting ? 0.22 : 0, t, 0.04);
}
