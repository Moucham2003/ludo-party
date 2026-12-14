// Tiny synthesized sound effects (no audio files to download).
import { settingsStore } from './store.js';

let ctx = null;
function ac() {
  if (!settingsStore.get().sound) return null;
  if (!ctx) {
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return null;
    ctx = new C();
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function tone({ freq, type = 'sine', dur = 0.12, vol = 0.12, slide, delay = 0 }) {
  const c = ac();
  if (!c) return;
  const t = c.currentTime + delay;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(c.destination);
  o.start(t);
  o.stop(t + dur + 0.03);
}

let noiseBuf = null;
function noise({ dur = 0.05, vol = 0.2, delay = 0, freq = 2000 }) {
  const c = ac();
  if (!c) return;
  if (!noiseBuf) {
    noiseBuf = c.createBuffer(1, c.sampleRate * 0.3, c.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const t = c.currentTime + delay;
  const src = c.createBufferSource();
  src.buffer = noiseBuf;
  const f = c.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = freq;
  f.Q.value = 1.4;
  const g = c.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(c.destination);
  src.start(t, Math.random() * 0.2, dur + 0.02);
}

export function vibrate(ms) {
  if (settingsStore.get().haptics && navigator.vibrate && navigator.userActivation?.hasBeenActive !== false) navigator.vibrate(ms);
}

/** Wobbly brass note (sad trombone, kazoo) with vibrato and a soft low-pass. */
function brass({ freq, to, dur = 0.4, delay = 0, vol = 0.08, vib = 6, type = 'sawtooth', cutoff = 1400 }) {
  const c = ac();
  if (!c) return;
  const t = c.currentTime + delay;
  const o = c.createOscillator();
  const lfo = c.createOscillator();
  const lfoGain = c.createGain();
  const f = c.createBiquadFilter();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (to) o.frequency.linearRampToValueAtTime(to, t + dur);
  lfo.frequency.value = vib;
  lfoGain.gain.value = freq * 0.03;
  lfo.connect(lfoGain).connect(o.frequency);
  f.type = 'lowpass';
  f.frequency.value = cutoff;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.03);
  g.gain.setValueAtTime(vol, t + dur * 0.75);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(f).connect(g).connect(c.destination);
  o.start(t);
  lfo.start(t);
  o.stop(t + dur + 0.05);
  lfo.stop(t + dur + 0.05);
}

const whistle = (from, to, dur = 0.5, delay = 0) => tone({ freq: from, slide: to, type: 'sine', dur, vol: 0.09, delay });

export const sfx = {
  unlock: () => ac(),
  roll() {
    for (let i = 0; i < 7; i++) noise({ delay: i * 0.065 + Math.random() * 0.02, dur: 0.045, vol: 0.35, freq: 1400 + Math.random() * 1800 });
    noise({ delay: 0.5, dur: 0.08, vol: 0.3, freq: 900 });
  },
  step: () => tone({ freq: 640, type: 'triangle', dur: 0.06, vol: 0.05 }),
  /** token leaves base: cartoon "boop" */
  release() {
    tone({ freq: 300, slide: 900, type: 'sine', dur: 0.14, vol: 0.12 });
    tone({ freq: 900, dur: 0.06, vol: 0.05, delay: 0.14 });
  },
  six() {
    tone({ freq: 880, dur: 0.1, vol: 0.09, delay: 0.55 });
    tone({ freq: 1175, dur: 0.1, vol: 0.09, delay: 0.64 });
    tone({ freq: 1760, dur: 0.25, vol: 0.08, delay: 0.73 });
  },
  /** cartoon bonk + boing when a token is captured */
  capture() {
    noise({ dur: 0.08, vol: 0.4, freq: 300 });
    tone({ freq: 180, slide: 60, type: 'square', dur: 0.12, vol: 0.06 });
    brass({ freq: 220, to: 520, dur: 0.35, delay: 0.1, vib: 22, type: 'triangle', vol: 0.1 });
  },
  home() {
    [523, 659, 784, 1047].forEach((f, i) => tone({ freq: f, type: 'triangle', dur: 0.16, vol: 0.09, delay: i * 0.08 }));
    tone({ freq: 2093, dur: 0.4, vol: 0.04, delay: 0.32 });
  },
  /** buzzer for three sixes */
  buzzer() {
    brass({ freq: 110, dur: 0.55, vib: 0, type: 'square', vol: 0.07, cutoff: 900 });
    brass({ freq: 116, dur: 0.55, vib: 0, type: 'sawtooth', vol: 0.05, cutoff: 900 });
  },
  /** "meh" kazoo when there is no move */
  meh() {
    brass({ freq: 330, to: 300, dur: 0.18, vib: 9, cutoff: 2200, vol: 0.06 });
    brass({ freq: 300, to: 250, dur: 0.3, delay: 0.2, vib: 9, cutoff: 2200, vol: 0.06 });
  },
  /** slide whistle up for ladders */
  ladder() {
    whistle(500, 1700, 0.55);
    tone({ freq: 2093, dur: 0.15, vol: 0.05, delay: 0.55 });
  },
  /** hiss + slide whistle down for snakes */
  snake() {
    noise({ dur: 0.45, vol: 0.12, freq: 5500 });
    whistle(1500, 260, 0.75, 0.25);
    tone({ freq: 120, slide: 70, type: 'square', dur: 0.12, vol: 0.05, delay: 1.0 });
  },
  win() {
    [523, 659, 784, 659, 784, 1047].forEach((f, i) => tone({ freq: f, type: 'triangle', dur: 0.22, vol: 0.1, delay: i * 0.12 }));
    tone({ freq: 1568, dur: 0.6, vol: 0.06, delay: 0.75 });
    // party horn
    brass({ freq: 600, to: 900, dur: 0.35, delay: 1.1, vib: 30, type: 'square', vol: 0.05, cutoff: 3000 });
  },
  /** the classic "wah wah wah waaah" */
  lose() {
    [[294, 0], [277, 0.42], [262, 0.84]].forEach(([f, d]) => brass({ freq: f, to: f * 0.97, dur: 0.38, delay: d }));
    brass({ freq: 247, to: 220, dur: 1.2, delay: 1.26, vib: 7 });
  },
  turn() {
    tone({ freq: 740, dur: 0.1, vol: 0.07 });
    tone({ freq: 988, dur: 0.16, vol: 0.07, delay: 0.09 });
  },
  pop: () => tone({ freq: 1100, slide: 1500, dur: 0.07, vol: 0.06 }),
  blip: () => tone({ freq: 1500, slide: 2200, dur: 0.06, vol: 0.04 }),
  sad: () => brass({ freq: 300, to: 220, dur: 0.5, vol: 0.06 }),
};
