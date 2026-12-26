import { BALL_R, POCKETS, TABLE_H, TABLE_W } from './config';
import { BEAR, FLASH, flashAt, SCORPION, SWAY } from './physics';
import type { Pt } from './types';

/**
 * How the Wuxia moves look on the table. Nothing here touches the balls' real positions.
 * Everything is drawn in cm: the engine has moved and scaled the canvas to the table.
 */
type Ctx = CanvasRenderingContext2D;

export const OPEN = 1.15; // seconds the table holds still under the name

const GOLD = '#ffd34d';
const INK = '#10102a';
const PAPER = '#fff3da';

// ── pictures, made by docs/superpowers/specs/wuxia-assets/build.mjs ─
const SPRITES = ['lion', 'bear', 'scorpion', 'monkey', 'cow', 'foot', 'dragon-head', 'dragon-jaw', 'monk', 'monk-a', 'monk-b', 'drunk', 'drunk-a', 'drunk-b'] as const;
const sprites: Partial<Record<(typeof SPRITES)[number], HTMLCanvasElement>> = {};
let asked = false;

/** Drawn once to a bitmap, as painting an svg every frame is slow. */
export function loadArt() {
  if (asked) return;
  asked = true;
  BLUES.forEach((_, n) => scales(n));
  for (const name of SPRITES) {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = img.naturalWidth * 2;
      c.height = img.naturalHeight * 2;
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
      sprites[name] = c;
    };
    img.src = `${import.meta.env.BASE_URL}wuxia/on-${name}.svg`;
  }
}

/** A picture `w` cm wide with the point (ax, ay) of it, as shares of its size, at 0 0. */
export function put(ctx: Ctx, name: (typeof SPRITES)[number], w: number, ax = 0.5, ay = 0.5) {
  const c = sprites[name];
  if (!c) return;
  const h = (w * c.height) / c.width;
  ctx.drawImage(c, -w * ax, -h * ay, w, h);
}

export const clamp = (v: number) => Math.max(0, Math.min(1, v));
export const out = (v: number) => 1 - (1 - clamp(v)) ** 3;

/** Flash Step: a black hole lying on the cloth, `k` open. */
export function drawHole(ctx: Ctx, p: Pt, k: number, t: number) {
  if (k <= 0) return;
  ctx.save();
  ctx.translate(p.x, p.y);
  const r = BALL_R * 2.6 * k;
  for (const [q, c] of [[1.25, '#58b7c9'], [1, '#f0b63a'], [0.8, '#0f1033']] as const) {
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.ellipse(0, 0, r * q, r * q * 0.62, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = PAPER;
  ctx.lineWidth = 0.5;
  ctx.lineCap = 'round';
  ctx.scale(1, 0.6);
  for (let i = 0; i < 4; i++) {
    const a = t * 7 + (i * Math.PI) / 2;
    ctx.beginPath();
    ctx.arc(0, 0, r * (0.55 + (i % 2) * 0.35), a, a + 1);
    ctx.stroke();
  }
  ctx.restore();
}

// ── Flash Step, seconds after OPEN ──────────────────────────────────
const CYAN = '#7fe3f2';
const RED = '#f0506e';
/** The same "random" number for the same n, so nothing jumps about between frames. */
export const chance = (n: number) => {
  const v = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
};
/** Night falls over the table, and lifts after the burst. */
const night = (m: number) => clamp(m / 0.3) * clamp((FLASH.out - m) / (FLASH.out - FLASH.burst));
const burst = (m: number) => m - FLASH.burst;

/** How close the camera is: in with the hole, and a kick when it bursts. */
export const flashZoom = (m: number) => 1 + 0.07 * night(m) + (burst(m) > 0 ? 0.16 * Math.exp(-burst(m) * 7) * clamp((FLASH.out - m) * 5) : 0.1 * clamp((m - FLASH.secs) / 0.2));

/** The cloth is gone: stars, and the lane torn open from `from` to where the hole is now. */
export function drawRift(ctx: Ctx, from: Pt, now: Pt, m: number, t: number) {
  const dark = night(m);
  if (dark <= 0) return;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, TABLE_W, TABLE_H);
  ctx.clip();
  ctx.globalAlpha = dark * 0.82;
  ctx.fillStyle = '#0a0b2e';
  ctx.fillRect(0, 0, TABLE_W, TABLE_H);
  // stars, dragged towards the hole
  for (let i = 0; i < 110; i++) {
    const [x, y] = [chance(i) * TABLE_W, chance(i + 500) * TABLE_H];
    const pull = 0.12 + 0.88 * ((t * (0.25 + chance(i + 900) * 0.5) + chance(i + 40)) % 1) ** 2;
    const [sx, sy] = [x + (now.x - x) * pull, y + (now.y - y) * pull];
    ctx.globalAlpha = dark * (1 - pull) * 1.1;
    ctx.strokeStyle = [PAPER, CYAN, GOLD][i % 3];
    ctx.lineWidth = 0.4 + chance(i + 77) * 0.7;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx - (now.x - x) * 0.06 * pull, sy - (now.y - y) * 0.06 * pull);
    ctx.stroke();
  }
  // the tear
  const l = Math.hypot(now.x - from.x, now.y - from.y);
  const wide = FLASH.reach * (1 - clamp(burst(m) / 0.35));
  if (l > 1 && wide > 0) {
    ctx.globalAlpha = 1;
    ctx.translate(from.x, from.y);
    ctx.rotate(Math.atan2(now.y - from.y, now.x - from.x));
    const edge = () => {
      ctx.beginPath();
      ctx.moveTo(-wide, 0);
      const n = Math.ceil(l / 7);
      for (const side of [-1, 1])
        for (let i = 0; i <= n; i++) {
          const k = side < 0 ? i : n - i;
          ctx.lineTo((k / n) * l, side * wide * (0.72 + 0.4 * chance(k * 2 + side + Math.floor(t * 14) * 31)));
        }
      ctx.closePath();
    };
    edge();
    for (const [w, c] of [[6, RED], [4, GOLD], [1.8, PAPER]] as const) {
      ctx.strokeStyle = c;
      ctx.lineWidth = w;
      ctx.lineJoin = 'miter';
      ctx.stroke();
    }
    ctx.fillStyle = '#04041a';
    ctx.fill();
    ctx.clip();
    for (let i = 0; i < 46; i++) {
      const x = l + 10 - ((chance(i) * (l + 40) + t * (160 + 260 * chance(i + 9))) % (l + 40));
      ctx.strokeStyle = [CYAN, '#8a5bd6', PAPER, GOLD, RED][i % 5];
      ctx.globalAlpha = 0.85;
      ctx.lineWidth = 0.5 + chance(i + 60) * 1.4;
      ctx.beginPath();
      ctx.moveTo(x, (chance(i + 200) * 2 - 1) * wide);
      ctx.lineTo(x + 14 + chance(i + 7) * 22, (chance(i + 200) * 2 - 1) * wide);
      ctx.stroke();
    }
  }
  ctx.restore();
}

