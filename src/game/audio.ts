import type { MoveId } from './types';

/** Procedural Web Audio SFX. Every sound is synthesised except the samples in public/sounds. */

let ctx: AudioContext | null = null;
let master: GainNode | null = null; // sound effects
let musicBus: GainNode | null = null;
let noiseBuf: AudioBuffer | null = null;
const samples: Record<string, AudioBuffer> = {};
let levels = { sound: 1, music: 0.5 };
let lastClack = 0;
// Each tune is followed by its own first second, so looping inside it skips the silence MP3 adds at the ends.
const LOOP_START = 0.4;
const TUNE_SECONDS = { shop: 88, table: 123.871, 'wuxia-tune': 6.76 };
type Tune = keyof typeof TUNE_SECONDS;
let wantMusic: Tune | null = null;
let music: { tune: Tune; src: AudioBufferSourceNode; gain: GainNode } | null = null;

/** Volumes 0..1. Muted is just both at 0. */
export function setLevels(sound: number, music: number) {
  levels = { sound, music };
  if (!ctx) return;
  master!.gain.setTargetAtTime(sound * 0.8, ctx.currentTime, 0.02);
  musicBus!.gain.setTargetAtTime(music * 0.4, ctx.currentTime, 0.02);
}

function load(name: string) {
  const c = ctx!;
  fetch(`${import.meta.env.BASE_URL}sounds/${name}.mp3`)
    .then((r) => r.arrayBuffer())
    .then((b) => c.decodeAudioData(b))
    .then((buf) => {
      samples[name] = buf;
      if (name === wantMusic) playMusic(wantMusic); // it was asked for before it finished loading
    })
    .catch(() => {}); // a missing sample only silences that one sound
}

/** The clips of each Wuxia move and when they start, in seconds. The table starts to move at 1.15; what depends on the balls is in the engine. */
const MOVE_CLIPS: Record<MoveId | 'finish' | 'rival', [clip: string, at: number][]> = {
  flash: [['gong', 0], ['name-flash', 0.12], ['chant-flash', 1], ['claw', 1.15]],
  scorpion: [['gong', 0], ['whip', 0.12], ['chant-scorpion', 1.3]],
  cow: [['gong', 0], ['chant-cow', 0.3]],
  sway: [['gong', 0], ['name-sway', 0.12], ['chant-sway', 1.2], ['chant-sway', 4.2]],
  monkey: [['gong', 0], ['monkey', 0.12], ['chant-monkey', 1.5]],
  kick: [['gong', 0], ['name-kick', 0.12], ['chant-kick', 1.4], ['boom', 1.15]],
  bear: [['gong', 0], ['name-bear', 0.12], ['chant-bear', 1.4]],
  dragon: [['gong', 0], ['shout', 0.12], ['chant-rival', 1.4], ['chant-rival', 5.2]],
  finish: [['shout', 0], ['boom-tail', 0.5]],
  rival: [['chant-rival', 0.3]],
};
const WUXIA = [...new Set(Object.values(MOVE_CLIPS).flatMap((clips) => clips.map(([clip]) => clip))), 'snap', 'moo', 'tune'].map((n) => `wuxia-${n}`);
let wantWuxia = false;

/** Wuxia's own sounds are only fetched once someone picks it. */
export function loadWuxia() {
  if (!wantWuxia && ctx) WUXIA.forEach(load);
  wantWuxia = true;
}

/** Call from the first pointer interaction (browser autoplay policy). */
export function unlockAudio() {
  if (!ctx) {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = levels.sound * 0.8;
    musicBus = ctx.createGain();
    musicBus.gain.value = levels.music * 0.4;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    master.connect(comp).connect(ctx.destination);
    musicBus.connect(comp);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    ['ka-ching', 'aww', 'phew', 'boom', 'gunshot', 'laugh', 'beep', 'chime', 'card', 'shop', 'table'].forEach(load);
    if (wantWuxia) WUXIA.forEach(load);
  }
  if (ctx.state !== 'running') void ctx.resume();
}

/** Crossfade to a looping tune, or to silence. Volume 0 only silences it, so it is still going when turned back up. */
export function playMusic(tune: Tune | null) {
  wantMusic = tune;
  if (!ctx || !musicBus || music?.tune === tune) return;
  const t = ctx.currentTime;
  if (music) {
    music.gain.gain.cancelScheduledValues(t);
    music.gain.gain.setTargetAtTime(0, t, 0.2);
    music.src.stop(t + 1.2);
    music = null;
  }
  if (tune && samples[tune]) {
    const src = ctx.createBufferSource();
    src.buffer = samples[tune];
    src.loop = true;
    src.loopStart = LOOP_START;
    src.loopEnd = LOOP_START + TUNE_SECONDS[tune];
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(1, t + 0.8);
    src.connect(gain).connect(musicBus);
    src.start();
    music = { tune, src, gain };
  }
}

