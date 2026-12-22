import { BALL_R, ballColor, BUMPER_RADIUS, HEAD_SPOT, FOOT_SPOT, POCKETS, RAIL, SIDE_MOUTH, TABLE_H, TABLE_W } from './config';
import { paintReturn } from './ballReturn';
import type { Ident, Modifier } from './types';

export const IVORY = '#f1e8d4';
export const CHALK_BLUE = '#4b8ec2';
export const AMBER = '#e6a23c';
export const BRASS = '#c9a45c';

export interface View {
  scale: number; // css px per cm
  ox: number; // css px of table (0,0)
  oy: number;
  w: number; // css size of canvas
  h: number;
}

/** Rails, felt, pockets, lamp vignette: drawn once per resize into an offscreen canvas. */
export function paintStaticTable(ctx: CanvasRenderingContext2D, v: View) {
  const { scale: s, ox, oy, w, h } = v;
  const X = (x: number) => ox + x * s;
  const Y = (y: number) => oy + y * s;

  // room floor
  const floor = ctx.createRadialGradient(w / 2, h * 0.45, 10, w / 2, h / 2, Math.max(w, h) * 0.75);
  floor.addColorStop(0, '#221c16');
  floor.addColorStop(1, '#0b0907');
  ctx.fillStyle = floor;
  ctx.fillRect(0, 0, w, h);

  paintReturn(ctx, v);

  // drop shadow under the table
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.75)';
  ctx.shadowBlur = 40 * (s / 4);
  ctx.shadowOffsetY = 12 * (s / 4);
  roundRect(ctx, X(-RAIL), Y(-RAIL), (TABLE_W + RAIL * 2) * s, (TABLE_H + RAIL * 2) * s, 6 * s);
  ctx.fillStyle = '#2a1a10';
  ctx.fill();
  ctx.restore();

  // walnut rail
  const wood = ctx.createLinearGradient(0, Y(-RAIL), 0, Y(TABLE_H + RAIL));
  wood.addColorStop(0, '#5a3820');
  wood.addColorStop(0.5, '#3d2414');
  wood.addColorStop(1, '#2c180d');
  roundRect(ctx, X(-RAIL), Y(-RAIL), (TABLE_W + RAIL * 2) * s, (TABLE_H + RAIL * 2) * s, 6 * s);
  ctx.fillStyle = wood;
  ctx.fill();
  // grain + wear
  ctx.save();
  ctx.clip();
  for (let i = 0; i < 140; i++) {
    const yy = Y(-RAIL) + Math.random() * (TABLE_H + RAIL * 2) * s;
    ctx.strokeStyle = `rgba(${Math.random() < 0.5 ? '20,10,4' : '120,80,50'},${0.05 + Math.random() * 0.08})`;
    ctx.lineWidth = 0.5 + Math.random() * 1.2;
    ctx.beginPath();
    ctx.moveTo(X(-RAIL), yy);
    ctx.bezierCurveTo(X(TABLE_W * 0.3), yy + (Math.random() - 0.5) * 6, X(TABLE_W * 0.7), yy + (Math.random() - 0.5) * 6, X(TABLE_W + RAIL), yy);
    ctx.stroke();
  }
  ctx.restore();
  // rail bevel highlight
  ctx.strokeStyle = 'rgba(255,220,170,0.12)';
  ctx.lineWidth = 1.5;
  roundRect(ctx, X(-RAIL) + 1.5, Y(-RAIL) + 1.5, (TABLE_W + RAIL * 2) * s - 3, (TABLE_H + RAIL * 2) * s - 3, 6 * s);
  ctx.stroke();

  // brass corner plates
  for (const p of POCKETS.filter((q) => q.type === 'corner')) {
    const cx = X(p.x);
    const cy = Y(p.y);
    const g = ctx.createRadialGradient(cx - 3, cy - 3, 1, cx, cy, 15 * s);
    g.addColorStop(0, '#f0d79a');
    g.addColorStop(0.45, '#b8914c');
    g.addColorStop(1, '#5d4420');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, 14 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  // side pocket plates
  for (const p of POCKETS.filter((q) => q.type === 'side')) {
    const cx = X(p.x);
    const cy = Y(p.y < 0 ? -RAIL * 0.35 : TABLE_H + RAIL * 0.35);
    const g = ctx.createLinearGradient(cx - 12 * s, 0, cx + 12 * s, 0);
    g.addColorStop(0, '#6a4e25');
    g.addColorStop(0.5, '#e2c47f');
    g.addColorStop(1, '#6a4e25');
    ctx.fillStyle = g;
    roundRect(ctx, cx - 11 * s, cy - 6 * s, 22 * s, 12 * s, 3 * s);
    ctx.fill();
  }

  // diamonds (sights)
  ctx.fillStyle = '#e7dcc3';
  for (let i = 1; i < 8; i++) {
    if (i === 4) continue;
    const x = X((TABLE_W / 8) * i);
    diamond(ctx, x, Y(-RAIL * 0.55), 1.1 * s);
    diamond(ctx, x, Y(TABLE_H + RAIL * 0.55), 1.1 * s);
  }
  for (let i = 1; i < 4; i++) {
    const y = Y((TABLE_H / 4) * i);
    diamond(ctx, X(-RAIL * 0.55), y, 1.1 * s);
    diamond(ctx, X(TABLE_W + RAIL * 0.55), y, 1.1 * s);
  }

  // cushions (rubber lip)
  const cush = 2.6;
  ctx.fillStyle = '#1c4a36';
  ctx.fillRect(X(-cush), Y(-cush), (TABLE_W + cush * 2) * s, (TABLE_H + cush * 2) * s);

  // felt
  const felt = ctx.createRadialGradient(X(TABLE_W / 2), Y(TABLE_H / 2), 10, X(TABLE_W / 2), Y(TABLE_H / 2), TABLE_W * 0.62 * s);
  felt.addColorStop(0, '#1f6a4c');
  felt.addColorStop(0.6, '#17553c');
  felt.addColorStop(1, '#0f3a2a');
  ctx.fillStyle = felt;
  ctx.fillRect(X(0), Y(0), TABLE_W * s, TABLE_H * s);

  ctx.save();
  ctx.beginPath();
  ctx.rect(X(0), Y(0), TABLE_W * s, TABLE_H * s);
  ctx.clip();
  // felt nap noise
  const dots = Math.floor(TABLE_W * TABLE_H * 0.5);
  for (let i = 0; i < dots; i++) {
    ctx.fillStyle = Math.random() < 0.5 ? 'rgba(0,0,0,0.06)' : 'rgba(160,220,190,0.035)';
    ctx.fillRect(X(Math.random() * TABLE_W), Y(Math.random() * TABLE_H), 1, 1);
  }
  // chalk smudges: heavy around the head spot, a few strays
  const smudge = (x: number, y: number, r: number, a: number) => {
    const g = ctx.createRadialGradient(X(x), Y(y), 0, X(x), Y(y), r * s);
    g.addColorStop(0, `rgba(150,195,225,${a})`);
    g.addColorStop(1, 'rgba(150,195,225,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(X(x), Y(y), r * s, r * s * (0.5 + Math.random() * 0.5), Math.random() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  };
  for (let i = 0; i < 14; i++) smudge(HEAD_SPOT.x + (Math.random() - 0.5) * 30, HEAD_SPOT.y + (Math.random() - 0.5) * 26, 4 + Math.random() * 9, 0.05 + Math.random() * 0.07);
  for (let i = 0; i < 6; i++) smudge(Math.random() * TABLE_W, Math.random() * TABLE_H, 3 + Math.random() * 6, 0.03 + Math.random() * 0.04);
  // worn path down the centre
  smudge(TABLE_W / 2, TABLE_H / 2, 60, 0.025);
  // cushion inner shadow
  const edge = 5 * s;
  const shade = (x0: number, y0: number, x1: number, y1: number, rx: number, ry: number, rw: number, rh: number) => {
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, 'rgba(0,0,0,0.35)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(rx, ry, rw, rh);
  };
  shade(X(0), Y(0), X(0), Y(0) + edge, X(0), Y(0), TABLE_W * s, edge);
  shade(X(0), Y(TABLE_H), X(0), Y(TABLE_H) - edge, X(0), Y(TABLE_H) - edge, TABLE_W * s, edge);
  shade(X(0), Y(0), X(0) + edge, Y(0), X(0), Y(0), edge, TABLE_H * s);
  shade(X(TABLE_W), Y(0), X(TABLE_W) - edge, Y(0), X(TABLE_W) - edge, Y(0), edge, TABLE_H * s);
  ctx.restore();

  // spots and head string
  ctx.fillStyle = 'rgba(230,240,235,0.35)';
  for (const sp of [HEAD_SPOT, FOOT_SPOT]) {
    ctx.beginPath();
    ctx.arc(X(sp.x), Y(sp.y), 0.7 * s, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(230,240,235,0.07)';
  ctx.setLineDash([3, 5]);
  ctx.beginPath();
  ctx.moveTo(X(HEAD_SPOT.x), Y(0));
  ctx.lineTo(X(HEAD_SPOT.x), Y(TABLE_H));
  ctx.stroke();
  ctx.setLineDash([]);

  // gaps in the cushion in front of the side pockets
  ctx.fillStyle = '#0b2a1e';
  for (const [y, out] of [[0, -1], [TABLE_H, 1]]) {
    ctx.beginPath();
    ctx.moveTo(X(TABLE_W / 2 - SIDE_MOUTH), Y(y));
    ctx.lineTo(X(TABLE_W / 2 - 5.4), Y(y + out * 3.6));
    ctx.lineTo(X(TABLE_W / 2 + 5.4), Y(y + out * 3.6));
    ctx.lineTo(X(TABLE_W / 2 + SIDE_MOUTH), Y(y));
    ctx.fill();
  }

  // pockets
  for (const p of POCKETS) {
    const r = (p.type === 'corner' ? 6.4 : 5.6) * s;
    const g = ctx.createRadialGradient(X(p.x), Y(p.y), r * 0.2, X(p.x), Y(p.y), r);
    g.addColorStop(0, '#000');
    g.addColorStop(0.8, '#070605');
    g.addColorStop(1, '#2a2018');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(X(p.x), Y(p.y), r, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Pendant-lamp vignette over everything. */
export function paintVignette(ctx: CanvasRenderingContext2D, v: View) {
  const cx = v.ox + (TABLE_W / 2) * v.scale;
  const cy = v.oy + (TABLE_H / 2) * v.scale;
  const g = ctx.createRadialGradient(cx, cy - 20, TABLE_W * 0.18 * v.scale, cx, cy, Math.max(v.w, v.h) * 0.72);
  g.addColorStop(0, 'rgba(255,214,150,0.06)');
  g.addColorStop(0.45, 'rgba(0,0,0,0)');
  g.addColorStop(1, 'rgba(0,0,0,0.6)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, v.w, v.h);
}

export function drawBumper(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, t: number) {
  const r = BUMPER_RADIUS * s;
  const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.1, x, y, r);
  g.addColorStop(0, '#fff0c0');
  g.addColorStop(0.35, '#d8b465');
  g.addColorStop(1, '#5c4219');
  ctx.save();
  ctx.shadowColor = `rgba(255,200,90,${0.35 + Math.sin(t * 3) * 0.15})`;
  ctx.shadowBlur = 12;
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = '#3a2a10';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(x, y, r * 0.62, 0, Math.PI * 2);
  ctx.stroke();
  // rivets
  ctx.fillStyle = '#3a2a10';
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2;
    ctx.beginPath();
    ctx.arc(x + Math.cos(a) * r * 0.82, y + Math.sin(a) * r * 0.82, Math.max(1, r * 0.06), 0, Math.PI * 2);
    ctx.fill();
  }
}

export function drawShadow(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  const g = ctx.createRadialGradient(x + r * 0.28, y + r * 0.38, r * 0.2, x + r * 0.28, y + r * 0.38, r * 1.25);
  g.addColorStop(0, 'rgba(0,0,0,0.5)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x + r * 0.28, y + r * 0.38, r * 1.25, 0, Math.PI * 2);
  ctx.fill();
}

export function modifierColor(m: Modifier): string {
  return m === 'gold' ? '#e8b64a' : m === 'bouncy' ? '#55c7d8' : m === 'volatile' ? '#ff5a36' : '#bfe6ff';
}

/** Ball face from its effective (number, suit). `roll` animates the stripe/number as it travels. */
export function drawBall(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  id: number,
  eff: Ident | null,
  modifier: Modifier | null,
  mutated: boolean,
  roll: number,
  t: number,
) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.clip();
  if (id === 0 || !eff) {
    ctx.fillStyle = IVORY;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
    // chalk marks on the cue ball
    ctx.fillStyle = 'rgba(75,142,194,0.55)';
    ctx.beginPath();
    ctx.arc(x + Math.cos(roll) * r * 0.45, y + Math.sin(roll * 0.7) * r * 0.3, r * 0.14, 0, Math.PI * 2);
    ctx.fill();
  } else {
    const col = ballColor(eff.number);
    const drift = Math.sin(roll) * r * 0.32;
    if (eff.suit === 'stripe') {
      ctx.fillStyle = IVORY;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
      ctx.fillStyle = col;
      ctx.fillRect(x - r, y - r * 0.56 + drift * 0.4, r * 2, r * 1.12);
    } else {
      ctx.fillStyle = col;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    // number disc
    const dx = Math.cos(roll * 0.9) * r * 0.18;
    const dy = drift * 0.35;
    ctx.fillStyle = IVORY;
    ctx.beginPath();
    ctx.arc(x + dx, y + dy, Math.max(r * 0.5, Math.min(r * 0.62, 3.8)), 0, Math.PI * 2); // a little bigger on a phone, so the number still fits
    ctx.fill();
    ctx.fillStyle = '#121212';
    ctx.font = `600 ${Math.max(r < 7 && eff.number > 9 ? 5.5 : 7, r * 0.7)}px "Instrument Sans", "Arial Narrow", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(eff.number), x + dx, y + dy + r * 0.04);
  }
  // shading: rim darkening + overhead light
  const shade = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r * 1.05);
  shade.addColorStop(0, 'rgba(255,255,255,0.12)');
  shade.addColorStop(0.55, 'rgba(0,0,0,0)');
  shade.addColorStop(1, 'rgba(0,0,0,0.5)');
  ctx.fillStyle = shade;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
  if (modifier === 'glass') {
    ctx.fillStyle = 'rgba(200,235,255,0.28)';
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  ctx.restore();

  // specular highlight
  const sp = ctx.createRadialGradient(x - r * 0.38, y - r * 0.45, 0, x - r * 0.38, y - r * 0.45, r * 0.42);
  sp.addColorStop(0, 'rgba(255,255,255,0.95)');
  sp.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = sp;
  ctx.beginPath();
  ctx.arc(x - r * 0.38, y - r * 0.45, r * 0.42, 0, Math.PI * 2);
  ctx.fill();
  // rim light
  ctx.strokeStyle = 'rgba(255,240,210,0.18)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(x, y, r - 0.5, Math.PI * 0.05, Math.PI * 0.7);
  ctx.stroke();

  if (modifier) drawModifierRing(ctx, x, y, r, modifier, t);
  if (mutated) {
    ctx.save();
    ctx.strokeStyle = 'rgba(214,180,110,0.9)';
    ctx.lineWidth = 1.2;
    ctx.setLineDash([2.5, 2.5]);
    ctx.lineDashOffset = -t * 6;
    ctx.beginPath();
    ctx.arc(x, y, r + 2.8, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}

/** The wooden triangle around balls racked at `corners` (canvas px, apex first). `u` is one table unit, `lift` 0 on the felt to 1 in the hand. */
export function drawRack(ctx: CanvasRenderingContext2D, corners: { x: number; y: number }[], u: number, lift: number) {
  const mid = { x: (corners[0].x + corners[1].x + corners[2].x) / 3, y: (corners[0].y + corners[1].y + corners[2].y) / 3 };
  const wood = 2.6 * u;
  const gap = BALL_R * u + wood / 2 + 0.2 * u; // from the outer ball centres to the middle of the frame
  const inner = Math.hypot(corners[0].x - mid.x, corners[0].y - mid.y) / 2;
  const k = (inner + gap) / inner;
  const [a, b, c] = corners.map((p) => ({ x: (p.x - mid.x) * k, y: (p.y - mid.y) * k }));
  const path = () => {
    ctx.beginPath();
    ctx.moveTo((a.x + b.x) / 2, (a.y + b.y) / 2);
    ctx.arcTo(b.x, b.y, c.x, c.y, gap);
    ctx.arcTo(c.x, c.y, a.x, a.y, gap);
    ctx.arcTo(a.x, a.y, b.x, b.y, gap);
    ctx.closePath();
  };
  const line = (color: string, width: number) => {
    path();
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  };
  ctx.save();
  ctx.globalAlpha = 1 - lift;
  ctx.translate(mid.x, mid.y + lift * 46 * u);
  ctx.scale(1 + lift * 0.3, 1 + lift * 0.3);
  ctx.translate((0.7 + lift * 4) * u, (1 + lift * 6) * u);
  line('rgba(0,0,0,0.35)', wood);
  ctx.translate(-(0.7 + lift * 4) * u, -(1 + lift * 6) * u);
  line('#3a2110', wood);
  line('#8a5830', wood * 0.78);
  line('#b98a55', wood * 0.2);
  ctx.restore();
}

/** The Double or Nothing coin. It turns over its flat axis: `turn` 0 shows heads, half a turn shows tails. `lift` 0 is lying on the felt. */
export function drawCoin(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, turn: number, lift: number, alpha: number) {
  const face = Math.cos(turn * Math.PI * 2);
  const heads = face > 0;
  const R = r * (1 + lift * 1.1);
  const flat = Math.max(0.02, Math.abs(face));
  ctx.save();
  ctx.globalAlpha = alpha * (0.5 - lift * 0.3);
  ctx.fillStyle = '#000';
  ctx.beginPath();
  ctx.ellipse(x + r * (0.12 + lift * 0.9), y + r * (0.16 + lift * 1.4), R, R * Math.max(0.25, flat), 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y - r * lift * 3);
  // the edge shows while it is tilted
  const thick = R * 0.16 * Math.sqrt(1 - flat * flat);
  ctx.fillStyle = '#7d5a1c';
  for (const dy of [thick, 0]) {
    ctx.beginPath();
    ctx.ellipse(0, dy, R, R * flat, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillRect(-R, 0, R * 2, thick);
  ctx.scale(1, flat);
  const g = ctx.createLinearGradient(-R, -R, R, R);
  g.addColorStop(0, heads ? '#ffe08a' : '#fff6df');
  g.addColorStop(0.5, heads ? '#f0b63a' : '#e9d9b4');
  g.addColorStop(1, heads ? '#b87d1c' : '#b9a57a');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, R * 0.96, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = ctx.fillStyle = '#4a1020';
  ctx.lineWidth = R * 0.05;
  ctx.setLineDash([R * 0.05, R * 0.11]);
  ctx.beginPath();
  ctx.arc(0, 0, R * 0.82, 0, Math.PI * 2);
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `${R * 0.95}px "Bebas Neue", Impact, sans-serif`;
  if (!heads) ctx.rotate(Math.PI / 2);
  ctx.fillText(heads ? '×2' : ':(', 0, R * 0.07);
  ctx.restore();
}

function drawModifierRing(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, m: Modifier, t: number) {
  ctx.save();
  const c = modifierColor(m);
  ctx.strokeStyle = c;
  ctx.shadowColor = c;
  switch (m) {
    case 'gold':
      ctx.shadowBlur = 8 + Math.sin(t * 4) * 3;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(x, y, r + 1.2, 0, Math.PI * 2);
      ctx.stroke();
      break;
    case 'bouncy':
      ctx.shadowBlur = 6;
      ctx.lineWidth = 1.4;
      ctx.setLineDash([3, 2]);
      ctx.lineDashOffset = t * 10;
      ctx.beginPath();
      ctx.arc(x, y, r + 1.6, 0, Math.PI * 2);
      ctx.stroke();
      break;
    case 'volatile': {
      ctx.shadowBlur = 10 + Math.random() * 6;
      ctx.lineWidth = 1.5 + Math.sin(t * 18) * 0.5;
      ctx.beginPath();
      for (let k = 0; k <= 16; k++) {
        const a = (k / 16) * Math.PI * 2;
        const rr = r + 1.6 + (k % 2 ? 1.2 : 0) * (0.6 + Math.sin(t * 12 + k) * 0.4);
        if (k === 0) ctx.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
        else ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
      }
      ctx.stroke();
      break;
    }
    case 'glass':
      ctx.shadowBlur = 6;
      ctx.lineWidth = 1;
      ctx.globalAlpha = 0.85;
      ctx.beginPath();
      ctx.arc(x, y, r + 1, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.globalAlpha = 0.5 + Math.sin(t * 5) * 0.5;
      star(ctx, x + r * 0.55, y - r * 0.6, r * 0.32);
      break;
  }
  ctx.restore();
}

export function drawCueStick(ctx: CanvasRenderingContext2D, cx: number, cy: number, dx: number, dy: number, s: number, r: number, pull: number, alpha: number, heavy: boolean) {
  const len = 120 * s;
  const tip = r + (1.6 + pull) * s;
  const ax = cx - dx * tip;
  const ay = cy - dy * tip;
  const bx = cx - dx * (tip + len);
  const by = cy - dy * (tip + len);
  const nx = -dy;
  const ny = dx;
  const w0 = (heavy ? 1.15 : 0.9) * s;
  const w1 = (heavy ? 2.4 : 1.9) * s;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.shadowColor = 'rgba(0,0,0,0.55)';
  ctx.shadowBlur = 10;
  ctx.shadowOffsetX = 5;
  ctx.shadowOffsetY = 8;
  const grad = ctx.createLinearGradient(ax, ay, bx, by);
  grad.addColorStop(0, CHALK_BLUE);
  grad.addColorStop(0.012, CHALK_BLUE);
  grad.addColorStop(0.013, '#efe6d2');
  grad.addColorStop(0.04, '#efe6d2');
  grad.addColorStop(0.041, '#d9b98a');
  grad.addColorStop(0.6, '#c49a63');
  grad.addColorStop(0.61, BRASS);
  grad.addColorStop(0.63, BRASS);
  grad.addColorStop(0.64, '#3b2112');
  grad.addColorStop(1, '#1d0f07');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(ax + nx * w0, ay + ny * w0);
  ctx.lineTo(bx + nx * w1, by + ny * w1);
  ctx.lineTo(bx - nx * w1, by - ny * w1);
  ctx.lineTo(ax - nx * w0, ay - ny * w0);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function diamond(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.lineTo(x + r * 0.7, y);
  ctx.lineTo(x, y + r);
  ctx.lineTo(x - r * 0.7, y);
  ctx.closePath();
  ctx.fill();
}

function star(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.lineTo(x + r * 0.25, y - r * 0.25);
  ctx.lineTo(x + r, y);
  ctx.lineTo(x + r * 0.25, y + r * 0.25);
  ctx.lineTo(x, y + r);
  ctx.lineTo(x - r * 0.25, y + r * 0.25);
  ctx.lineTo(x - r, y);
  ctx.lineTo(x - r * 0.25, y - r * 0.25);
  ctx.closePath();
  ctx.fill();
}
