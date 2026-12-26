import { BALL_R, TABLE_H, TABLE_W } from './config';
import { BEAR, DRAGON, KICK, SCORPION, THREAD_SPEED, type Head } from './physics';
import type { MoveId, Pt } from './types';
import { drawSerpent, spine } from './wuxiaDragon';
import { chance, clamp, drawChasm, mod, out, put, RIFT, rift, stamp } from './wuxiaShow';

/**
 * The loud half of the Wuxia moves: Monkey, Scorpion, Cow, Kick, Bear and Dragon. Flash Step and Shake the Head are in wuxiaShow.ts.
 * Like there, everything is in cm and nothing touches the real balls. None of this is drawn with reduced motion.
 */
type Ctx = CanvasRenderingContext2D;

/** What is going on right now. Times are in seconds. */
export interface Act {
  at: number; // since the balls went, below 0 while the name is up
  t: number; // the clock, for things that wobble
  fin: number; // since the finale began, below 0 before
  cue: Pt & { r: number; vx: number; vy: number };
  from: Pt; // where the cue ball was
  dir: Pt; // the way it was sent
  path: Pt[]; // Monkey
  pocket: (Pt & { type: 'corner' | 'side' }) | null; // Scorpion
  cow: { from: Pt; dir: Pt; t: number } | null;
  taken: (Pt & { vx: number; vy: number })[]; // on their way to a pocket
  hits: (Pt & { s: number })[]; // where balls were struck, and how long ago
  track: Pt[]; // where the cue ball has been
  eaten: number; // balls potted so far
  gulp: number; // since the last one
  head: Head | null; // Dragon
  flight: Pt[]; // where its head has been
  pearl: Pt; // what it chases
  boom: number; // since it blew the table apart, below 0 before
}

export const FIN = 1.5; // how long a finale takes
export const COW_SHOW = { stampede: 0.4, land: 2.3, secs: 3.6 };
export const isWild = (m: string | undefined): m is keyof typeof SHOWS => !!m && m in SHOWS;

const GOLD = '#ffd34d';
const INK = '#10102a';
const PAPER = '#fff3da';
const PINK = '#ff5c9e';
const RED = '#e8372c';
const MID = { x: TABLE_W / 2, y: TABLE_H / 2 };

// ── pieces ──────────────────────────────────────────────────────────
/** `apart`: how far each half of a split table has moved up and down. */
const cloth = (ctx: Ctx, draw: () => void, apart = 0) => {
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, -apart, TABLE_W, TABLE_H + apart * 2);
  ctx.clip();
  draw();
  ctx.restore();
};
const at = (ctx: Ctx, x: number, y: number, turn: number, draw: () => void) => {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(turn);
  draw();
  ctx.restore();
};
/** In as the balls go, out at the end of the finale. */
const shown = (a: Act) => clamp(a.at / 0.3) * (a.fin < 0 ? 1 : clamp((FIN - a.fin) / 0.35));
/** Grows past its size and settles. */
const pop = (s: number, secs = 0.25) => out(s / secs) * (1 + 0.35 * Math.sin(clamp(s / (secs * 2)) * Math.PI));

function rays(ctx: Ctx, p: Pt, colors: string[], n: number, turn: number, r: number, alpha: number) {
  if (alpha <= 0 || r <= 0) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(p.x, p.y);
  ctx.rotate(turn);
  colors.forEach((c, j) => {
    ctx.fillStyle = c;
    ctx.beginPath();
    for (let i = j; i < n; i += colors.length) {
      const a = (i / n) * Math.PI * 2;
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      ctx.lineTo(Math.cos(a + 3.6 / n) * r, Math.sin(a + 3.6 / n) * r);
    }
    ctx.fill();
  });
  ctx.restore();
}
function rings(ctx: Ctx, p: Pt, s: number, colors: string[], r: number) {
  ctx.save();
  colors.forEach((c, i) => {
    const k = clamp((s - i * 0.09) / 0.6);
    if (!k || k === 1) return;
    ctx.globalAlpha = 1 - k;
    ctx.strokeStyle = c;
    ctx.lineWidth = 9 * (1 - k) + 0.5;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r * (0.18 + 0.82 * out(k)), 0, Math.PI * 2);
    ctx.stroke();
  });
  ctx.restore();
}
/** A jagged comic star, `n` points, filled in layers. */
function star(ctx: Ctx, r: number, n: number, colors: string[]) {
  ctx.lineJoin = 'miter';
  colors.forEach((c, j) => {
    ctx.beginPath();
    for (let i = 0; i < n * 2; i++) {
      const a = (i / n) * Math.PI;
      const q = r * (1 - j * 0.28) * (i % 2 ? 0.55 : 0.85 + 0.3 * chance(i + n));
      ctx.lineTo(Math.cos(a) * q, Math.sin(a) * q);
    }
    ctx.closePath();
    ctx.fillStyle = c;
    ctx.fill();
    if (j) return;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1;
    ctx.stroke();
  });
}
function flower(ctx: Ctx, r: number, n: number, color: string, heart = GOLD) {
  ctx.fillStyle = color;
  ctx.strokeStyle = 'rgba(70,8,40,0.55)';
  ctx.lineWidth = r * 0.07;
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    ctx.moveTo(Math.cos(a) * r * 0.6 + r * 0.42, Math.sin(a) * r * 0.6);
    ctx.arc(Math.cos(a) * r * 0.6, Math.sin(a) * r * 0.6, r * 0.42, 0, Math.PI * 2);
  }
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = heart;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.32, 0, Math.PI * 2);
  ctx.fill();
}
function banana(ctx: Ctx, l: number) {
  ctx.beginPath();
  ctx.moveTo(-l, -l * 0.35);
  ctx.quadraticCurveTo(0, l * 0.75, l, -l * 0.35);
  ctx.quadraticCurveTo(0, l * 0.1, -l, -l * 0.35);
  ctx.fillStyle = GOLD;
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = l * 0.12;
  ctx.stroke();
}
/** A word in the game's own letters, tilted, with an outline. */
function shout(ctx: Ctx, text: string, size: number, color: string) {
  ctx.save();
  ctx.scale(size / 20, size / 20); // a new font size every frame is slow
  ctx.font = '20px "Bebas Neue", Impact, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 3.2;
  ctx.strokeStyle = INK;
  ctx.strokeText(text, 0, 0);
  ctx.fillStyle = color;
  ctx.fillText(text, 0, 0);
  ctx.restore();
}
/** The end of a move: rays, rings and its word. */
function finale(ctx: Ctx, a: Act, word: string, p: Pt, wordAt: Pt, colors: string[]) {
  rays(ctx, p, colors, 28, a.t * 0.4, 360 * out(a.fin / 0.2), 0.85 * clamp((FIN - 0.25 - a.fin) / 0.7));
  rings(ctx, p, a.fin, colors, 190);
  stamp(ctx, word, wordAt, 104, a.fin - 0.12, clamp((FIN - a.fin) / 0.3));
}

// ── Monkey: a garden, a parade and far too many bananas ─────────────
const SILK = [RED, '#ff9a3c', GOLD, '#4fd08a', '#58c7e8', '#a86be0'];
const PETALS = [PINK, '#ffb3d1', '#ff8a5c', PAPER, '#c77dff'];
/** The point `d` cm along a line, and which way it runs there. */
function along(path: Pt[], d: number): Pt & { a: number } {
  let left = Math.max(0, d);
  for (let i = 1; i < path.length; i++) {
    const [p, q] = [path[i - 1], path[i]];
    const l = Math.hypot(q.x - p.x, q.y - p.y);
    if (left <= l || i === path.length - 1) {
      const k = l ? Math.min(1, left / l) : 0;
      return { x: p.x + (q.x - p.x) * k, y: p.y + (q.y - p.y) * k, a: Math.atan2(q.y - p.y, q.x - p.x) };
    }
    left -= l;
  }
  return { ...path[0], a: 0 };
}
const lengthOf = (path: Pt[]) => path.reduce((n, p, i) => (i ? n + Math.hypot(p.x - path[i - 1].x, p.y - path[i - 1].y) : 0), 0);