function ready(): AudioContext | null {
  return ctx && master && levels.sound > 0 && ctx.state === 'running' ? ctx : null;
}

function env(c: AudioContext, gain: number, attack: number, decay: number, t0 = c.currentTime): GainNode {
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + attack + decay);
  g.connect(master!);
  return g;
}

function noise(c: AudioContext, out: AudioNode, type: BiquadFilterType, freq: number, q: number, dur: number, t0 = c.currentTime) {
  const src = c.createBufferSource();
  src.buffer = noiseBuf;
  src.playbackRate.value = 0.7 + Math.random() * 0.6;
  const f = c.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  src.connect(f).connect(out);
  src.start(t0, Math.random() * 0.5);
  src.stop(t0 + dur);
}

function tone(c: AudioContext, out: AudioNode, type: OscillatorType, f0: number, f1: number, dur: number, t0 = c.currentTime) {
  const o = c.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f0, t0);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur);
  o.connect(out);
  o.start(t0);
  o.stop(t0 + dur + 0.02);
}

/** Play a sample from `offset` (skips leading silence), holding `gain` until `fadeAt`, then fading to 0 by `end` (seconds). `rate` raises the pitch. */
function playSample(name: string, gain: number, fadeAt: number, end: number, offset = 0.15, rate = 1) {
  const c = ready();
  const buf = samples[name];
  if (!c || !buf) return;
  const t = c.currentTime;
  const src = c.createBufferSource();
  src.buffer = buf;
  src.playbackRate.value = rate;
  const g = c.createGain();
  g.gain.setValueAtTime(gain, t);
  g.gain.setValueAtTime(gain, t + fadeAt);
  g.gain.linearRampToValueAtTime(0, t + end);
  src.connect(g).connect(master!);
  src.start(t, offset);
  src.stop(t + end + 0.05);
  return { src, out: g };
}

/** Everything a move says, in order. Returns what fades it out again. */
export function playMove(id: keyof typeof MOVE_CLIPS): () => void {
  const c = ready();
  if (!c) return () => {};
  const out = c.createGain();
  out.gain.value = 0.85;
  out.connect(master!);
  for (const [clip, at] of MOVE_CLIPS[id]) {
    const buf = samples[`wuxia-${clip}`];
    if (!buf) continue;
    const src = c.createBufferSource();
    src.buffer = buf;
    src.connect(out);
    src.start(c.currentTime + at);
  }
  return () => {
    out.gain.setTargetAtTime(0, c.currentTime, 0.08);
    setTimeout(() => out.disconnect(), 600);
  };
}

