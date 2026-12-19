// Звук целиком синтезируется через WebAudio — никаких файлов.
let ctx = null, master = null, sfxGain = null, musGain = null, noiseBuf = null;
let vol = 0.6, mvol = 0.35, muted = false;

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain(); master.gain.value = muted ? 0 : 1;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14; comp.ratio.value = 6;
  master.connect(comp); comp.connect(ctx.destination);
  sfxGain = ctx.createGain(); sfxGain.gain.value = vol; sfxGain.connect(master);
  musGain = ctx.createGain(); musGain.gain.value = mvol; musGain.connect(master);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  startMusic();
}
export function setVolume(v, m) { vol = v; mvol = m; if (sfxGain) { sfxGain.gain.value = v; musGain.gain.value = m; } }
export function toggleMute() { muted = !muted; if (master) master.gain.value = muted ? 0 : 1; return muted; }

function tone(f0, f1, dur, type, v, delay = 0, dest = sfxGain) {
  const t = ctx.currentTime + delay, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t);
  if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + 0.02);
}
function noise(dur, v, f0, f1, type = 'lowpass', delay = 0, q = 1, dest = sfxGain) {
  const t = ctx.currentTime + delay, s = ctx.createBufferSource(), fl = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = noiseBuf; s.loop = true;
  fl.type = type; fl.Q.value = q; fl.frequency.setValueAtTime(f0, t);
  if (f1 !== f0) fl.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
  g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  s.connect(fl); fl.connect(g); g.connect(dest); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02);
}
const S = {
  pistol: (v) => { noise(0.09, 0.5 * v, 3200, 500); tone(520, 120, 0.08, 'square', 0.18 * v); },
  smg: (v) => { noise(0.06, 0.4 * v, 4200, 800); tone(680, 200, 0.05, 'square', 0.12 * v); },
  rifle: (v) => { noise(0.1, 0.5 * v, 2600, 400); tone(380, 90, 0.09, 'sawtooth', 0.18 * v); },
  shotgun: (v) => { noise(0.22, 0.8 * v, 1800, 150); tone(160, 45, 0.18, 'square', 0.3 * v); },
  revolver: (v) => { noise(0.16, 0.7 * v, 2400, 250); tone(260, 60, 0.15, 'square', 0.28 * v); },
  rail: (v) => { tone(1800, 120, 0.35, 'sawtooth', 0.25 * v); noise(0.3, 0.4 * v, 6000, 300, 'bandpass'); },
  rocket: (v) => { noise(0.35, 0.5 * v, 900, 200); tone(140, 60, 0.3, 'sawtooth', 0.2 * v); },
  thump: (v) => { tone(220, 70, 0.14, 'sine', 0.5 * v); noise(0.08, 0.3 * v, 900, 300); },
  flame: (v) => { noise(0.14, 0.22 * v, 900, 400, 'bandpass', 0, 0.6); },
  cryo: (v) => { noise(0.12, 0.18 * v, 5200, 2600, 'highpass'); },
  tesla: (v) => { tone(900, 300, 0.12, 'sawtooth', 0.14 * v); noise(0.1, 0.25 * v, 5000, 2000, 'bandpass', 0, 3); },
  laser: (v) => { tone(1300, 1100, 0.07, 'sawtooth', 0.09 * v); },
  saw: (v) => { tone(700, 1400, 0.12, 'sawtooth', 0.16 * v); noise(0.1, 0.15 * v, 4000, 6000, 'bandpass', 0, 4); },
  needle: (v) => { tone(1500, 2200, 0.04, 'triangle', 0.14 * v); noise(0.03, 0.12 * v, 6000, 4000, 'highpass'); },
  turret: (v) => { noise(0.05, 0.25 * v, 3500, 900); },
  hit: (v) => { noise(0.04, 0.16 * v, 2600, 900, 'bandpass'); },
  kill: (v) => { tone(300, 70, 0.12, 'triangle', 0.25 * v); noise(0.09, 0.25 * v, 1500, 300); },
  bossdie: () => { noise(1.2, 0.9, 1200, 60); tone(200, 30, 1.0, 'sawtooth', 0.4); tone(90, 25, 1.2, 'sine', 0.6); },
  boom: (v) => { noise(0.5, 0.9 * v, 1000, 60); tone(110, 30, 0.4, 'sine', 0.7 * v); },
  pop: (v) => { noise(0.18, 0.5 * v, 1600, 200); tone(200, 60, 0.12, 'sine', 0.3 * v); },
  zap: (v) => { noise(0.1, 0.3 * v, 6000, 1500, 'bandpass', 0, 2); tone(1400, 400, 0.08, 'square', 0.08 * v); },
  esnipe: (v) => { tone(1000, 80, 0.3, 'sawtooth', 0.3 * v); noise(0.2, 0.4 * v, 3000, 200); },
  warn: (v) => { tone(880, 880, 0.07, 'square', 0.08 * v); tone(880, 880, 0.07, 'square', 0.08 * v, 0.12); },
  mortar: (v) => { tone(160, 500, 0.3, 'sine', 0.25 * v); },
  slam: (v) => { noise(0.3, 0.7 * v, 500, 60); tone(80, 30, 0.3, 'sine', 0.6 * v); },
  throw: (v) => { noise(0.12, 0.2 * v, 800, 2400, 'bandpass'); },
  coin: (v) => { tone(1200, 1200, 0.05, 'square', 0.07 * v); tone(1800, 1800, 0.09, 'square', 0.07 * v, 0.05); },
  heal: () => { tone(520, 780, 0.18, 'sine', 0.25); tone(780, 1040, 0.2, 'sine', 0.2, 0.1); },
  powerup: () => { [440, 554, 659, 880].forEach((f, i) => tone(f, f, 0.14, 'square', 0.12, i * 0.07)); },
  levelup: () => { [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.18, 'triangle', 0.25, i * 0.08)); },
  hurt: () => { tone(220, 90, 0.18, 'sawtooth', 0.3); noise(0.12, 0.35, 900, 200); },
  shieldhit: () => { tone(900, 500, 0.12, 'triangle', 0.25); },
  down: () => { tone(400, 60, 0.7, 'sawtooth', 0.35); },
  revive: () => { [392, 523, 659].forEach((f, i) => tone(f, f, 0.2, 'sine', 0.3, i * 0.1)); },
  dash: (v) => { noise(0.16, 0.3 * v, 600, 3500, 'bandpass', 0, 0.8); },
  abil: (v) => { tone(300, 900, 0.25, 'sawtooth', 0.2 * v); noise(0.2, 0.2 * v, 800, 4000, 'bandpass'); },
  reload: (v) => { noise(0.04, 0.2 * v, 3000, 2000, 'highpass'); noise(0.05, 0.25 * v, 2000, 1200, 'bandpass', 0.12); },
  perfect: () => { tone(880, 880, 0.08, 'triangle', 0.3); tone(1320, 1320, 0.16, 'triangle', 0.3, 0.07); },
  jam: () => { tone(160, 110, 0.18, 'square', 0.2); },
  react: (v) => { tone(600, 1500, 0.16, 'triangle', 0.22 * v); noise(0.14, 0.2 * v, 3000, 7000, 'bandpass', 0, 2); },
  buy: () => { tone(660, 660, 0.06, 'square', 0.15); tone(990, 990, 0.12, 'square', 0.15, 0.06); },
  deny: () => { tone(180, 140, 0.15, 'square', 0.18); },
  click: () => { tone(900, 700, 0.04, 'triangle', 0.15); },
  wave: () => { tone(220, 220, 0.25, 'sawtooth', 0.2); tone(330, 330, 0.35, 'sawtooth', 0.2, 0.2); },
  bosswave: () => { tone(110, 100, 0.9, 'sawtooth', 0.35); tone(116, 104, 0.9, 'sawtooth', 0.3); noise(0.9, 0.3, 300, 80); },
  wend: () => { [392, 494, 587, 784].forEach((f, i) => tone(f, f, 0.22, 'triangle', 0.22, i * 0.09)); },
  pact: () => { tone(110, 220, 0.6, 'sawtooth', 0.25); tone(165, 330, 0.6, 'sawtooth', 0.2); },
  ping: () => { tone(1320, 1320, 0.1, 'sine', 0.25); tone(1760, 1760, 0.18, 'sine', 0.2, 0.09); },
  ting: (v) => { tone(2400, 1900, 0.06, 'triangle', 0.14 * v); },
  over: () => { [392, 330, 262, 196].forEach((f, i) => tone(f, f * 0.97, 0.45, 'sawtooth', 0.22, i * 0.3)); },
  ach: () => { [659, 784, 988, 1319].forEach((f, i) => tone(f, f, 0.22, 'sine', 0.25, i * 0.1)); },
};
export function sfx(name, v = 1) {
  if (!ctx || muted || ctx.state !== 'running') return;
  const f = S[name];
  if (f) { try { f(Math.max(0, Math.min(1, v))); } catch (e) { /* ignore */ } }
}

