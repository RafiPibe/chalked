import { TABLE_H, TABLE_W } from './config';
import type { Head } from './physics';
import type { Pt } from './types';
import { chance, clamp, out, put } from './wuxiaShow';

/** The dragon itself, for the move that sets it loose and for the show after a win. In cm, like the rest of Wuxia. */
type Ctx = CanvasRenderingContext2D;

const RED = '#d8321f';
const GOLD = '#ffd34d';
const INK = '#0b0716';
const PAPER = '#ffeccb';
const STEP = 4; // cm between two rings of its body
const NECK = 10; // cm from its snout to the first
const ROUND = 6; // cm from its middle to its back
const HEAD_W = 46;

/** The rings of its body from the neck back, `long` cm of them, along the way its head has come. */
export function spine(flight: Pt[], h: Head, long: number): Head[] {
  const rings: Head[] = [];
  let p: Pt = h;
  let gone = 0;
  let due = NECK;
  for (let i = flight.length - 1; i >= 0 && due < long; i--) {
    const q = flight[i];
    const l = Math.hypot(p.x - q.x, p.y - q.y);
    for (; l && due <= gone + l && due < long; due += STEP) {
      const k = (due - gone) / l;
      rings.push({ x: p.x + (q.x - p.x) * k, y: p.y + (q.y - p.y) * k, a: Math.atan2(p.y - q.y, p.x - q.x) });
    }
    gone += l;
    p = q;
  }
  return rings;
}