export const sfx = {
  cueCrack(power: number) {
    const c = ready();
    if (!c) return;
    const g = env(c, 0.35 + power * 0.55, 0.002, 0.09 + power * 0.06);
    noise(c, g, 'bandpass', 2600 + power * 1400, 1.4, 0.18);
    tone(c, env(c, 0.25 * power + 0.1, 0.001, 0.05), 'triangle', 1800, 600, 0.06);
  },
  clack(speed: number) {
    const c = ready();
    if (!c) return;
    const now = c.currentTime;
    if (now - lastClack < 0.018) return;
    lastClack = now;
    const v = Math.min(1, speed / 400);
    if (v < 0.03) return;
    const g = env(c, 0.08 + v * 0.5, 0.001, 0.05 + v * 0.04);
    tone(c, g, 'sine', 2900 + Math.random() * 500, 1900, 0.07);
    noise(c, env(c, 0.06 + v * 0.25, 0.001, 0.03), 'highpass', 3500, 0.7, 0.05);
  },
  /** Rubber stamp hitting paper on a wooden table. */
  stamp() {
    const c = ready();
    if (!c) return;
    tone(c, env(c, 0.7, 0.002, 0.16), 'sine', 150, 48, 0.2);
    noise(c, env(c, 0.4, 0.002, 0.06), 'lowpass', 1400, 0.6, 0.1);
  },
  feltThud() {
    const c = ready();
    if (!c) return;
    noise(c, env(c, 0.22, 0.004, 0.14), 'lowpass', 380, 0.8, 0.2);
  },
  rail(speed: number) {
    const c = ready();
    if (!c) return;
    const v = Math.min(1, speed / 350);
    if (v < 0.05) return;
    tone(c, env(c, 0.12 + v * 0.35, 0.003, 0.12), 'sine', 140, 70, 0.14);
    noise(c, env(c, 0.06 + v * 0.15, 0.002, 0.07), 'lowpass', 900, 0.6, 0.09);
  },
  pocket() {
    const c = ready();
    if (!c) return;
    tone(c, env(c, 0.45, 0.004, 0.22), 'sine', 220, 90, 0.25);
    const t = c.currentTime;
    for (let i = 0; i < 3; i++) noise(c, env(c, 0.12 / (i + 1), 0.002, 0.05, t + 0.06 + i * 0.07), 'bandpass', 900 - i * 150, 2, 0.08, t + 0.06 + i * 0.07);
  },
  glassShatter() {
    const c = ready();
    if (!c) return;
    noise(c, env(c, 0.4, 0.002, 0.4), 'highpass', 4200, 0.8, 0.5);
    const t = c.currentTime;
    for (let i = 0; i < 9; i++) {
      const tt = t + Math.random() * 0.25;
      tone(c, env(c, 0.08, 0.001, 0.18, tt), 'sine', 2600 + Math.random() * 3600, 2400, 0.2, tt);
    }
  },
  volatileBoom() {
    const c = ready();
    if (!c) return;
    tone(c, env(c, 0.8, 0.005, 0.5), 'sine', 120, 32, 0.55);
    noise(c, env(c, 0.5, 0.003, 0.4), 'lowpass', 700, 0.7, 0.5);
  },
  chalkBrush() {
    const c = ready();
    if (!c) return;
    const g = env(c, 0.18, 0.015, 0.11);
    noise(c, g, 'bandpass', 5200, 0.9, 0.16);
    noise(c, env(c, 0.08, 0.004, 0.05), 'highpass', 7000, 0.5, 0.07);
  },
  /** A card sliding over the table: dealt into the hand, or slower when thrown away. */
  card(rate = 0.95 + Math.random() * 0.15) {
    playSample('card', 0.6, 0.25, 0.4, 0.03, rate);
  },
  /** Bear: the table jumps, and on the third shake it breaks. */
  quake(n: number) {
    if (n < 2) return sfx.volatileBoom();
    playSample('wuxia-snap', 0.9, 0.5, 0.6, 0);
    playSample('wuxia-boom', 0.9, 1.2, 1.5, 0);
  },
  /** Flash Step: jump number `n`, each one higher. */
  dash(n: number) {
    playSample('wuxia-whip', 0.55, 0.2, 0.35, 0, 0.9 + n * 0.13);
  },
  /** Flash Step: the hole bursts. */
  burst() {
    playSample('wuxia-boom', 1, 1.2, 1.5, 0);
    playSample('wuxia-gong', 0.6, 0.8, 1.6, 0, 1.35);
  },
  /** Shake the Head: the lion drum, `hard` on the first beat of four. */
  drum(hard: boolean) {
    playSample('wuxia-boom', hard ? 0.5 : 0.28, 0.12, 0.26, 0, hard ? 1.5 : 2.1);
  },
  /** Shake the Head: lightning, and more lions. */
  thunder() {
    playSample('wuxia-boom', 0.9, 1.2, 1.5, 0, 0.8);
    playSample('wuxia-gong', 0.4, 0.8, 1.4, 0, 1.2);
  },
  /** Shake the Head: a lion in the pocket shuts its mouth on a ball. */
  bite() {
    playSample('wuxia-snap', 0.5, 0.2, 0.35, 0, 1.3);
  },
  /** One of Wuxia's clips on its own, `rate` times as fast and as high. */
  wuxia(clip: 'monkey' | 'moo' | 'claw' | 'whip' | 'snap' | 'boom' | 'gong' | 'shout', gain: number, rate: number, secs = 0.5) {
    playSample(`wuxia-${clip}`, gain, secs * 0.6, secs, 0, rate);
  },
  /** Hit the Cow: the blow comes out on the other side. */
  moo() {
    playSample('wuxia-boom', 0.8, 1.2, 1.5, 0);
    playSample('wuxia-moo', 0.9, 1.3, 1.6, 0);
  },
  /** Cash register for purchases. */
  kaching() {
    playSample('ka-ching', 0.9, 0.9, 1.9);
  },
  /** 808 hit when the shot total lands. */
  /** Whoosh as the score catches fire, then a short crackle. */
  ignite() {
    const c = ready();
    if (!c) return;
    const t = c.currentTime;
    noise(c, env(c, 0.4, 0.12, 0.7), 'lowpass', 520, 0.8, 0.85);
    noise(c, env(c, 0.12, 0.06, 0.4), 'bandpass', 1500, 0.7, 0.5);
    for (let i = 0; i < 7; i++) {
      const at = t + 0.2 + Math.random() * 0.7;
      noise(c, env(c, 0.1, 0.002, 0.03, at), 'highpass', 2600, 1, 0.05, at);
    }
  },
  /** Coin ringing off a thumbnail, or lower and shorter as it hits the table. */
  coin(landed: boolean) {
    const c = ready();
    if (!c) return;
    const [f, len] = landed ? [2350, 0.22] : [3150, 0.6];
    tone(c, env(c, 0.16, 0.001, len), 'triangle', f, f * 0.99, len);
    tone(c, env(c, 0.08, 0.001, len * 0.7), 'sine', f * 1.51, f * 1.5, len * 0.7);
    if (landed) noise(c, env(c, 0.2, 0.002, 0.07), 'lowpass', 900, 0.7, 0.09);
  },
  boom() {
    playSample('boom', 0.7, 0.6, 1.0, 0);
  },
  /** Brass bumper slammed into a pocket. */
  slam() {
    const c = ready();
    if (!c) return;
    sfx.stamp();
    for (const [f, len] of [[523, 0.9], [1247, 0.6], [2093, 0.35]]) tone(c, env(c, 0.12, 0.002, len), 'triangle', f, f * 0.98, len);
  },
  /** Chain pulled across a card. */
  chain() {
    const c = ready();
    if (!c) return;
    for (let i = 0; i < 6; i++) {
      const at = c.currentTime + i * 0.028 + Math.random() * 0.01;
      noise(c, env(c, 0.16, 0.001, 0.035, at), 'bandpass', 3200 + Math.random() * 2600, 5, 0.05, at);
    }
  },
  /** Cardboard ripped top to bottom: quick crackles that get closer together, then the last bit giving way. */
  rip() {
    const c = ready();
    if (!c) return;
    for (let i = 0; i < 16; i++) {
      const at = c.currentTime + 0.4 * Math.sqrt(i / 16);
      noise(c, env(c, 0.14 + i * 0.012, 0.002, 0.045, at), 'bandpass', 2200 + i * 160 + Math.random() * 900, 0.8, 0.06, at);
    }
    const end = c.currentTime + 0.42;
    noise(c, env(c, 0.4, 0.002, 0.1, end), 'highpass', 1800, 0.7, 0.12, end);
  },
  /** Padlock snapping shut. */
  lock() {
    const c = ready();
    if (!c) return;
    noise(c, env(c, 0.5, 0.001, 0.04), 'highpass', 2400, 1, 0.06);
    tone(c, env(c, 0.35, 0.001, 0.09), 'square', 190, 90, 0.1);
    tone(c, env(c, 0.12, 0.001, 0.3), 'triangle', 1650, 1600, 0.3);
  },
  /** Demon laugh. `level` is how loud it is right now, 0..1, for the skull's jaw. */
  laugh() {
    const played = playSample('laugh', 0.9, 3.7, 4.3, 0);
    if (!played) return null;
    const an = ctx!.createAnalyser();
    an.fftSize = 1024;
    const buf = new Float32Array(an.fftSize);
    played.out.connect(an);
    return {
      level() {
        an.getFloatTimeDomainData(buf);
        return Math.min(1, Math.sqrt(buf.reduce((sum, x) => sum + x * x, 0) / buf.length) * 4);
      },
      stop: () => played.src.stop(),
    };
  },
  /** Each line stamped onto a menu. Cut short so several in a row stay separate. */
  gunshot() {
    playSample('gunshot', 0.25, 0.1, 0.5, 0.09);
  },
  /** Disappointed crowd when a shot pots nothing. */
  aww() {
    playSample('aww', 0.8, 1.4, 1.9);
  },
  /** The Devil's shot scored nothing. */
  phew() {
    playSample('phew', 0.8, 1.4, 1.55);
  },
  transformChime() {
    const c = ready();
    if (!c) return;
    tone(c, env(c, 0.18, 0.01, 0.5), 'sine', 520, 1560, 0.45);
    tone(c, env(c, 0.09, 0.02, 0.45), 'triangle', 780, 2340, 0.42);
    noise(c, env(c, 0.05, 0.05, 0.3), 'bandpass', 6000, 3, 0.35);
  },
  comboChime(step: number) {
    const c = ready();
    if (!c) return;
    const scale = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
    const f = 440 * Math.pow(2, scale[Math.min(step, scale.length - 1)] / 12);
    tone(c, env(c, 0.2, 0.005, 0.35), 'triangle', f, f, 0.36);
    tone(c, env(c, 0.08, 0.005, 0.3), 'sine', f * 2, f * 2, 0.3);
  },
  /** One counting step, higher each time. */
  tally(i: number) {
    playSample('beep', 0.35, 0.18, 0.3, 0.07, 1 + Math.min(i, 14) * 0.06);
  },
  bust() {
    const c = ready();
    if (!c) return;
    tone(c, env(c, 0.25, 0.01, 0.45), 'sawtooth', 220, 70, 0.5);
  },
  /** Rack won, as the summary comes up. */
  win() {
    playSample('chime', 0.8, 1, 1.25, 0.08);
  },
  click() {
    const c = ready();
    if (!c) return;
    tone(c, env(c, 0.06, 0.001, 0.03), 'square', 1200, 900, 0.03);
  },
};