/** The hole itself: arms of light winding into a black middle. It swells at the end of its way, then falls in on itself. */
export function drawVortex(ctx: Ctx, p: Pt, m: number, t: number) {
  const size = out(m / 0.35) * (19 + 4 * Math.sin(t * 23)) * (1 + 0.6 * clamp((m - FLASH.secs + 0.1) / 0.1)) * (1 - clamp((m - FLASH.secs) / (FLASH.burst - FLASH.secs)) ** 3);
  if (size <= 0.3 || burst(m) > 0) return;
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.lineCap = 'round';
  // light falling in
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2 + chance(i) * 0.2;
    const d = 1 - ((t * 2.6 + chance(i + 30)) % 1);
    ctx.globalAlpha = 0.8 * (1 - d);
    ctx.strokeStyle = [GOLD, CYAN, PAPER][i % 3];
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * size * (0.8 + d * 2.2), Math.sin(a) * size * (0.8 + d * 2.2));
    ctx.lineTo(Math.cos(a) * size * (0.9 + d * 2.9), Math.sin(a) * size * (0.9 + d * 2.9));
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  ctx.scale(1, 0.86);
  for (let i = 0; i < 10; i++) {
    const a0 = t * 9 + (i / 10) * Math.PI * 2;
    ctx.fillStyle = [CYAN, GOLD, RED, PAPER, '#8a5bd6'][i % 5];
    ctx.beginPath();
    for (let j = 0; j <= 12; j++) {
      const [a, r] = [a0 + j * 0.16, size * (1.35 - j * 0.065)];
      ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    for (let j = 12; j >= 0; j--) {
      const [a, r] = [a0 + j * 0.16 + 0.42 * (j / 12), size * (1.35 - j * 0.065) * 0.94];
      ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.fill();
  }
  for (const [q, c] of [[0.72, GOLD], [0.64, PAPER], [0.58, '#030312']] as const) {
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.arc(0, 0, size * q, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/** Lightning jumping off the hole while it travels. */
export function drawBolts(ctx: Ctx, p: Pt, m: number, t: number) {
  if (m < 0.12 || m > FLASH.secs + 0.1) return;
  const beat = Math.floor(t * 15);
  ctx.save();
  ctx.lineJoin = 'miter';
  for (let i = 0; i < 5; i++) {
    const a = chance(beat * 7 + i) * Math.PI * 2;
    const l = 30 + chance(beat * 3 + i) * 34;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    for (let j = 1; j <= 6; j++) {
      const off = j < 6 ? (chance(beat * 13 + i * 17 + j) - 0.5) * 13 : 0;
      ctx.lineTo(p.x + Math.cos(a) * ((l * j) / 6 + 8) - Math.sin(a) * off, p.y + Math.sin(a) * ((l * j) / 6 + 8) + Math.cos(a) * off);
    }
    ctx.strokeStyle = i % 2 ? CYAN : GOLD;
    ctx.lineWidth = 2.4;
    ctx.stroke();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 0.9;
    ctx.stroke();
  }
  ctx.restore();
}

/** The monk going from side to side ahead of the hole, still standing everywhere he has just been. */
export function drawDodger(ctx: Ctx, a: Pt, b: Pt, m: number, t: number) {
  const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const [ux, uy] = [(b.x - a.x) / l, (b.y - a.y) / l];
  const way = ux < 0 ? -1 : 1;
  /** Where he is at `s` steps, whole numbers being the stops. */
  const spot = (s: number): Pt => {
    const n = Math.floor(s);
    const side = (q: number) => (q % 2 ? 1 : -1) * 20;
    const off = side(n) + (side(n + 1) - side(n)) * (s - n);
    return { x: a.x + (ux * l * s) / FLASH.steps - uy * off, y: a.y + (uy * l * s) / FLASH.steps + ux * off };
  };
  const him = (p: Pt, name: 'monk' | 'monk-a' | 'monk-b', wide: number, alpha: number, turn = 0) => {
    ctx.save();
    ctx.globalAlpha = Math.max(0, alpha);
    ctx.translate(p.x, p.y - wide * 0.3);
    ctx.rotate(turn);
    ctx.scale(way, 1);
    put(ctx, name, wide);
    ctx.restore();
  };
  if (burst(m) < 0) {
    const s = flashAt(m) * FLASH.steps;
    const done = Math.ceil(s - 1e-6);
    for (let n = 0; n < done; n++) him(spot(n), n % 2 ? 'monk-a' : 'monk-b', 62, 0.75 - (s - n) * 0.13);
    if (s % 1) for (const back of [0.45, 0.3, 0.15]) him(spot(Math.max(0, s - back)), back === 0.3 ? 'monk-a' : 'monk-b', 62, 0.5);
    // at the end the hole takes him too
    const gone = clamp((m - FLASH.secs) / (FLASH.burst - FLASH.secs));
    const p = spot(s);
    him({ x: p.x + (b.x - p.x) * gone, y: p.y + (b.y - p.y) * gone }, 'monk', 62 * out(m / 0.25) * (1 - gone) + 0.1, 1, gone * 9 + Math.sin(t * 40) * 0.03);
    return;
  }
  // and spits out a crowd of him
  const k = burst(m) / 0.75;
  if (k >= 1) return;
  for (let i = 0; i < 10; i++) {
    const at = (i / 10) * Math.PI * 2 + 0.3;
    const d = 14 + out(k) * 125;
    him({ x: b.x + Math.cos(at) * d, y: b.y + Math.sin(at) * d * 0.75 }, i % 2 ? 'monk-a' : 'monk-b', 26 + 44 * k, 1.1 - k, (i % 2 ? 1 : -1) * k * 2.5);
  }
}

/** The burst, under the balls: rays over the whole room, rings, and the word itself on the cloth. */
export function drawBlast(ctx: Ctx, p: Pt, m: number, t: number) {
  const s = burst(m);
  if (s < 0) return;
  ctx.save();
  ctx.translate(p.x, p.y);
  const n = 32;
  ctx.globalAlpha = 0.9 * (1 - clamp(s / 0.65));
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + t * 0.5; // slow, so the colours do not strobe
    const r = 340 * out(s / 0.18);
    ctx.fillStyle = [GOLD, RED, PAPER, CYAN][i % 4];
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    ctx.lineTo(Math.cos(a + 0.12) * r, Math.sin(a + 0.12) * r);
    ctx.fill();
  }
  for (let i = 0; i < 4; i++) {
    const k = clamp((s - i * 0.09) / 0.6);
    if (!k || k === 1) continue;
    ctx.globalAlpha = 1 - k;
    ctx.strokeStyle = [PAPER, GOLD, CYAN, RED][i];
    ctx.lineWidth = 9 * (1 - k) + 0.5;
    ctx.beginPath();
    ctx.arc(0, 0, 170 * out(k), 0, Math.PI * 2);
    ctx.stroke();
  }
  // down comes the cue ball
  const hit = clamp((m - FLASH.land) / (FLASH.out - FLASH.land));
  if (hit) {
    ctx.globalAlpha = 1 - hit;
    ctx.strokeStyle = PAPER;
    ctx.lineWidth = 3 * (1 - hit) + 0.3;
    ctx.beginPath();
    ctx.ellipse(0, 0, 34 * out(hit), 24 * out(hit), 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
  stamp(ctx, '闪', { x: TABLE_W / 2 + (p.x < TABLE_W / 2 ? 45 : -45), y: TABLE_H / 2 }, 96, s, clamp((FLASH.out - m) / 0.35));
}

/** A word slammed on the table `s` seconds ago. */
export function stamp(ctx: Ctx, word: string, p: Pt, size: number, s: number, alpha: number) {
  if (s <= 0) return;
  ctx.save();
  ctx.globalAlpha = clamp(s / 0.06) * alpha;
  ctx.translate(p.x, p.y);
  ctx.rotate(-0.1);
  ctx.font = `${size * (1 + 1.6 * (1 - out(s / 0.2)))}px Brush, serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 7;
  ctx.strokeText(word, 0, 0);
  ctx.fillStyle = GOLD;
  ctx.fillText(word, 0, 0);
  ctx.restore();
}

/** One white blink as it bursts, over everything. */
export function drawBlink(ctx: Ctx, m: number) {
  const s = burst(m);
  if (s < 0 || s > 0.22) return;
  ctx.save();
  ctx.globalAlpha = 0.8 * (1 - s / 0.22);
  ctx.fillStyle = PAPER;
  ctx.fillRect(-400, -400, 1100, 1000);
  ctx.restore();
}

/** What Flash Step will take: the lane between its holes, and the balls in it. */
export function drawSweep(ctx: Ctx, a: Pt, b: Pt, balls: Pt[]) {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(127,216,232,0.24)';
  ctx.lineWidth = FLASH.reach * 2;
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.stroke();
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 0.7;
  for (const o of balls) {
    ctx.beginPath();
    ctx.arc(o.x, o.y, BALL_R * 1.4, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

/** Scorpion behind its pocket, claws over the edge, and how far it reaches. `hot` while balls are rolling. */
export function drawScorpion(ctx: Ctx, pocketId: number, t: number, hot: boolean, alpha = 1) {
  const p = POCKETS[pocketId];
  const a = Math.atan2(TABLE_H / 2 - p.y, TABLE_W / 2 - p.x);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, TABLE_W, TABLE_H);
  ctx.clip();
  ctx.translate(p.x, p.y);
  ctx.fillStyle = 'rgba(232,118,42,0.12)';
  ctx.strokeStyle = 'rgba(255,170,90,0.6)';
  ctx.lineWidth = 0.7;
  ctx.setLineDash([3, 2]);
  ctx.beginPath();
  ctx.arc(0, 0, SCORPION.radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.setLineDash([]);
  if (hot)
    for (let i = 0; i < 3; i++) {
      const k = 1 - ((t * 0.8 + i / 3) % 1); // rings closing in
      ctx.strokeStyle = `rgba(232,118,42,${0.55 * (1 - k)})`;
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.arc(0, 0, SCORPION.radius * k, 0, Math.PI * 2);
      ctx.stroke();
    }
  ctx.restore();
  ctx.translate(p.x, p.y);
  ctx.rotate((p.type === 'side' ? Math.PI / 2 : a) - Math.PI / 2 + (p.type === 'side' && p.y > 0 ? Math.PI : 0) + Math.sin(t * (hot ? 9 : 3)) * 0.05);
  put(ctx, 'scorpion', 26, 0.5, 0.72);
  ctx.restore();
}

// ── Shake the Head, seconds after OPEN ──────────────────────────────
/** Lightning brings more lions at each of `acts`. The great wave sets off at `wave` and breaks at `crash`. */
export const SEA = { acts: [1.9, 3.8], wave: 4.6, crash: 5.3, beat: 0.32 };
const BLUES = ['#0e3a63', '#124b78', '#0b2f55'];
const FOAM = '#8fd0dc';
export const mod = (v: number, n: number) => ((v % n) + n) % n;
/** The sea comes in, and has run off as the table comes level. */
export const flood = (m: number) => clamp(m / 0.35) * clamp((SWAY.secs - m) / 0.4);

const SCALE = 28; // cm wide
const ROW_H = 45;
const rows: HTMLCanvasElement[] = [];
/** One row of the sea in one of the blues. Painted once, as hundreds of arcs a frame make it stutter. */
function scales(n: number) {
  if (rows[n]) return rows[n];
  const c = document.createElement('canvas');
  const px = 6;
  c.width = (TABLE_W + SCALE * 2) * px;
  c.height = ROW_H * px;
  const g = c.getContext('2d')!;
  g.scale(px, px);
  g.translate(0, SCALE / 2 + 1);
  g.fillStyle = BLUES[n];
  g.strokeStyle = FOAM;
  for (let x = SCALE / 2; x < TABLE_W + SCALE * 2; x += SCALE) {
    g.globalAlpha = 1;
    g.beginPath();
    g.arc(x, 0, SCALE / 2, Math.PI, 0);
    g.fill();
    g.fillRect(x - SCALE / 2 - 0.1, -0.1, SCALE + 0.2, 30);
    g.globalAlpha = 0.55;
    for (const [r, w] of [[SCALE / 2, 1], [SCALE / 3.2, 0.6], [SCALE / 7, 0.6]]) {
      g.lineWidth = w;
      g.beginPath();
      g.arc(x, 0, r, Math.PI, 0);
      g.stroke();
    }
  }
  return (rows[n] = c);
}

/** The cloth is a sea in a storm. It runs with `flow`, and piles up against the rails it is tipped to. */
export function drawSea(ctx: Ctx, lean: Pt, flow: Pt, m: number, t: number) {
  const k = flood(m);
  if (k <= 0) return;
  ctx.save();
  ctx.globalAlpha = 0.45 * k;
  ctx.fillStyle = '#060d1f';
  ctx.fillRect(-400, -400, 1100, 1000);
  ctx.beginPath();
  ctx.rect(0, 0, TABLE_W, TABLE_H);
  ctx.clip();
  ctx.globalAlpha = k;
  // rows of scales, each over the one behind it
  const h = 12;
  for (let i = -1; i < TABLE_H / h + 2; i++) {
    const row = i - Math.floor(flow.y / h);
    const y = i * h + mod(flow.y, h) + Math.sin(t * 3.4 + row * 1.3) * 3;
    const x = mod(flow.x + mod(row, 2) * (SCALE / 2) + Math.sin(t * 2 + row) * 4, SCALE) - SCALE * 1.5;
    ctx.drawImage(scales(mod(row, 3)), x, y - SCALE / 2 - 1, TABLE_W + SCALE * 2, ROW_H);
  }
  // piled up on the low side
  for (const [nx, ny, len] of [[1, 0, TABLE_H], [-1, 0, TABLE_H], [0, 1, TABLE_W], [0, -1, TABLE_W]]) {
    const high = (lean.x * nx + lean.y * ny) * 24;
    if (high < 2) continue;
    ctx.save();
    ctx.translate(TABLE_W / 2 + (nx * TABLE_W) / 2, TABLE_H / 2 + (ny * TABLE_H) / 2);
    ctx.rotate(Math.atan2(-ny, -nx) - Math.PI / 2); // y now points in from the rail
    crest(ctx, len, high, t, '#1c6a9c', 11);
    crest(ctx, len, high * 0.55, t * 1.3 + 5, '#58b7c9', 8);
    ctx.restore();
  }
  ctx.restore();
}

/** Water `high` deep along a rail, with claws of foam. */
function crest(ctx: Ctx, len: number, high: number, t: number, color: string, r: number) {
  ctx.beginPath();
  ctx.moveTo(-len / 2 - r, -6);
  for (let x = -len / 2, i = 0; x <= len / 2 + r; x += r * 1.7, i++) ctx.arc(x + Math.sin(t * 5 + i) * 2, high + Math.sin(t * 7 + i * 1.9) * 4 - r, r, Math.PI - 0.5, 0.5, true);
  ctx.lineTo(len / 2 + r * 2, -6);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.strokeStyle = PAPER;
  ctx.lineWidth = 1.8;
  ctx.stroke();
}

/** Rain over the whole room, slanting with the table, and a bolt as each act starts. */
export function drawStorm(ctx: Ctx, lean: Pt, m: number, t: number) {
  const k = flood(m);
  if (k <= 0) return;
  ctx.save();
  ctx.strokeStyle = PAPER;
  ctx.lineCap = 'round';
  ctx.lineWidth = 0.5;
  ctx.globalAlpha = 0.4 * k;
  ctx.beginPath();
  for (let i = 0; i < 110; i++) {
    const fall = (chance(i) + t * (1.6 + chance(i + 50) * 0.8)) % 1;
    const y = -60 + fall * (TABLE_H + 120);
    const x = -80 + chance(i + 300) * (TABLE_W + 160) + lean.x * fall * 90;
    ctx.moveTo(x, y);
    ctx.lineTo(x - lean.x * 9, y - 12);
  }
  ctx.stroke();
  SEA.acts.forEach((at, n) => {
    const s = m - at;
    if (s < 0 || s > 0.35) return;
    ctx.globalAlpha = 0.3 * (1 - s / 0.35);
    ctx.fillStyle = PAPER;
    ctx.fillRect(-400, -400, 1100, 1000);
    ctx.globalAlpha = 1 - s / 0.35;
    ctx.lineJoin = 'miter';
    for (const side of [-1, 1]) {
      ctx.beginPath();
      for (let j = 0; j <= 9; j++) ctx.lineTo(TABLE_W / 2 + side * (55 + n * 30) + (chance(j + n * 20 + side * 3) - 0.5) * 34, -70 + j * 22);
      for (const [w, c] of [[6, GOLD], [2.2, '#ffffff']] as const) {
        ctx.strokeStyle = c;
        ctx.lineWidth = w;
        ctx.stroke();
      }
    }
  });
  ctx.restore();
}

/** The monk keeping his feet on the cue ball, and the two others you see of him by now. */
export function drawRider(ctx: Ctx, cue: Pt, lean: Pt, m: number, t: number) {
  const k = out(m / 0.25) * clamp((SWAY.secs - m) / 0.25);
  if (k <= 0) return;
  const him = (name: 'drunk' | 'drunk-a' | 'drunk-b', dx: number, late: number) => {
    ctx.save();
    ctx.translate(cue.x + dx, cue.y - BALL_R * 0.6 - Math.abs(Math.sin((t - late) * 9)) * 3);
    ctx.rotate(-lean.x * 0.45 + Math.sin((t - late) * 6.5) * 0.3);
    put(ctx, name, 46 * k, 0.5, 0.8);
    ctx.restore();
  };
  const apart = 6 + 8 * clamp(m / SWAY.secs);
  ctx.save();
  ctx.globalAlpha = 0.6;
  him('drunk-a', Math.sin(t * 3) * apart, 0.12);
  him('drunk-b', -Math.sin(t * 3) * apart, 0.2);
  ctx.restore();
  him('drunk', 0, 0);
}

/** A lion comes up out of a pocket and shuts its mouth on the ball. `s` seconds since. */
export function drawBite(ctx: Ctx, pocket: Pt, s: number) {
  const k = out(s / 0.1) * clamp((0.6 - s) / 0.15);
  if (k <= 0) return;
  ctx.save();
  ctx.translate(pocket.x, pocket.y);
  ctx.rotate(Math.sin(s * 40) * 0.25);
  ctx.scale(k, k * (1 - 0.35 * Math.abs(Math.sin(s * 16))));
  put(ctx, 'lion', 42);
  ctx.restore();
}

/** The great wave, going the way `dir`, over everything. */
export function drawWave(ctx: Ctx, dir: Pt, m: number, t: number) {
  const k = (m - SEA.wave) / (SEA.crash - SEA.wave);
  if (k > 0 && k < 1.25) {
    ctx.save();
    ctx.translate(TABLE_W / 2, TABLE_H / 2);
    ctx.rotate(Math.atan2(dir.y, dir.x));
    ctx.translate(-230 + 340 * k, 0);
    ctx.globalAlpha = 0.95 * clamp((1.25 - k) / 0.25);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.4;
    ctx.lineJoin = 'round';
    for (const [back, color, r] of [[0, PAPER, 17], [9, '#58b7c9', 17], [22, '#1c6a9c', 19], [44, '#0e3a63', 22], [72, '#0b2f55', 24]] as const) {
      // each runs out into nothing behind
      const fade = ctx.createLinearGradient(-back - 95, 0, -back - 40, 0);
      fade.addColorStop(0, `${color}00`);
      fade.addColorStop(1, color);
      ctx.fillStyle = fade;
      ctx.beginPath();
      for (let y = -210, i = 0; y <= 210; y += r * 1.5, i++) ctx.arc(-back + Math.sin(i * 2.1 + t * 6) * 5 - r, y, r, -0.85, 0.85);
      ctx.stroke();
      ctx.lineTo(-back - 95, 230);
      ctx.lineTo(-back - 95, -230);
      ctx.fill();
    }
    // foam thrown ahead of it
    ctx.fillStyle = PAPER;
    for (let i = 0; i < 40; i++) {
      ctx.beginPath();
      ctx.arc(8 + ((chance(i) + t * 1.8) % 1) * 40, (chance(i + 60) - 0.5) * 380, 0.8 + chance(i + 90) * 2.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
  const s = m - SEA.crash;
  if (s > 0) stamp(ctx, '晃', { x: TABLE_W / 2, y: TABLE_H / 2 }, 110, s, clamp((SWAY.secs - m) / 0.2));
}

/** Two lions at the ends, four more along the sides, and then a whole parade round the rails. */
export function drawPack(ctx: Ctx, lean: Pt, m: number, t: number) {
  const lion = (x: number, y: number, w: number, since: number, beat: number, flip = 1) => {
    const k = out(since / 0.2) * (1 + 0.5 * clamp(1 - since / 0.35));
    if (since <= 0 || k <= 0) return;
    ctx.save();
    ctx.translate(x + lean.x * 6, y + lean.y * 14 - Math.abs(Math.sin(beat)) * w * 0.18);
    ctx.rotate(lean.x * 0.35 + Math.sin(beat) * 0.3);
    ctx.scale(flip * k, k * (1 + 0.1 * Math.sin(beat * 2)));
    put(ctx, 'lion', w);
    ctx.restore();
  };
  const b = (t * Math.PI) / SEA.beat / 2;
  if (m > SEA.acts[1]) {
    const round = 2 * (TABLE_W + TABLE_H);
    for (let i = 0; i < 18; i++) {
      let d = mod((i / 18) * round + t * 70, round);
      const at = [TABLE_W, TABLE_H, TABLE_W, TABLE_H].findIndex((l) => (d < l ? true : ((d -= l), false)));
      const [x, y] = [[d, -7], [TABLE_W + 7, d], [TABLE_W - d, TABLE_H + 7], [-7, TABLE_H - d]][Math.max(0, at)];
      lion(x, y, 19, m - SEA.acts[1] - i * 0.03, b * 2 + i, at > 1 ? -1 : 1);
    }
  }
  for (const [i, x, y] of [[0, 0.25, 0], [1, 0.75, 0], [2, 0.25, 1], [3, 0.75, 1]]) lion(TABLE_W * x, y ? TABLE_H + 4 : -4, 36, m - SEA.acts[0] - i * 0.06, b + i, x < 0.5 ? 1 : -1);
  lion(-5, TABLE_H / 2, 54, m + OPEN, b);
  lion(TABLE_W + 5, TABLE_H / 2, 54, m + OPEN, b + 1, -1);
}

/** The same with nothing moving fast: a lion at each end, looking the way the table leans. */
export function drawLions(ctx: Ctx, lean: Pt, t: number, k: number) {
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(side < 0 ? -6 : TABLE_W + 6, TABLE_H / 2 + lean.y * 22);
    ctx.rotate(lean.x * 0.35 + Math.sin(t * 8 + side) * 0.12);
    ctx.scale(-side * out(k * 3), out(k * 3));
    put(ctx, 'lion', 30);
    ctx.restore();
  }
}

/** A dial for the lean and the time left. */
export function drawLean(ctx: Ctx, lean: Pt, left: number) {
  const [x, y] = [TABLE_W / 2, TABLE_H / 2];
  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(16,16,42,0.45)';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.arc(x, y, 14, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(x, y, 14, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * clamp(left / SWAY.secs));
  ctx.stroke();
  ctx.fillStyle = GOLD;
  ctx.beginPath();
  ctx.arc(x + lean.x * 10, y + lean.y * 10, 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** Monkey: the line, and the monkey waiting at the end of it. */
export function drawThread(ctx: Ctx, path: Pt[], t: number, monkey: boolean) {
  if (path.length < 2) return;
  ctx.save();
  ctx.lineCap = ctx.lineJoin = 'round';
  for (const [w, c] of [[2.6, INK], [1.4, GOLD]] as const) {
    ctx.strokeStyle = c;
    ctx.lineWidth = w;
    ctx.beginPath();
    for (const p of path) ctx.lineTo(p.x, p.y);
    ctx.stroke();
  }
  if (monkey) {
    const end = path[path.length - 1];
    ctx.translate(end.x, end.y - 4);
    ctx.rotate(Math.sin(t * 10) * 0.15);
    put(ctx, 'monkey', 20);
  }
  ctx.restore();
}

/** Kick: `t` seconds from the boot meeting the ball. */
export function drawFoot(ctx: Ctx, ball: Pt, dir: Pt, t: number) {
  if (t < -0.35 || t > 0.5) return;
  const back = t < 0 ? 90 * (-t / 0.35) ** 2 : 90 * (t / 0.5) ** 2;
  ctx.save();
  ctx.translate(ball.x, ball.y);
  ctx.rotate(Math.atan2(dir.y, dir.x));
  if (dir.x < 0) ctx.scale(1, -1); // sole down
  ctx.translate(-BALL_R - back, 2);
  ctx.globalAlpha = clamp(3 - t * 6);
  put(ctx, 'foot', 72, 0.977, 0.64);
  ctx.restore();
}

/** Where the giant ball will roll. */
export function drawLane(ctx: Ctx, ball: Pt, dir: Pt, half: number) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, TABLE_W, TABLE_H);
  ctx.clip();
  ctx.translate(ball.x, ball.y);
  ctx.rotate(Math.atan2(dir.y, dir.x));
  const g = ctx.createLinearGradient(0, 0, 200, 0);
  g.addColorStop(0, 'rgba(255,211,77,0.28)');
  g.addColorStop(1, 'rgba(255,211,77,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, -half, 200, half * 2);
  ctx.restore();
}

/** Bear behind the table, `t` seconds in, negative while the name is up. */
export function drawBear(ctx: Ctx, t: number, still: boolean) {
  const up = out((t + 0.7) / 0.5) * (1 - clamp((t - BEAR.secs) / 0.5));
  if (up <= 0) return;
  const near = Math.min(...BEAR.at.map((at) => (t >= at ? t - at : 9)));
  const shake = still ? 0 : Math.max(0, 1 - near / 0.4);
  ctx.save();
  ctx.beginPath();
  ctx.rect(-30, -40, TABLE_W + 60, TABLE_H + 40);
  ctx.clip();
  ctx.translate(TABLE_W / 2 + Math.sin(t * 70) * 5 * shake, TABLE_H + 10 - 118 * up);
  ctx.rotate(Math.sin(t * 55) * 0.05 * shake);
  ctx.globalAlpha = 0.94;
  put(ctx, 'bear', 128, 0.5, 0);
  ctx.restore();
}

const CRACK: [number, number][] = [[-60, 58], [-16, 60], [20, 70], [38, 56], [70, 72], [92, 58], [120, 74], [148, 56], [176, 72], [206, 58], [232, 72], [270, 60], [320, 62]];
/** How far apart the two halves are, 0..1. */
export const rift = (t: number) => (t < BEAR.at[2] ? 0 : out((t - BEAR.at[2]) / 0.12) * (1 - clamp((t - 2.5) / 0.6) ** 2));
export const RIFT = 8; // cm each half moves
function crackY(x: number) {
  const i = Math.max(1, CRACK.findIndex((p) => p[0] >= x));
  const [a, b] = [CRACK[i - 1], CRACK[i]];
  return a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0]);
}
/** What sits on a half moves with it. */
export const riftShift = (p: Pt, k: number) => (k ? Math.max(-1, Math.min(1, (p.y - crackY(p.x)) / 6)) * RIFT * k : 0);

/** What shows between the halves, over whatever lies on the cloth. */
export function drawChasm(ctx: Ctx, k: number) {
  if (k <= 0) return;
  ctx.save();
  ctx.beginPath();
  ctx.rect(-14, -30, TABLE_W + 28, TABLE_H + 60);
  ctx.clip();
  for (const [w, c] of [[1.15, '#3a0d08'], [0.95, '#ff6a1f'], [0.45, '#ffe27a']] as const) {
    ctx.fillStyle = c;
    ctx.beginPath();
    for (const [x, y] of CRACK) ctx.lineTo(x, y - RIFT * k * w);
    for (const [x, y] of [...CRACK].reverse()) ctx.lineTo(x, y + RIFT * k * w);
    ctx.fill();
  }
  ctx.restore();
}

/** The table in two halves. `paint` draws all of it. */
export function drawSplit(ctx: Ctx, k: number, paint: () => void) {
  ctx.save();
  ctx.fillStyle = '#120e0b'; // the floor
  ctx.fillRect(-400, -400, 1100, 1000);
  ctx.restore();
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(0, side * RIFT * k);
    ctx.beginPath();
    for (const [x, y] of CRACK) ctx.lineTo(x, y);
    ctx.lineTo(400, side * 400);
    ctx.lineTo(-150, side * 400);
    ctx.clip();
    paint();
    ctx.restore();
  }
}

export const COW = { secs: 1.9, wide: 78 };
/** Cow, knocked off the far side of the mountain. More than half as big as the table, and never past its edge, so nobody misses it. */
export function drawCow(ctx: Ctx, from: Pt, dir: Pt, t: number) {
  if (t > COW.secs) return;
  ctx.save();
  const k = out(t / 0.25);
  ctx.globalAlpha = 1 - k;
  ctx.strokeStyle = PAPER;
  ctx.lineWidth = 1.4;
  for (const r of [16, 26, 36]) {
    ctx.beginPath();
    const a = Math.atan2(dir.y, dir.x);
    ctx.arc(from.x, from.y, r * k, a - 0.6, a + 0.6);
    ctx.stroke();
  }
  ctx.globalAlpha = clamp((COW.secs - t) * 3);
  const lift = Math.sin((t / COW.secs) * Math.PI) * 34;
  const inside = (v: number, max: number) => Math.min(max - 30, Math.max(30, v));
  ctx.translate(inside(from.x + dir.x * 65 * t, TABLE_W), inside(from.y + dir.y * 65 * t - lift, TABLE_H));
  ctx.rotate(((dir.x < 0 ? -1 : 1) * t * Math.PI * 2) / COW.secs);
  put(ctx, 'cow', COW.wide * out(t / 0.25 + 0.2));
  ctx.restore();
}

/** Gold tails behind the balls a move sent flying. */
export function drawTrails(ctx: Ctx, trails: Iterable<Pt[]>, wide = BALL_R) {
  ctx.save();
  ctx.fillStyle = '#ffd98a';
  ctx.globalAlpha = 0.8;
  for (const tail of trails) {
    if (tail.length < 3) continue;
    const l: Pt[] = [];
    const r: Pt[] = [];
    tail.forEach((p, i) => {
      const q = tail[Math.min(tail.length - 1, i + 1)];
      const o = tail[Math.max(0, i - 1)];
      const d = Math.hypot(q.x - o.x, q.y - o.y) || 1;
      const w = (wide * 0.85 * i) / (tail.length - 1);
      l.push({ x: p.x - ((q.y - o.y) / d) * w, y: p.y + ((q.x - o.x) / d) * w });
      r.unshift({ x: p.x + ((q.y - o.y) / d) * w, y: p.y - ((q.x - o.x) / d) * w });
    });
    ctx.beginPath();
    for (const p of [...l, ...r]) ctx.lineTo(p.x, p.y);
    ctx.fill();
  }
  ctx.restore();
}