function monkeyUnder(ctx: Ctx, a: Act) {
  const k = shown(a);
  const total = lengthOf(a.path);
  const d = Math.min(total, Math.max(0, a.at) * THREAD_SPEED);
  if (k > 0)
    cloth(ctx, () => {
      ctx.globalAlpha = k;
      ctx.fillStyle = '#5c1040';
      ctx.fillRect(0, 0, TABLE_W, TABLE_H);
      // one huge flower, its rings turning against each other
      for (const [r, n, c, way] of [[158, 18, '#7d1650', 1], [122, 16, '#a3215f', -1], [88, 14, '#c93a72', 1], [55, 10, '#e8608a', -1], [27, 8, '#ffa05c', 1]] as const)
        at(ctx, MID.x, MID.y, a.t * 0.5 * way, () => {
          ctx.fillStyle = c;
          ctx.beginPath();
          for (let i = 0; i < n; i++) {
            const q = (i / n) * Math.PI * 2;
            ctx.moveTo(0, 0);
            ctx.ellipse(Math.cos(q) * r * 0.62, Math.sin(q) * r * 0.62, r * 0.42, r * 0.17, q, 0, Math.PI * 2);
          }
          ctx.fill();
        });
    });
  ctx.save();
  ctx.lineCap = ctx.lineJoin = 'round';
  // what is still to be sewn
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 1.2;
  ctx.setLineDash([4, 3]);
  ctx.beginPath();
  for (const p of a.path) ctx.lineTo(p.x, p.y);
  ctx.stroke();
  ctx.setLineDash([]);
  // six ropes of silk
  const strand = (off: number, w: number, c: string) => {
    ctx.strokeStyle = c;
    ctx.lineWidth = w;
    ctx.beginPath();
    for (let l = 0; l <= d; l += 3) {
      const p = along(a.path, l);
      const o = off * (1 + 0.45 * Math.sin(l * 0.12 - a.t * 12)) + Math.sin(l * 0.07 - a.t * 7) * 3;
      ctx.lineTo(p.x - Math.sin(p.a) * o, p.y + Math.cos(p.a) * o);
    }
    ctx.stroke();
  };
  ctx.globalAlpha = a.fin < 0 ? 1 : k;
  if (d > 3) {
    strand(0, 17, INK);
    SILK.forEach((c, i) => strand((i - 2.5) * 2.5, 2.6, c));
  }
  // flowers opening where it has been
  for (let l = 6, i = 0; l < d; l += 13, i++) {
    const p = along(a.path, l);
    const side = (i % 2 ? 1 : -1) * (12 + chance(i) * 7);
    at(ctx, p.x - Math.sin(p.a) * side, p.y + Math.cos(p.a) * side, a.t * (i % 2 ? 1.6 : -1.6), () => flower(ctx, (8 + chance(i + 40) * 8) * pop((d - l) / THREAD_SPEED), 5 + (i % 4), PETALS[i % 5]));
  }
  ctx.restore();
}

function monkeyOver(ctx: Ctx, a: Act) {
  const k = shown(a);
  const total = lengthOf(a.path);
  const d = Math.min(total, Math.max(0, a.at) * THREAD_SPEED);
  const end = a.path[a.path.length - 1];
  ctx.save();
  // it rains bananas
  ctx.globalAlpha = k;
  for (let i = 0; i < 26; i++) {
    const y = -40 + ((chance(i) + a.t * (0.5 + chance(i + 9) * 0.5)) % 1) * (TABLE_H + 80);
    at(ctx, chance(i + 70) * (TABLE_W + 60) - 30, y, a.t * (4 + chance(i) * 6) * (i % 2 ? 1 : -1), () => banana(ctx, 4 + chance(i + 30) * 4));
  }
  // every ball it takes has a rider
  a.taken.forEach((b, i) => at(ctx, b.x, b.y - 5, Math.sin(a.t * 22 + i) * 0.5, () => put(ctx, 'monkey', 17)));
  for (const h of a.hits) {
    ctx.globalAlpha = clamp((0.6 - h.s) / 0.3);
    for (let i = 0; i < 9; i++) {
      const q = (i / 9) * Math.PI * 2 + h.x;
      at(ctx, h.x + Math.cos(q) * 34 * out(h.s / 0.5), h.y + Math.sin(q) * 34 * out(h.s / 0.5), h.s * 9, () => flower(ctx, 4.5, 5, PETALS[i % 5]));
    }
  }
  ctx.globalAlpha = a.fin < 0 ? 1 : k;
  if (a.at < 0) {
    // one of them holds the end of the line
    at(ctx, end.x, end.y - 6, Math.sin(a.t * 10) * 0.2, () => put(ctx, 'monkey', 30 * pop(a.at + 1)));
    return ctx.restore();
  }
  // the parade: one more for every ball
  for (let i = 4 + Math.min(14, a.eaten); i > 0; i--) {
    const l = d - 12 - i * 11;
    if (l < 0) continue;
    const p = along(a.path, l);
    at(ctx, p.x, p.y - 5 - Math.abs(Math.sin(a.t * 14 + i)) * 7, Math.sin(a.t * 14 + i) * 0.35, () => put(ctx, 'monkey', 24 - Math.min(9, i * 0.6)));
  }
  if (a.fin < 0) {
    const p = along(a.path, d);
    // the needle
    at(ctx, a.cue.x, a.cue.y, p.a, () => {
      ctx.beginPath();
      ctx.moveTo(-8, -3.4);
      ctx.lineTo(16, -2.6);
      ctx.lineTo(44, 0);
      ctx.lineTo(16, 2.6);
      ctx.lineTo(-8, 3.4);
      ctx.closePath();
      ctx.fillStyle = 'rgba(255,211,77,0.92)';
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 0.9;
      ctx.stroke();
    });
    at(ctx, a.cue.x, a.cue.y - 17 - Math.abs(Math.sin(a.t * 16)) * 5, Math.sin(a.t * 16) * 0.25, () => put(ctx, 'monkey', 46));
  } else {
    finale(ctx, a, '猴', MID, { x: TABLE_W * 0.8, y: MID.y }, [GOLD, PINK, PAPER, '#4fd08a']);
    ctx.globalAlpha = clamp((FIN - a.fin) / 0.3);
    for (let i = 0; i < 30; i++) {
      const q = (i / 30) * Math.PI * 2;
      const r = 20 + 190 * out(a.fin / 0.9) * (0.5 + chance(i) * 0.6);
      at(ctx, MID.x - 40 + Math.cos(q) * r, MID.y + Math.sin(q) * r * 0.8, a.fin * 12 + i, () => (i % 2 ? banana(ctx, 9) : flower(ctx, 9, 6, PETALS[i % 5])));
    }
    at(ctx, TABLE_W * 0.36, MID.y, Math.sin(a.t * 9) * 0.13, () => {
      ctx.scale(1, 1 + 0.07 * Math.sin(a.t * 18));
      put(ctx, 'monkey', 150 * pop(a.fin, 0.3));
    });
  }
  ctx.restore();
}

