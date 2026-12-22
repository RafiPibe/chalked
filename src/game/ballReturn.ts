import { BALL_R, POCKETS, RAIL, TABLE_H, TABLE_W } from './config';
import { roundRect, type View } from './render';

/** Wire ball return: a track down each side of the table, from the pockets to a tray at the bottom. Units are table cm. */
const MID = TABLE_W / 2;
const OUT = RAIL + 4.6; // table edge to the middle of the track
const BEND = 10; // corner radius
const HALF = BALL_R + 0.7; // half the track width
const TRAY = { w: 57, h: 15, y: TABLE_H + RAIL + 2 };
const ROW = 8; // balls in the front row of the tray, the rest nest behind

/** Space the return needs around the playing surface. */
export const RETURN_MARGIN = { side: OUT + 6.4, top: OUT + 6.4, bottom: RAIL + 19 };

interface Pt {
  x: number;
  y: number;
}

/** Left track, one point per cm: out of the top side pocket, round both corners, then a dip into the tray. The right one mirrors it. */
const TRACK: Pt[] = (() => {
  const pts: Pt[] = [];
  const line = (x0: number, y0: number, x1: number, y1: number) => {
    const n = Math.round(Math.hypot(x1 - x0, y1 - y0));
    for (let i = 0; i < n; i++) pts.push({ x: x0 + ((x1 - x0) * i) / n, y: y0 + ((y1 - y0) * i) / n });
  };
  const bend = (cx: number, cy: number, from: number) => {
    const n = Math.round((Math.PI / 2) * BEND);
    for (let i = 0; i < n; i++) {
      const a = from - ((Math.PI / 2) * i) / n;
      pts.push({ x: cx + Math.cos(a) * BEND, y: cy + Math.sin(a) * BEND });
    }
  };
  const end = MID - TRAY.w / 2;
  const base = TABLE_H + OUT;
  const drop = TRAY.y + TRAY.h / 2 - base;
  line(MID, -OUT, -OUT + BEND, -OUT);
  bend(-OUT + BEND, -OUT + BEND, -Math.PI / 2);
  line(-OUT, -OUT + BEND, -OUT, base - BEND);
  bend(-OUT + BEND, base - BEND, Math.PI);
  line(-OUT + BEND, base, end - 24, base);
  for (let i = 0; i <= 24; i++) {
    const k = i / 24;
    pts.push({ x: end - 24 + i, y: base + drop * k * k * (3 - 2 * k) });
  }
  return pts;
})();

const mirror = (p: Pt, right: boolean): Pt => (right ? { x: TABLE_W - p.x, y: p.y } : p);

/** Where on its track a ball from each pocket comes out. The bottom side pocket sits right above the tray. */
const START = POCKETS.map((p) => {
  if (p.type === 'side') return p.y < 0 ? 0 : null;
  const corner = { x: -OUT, y: p.y ? TABLE_H + OUT : -OUT };
  const far = (q: Pt) => Math.hypot(q.x - corner.x, q.y - corner.y);
  return TRACK.reduce((best, q, i) => (far(q) < far(TRACK[best]) ? i : best), 0);
});

/** Resting place of the nth potted ball: front row left to right, then the row behind. */
export function traySlot(n: number): Pt {
  const back = n >= ROW;
  const step = BALL_R * 2 + 0.2;
  return { x: MID + (back ? n - ROW - 3 : n - (ROW - 1) / 2) * step, y: TRAY.y + TRAY.h - 1.2 - BALL_R - (back ? step * 0.87 : 0) };
}

interface ReturnBall extends Pt {
  id: number;
  right: boolean;
  d: number | null; // cm along the track, null once in the tray
  v: number;
  age: number; // seconds since it came out; negative while it is still dropping
  roll: number;
}

export class BallReturn {
  balls: ReturnBall[] = [];
  private flip = false;

  add(id: number, pocketId: number) {
    const d = START[pocketId];
    if (POCKETS[pocketId].type === 'side') this.flip = !this.flip; // the top side pocket feeds both tracks in turn
    const right = POCKETS[pocketId].type === 'side' ? this.flip : POCKETS[pocketId].x > MID;
    const p = d === null ? { x: MID, y: TRAY.y } : mirror(TRACK[d], right);
    this.balls.push({ id, right, d, v: 30, age: -0.25, roll: 0, ...p });
  }