// ───── Музыка: простой шаговый секвенсор, интенсивность зависит от происходящего ─────
let intensity = 0, step = 0, nextT = 0, musTimer = null;
const ROOTS = [55, 55, 65.4, 49];
const ARP = [0, 3, 7, 10, 12, 10, 7, 3];
export function setIntensity(v) { intensity = v; }
function startMusic() {
  if (musTimer) return;
  nextT = ctx.currentTime + 0.1;
  musTimer = setInterval(() => {
    if (!ctx || ctx.state !== 'running') return;
    const bpm = intensity >= 2 ? 150 : intensity >= 1 ? 132 : 100, sp = 60 / bpm / 4;
    if (nextT < ctx.currentTime) nextT = ctx.currentTime + 0.05;
    while (nextT < ctx.currentTime + 0.2) {
      const d = nextT - ctx.currentTime, bar = Math.floor(step / 16) % 4, s = step % 16, root = ROOTS[bar];
      if (s % 4 === 0 || (intensity >= 1 && s % 2 === 0)) {
        const f = root * Math.pow(2, (s % 8 === 6 ? 7 : 0) / 12);
        tone(f, f, sp * 1.8, 'sawtooth', 0.16, d, musGain);
      }
      if (intensity >= 1) {
        if (s % 4 === 0) { tone(120, 40, 0.12, 'sine', 0.5, d, musGain); }
        if (s % 4 === 2) noise(0.03, 0.12, 7000, 7000, 'highpass', d, 1, musGain);
        if (s % 8 === 4) noise(0.1, 0.22, 1800, 1200, 'bandpass', d, 1, musGain);
        const n = ARP[(s + bar * 2) % 8], f = root * 4 * Math.pow(2, n / 12);
        if (intensity >= 2 || s % 2 === 0) tone(f, f, sp * 0.9, 'square', 0.035, d, musGain);
      } else if (s % 8 === 0) {
        const f = root * 4 * Math.pow(2, ARP[(step / 8) % 8 | 0] / 12);
        tone(f, f, sp * 6, 'triangle', 0.07, d, musGain);
      }
      step++; nextT += sp;
    }
  }, 60);
}