/** `gulps`: how long ago it swallowed each ball. They slide down its body. */
export function drawSerpent(ctx: Ctx, rings: Head[], h: Head, t: number, gulps: number[] = []) {
  const n = rings.length;
  const legs = [0.2, 0.26, 0.62, 0.68].map((k) => Math.round(n * k));
  ctx.save();
  ctx.lineJoin = ctx.lineCap = 'round';
  for (let i = n - 1; i >= 0; i--) {
    const p = rings[i];
    const up = -Math.cos(p.a); // where its back is: it rolls over as it turns
    const swim = Math.sin(i * 0.4 - t * 10) * Math.min(3, i * 0.2);
    let r = ROUND * (0.22 + 0.78 * Math.sqrt(clamp((n - i) / (n * 0.6))));
    for (const s of gulps) r += 3.2 * Math.exp(-(((i * STEP - s * 90) / 5) ** 2));
    ctx.save();
    ctx.translate(p.x - Math.sin(p.a) * swim, p.y + Math.cos(p.a) * swim);
    ctx.rotate(p.a);
    ctx.strokeStyle = INK;
    if (i === n - 1) {
      // a tail of flames
      ctx.fillStyle = GOLD;
      ctx.lineWidth = 0.6;
      for (const a of [-0.7, 0.7, -0.35, 0.35, 0]) {
        ctx.save();
        ctx.rotate(a + Math.sin(t * 12 + a * 5) * 0.18);
        ctx.beginPath();
        ctx.moveTo(0, -1.8);
        ctx.quadraticCurveTo(-7, -3, -15 + Math.abs(a) * 7, 0);
        ctx.quadraticCurveTo(-7, 2.4, 0, 1.8);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }
    if (legs.includes(i)) {
      // running on air
      const kick = Math.sin(t * 13 + i) * 5;
      const foot = -up * (r + 7);
      for (const [w, c] of [[4.4, INK], [3, RED]] as const) {
        ctx.strokeStyle = c;
        ctx.lineWidth = w;
        ctx.beginPath();
        ctx.moveTo(0, -up * r * 0.6);
        ctx.quadraticCurveTo(-4, foot * 0.7, kick, foot);
        ctx.stroke();
      }
      ctx.strokeStyle = GOLD;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      for (const o of [-1, 0, 1]) {
        ctx.moveTo(kick, foot);
        ctx.lineTo(kick + 3.4 - Math.abs(o), foot + o * 2.4 - up);
      }
      ctx.stroke();
      ctx.strokeStyle = INK;
    }
    if (i % 2 === 0) {
      ctx.fillStyle = GOLD;
      ctx.lineWidth = 0.6;
      ctx.beginPath();
      ctx.moveTo(2.4, up * r * 0.8);
      ctx.lineTo(-4.5, up * (r + 4.6));
      ctx.lineTo(-2.6, up * r * 0.8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.lineWidth = 1.2;
    ctx.fillStyle = i % 2 ? RED : '#e8472c';
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fill();
    ctx.fillStyle = PAPER;
    ctx.beginPath();
    ctx.ellipse(0, -up * r * 0.62, r * 0.7, r * 0.3 * Math.abs(up), 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  // the head: a snap for every ball, and the jaw never rests
  const last = Math.min(9, ...gulps);
  const snap = Math.exp(-last * 8);
  const cm = HEAD_W / 226;
  ctx.translate(h.x, h.y);
  ctx.rotate(h.a + Math.sin(t * 9) * 0.05);
  ctx.scale(-(1 + 0.3 * snap), (Math.cos(h.a) < 0 ? -1 : 1) * (1 + 0.3 * snap));
  ctx.save();
  ctx.translate(50 * cm, 19 * cm);
  ctx.rotate(-(0.08 + 0.3 * Math.abs(Math.sin(t * 7))) * (1 - snap));
  ctx.translate(-50 * cm, -19 * cm);
  put(ctx, 'dragon-jaw', HEAD_W, 0.4, 0.566);
  ctx.restore();
  put(ctx, 'dragon-head', HEAD_W, 0.4, 0.566);
  ctx.restore();
}

// ── The bang at the end of the move ─────────────────────────────────
export const SHATTER = 1.7; // seconds until the table is whole again
const GRID = [7, 4];
/** `whole` paints the table with its rails. Its pieces fly off, hang there, and slam back into place. */
export function drawShatter(ctx: Ctx, s: number, whole: () => void) {
  const away = s < 0.9 ? out(s / 0.35) : 1 - clamp((s - 0.9) / (SHATTER - 1)) ** 3;
  const [nx, ny] = GRID;
  const [w, h] = [TABLE_W + 60, TABLE_H + 60];
  // corners shared by the pieces around them, the outer ones on the edge
  const corner = (i: number, j: number): Pt => ({
    x: -30 + (w * (i + (i % nx ? (chance(i * 9 + j) - 0.5) * 0.8 : 0))) / nx,
    y: -30 + (h * (j + (j % ny ? (chance(i * 5 + j + 60) - 0.5) * 0.8 : 0))) / ny,
  });
  ctx.fillStyle = '#120e0b';
  ctx.fillRect(-400, -400, 1100, 1000);
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < ny; j++) {
      const [p, q, r, t] = [corner(i, j), corner(i + 1, j), corner(i + 1, j + 1), corner(i, j + 1)];
      const c = { x: (p.x + q.x + r.x + t.x) / 4, y: (p.y + q.y + r.y + t.y) / 4 };
      const n = i * 7 + j;
      const far = away * (0.35 + 0.5 * chance(n + 20));
      ctx.save();
      ctx.translate(c.x + (c.x - TABLE_W / 2) * far, c.y + (c.y - TABLE_H / 2) * far * 1.3);
      ctx.rotate((chance(n) - 0.5) * 2.4 * away);
      const big = 1 - 0.25 * away * chance(n + 40);
      ctx.scale(big, big);
      ctx.translate(-c.x, -c.y);
      ctx.beginPath();
      for (const k of [p, q, r, t]) ctx.lineTo(k.x, k.y);
      ctx.closePath();
      ctx.save();
      ctx.clip();
      whole();
      ctx.restore();
      ctx.globalAlpha = Math.min(1, away * 4);
      ctx.strokeStyle = '#ff9a3c';
      ctx.lineWidth = 0.8;
      ctx.stroke();
      ctx.restore();
    }
}

// ── After a win: it loops its way across the table and is gone ──────
export const FINISH = 4.7; // seconds
const LOOPS = { on: 98, wide: 41, turn: 5.1, last: 3.3 }; // cm/s to the left, cm round, radians a second, and when it has had enough
function finishPath(t: number): Pt {
  const off = clamp((t - LOOPS.last) / 0.9);
  const wide = LOOPS.wide * (1 - off * off * (3 - 2 * off));
  return { x: TABLE_W + 45 - LOOPS.on * t + wide * Math.sin(LOOPS.turn * t) - 260 * Math.max(0, t - LOOPS.last) ** 2, y: TABLE_H / 2 - wide * Math.cos(LOOPS.turn * t) };
}
/** Where its head is. */
export function finishAt(t: number): Head {
  const [p, q] = [finishPath(t), finishPath(t - 0.02)];
  return { ...p, a: Math.atan2(p.y - q.y, p.x - q.x) };
}
export function drawFinish(ctx: Ctx, t: number, gulps: number[]) {
  const flight = Array.from({ length: 110 }, (_, i) => finishPath(t - (110 - i) * 0.02));
  const h = finishAt(t);
  // sparks off its back
  ctx.save();
  for (let i = 0; i < 34; i++) {
    const s = (t * 1.6 + chance(i)) % 1;
    const p = finishPath(t - s * 0.9 - chance(i + 40) * 0.8);
    ctx.globalAlpha = 1 - s;
    ctx.fillStyle = i % 3 ? GOLD : '#ff7a3c';
    ctx.beginPath();
    ctx.arc(p.x + (chance(i + 80) - 0.5) * 44 * s, p.y + (chance(i + 120) - 0.5) * 44 * s, 1.7 * (1 - s) + 0.4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  drawSerpent(ctx, spine(flight, h, 200), h, t, gulps);
}