  /** Move everything along. `ids` are the potted balls in order; returns how many reached the tray. */
  step(dt: number, ids: number[]): number {
    this.balls = this.balls.filter((b) => ids.includes(b.id));
    // potted before a reload: already in the tray
    for (const id of ids) if (!this.balls.some((b) => b.id === id)) this.balls.push({ id, right: false, d: null, v: 0, age: 1, roll: 0, ...traySlot(ids.indexOf(id)) });

    let landed = 0;
    const ahead: Record<string, ReturnBall> = {};
    for (const b of [...this.balls].sort((p, q) => (q.d ?? 0) - (p.d ?? 0))) {
      const dropping = b.age < 0;
      b.age += dt;
      if (dropping) continue;
      const { x, y } = b;
      if (b.d !== null) {
        b.v = Math.min(260, b.v + 150 * dt);
        const next = ahead[String(b.right)];
        const room = next ? next.d! - BALL_R * 2 : Infinity;
        if (b.d + b.v * dt > room) b.v = next.v;
        b.d = Math.max(b.d, Math.min(b.d + b.v * dt, room));
        if (b.d >= TRACK.length - 1) {
          b.d = null;
          landed++;
        } else {
          ahead[String(b.right)] = b;
          const i = Math.floor(b.d);
          const f = b.d - i;
          Object.assign(b, mirror({ x: TRACK[i].x + (TRACK[i + 1].x - TRACK[i].x) * f, y: TRACK[i].y + (TRACK[i + 1].y - TRACK[i].y) * f }, b.right));
        }
      } else {
        const slot = traySlot(ids.indexOf(b.id));
        const k = 1 - Math.exp(-dt * 9);
        b.x += (slot.x - b.x) * k;
        b.y += (slot.y - b.y) * k;
      }
      b.roll += Math.hypot(b.x - x, b.y - y) / BALL_R;
    }
    return landed;
  }
}

/** Tracks, pocket cups and tray. Painted under the table, so the wires run out from beneath it. */
export function paintReturn(ctx: CanvasRenderingContext2D, v: View) {
  const s = v.scale;
  ctx.save();
  ctx.translate(v.ox, v.oy);
  ctx.scale(s, s);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const wire = (path: () => void, width: number, bright = 1) => {
    for (const [color, w, dy] of [['rgba(0,0,0,0.55)', width + 0.5, 1.1], ['#26241f', width + 0.35, 0], [`rgba(150,146,136,${bright})`, width, 0], [`rgba(238,234,222,${bright * 0.75})`, width * 0.32, -width * 0.18]] as const) {
      ctx.save();
      ctx.translate(0, dy);
      ctx.strokeStyle = color;
      ctx.lineWidth = w;
      ctx.beginPath();
      path();
      ctx.stroke();
      ctx.restore();
    }
  };

  for (const right of [false, true]) {
    const side = (i: number, off: number): Pt => {
      const a = TRACK[Math.max(0, i - 1)];
      const b = TRACK[Math.min(TRACK.length - 1, i + 1)];
      const l = Math.hypot(b.x - a.x, b.y - a.y);
      return mirror({ x: TRACK[i].x - ((b.y - a.y) / l) * off, y: TRACK[i].y + ((b.x - a.x) / l) * off }, right);
    };
    const run = (off: number) => () => TRACK.forEach((_, i) => ctx.lineTo(side(i, off).x, side(i, off).y));
    // two wires the ball rolls on, hoops holding the cage together, two wires keeping it in
    wire(run(-1.4), 0.6, 0.55);
    wire(run(1.4), 0.6, 0.55);
    for (let i = 14; i < TRACK.length - 4; i += 19) {
      const a = side(i, -HALF);
      const b = side(i, HALF);
      wire(() => (ctx.moveTo(a.x, a.y), ctx.lineTo(b.x, b.y)), 0.7, 0.8);
    }
    wire(run(-HALF), 0.85);
    wire(run(HALF), 0.85);
  }

  // cups the balls drop through
  for (const p of POCKETS) {
    const start = START[p.id];
    if (start === null) continue;
    const c = mirror(TRACK[start], p.x > MID);
    ctx.fillStyle = '#0a0807';
    ctx.beginPath();
    ctx.arc(c.x, c.y, HALF + 0.9, 0, Math.PI * 2);
    ctx.fill();
    wire(() => ctx.arc(c.x, c.y, HALF + 0.9, 0, Math.PI * 2), 1.3);
  }

  // tray
  const x = MID - TRAY.w / 2;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.7)';
  ctx.shadowBlur = 5 * s;
  const lining = ctx.createLinearGradient(0, TRAY.y, 0, TRAY.y + TRAY.h);
  lining.addColorStop(0, '#0b0908');
  lining.addColorStop(1, '#2a211b');
  ctx.fillStyle = lining;
  roundRect(ctx, x, TRAY.y, TRAY.w, TRAY.h, 3);
  ctx.fill();
  ctx.restore();
  wire(() => ctx.roundRect(x, TRAY.y, TRAY.w, TRAY.h, 3), 1.1);
  ctx.restore();
}