// ── Scorpion: the desert pours into one pocket, and it eats too much ─
const SAND = ['#b5702f', '#94531f', '#d0904a'];
function scorpionUnder(ctx: Ctx, a: Act) {
  const k = shown(a);
  const p = a.pocket!;
  if (k > 0)
    cloth(ctx, () => {
      ctx.globalAlpha = k;
      ctx.fillStyle = SAND[0];
      ctx.fillRect(0, 0, TABLE_W, TABLE_H);
      // sand running round and down
      ctx.translate(p.x, p.y);
      const arms = 42;
      SAND.forEach((c, j) => {
        ctx.fillStyle = c;
        ctx.beginPath();
        for (let i = j; i < arms; i += 3) {
          const a0 = (i / arms) * Math.PI * 2 + a.t * 1.7;
          const edge = (w: number, r: number) => ctx.lineTo(Math.cos(a0 + w - Math.log(r) * 0.95) * r, Math.sin(a0 + w - Math.log(r) * 0.95) * r);
          ctx.moveTo(0, 0);
          for (let r = 5; r < 320; r *= 1.16) edge(0, r);
          for (let r = 310; r > 5; r /= 1.16) edge((Math.PI * 2) / arms + 0.02, r);
          ctx.closePath();
        }
        ctx.fill();
      });
      const g = ctx.createRadialGradient(0, 0, 6, 0, 0, SCORPION.radius);
      g.addColorStop(0, '#1f0b29');
      g.addColorStop(0.45, 'rgba(75,20,80,0.75)');
      g.addColorStop(1, 'rgba(75,20,80,0)');
      ctx.fillStyle = g;
      ctx.fillRect(-300, -300, 600, 600);
      ctx.strokeStyle = GOLD;
      ctx.lineWidth = 1.4;
      ctx.setLineDash([7, 5]);
      ctx.lineDashOffset = -a.t * 40;
      ctx.beginPath();
      ctx.arc(0, 0, SCORPION.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      // the family is coming too
      const [mid, spread] = [Math.atan2(MID.y - p.y, MID.x - p.x), p.type === 'side' ? 2.9 : 1.4];
      for (let i = 0; i < 44; i++) {
        const gone = (a.t * (0.22 + chance(i) * 0.2) + chance(i + 20)) % 1;
        const r = 235 * (1 - gone);
        const q = mid + (chance(i + 50) - 0.5) * spread + Math.sin(gone * 9 + i) * 0.12;
        ctx.globalAlpha = k * clamp(gone * 5) * clamp((1 - gone) * 6);
        at(ctx, Math.cos(q) * r, Math.sin(q) * r, q + Math.PI / 2 + Math.sin(a.t * 26 + i) * 0.22, () => put(ctx, 'scorpion', 11 + chance(i + 80) * 7));
      }
    });
  // the balls are carried off
  a.taken.forEach((b, i) => at(ctx, b.x, b.y, Math.atan2(b.vy, b.vx) - Math.PI / 2 + Math.sin(a.t * 40 + i) * 0.25, () => put(ctx, 'scorpion', 21, 0.5, 0.52)));
}

function scorpionOver(ctx: Ctx, a: Act) {
  const p = a.pocket!;
  const k = shown(a);
  const corner = Math.atan2(MID.y - p.y, MID.x - p.x);
  const facing = (p.type === 'side' ? (p.y > 0 ? -Math.PI / 2 : Math.PI / 2) : corner) - Math.PI / 2;
  ctx.save();
  // wind
  ctx.globalAlpha = 0.5 * k;
  ctx.strokeStyle = '#ffe0a3';
  ctx.lineWidth = 0.7;
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (let i = 0; i < 70; i++) {
    const gone = (chance(i) + a.t * (0.7 + chance(i + 8) * 0.6)) % 1;
    const r = 260 * (1 - gone) + 6;
    const q = chance(i + 33) * Math.PI * 2 + gone * 3;
    ctx.moveTo(p.x + Math.cos(q) * r, p.y + Math.sin(q) * r);
    ctx.lineTo(p.x + Math.cos(q - 0.09) * (r + 9), p.y + Math.sin(q - 0.09) * (r + 9));
  }
  ctx.stroke();
  // the more it eats, the rounder it gets
  const full = Math.min(1, a.eaten / 18);
  const swallow = Math.exp(-a.gulp * 7);
  const up = pop(a.at + 0.55, 0.3) * (a.fin < 0 ? 1 : clamp((FIN - a.fin) / 0.3));
  const sick = a.fin < 0 ? 0 : clamp(1 - a.fin / 0.7);
  ctx.globalAlpha = 1;
  if (up > 0)
    at(ctx, p.x, p.y, facing + Math.sin(a.t * 7) * 0.14 + Math.sin(a.t * 60) * 0.06 * sick, () => {
      const w = (72 + 48 * full) * up;
      ctx.scale(1 + 0.4 * full + 0.22 * swallow + 0.25 * sick, 1 - 0.14 * swallow + 0.12 * sick);
      put(ctx, 'scorpion', w, 0.5, 0.36); // well in over the table
    });
  if (a.fin >= 0) {
    // and then it burps
    const mouth = { x: p.x + Math.cos(corner) * 34, y: p.y + Math.sin(corner) * 34 };
    rays(ctx, mouth, ['#9be564', '#4b1450', GOLD, '#e8762a'], 28, a.t * 0.4, 380 * out(a.fin / 0.25), 0.75 * clamp((1.1 - a.fin) / 0.7));
    for (let i = 0; i < 34; i++) {
      const s = clamp((a.fin - chance(i) * 0.25) / 0.95);
      if (!s) continue;
      const q = corner + (chance(i + 11) - 0.5) * 1.5;
      const r = (40 + chance(i + 22) * 190) * out(s);
      ctx.globalAlpha = 0.72 * (1 - s);
      ctx.fillStyle = i % 3 ? '#9be564' : '#d7f59a';
      ctx.beginPath();
      ctx.arc(mouth.x + Math.cos(q) * r, mouth.y + Math.sin(q) * r, 5 + 24 * s, 0, Math.PI * 2);
      ctx.fill();
    }
    rings(ctx, mouth, a.fin, ['#d7f59a', '#9be564', GOLD], 220);
    ctx.globalAlpha = clamp((FIN - a.fin) / 0.3);
    at(ctx, mouth.x + (MID.x - mouth.x) * 0.45, mouth.y + (MID.y - mouth.y) * 0.45, Math.sin(a.t * 26) * 0.05, () => shout(ctx, a.eaten ? 'BUUURP' : 'HUNGRY', 34 * pop(a.fin, 0.2), '#d7f59a'));
    stamp(ctx, '蝎', { x: TABLE_W - p.x + (p.x > MID.x ? 62 : p.x < MID.x ? -62 : 78), y: MID.y }, 100, a.fin - 0.15, clamp((FIN - a.fin) / 0.3));
  }
  ctx.restore();
}

// ── Cow: over the mountain, past the moon, with the whole herd ──────
const RIDGES = [['#2c5963', 46, 34], ['#21454f', 74, 27], ['#16313a', 100, 20]] as const;
const COW_K = (a: Act) => clamp((a.at + 0.05) / 0.3) * (a.cow ? clamp((COW_SHOW.secs - a.cow.t) / 0.35) : 1);
function cowUnder(ctx: Ctx, a: Act) {
  const k = COW_K(a);
  if (k <= 0) return;
  const c = a.cow?.t ?? -1;
  cloth(ctx, () => {
    ctx.globalAlpha = k;
    ctx.fillStyle = '#3f7680';
    ctx.fillRect(0, 0, TABLE_W, TABLE_H);
    const jump = c < 0 ? 0 : Math.exp(-c * 5) * 14 * Math.abs(Math.sin(c * 26));
    // the moon
    ctx.fillStyle = 'rgba(255,243,218,0.25)';
    ctx.beginPath();
    ctx.arc(MID.x, 46, 50, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f7e6b8';
    ctx.beginPath();
    ctx.arc(MID.x, 46, 40, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#e2cb8f';
    ctx.beginPath();
    for (const [x, y, r] of [[-14, -12, 8], [12, 6, 11], [-10, 18, 5], [18, -18, 4]]) {
      ctx.moveTo(MID.x + x + r, 46 + y);
      ctx.arc(MID.x + x, 46 + y, r, 0, Math.PI * 2);
    }
    ctx.fill();
    RIDGES.forEach(([color, y, high], j) => {
      const slide = mod(a.t * (6 + j * 7), 52);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(-60, TABLE_H + 9);
      for (let i = -1; i < 7; i++) {
        const x = i * 52 - slide + j * 17;
        ctx.lineTo(x, y + high * 0.5 - jump);
        ctx.lineTo(x + 20, y - high - jump * 1.5);
        ctx.lineTo(x + 28, y - high * 0.6 - jump * 1.5);
        ctx.lineTo(x + 34, y - high * 0.8 - jump);
      }
      ctx.lineTo(TABLE_W + 60, TABLE_H + 9);
      ctx.fill();
    });
    // milk
    const s = c - COW_SHOW.land;
    if (s > 0) {
      ctx.fillStyle = '#fffdf4';
      ctx.strokeStyle = '#b9d3da';
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let i = 0; i <= 44; i++) {
        const q = (i / 44) * Math.PI * 2;
        const r = (i % 2 ? 74 : 104 + chance(i) * 46) * out(s / 0.35);
        ctx.lineTo(MID.x + Math.cos(q) * r * 1.15, MID.y + Math.sin(q) * r * 0.72);
      }
      ctx.fill();
      ctx.stroke();
    }
  });
  if (!a.cow) return;
  // the mountain, in two
  const s = clamp(c / 0.9);
  if (s >= 1) return;
  at(ctx, a.cow.from.x, a.cow.from.y, Math.atan2(a.cow.dir.y, a.cow.dir.x), () => {
    ctx.globalAlpha = 1 - s ** 3;
    for (const side of [-1, 1])
      at(ctx, 0, side * (4 + 46 * out(s)), side * s * 0.9, () => {
        ctx.beginPath();
        for (const [x, y] of [[-34, 0], [-22, 16], [-10, 20], [2, 38], [16, 24], [30, 18], [38, 0], [20, 3], [6, -3], [-12, 4]]) ctx.lineTo(x * out(c / 0.12), y * side * out(c / 0.12));
        ctx.closePath();
        ctx.fillStyle = '#21454f';
        ctx.fill();
        ctx.strokeStyle = PAPER;
        ctx.lineWidth = 2;
        ctx.stroke();
      });
  });
}

function cowOver(ctx: Ctx, a: Act) {
  if (!a.cow) return;
  const { from, dir, t: c } = a.cow;
  const way = dir.x < 0 ? -1 : 1;
  const k = COW_K(a);
  ctx.save();
  if (c < 0.7) {
    rays(ctx, from, [GOLD, PAPER, '#58c7e8', RED], 28, a.t * 0.5, 300 * out(c / 0.15), 0.75 * (1 - c / 0.7));
    rings(ctx, from, c, [PAPER, GOLD, '#58c7e8'], 150);
    for (let i = 0; i < 26; i++) {
      const q = chance(i) * Math.PI * 2;
      const r = (30 + chance(i + 5) * 110) * out(c / 0.7);
      ctx.globalAlpha = 1 - c / 0.7;
      ctx.fillStyle = i % 2 ? '#16313a' : '#3f7680';
      at(ctx, from.x + Math.cos(q) * r, from.y + Math.sin(q) * r, i + c * 14, () => ctx.fillRect(-3, -3, 4 + chance(i) * 8, 4 + chance(i + 3) * 6));
    }
  }
  // the herd
  for (let i = 0; i < 22; i++) {
    const s = c - COW_SHOW.stampede - chance(i) * 0.75;
    if (s < 0 || s > 1.6) continue;
    const w = 30 + chance(i + 14) * 22;
    const x = -50 + s * (240 + chance(i + 4) * 80);
    const y = 4 + ((i * 7) % 22) * 5.6;
    const hop = Math.abs(Math.sin(a.t * 13 + i));
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = '#d9c9a4';
    ctx.beginPath();
    for (let j = 0; j < 4; j++) ctx.arc((way < 0 ? TABLE_W : 0) + way * (x - 16 - j * 11), y + w * 0.3, (3 + j * 2) * (1 - j * 0.12), 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    // it is drawn looking left
    at(ctx, (way < 0 ? TABLE_W : 0) + way * x, y - hop * 8, Math.sin(a.t * 13 + i) * 0.22, () => {
      ctx.scale(-way, 1);
      put(ctx, 'cow', w);
    });
  }
  // the one that was hit: up past the moon, over you, and down in the middle
  const land = COW_SHOW.land;
  ctx.globalAlpha = k;
  if (c < land) {
    const u = c / land;
    const g = u * u * (3 - 2 * u);
    const lift = Math.sin(u * Math.PI);
    at(ctx, from.x + (MID.x - from.x) * g, from.y + (MID.y - from.y) * g - lift * 46, way * u * Math.PI * 6, () => put(ctx, 'cow', (34 + 62 * u + 125 * lift ** 1.5) * out(c / 0.2 + 0.2)));
  } else {
    const s = c - land;
    rays(ctx, MID, [GOLD, '#fffdf4', '#58c7e8', '#f3a9a0'], 28, a.t * 0.4, 360 * out(s / 0.2), 0.7 * clamp((0.8 - s) / 0.6));
    rings(ctx, MID, s, ['#fffdf4', GOLD, '#58c7e8'], 190);
    const squash = Math.exp(-s * 6) * Math.cos(s * 24);
    at(ctx, TABLE_W * 0.36, MID.y + 8, Math.PI + Math.sin(s * 14) * 0.08, () => {
      ctx.scale(1 + 0.4 * squash, 1 - 0.45 * squash);
      put(ctx, 'cow', 128);
    });
    ctx.fillStyle = '#fffdf4';
    for (let i = 0; i < 30; i++) {
      const q = chance(i) * Math.PI * 2;
      const r = (60 + chance(i + 2) * 130) * out(s / 0.6);
      ctx.beginPath();
      ctx.arc(MID.x + Math.cos(q) * r, MID.y + Math.sin(q) * r * 0.8 + s * s * 40, 2 + chance(i + 6) * 5, 0, Math.PI * 2);
      ctx.fill();
    }
    stamp(ctx, '牛', { x: TABLE_W * 0.8, y: MID.y }, 104, s - 0.1, k);
  }
  ctx.restore();
}

// ── Kick: a cup final ───────────────────────────────────────────────
function kickUnder(ctx: Ctx, a: Act) {
  const k = shown(a);
  if (k <= 0) return;
  cloth(ctx, () => {
    ctx.globalAlpha = k;
    for (let i = 0; i < 10; i++) {
      ctx.fillStyle = i % 2 ? '#1c8a45' : '#29a556';
      ctx.fillRect((i * TABLE_W) / 10, 0, TABLE_W / 10 + 0.5, TABLE_H);
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 1.4;
    ctx.strokeRect(5, 5, TABLE_W - 10, TABLE_H - 10);
    ctx.beginPath();
    ctx.moveTo(MID.x, 5);
    ctx.lineTo(MID.x, TABLE_H - 5);
    ctx.moveTo(MID.x + 24, MID.y);
    ctx.arc(MID.x, MID.y, 24, 0, Math.PI * 2);
    ctx.stroke();
    for (const x of [5, TABLE_W - 43]) ctx.strokeRect(x, MID.y - 34, 38, 68);
    // burnt grass
    if (a.track.length > 1) {
      ctx.lineCap = ctx.lineJoin = 'round';
      for (const [w, c] of [[1.9, 'rgba(255,122,30,0.9)'], [1.6, '#2a1206'], [0.35, 'rgba(255,170,60,0.75)']] as const) {
        ctx.strokeStyle = c;
        ctx.lineWidth = BALL_R * KICK.big * w * 0.8;
        ctx.beginPath();
        for (const p of a.track) ctx.lineTo(p.x, p.y);
        ctx.stroke();
      }
    }
  });
  const s = Math.hypot(a.cue.vx, a.cue.vy);
  if (a.fin >= 0 || s < 30 || a.at < 0) return;
  // it is on fire
  at(ctx, a.cue.x, a.cue.y, Math.atan2(a.cue.vy, a.cue.vx), () => {
    const r = a.cue.r;
    for (const [w, l, c] of [[1.75, 7.5, RED], [1.45, 5.6, '#ff8a2a'], [1.15, 3.8, GOLD], [1, 2.4, PAPER]] as const) {
      ctx.fillStyle = c;
      ctx.beginPath();
      ctx.arc(0, 0, r * w, -Math.PI / 2, Math.PI / 2);
      const n = 7;
      for (let i = 0; i <= n; i++) {
        const y = r * w * (1 - (2 * i) / n);
        ctx.lineTo(-r * l * (1 - Math.abs(y / (r * w)) ** 1.5 * 0.8) * (0.7 + 0.4 * Math.sin(a.t * 34 + i * 2.4)), y);
        if (i < n) ctx.lineTo(-r * l * 0.3, y - (r * w) / n);
      }
      ctx.closePath();
      ctx.fill();
    }
  });
}

const POW = ['POW!', 'BONK!', 'OOF!', 'BAM!', 'BYE!'];
function kickOver(ctx: Ctx, a: Act) {
  const k = shown(a);
  const wide = a.at < 0 ? 0.4 : k;
  ctx.save();
  // the stands
  for (let i = 0; i < 34; i++) {
    const top = i % 2;
    const x = (Math.floor(i / 2) / 16) * (TABLE_W + 10) - 5;
    const wave = Math.max(0, Math.sin(a.t * 7 - x * 0.035 + top * 2));
    const up = pop(a.at + 0.7 - chance(i) * 0.3) * (a.fin < 0 ? 1 : clamp((FIN - a.fin) / 0.3));
    if (up > 0) at(ctx, x, (top ? -4 : TABLE_H + 9) - wave * 13, Math.sin(a.t * 9 + i) * 0.2, () => put(ctx, (['drunk', 'drunk-a', 'drunk-b'] as const)[i % 3], 25 * up));
  }
  const s = Math.hypot(a.cue.vx, a.cue.vy) || 1;
  const boot = (p: Pt, d: Pt, back: number, w: number, alpha: number) =>
    at(ctx, p.x, p.y, Math.atan2(d.y, d.x), () => {
      ctx.globalAlpha = clamp(alpha);
      if (d.x < 0) ctx.scale(1, -1); // sole down
      ctx.translate(-back, 3);
      // a leg without an end
      ctx.fillStyle = '#d8321f';
      ctx.strokeStyle = '#0c2a20';
      ctx.lineWidth = w * 0.02;
      ctx.beginPath();
      ctx.rect(-w * 0.95 - 400, -w * 0.2, 400, w * 0.33);
      ctx.fill();
      ctx.stroke();
      put(ctx, 'foot', w, 0.977, 0.64);
    });
  if (a.at > -0.4 && a.at < 0.55) {
    // the first boot, as long as the table is wide
    for (const late of [0.12, 0.06, 0]) {
      const q = a.at - late;
      boot(a.from, a.dir, BALL_R + (q < 0 ? 170 * (-q / 0.4) ** 2 : 120 * (q / 0.55) ** 2), 150, (late ? 0.35 : 1) * (3 - Math.max(0, a.at) * 5.5));
    }
  } else if (a.fin < 0 && a.at > 0.55 && a.cue.r > BALL_R * 1.5) {
    // and it will not stop kicking
    boot(a.cue, { x: a.cue.vx / s, y: a.cue.vy / s }, a.cue.r + 34 * Math.abs(Math.sin((a.at - 0.55) * 9)), 84, 1);
  }
  if (a.at > 0 && a.at < 0.5) {
    rays(ctx, a.from, [GOLD, RED, PAPER], 27, a.t, 320 * out(a.at / 0.15), 0.8 * (1 - a.at / 0.5));
    rings(ctx, a.from, a.at, [PAPER, GOLD, RED], 160);
  }
  // it is not happy either
  const big = clamp((a.cue.r / BALL_R - 1.6) / 2);
  if (big > 0 && a.at > 0)
    at(ctx, a.cue.x, a.cue.y, Math.sin(a.t * 30) * 0.1, () => {
      const r = a.cue.r;
      ctx.globalAlpha = big;
      ctx.translate((a.cue.vx / s) * r * 0.22, (a.cue.vy / s) * r * 0.22);
      for (const e of [-1, 1]) {
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = INK;
        ctx.lineWidth = r * 0.07;
        ctx.beginPath();
        ctx.arc(e * r * 0.32, -r * 0.1, r * 0.25, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = INK;
        ctx.beginPath();
        ctx.arc(e * r * 0.32 + (a.cue.vx / s) * r * 0.1, -r * 0.1 + (a.cue.vy / s) * r * 0.1, r * 0.11, 0, Math.PI * 2);
        ctx.fill();
        ctx.lineWidth = r * 0.13;
        ctx.beginPath();
        ctx.moveTo(e * r * 0.62, -r * 0.52);
        ctx.lineTo(e * r * 0.12, -r * 0.3);
        ctx.stroke();
      }
      ctx.fillStyle = '#7d1512';
      ctx.beginPath();
      ctx.ellipse(0, r * 0.42, r * 0.34, r * (0.14 + 0.12 * Math.abs(Math.sin(a.t * 17))), 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = r * 0.06;
      ctx.stroke();
    });
  a.hits.forEach((h, i) => {
    ctx.globalAlpha = clamp((0.6 - h.s) / 0.2);
    at(ctx, h.x, h.y, (chance(i + h.x) - 0.5) * 0.7, () => {
      const z = pop(h.s, 0.1);
      ctx.scale(z, z);
      star(ctx, 21, 11, [RED, GOLD]);
      shout(ctx, POW[Math.floor(chance(h.x + h.y) * POW.length)], 12, PAPER);
    });
  });
  if (a.fin >= 0) {
    finale(ctx, a, '踢', MID, { x: TABLE_W * 0.18, y: MID.y }, [GOLD, '#29a556', PAPER, RED]);
    ctx.globalAlpha = clamp((FIN - a.fin) / 0.3);
    at(ctx, TABLE_W * 0.62, MID.y, -0.08 + Math.sin(a.t * 12) * 0.03, () => shout(ctx, 'GOOOAL!', 62 * pop(a.fin, 0.22), GOLD));
  }
  // paper, from the first kick to the last
  ctx.globalAlpha = wide;
  if (a.at > 0)
    for (let i = 0; i < (a.fin < 0 ? 45 : 110); i++) {
      const y = -50 + ((chance(i) + a.t * (0.35 + chance(i + 7) * 0.4)) % 1) * (TABLE_H + 100);
      ctx.fillStyle = [RED, GOLD, '#58c7e8', PINK, PAPER][i % 5];
      at(ctx, chance(i + 90) * (TABLE_W + 100) - 50 + Math.sin(a.t * 3 + i) * 7, y, a.t * 5 + i, () => ctx.fillRect(-2.2, -1.2, 4.4, 2.4 * Math.sin(a.t * 9 + i)));
    }
  ctx.restore();
}

// ── Bear: the end of the world ──────────────────────────────────────
/** How many of the three shakes have been, and seconds since the last. */
const quakes = (s: number) => {
  const n = BEAR.at.filter((q) => s >= q).length;
  return { n, since: n ? s - BEAR.at[n - 1] : 9 };
};
const bearSize = (a: Act) => 162 + 24 * quakes(a.at).n;
/** Where the bear hangs: the middle of the top of its head. */
const bearAt = (a: Act): Pt => {
  const up = out((a.at + 0.7) / 0.5) * (a.fin < 0 ? 1 : clamp((FIN - a.fin) / 0.4));
  const shake = Math.max(0, 1 - quakes(a.at).since / 0.45);
  return { x: MID.x + Math.sin(a.t * 70) * 7 * shake, y: TABLE_H + 14 - (TABLE_H + 22) * up + Math.sin(a.t * 5) * 3 };
};
function bearUnder(ctx: Ctx, a: Act) {
  const k = shown(a);
  const { n, since } = quakes(a.at);
  if (k > 0)
    cloth(ctx, () => {
      ctx.globalAlpha = k;
      const heat = ctx.createRadialGradient(MID.x, MID.y, 20, MID.x, MID.y, 150);
      heat.addColorStop(0, '#d9501e');
      heat.addColorStop(1, '#7a2114');
      ctx.fillStyle = heat;
      ctx.fillRect(0, -10, TABLE_W, TABLE_H + 20);
      // cracks, longer with every shake
      ctx.globalAlpha = k;
      ctx.lineJoin = 'miter';
      const glow = 0.8 + 0.2 * Math.sin(a.t * 11);
      const l = 30 * clamp(a.at / 0.4) + n * 55 - 30 * (1 - out(since / 0.2)) * +(n > 0);
      for (const [w, c] of [[9, '#3a0d08'], [5, '#ff8a2a'], [1.8, '#ffe27a']] as const) {
        ctx.strokeStyle = c;
        ctx.lineWidth = w * glow;
        ctx.beginPath();
        for (let i = 0; i < 15; i++) {
          const q = (i / 15) * Math.PI * 2 + chance(i) * 0.3;
          ctx.moveTo(MID.x, MID.y);
          for (let j = 1; j <= 8; j++) {
            const r = (l * j) / 8;
            const off = (chance(i * 9 + j) - 0.5) * 17;
            ctx.lineTo(MID.x + Math.cos(q) * r - Math.sin(q) * off, MID.y + Math.sin(q) * r + Math.cos(q) * off);
          }
        }
        ctx.stroke();
      }
    }, RIFT * rift(a.at));
  const p = bearAt(a);
  if (p.y > TABLE_H) return drawChasm(ctx, rift(a.at));
  ctx.save();
  ctx.beginPath();
  ctx.rect(-60, -70, TABLE_W + 120, TABLE_H + 70);
  ctx.clip();
  // fur, coming off in heaps
  if (n && since < 0.6) {
    ctx.strokeStyle = '#2a0d08';
    ctx.lineCap = 'round';
    ctx.lineWidth = 1.6;
    ctx.globalAlpha = 1 - since / 0.6;
    ctx.beginPath();
    for (let i = 0; i < 120; i++) {
      const q = chance(i + n * 200) * Math.PI * 2;
      const r = 40 + (50 + chance(i + 5) * 130) * out(since / 0.6);
      ctx.moveTo(p.x + Math.cos(q) * r, p.y + 70 + Math.sin(q) * r);
      ctx.lineTo(p.x + Math.cos(q + 0.1) * (r + 9), p.y + 70 + Math.sin(q + 0.1) * (r + 9));
    }
    ctx.stroke();
  }
  ctx.globalAlpha = 0.95;
  at(ctx, p.x, p.y, Math.sin(a.t * 55) * 0.07 * Math.max(0, 1 - since / 0.45), () => {
    ctx.scale(1, 1 + 0.12 * Math.exp(-since * 6) * Math.sin(since * 40));
    put(ctx, 'bear', bearSize(a), 0.5, 0);
  });
  ctx.restore();
  drawChasm(ctx, rift(a.at));
}

function paw(ctx: Ctx, r: number) {
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#ffeccb';
  ctx.lineWidth = 1.2;
  ctx.fillStyle = '#ffeccb';
  for (let i = -1.5; i <= 1.5; i++)
    at(ctx, i * r * 0.5, -r * 0.8, i * 0.18, () => {
      ctx.beginPath();
      ctx.moveTo(-r * 0.13, 0);
      ctx.lineTo(0, -r * 0.62);
      ctx.lineTo(r * 0.13, 0);
      ctx.fill();
    });
  ctx.fillStyle = '#2a0d08';
  ctx.beginPath();
  ctx.ellipse(0, 0, r, r * 0.95, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#f0b63a';
  ctx.beginPath();
  ctx.ellipse(0, r * 0.25, r * 0.5, r * 0.4, 0, 0, Math.PI * 2);
  for (let i = -1.5; i <= 1.5; i++) {
    ctx.moveTo(i * r * 0.42 + r * 0.17, -r * 0.45);
    ctx.arc(i * r * 0.42, -r * 0.45, r * 0.17, 0, Math.PI * 2);
  }
  ctx.fill();
}

function bearOver(ctx: Ctx, a: Act) {
  const { n, since } = quakes(a.at);
  const p = bearAt(a);
  const w = bearSize(a);
  ctx.save();
  // eyes that burn what they look at
  const on = clamp((a.at - 0.05) / 0.15) * clamp((BEAR.at[2] + 0.35 - a.at) / 0.15);
  if (on > 0)
    for (const e of [-1, 1]) {
      const eye = { x: p.x + e * w * 0.087, y: p.y + w * 0.317 };
      const to = { x: MID.x + e * (45 + 62 * Math.sin(a.at * 4.4 + e)), y: MID.y + 6 + 52 * Math.sin(a.at * 6.1 + e * 2) };
      ctx.lineCap = 'round';
      for (const [q, c] of [[9, 'rgba(232,55,44,0.55)'], [4.5, '#ff8a2a'], [1.8, '#fffbe0']] as const) {
        ctx.strokeStyle = c;
        ctx.lineWidth = q * on * (0.85 + 0.15 * Math.sin(a.t * 40));
        ctx.beginPath();
        ctx.moveTo(eye.x, eye.y);
        ctx.lineTo(to.x, to.y);
        ctx.stroke();
      }
      at(ctx, to.x, to.y, a.t * 6, () => star(ctx, 13 * on, 9, [RED, GOLD, '#fffbe0']));
    }
  // a roar you can see
  if (n && since < 0.8) rings(ctx, { x: p.x, y: p.y + w * 0.5 }, since, [PAPER, GOLD, '#ff6a1f', RED], 210);
  // paws: left, right, both
  BEAR.at.forEach((q, i) => {
    const s = a.at - q;
    if (s < -0.28 || s > 0.42) return;
    for (const e of i === 2 ? [-1, 1] : [i ? 1 : -1]) {
      const y = s < 0 ? -150 * (-s / 0.28) ** 1.5 : -190 * Math.max(0, (s - 0.12) / 0.3) ** 2;
      const spot = { x: MID.x + e * 84, y: MID.y + 16 };
      if (s >= 0) at(ctx, spot.x, spot.y, i, () => star(ctx, 60 * pop(s, 0.12) * clamp((0.42 - s) / 0.2), 14, ['#ff6a1f', GOLD]));
      at(ctx, spot.x, spot.y + y, e * 0.15, () => {
        const squash = s < 0 ? 0 : Math.max(0, 1 - s / 0.12);
        ctx.scale(1 + 0.3 * squash, 1 - 0.3 * squash);
        paw(ctx, 38);
      });
    }
  });
  // what comes up out of the ground, and what comes down after it
  const boom = a.at - BEAR.at[2];
  if (boom > 0) {
    for (let i = 0; i < 26; i++) {
      const s = boom - chance(i) * 0.35;
      if (s < 0 || s > 1.3) continue;
      const x = MID.x + (chance(i + 3) - 0.5) * 230 + (chance(i + 6) - 0.5) * 120 * s;
      const y = MID.y - (150 + chance(i + 9) * 110) * s + 190 * s * s;
      ctx.globalAlpha = clamp((1.3 - s) / 0.3);
      at(ctx, x, y, a.t * 8 + i, () => star(ctx, 6 + chance(i + 2) * 8, 7, [RED, '#ff8a2a', '#ffe27a']));
    }
    for (let i = 0; i < 16; i++) {
      const s = boom - 0.15 - chance(i + 31) * 0.6;
      if (s < 0) continue;
      const floor = 24 + ((i * 7) % 16) * 6;
      // falls, then bounces lower each time
      const fall = -70 + 420 * s * s;
      const hit = Math.sqrt((floor + 70) / 420);
      const y = s < hit ? fall : floor - Math.abs(Math.sin((s - hit) * 7)) * 34 * Math.exp(-(s - hit) * 1.8);
      ctx.globalAlpha = a.fin < 0 ? 1 : clamp((FIN - a.fin) / 0.3);
      at(ctx, 8 + (i / 15) * (TABLE_W - 16), y, Math.sin(a.t * 12 + i) * 0.3, () => put(ctx, 'bear', 34));
    }
  }
  if (a.fin >= 0) finale(ctx, a, '熊', MID, MID, [RED, GOLD, '#2a0d08', '#ff8a2a']);
  ctx.restore();
}

// ── what the engine calls ───────────────────────────────────────────
// ── Dragon: northern lights, a parade and a very long lunch ─────────
const CHOMP = ['CHOMP!', 'YUM!', 'GULP!', 'MORE!', 'BURP!'];
/** A flat scroll of a cloud, `w` cm wide. */
function cloud(ctx: Ctx, w: number, fill: string, edge: string) {
  ctx.fillStyle = fill;
  ctx.strokeStyle = edge;
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.moveTo(-w * 0.5, w * 0.12);
  for (const [x, y, r] of [[-0.36, 0.02, 0.14], [-0.14, -0.08, 0.18], [0.14, -0.05, 0.16], [0.36, 0.03, 0.13]]) ctx.arc(x * w, y * w, r * w, Math.PI, 0);
  ctx.lineTo(w * 0.5, w * 0.12);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  for (const [x, y, r] of [[-0.14, -0.06, 0.1], [0.15, -0.03, 0.09]]) {
    ctx.beginPath();
    for (let i = 0; i <= 14; i++) ctx.lineTo(x * w + Math.cos(i * 0.6) * r * w * (1 - i / 16), y * w + Math.sin(i * 0.6) * r * w * (1 - i / 16));
    ctx.stroke();
  }
}
function lantern(ctx: Ctx, r: number) {
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 0.6;
  ctx.fillStyle = RED;
  ctx.beginPath();
  ctx.moveTo(0, -r * 2);
  ctx.lineTo(0, r * 1.9);
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 1.15, r, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 0.5, r, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = GOLD;
  ctx.fillRect(-r * 0.5, -r * 1.15, r, r * 0.25);
  ctx.fillRect(-r * 0.5, r * 0.9, r, r * 0.25);
}
/** What the dragon is after. `left`: the share of its time it still has. */
export function drawPearl(ctx: Ctx, p: Pt, t: number, left: number) {
  ctx.save();
  ctx.translate(p.x, p.y);
  for (let i = 0; i < 7; i++) {
    // flames, always upwards
    const s = (t * 1.7 + i / 7) % 1;
    ctx.globalAlpha = 0.85 * (1 - s);
    ctx.fillStyle = i % 2 ? '#ff7a3c' : GOLD;
    ctx.beginPath();
    ctx.arc(Math.sin(i * 2.4 + t * 6) * 3 * (1 - s), -s * 13, 3.4 * (1 - s) + 0.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.fillStyle = PAPER;
  ctx.strokeStyle = '#58c7e8';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(0, 0, 3.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.arc(0, 0, 8, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = left < 0.25 ? RED : GOLD;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(0, 0, 8, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * left);
  ctx.stroke();
  ctx.restore();
}
/** How long it is after `n` balls, in cm. */
export const dragonLength = (n: number) => 55 + 8 * n;

/** The bang takes the scenery with it. */
const northern = (a: Act) => clamp(a.at / 0.3) * (a.boom < 0 ? 1 : clamp(1 - a.boom / 0.1));

function dragonUnder(ctx: Ctx, a: Act) {
  const k = northern(a);
  if (k <= 0) return;
  cloth(ctx, () => {
    ctx.globalAlpha = k;
    ctx.fillStyle = '#10163c';
    ctx.fillRect(0, 0, TABLE_W, TABLE_H);
    // the northern lights
    ['#1f7a78', '#2fae8c', '#6a49b8', '#2a6fb0', '#3fc79a'].forEach((c, j) => {
      const y = (x: number) => 14 + j * 23 + Math.sin(x * 0.035 + a.t * (0.9 + j * 0.2) + j * 2) * 13 + Math.sin(x * 0.09 - a.t * 2 + j) * 4;
      ctx.globalAlpha = k * 0.5;
      ctx.fillStyle = c;
      ctx.beginPath();
      for (let x = 0; x <= TABLE_W; x += 6) ctx.lineTo(x, y(x));
      for (let x = TABLE_W; x >= 0; x -= 6) ctx.lineTo(x, y(x + 30) + 17 + 6 * Math.sin(x * 0.2 + a.t * 3));
      ctx.closePath();
      ctx.fill();
    });
    ctx.globalAlpha = k;
    for (let i = 0; i < 5; i++) {
      const w = 44 + chance(i + 9) * 40;
      const x = mod(chance(i) * 400 + a.t * (14 + chance(i + 3) * 26), TABLE_W + 100) - 50;
      at(ctx, x, 14 + i * 26, 0, () => cloud(ctx, w, i % 2 ? '#28336e' : '#34428a', 'rgba(255,211,77,0.55)'));
    }
    if (a.eaten) {
      ctx.globalAlpha = k * 0.55;
      at(ctx, MID.x, MID.y + 5, -0.05, () => shout(ctx, `${a.eaten}`, 105 * (1 + 0.25 * Math.exp(-a.gulp * 9)), PAPER));
    }
  });
}

/** The dragon, the lanterns and the monks go everywhere. */
function bang(ctx: Ctx, a: Act) {
  const s = a.boom;
  ctx.save();
  if (s < 0.75) {
    // a ball of fire
    ctx.globalAlpha = clamp((0.75 - s) / 0.4);
    at(ctx, MID.x, MID.y, a.t, () => star(ctx, 135 * out(s / 0.3), 17, [RED, '#ff8a2a', GOLD]));
  }
  ctx.globalAlpha = 1;
  rings(ctx, MID, s, [PAPER, GOLD, '#ff7a3c'], 260);
  const far = 1 + 5 * s;
  ctx.globalAlpha = clamp((1.1 - s) / 0.4);
  for (let i = 0; i < 26; i++) {
    const q = i * 2.4;
    const l = (22 + 50 * chance(i)) * far;
    at(ctx, MID.x + Math.cos(q) * l, MID.y + Math.sin(q) * l * 0.7, s * (chance(i + 5) - 0.5) * 30, () => (i % 2 ? lantern(ctx, 8) : put(ctx, i % 4 ? 'drunk' : 'monk', 26)));
  }
  // and it leaves through the roof
  if (s < 0.9) {
    const big = 0.55 + 7 * s * s;
    const coil = Array.from({ length: 90 }, (_, i) => ({ x: Math.cos(i * 0.12 + a.t * 9) * (90 - i * 0.7), y: Math.sin(i * 0.12 + a.t * 9) * (55 - i * 0.4) }));
    const [p, o] = [coil[89], coil[88]];
    ctx.globalAlpha = clamp((0.9 - s) / 0.35);
    at(ctx, MID.x, MID.y, s * 2, () => {
      ctx.scale(big, big);
      const face = { ...p, a: Math.atan2(p.y - o.y, p.x - o.x) };
      drawSerpent(ctx, spine(coil, face, 900), face, a.t);
    });
  }
  ctx.globalAlpha = clamp((1.3 - s) / 0.3);
  at(ctx, MID.x, MID.y, -0.1, () => shout(ctx, 'BOOM!', 78 * pop(s, 0.18), GOLD));
  if (s < 0.2) {
    ctx.globalAlpha = 0.85 * (1 - s / 0.2);
    ctx.fillStyle = '#fff';
    ctx.fillRect(-400, -400, 1100, 1000);
  }
  ctx.restore();
}

function dragonOver(ctx: Ctx, a: Act) {
  const h = a.head;
  if (!h) return;
  if (a.boom >= 0) return bang(ctx, a);
  const k = northern(a);
  ctx.save();
  // lanterns over the rails
  if (k > 0)
    for (let i = 0; i < 18; i++) {
      ctx.globalAlpha = k;
      const top = i < 9;
      at(ctx, 14 + (i % 9) * 28.2, top ? -9 : TABLE_H + 9, Math.sin(a.t * 5 + i) * 0.3, () => lantern(ctx, 6 + Math.sin(a.t * 14 + i * 2)));
    }
  // it snows sideways
  ctx.fillStyle = '#fff';
  ctx.globalAlpha = Math.max(0, k) * 0.8;
  ctx.beginPath();
  for (let i = 0; i < 60; i++) {
    const r = 0.5 + chance(i + 30) * 0.9;
    ctx.rect(mod(chance(i) * 300 - a.t * (30 + chance(i + 5) * 50), TABLE_W + 40) - 20, mod(chance(i + 60) * 170 + a.t * (14 + chance(i + 9) * 22), TABLE_H + 30) - 15, r * 1.6, r * 1.6);
  }
  ctx.fill();
  if (a.fin >= 0) {
    finale(ctx, a, '龙', MID, { x: 40, y: 44 }, [GOLD, '#3fc79a', RED, '#6a49b8']);
    // it coils up over the whole table, and looks at you
    const s = clamp(a.fin / 0.45);
    const turn = a.t * 5;
    const coil = Array.from({ length: 150 }, (_, i) => {
      const q = i / 149;
      return { x: MID.x + Math.cos(turn + q * 15) * (118 - 92 * q) * out(s), y: MID.y + Math.sin(turn + q * 15) * (62 - 44 * q) * out(s) };
    });
    const [p, o] = [coil[149], coil[148]];
    const face = { ...p, a: Math.atan2(p.y - o.y, p.x - o.x) };
    ctx.translate(MID.x, MID.y);
    const tight = 1 - 0.45 * clamp((a.fin - DRAGON.coil + 0.35) / 0.35) ** 2; // it draws itself in before the bang
    ctx.scale(tight, tight);
    ctx.translate(-MID.x, -MID.y);
    drawSerpent(ctx, spine(coil, face, 1200), face, a.t, [0.4, 0.9, 1.6, 2.4, 3.3].map((g) => g + a.fin));
    at(ctx, 128, TABLE_H - 16, -0.05, () => shout(ctx, a.eaten ? `${a.eaten} BALL${a.eaten > 1 ? 'S' : ''} EATEN!` : 'STILL HUNGRY', 27 * pop(a.fin - 0.25), PAPER));
    return ctx.restore();
  }
  ctx.globalAlpha = 1;
  const rings = spine(a.flight, h, dragonLength(a.eaten));
  // carried by monks, like at new year, who cannot keep up
  for (let i = 6; i < rings.length; i += 6) {
    const p = rings[i];
    at(ctx, p.x, p.y + 15 - Math.abs(Math.sin(a.t * 15 + i)) * 4, Math.sin(a.t * 15 + i) * 0.25, () => {
      ctx.scale(Math.cos(p.a) < 0 ? -1 : 1, 1);
      put(ctx, i % 12 ? 'monk' : 'drunk', 21);
    });
  }
  if (a.at < 0) at(ctx, h.x, h.y, a.t * 3, () => star(ctx, 26 * pop(a.at + 1), 12, [GOLD, '#ff7a3c', PAPER])); // it comes out of the cue ball
  const grow = a.at < 0 ? pop(a.at + 0.8) : 1;
  ctx.save();
  ctx.translate(h.x, h.y);
  ctx.scale(grow, grow);
  ctx.translate(-h.x, -h.y);
  drawSerpent(ctx, rings, h, a.t, a.hits.map((q) => q.s));
  ctx.restore();
  for (const q of a.hits) {
    if (q.s > 0.55 || chance(q.x * 3 + q.y) > 0.2) continue; // not at every ball, or nobody could read them
    ctx.globalAlpha = clamp((0.55 - q.s) / 0.2);
    at(ctx, q.x, q.y - 14 - q.s * 22, (chance(q.x) - 0.5) * 0.6, () => shout(ctx, CHOMP[Math.floor(chance(q.x + q.y) * CHOMP.length)], 11 * pop(q.s, 0.12), GOLD));
  }
  ctx.globalAlpha = 1;
  drawPearl(ctx, a.pearl, a.t, 1 - clamp(a.at / DRAGON.secs));
  ctx.restore();
}

const SHOWS = {
  monkey: [monkeyUnder, monkeyOver],
  scorpion: [scorpionUnder, scorpionOver],
  cow: [cowUnder, cowOver],
  kick: [kickUnder, kickOver],
  bear: [bearUnder, bearOver],
  dragon: [dragonUnder, dragonOver],
} satisfies Partial<Record<MoveId, [(ctx: Ctx, a: Act) => void, (ctx: Ctx, a: Act) => void]>>;

/** Between the cloth and the balls. */
export const wildUnder = (ctx: Ctx, move: keyof typeof SHOWS, a: Act) => SHOWS[move][0](ctx, a);
/** Over the balls. */
export const wildOver = (ctx: Ctx, move: keyof typeof SHOWS, a: Act) => SHOWS[move][1](ctx, a);

/** The camera: closer the longer it goes on, with a kick at each blow. */
export function wildCam(move: keyof typeof SHOWS, a: Act): { zoom: number; turn: number } {
  if (a.at < 0) return { zoom: 1, turn: 0 };
  const blow = (s: number, power: number) => (s < 0 ? 0 : power * Math.exp(-s * 6));
  const k = move === 'cow' ? COW_K(a) : shown(a);
  if (move === 'dragon') return { zoom: 1 + blow(a.fin, 0.12) + blow(a.boom, 0.25), turn: 0 }; // it is led by hand, so the table stays where it is
  let zoom = blow(a.fin, 0.14);
  if (move === 'kick') zoom += blow(a.at, 0.16);
  if (move === 'bear') zoom += quakes(a.at).n ? blow(quakes(a.at).since, 0.12) : 0;
  if (move === 'cow' && a.cow) zoom += blow(a.cow.t, 0.14) + blow(a.cow.t - COW_SHOW.land, 0.18);
  if (move === 'scorpion') zoom += 0.04 * Math.exp(-a.gulp * 7);
  return { zoom: 1 + (0.03 + zoom) * k, turn: Math.sin(a.t * 2.1) * (move === 'monkey' || move === 'scorpion' ? 0.035 : 0.018) * k };
}
