import {
  BALL_R,
  BALL_RESTITUTION,
  BOUNCY_RESTITUTION,
  BUMPER_RADIUS,
  CUSHION_RESTITUTION,
  DT,
  FOOT_SPOT,
  LINEAR_DAMP,
  MAGNET_CAPTURE_BONUS,
  MAGNET_PULL,
  MAGNET_RADIUS,
  MAX_SHOT_SPEED,
  POCKETS,
  SIDE_MOUTH,
  ROLL_DECEL,
  SLEEP_SPEED,
  SPIN_FOLLOW,
  SPIN_SIDE,
  SUBSTEPS,
  TABLE_H,
  TABLE_W,
  VOLATILE_IMPULSE,
  VOLATILE_RADIUS,
} from './config';
import type { Modifier, PottedBall, Pt, ShotMods, ShotTelemetry, Spin, Suit } from './types';

export interface SimBall {
  id: number; // 0 = cue
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number; // radius: only the Prodigal Kick changes it
  mass: number;
  onTable: boolean;
  modifier: Modifier | null;
  roll: number; // visual rolling phase
  // per-shot telemetry
  cushions: number;
  railAfterContact: boolean;
  depth: number; // collision-chain depth from the cue (cue = 0, untouched = -1)
  struck: number;
  volatileFired: boolean;
  to: number | null; // Wuxia: the pocket a move is sending it to. Nothing on the table stops it any more
}

export interface BallInfo {
  number: number;
  suit: Suit;
  modifier: Modifier | null;
  isMutated: boolean;
}

export type PhysicsEvent =
  | { type: 'clack'; x: number; y: number; speed: number; a: number; b: number }
  | { type: 'cushion'; x: number; y: number; speed: number; id: number }
  | { type: 'bumper'; x: number; y: number; speed: number }
  | { type: 'pot'; x: number; y: number; id: number; pocketId: number; speed: number }
  | { type: 'gulp'; x: number; y: number; id: number }
  | { type: 'volatile'; x: number; y: number; id: number }
  | { type: 'through'; x: number; y: number; id: number } // Hit the Cow: the force came out at ball `id`
  | { type: 'quake'; n: number }
  | { type: 'blast' };

export const defaultMods = (): ShotMods => ({
  ghostCollisionRemaining: 0,
  cueMassMultiplier: 1,
  powerMultiplier: 1,
  firstHitBoost: 1,
  magneticPocketId: null,
  feltFrictionMultiplier: 1,
  bouncyRestitution: BOUNCY_RESTITUTION,
  volatileShockwave: true,
});

const emptyTelemetry = (): ShotTelemetry => ({
  pots: [],
  cushionHitsByBall: {},
  totalCushionHits: 0,
  totalCollisions: 0,
  scratch: false,
  earlyEightPotted: false,
  struckCount: {},
  firstContactId: null,
});

export function makeBall(id: number, x: number, y: number, modifier: Modifier | null = null): SimBall {
  return { id, x, y, vx: 0, vy: 0, r: BALL_R, mass: 1, onTable: true, modifier, roll: Math.random() * 6, cushions: 0, railAfterContact: false, depth: id === 0 ? 0 : -1, struck: 0, volatileFired: false, to: null };
}

// Wuxia moves. Seconds, cm and cm/s.
export const SWAY = { secs: 6, every: 0.2, pull: 140, wide: 2 }; // the pockets gape while it leans
export const BEAR = { at: [0.45, 1.05, 1.65], secs: 2.2, push: [[150, 280], [190, 330], [240, 400]], split: 110, pots: 0.5 }; // share of the balls the last shake sends home
export const KICK = { grow: 0.35, big: 7, until: 3.7, secs: 4, mass: 8, roll: 400 }; // it does not slow down below `roll` until it shrinks
export const THREAD_SPEED = 210;
const THREAD_REACH = 4; // cm it hits past its own edge
const THREAD_LEAVE = 0.3; // share of that it rolls on with
/** An even hand eats about 33 of the last table's 45 balls with this, a perfect one 43. It flies for `secs` at `speed`, turns by `turn` radians a second at most and bites what comes within `reach` of its nose. */
export const DRAGON = { secs: 8, every: 0.1, speed: 110, turn: 5, reach: 8, coil: 1.3, blast: [280, 620] }; // full, it coils up for `coil` seconds and then blows what it left away, at these cm/s
export type Head = Pt & { a: number };
/** The dragon's head a moment later, turning to the way it is led. It cannot leave the cloth. */
export function fly(h: Head, to: Pt, dt: number): Head {
  const gap = to.x || to.y ? Math.atan2(to.y, to.x) - h.a : 0;
  const a = h.a + Math.max(-DRAGON.turn * dt, Math.min(DRAGON.turn * dt, Math.atan2(Math.sin(gap), Math.cos(gap))));
  const inset = (v: number, max: number) => Math.max(BALL_R, Math.min(max - BALL_R, v));
  return { a, x: inset(h.x + Math.cos(a) * DRAGON.speed * dt, TABLE_W), y: inset(h.y + Math.sin(a) * DRAGON.speed * dt, TABLE_H) };
}
export const SCORPION = { radius: 80 };
const COW_CONE = Math.cos(0.6); // how wide the force fans out behind the first ball
/** How a ball that a move has taken travels: dragged off slowly, or already flying. */
const TAKEN = { drag: 60, fly: 420, top: 520, pull: 700 };
/**
 * The hole leaves at `start` and is across the table at `secs`, in `steps` jumps, swallowing what comes within `reach` of its middle.
 * It bursts at `burst`, the cue ball is thrown up and comes down at `land`, and the table is free again at `out`.
 */
export const FLASH = { reach: 13, start: 0.35, steps: 6, secs: 1.5, burst: 1.7, land: 2.3, out: 2.6 };
/** How far along its way the hole is, 0 to 1: a jump, a short stop, a jump. */
export function flashAt(t: number) {
  const u = Math.min(1, Math.max(0, (t - FLASH.start) / (FLASH.secs - FLASH.start))) * FLASH.steps;
  const n = Math.floor(u);
  return Math.min(1, (n + Math.min(1, (u - n) / 0.4)) / FLASH.steps);
}

/** The balls on the way from one of Flash Step's holes to the other. */
export const onTheWay = (balls: SimBall[], a: Pt, b: Pt) => {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const l2 = dx * dx + dy * dy || 1;
  return balls.filter((o) => {
    if (!o.id || !o.onTable) return false;
    const k = Math.min(1, Math.max(0, ((o.x - a.x) * dx + (o.y - a.y) * dy) / l2));
    return Math.hypot(a.x + dx * k - o.x, a.y + dy * k - o.y) <= FLASH.reach;
  });
};

/** The same numbers for the same seed, on every machine. */
export function seeded(seed: number) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Hit the Cow: every ball the force reaches when `from` is pushed along (dx, dy), nearest first. */
function ballsBehind(balls: SimBall[], from: SimBall, dx: number, dy: number): SimBall[] {
  const far = (b: SimBall) => Math.hypot(b.x - from.x, b.y - from.y);
  return balls.filter((b) => b !== from && b.id !== 0 && b.onTable && (b.x - from.x) * dx + (b.y - from.y) * dy > far(b) * COW_CONE).sort((a, b) => far(a) - far(b));
}

const BUMPER_RESTITUTION = 0.9;
const RAIL_GRIP = 0.06; // share of the speed along the rail lost in a bounce
const SIDE_AFTER_HIT = 0.7; // side spin left on the cue ball after its first hit
const SIDE_AFTER_RAIL = 0.5; // and after each bounce

// The aim line is drawn with these two as well, so it bends exactly where and how the ball does.

/** Velocity after a bounce off a wall facing (nx, ny). Side spin runs the ball along the wall: right spin to the right of a ball coming straight in. */
function rebound(vx: number, vy: number, nx: number, ny: number, rest: number, side: number): { vx: number; vy: number } {
  const vn = vx * nx + vy * ny;
  const vt = (vy * nx - vx * ny) * (1 - RAIL_GRIP) - side * SPIN_SIDE * Math.abs(vn);
  return { vx: -rest * vn * nx - vt * ny, vy: -rest * vn * ny + vt * nx };
}

/** What follow (+) or draw (−) gives the cue ball at its first hit, as a share of the speed it came in with. `cos` is how full the hit is. */
const followShare = (spin: Spin, cos: number) => spin.y * SPIN_FOLLOW * Math.abs(cos);

/**
 * How long ago in this step two things came within `min` of each other, -1 if they did not. (dx, dy) is the gap, (vx, vy) how it changes.
 * Also finds a thin hit that was already over when the step ended. Overlapping for longer than the step counts as 0.
 */
function sinceTouch(dx: number, dy: number, vx: number, vy: number, min: number, dt: number): number {
  const dd = dx * dx + dy * dy;
  const inside = dd < min * min - 1e-9; // two balls just put side by side do not overlap
  const vv = vx * vx + vy * vy;
  const dv = dx * vx + dy * vy;
  if (!inside && dv <= 0) return -1;
  const disc = dv * dv + vv * (min * min - dd);
  const since = vv > 0 && disc >= 0 ? (dv + Math.sqrt(disc)) / vv : Infinity;
  return since <= dt ? since : inside ? 0 : -1;
}

const MAX_HITS = 200; // in one step; a full-power break needs a few dozen
const COUNT_IMPACT = 4; // cm/s: softer contacts are resting touches, not telemetry events

export class PhysicsWorld {
  balls: SimBall[] = [];
  sealed = new Set<number>();
  mods: ShotMods = defaultMods();
  telemetry: ShotTelemetry = emptyTelemetry();
  events: PhysicsEvent[] = [];
  time = 0;
  /** Which way the player leans the table or leads the dragon right now, at most 1 long. */
  steer: Pt = { x: 0, y: 0 };
  /** The dragon's head and where it has been. */
  head: Head | null = null;
  flight: Pt[] = [];
  /** When it was done eating, on the clock of `time`. */
  landed: number | null = null;
  /** Seconds since a move took hold of the table, null once it has let go. The cue ball cannot be potted until then. */
  moveTime: number | null = null;
  private info: (id: number) => BallInfo = () => ({ number: 0, suit: 'solid', modifier: null, isMutated: false });
  private spin: Spin = { x: 0, y: 0 };
  private sideSpin = 0;
  private cueFirstContact = false;
  private ghostId = -1; // -1 none yet, -2 used up, else id being passed through
  private potOrder = 0;

  cue(): SimBall | undefined {
    return this.balls.find((b) => b.id === 0);
  }

  objectBalls(): SimBall[] {
    return this.balls.filter((b) => b.id !== 0 && b.onTable);
  }

  /** Strike the cue ball. `power` is 0..1. */
  beginShot(dirX: number, dirY: number, power: number, spin: Spin, mods: ShotMods, info: (id: number) => BallInfo) {
    const cue = this.cue();
    if (!cue) return;
    const move = mods.wuxia;
    this.mods = move ? { ...mods, wuxia: { ...move, ...((move.move === 'sway' || move.move === 'dragon') && { tilt: [...(move.tilt ?? [])] }) } } : mods; // the tilt is written to, and the store has this one
    this.moveTime = move && ['flash', 'sway', 'monkey', 'kick', 'bear', 'dragon'].includes(move.move) ? 0 : null;
    this.head = move?.move === 'dragon' ? { x: cue.x, y: cue.y, a: Math.atan2(dirY, dirX) } : null;
    this.landed = null;
    this.flight = this.head ? [{ x: cue.x, y: cue.y }] : [];
    this.info = info;
    this.spin = { ...spin };
    this.sideSpin = spin.x;
    this.cueFirstContact = false;
    this.ghostId = mods.ghostCollisionRemaining > 0 ? -1 : -2;
    this.telemetry = emptyTelemetry();
    this.potOrder = 0;
    this.time = 0;
    for (const b of this.balls) {
      b.mass = b.id === 0 ? mods.cueMassMultiplier : 1;
      b.r = BALL_R;
      b.cushions = 0;
      b.railAfterContact = false;
      b.depth = b.id === 0 ? 0 : -1;
      b.struck = 0;
      b.volatileFired = false;
      b.to = null;
    }
    const len = Math.hypot(dirX, dirY) || 1;
    const speed = power * MAX_SHOT_SPEED * mods.powerMultiplier;
    cue.vx = (dirX / len) * speed;
    cue.vy = (dirY / len) * speed;
  }

  tick() {
    for (let i = 0; i < SUBSTEPS; i++) this.step(DT);
  }

  isSettled(): boolean {
    return this.moveTime === null && this.balls.every((b) => !b.onTable || (b.vx === 0 && b.vy === 0));
  }

  /** A move takes hold of a ball: from here it goes to that pocket, whatever is in the way. */
  private take(b: SimBall, pocketId: number, speed: number) {
    const p = POCKETS[pocketId];
    const d = Math.hypot(p.x - b.x, p.y - b.y) || 1;
    Object.assign(b, { to: pocketId, vx: ((p.x - b.x) / d) * speed, vy: ((p.y - b.y) / d) * speed });
  }

  /** Knocked along (dx, dy) by a move: into the pocket that lies most that way. */
  private fling(b: SimBall, dx: number, dy: number) {
    const turn = (p: Pt) => ((p.x - b.x) * dx + (p.y - b.y) * dy) / (Math.hypot(p.x - b.x, p.y - b.y) || 1);
    this.take(b, POCKETS.reduce((a, p) => (turn(p) > turn(a) ? p : a)).id, TAKEN.fly);
  }

  /** The cue ball sends whatever it touches flying. */
  private smash(cue: SimBall, reach = 0) {
    for (const b of this.balls) {
      if (!b.id || !b.onTable || b.to !== null || Math.hypot(b.x - cue.x, b.y - cue.y) > cue.r + b.r + reach) continue;
      this.fling(b, b.x - cue.x, b.y - cue.y);
      this.events.push({ type: 'clack', x: b.x, y: b.y, speed: TAKEN.fly, a: 0, b: b.id });
    }
  }

  /** What a move does to the balls in this step. */
  private stepMove(dt: number) {
    const m = this.mods.wuxia!;
    const cue = this.cue()!;
    const from = this.moveTime!;
    const t = from + dt;
    this.moveTime = t;
    if (m.move === 'flash') {
      const [a, b] = m.path!;
      const k = flashAt(t);
      for (const o of onTheWay(this.balls, a, { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k })) this.pot(o, 0, true);
      if (t >= FLASH.out) {
        Object.assign(cue, { x: b.x, y: b.y });
        this.moveTime = null;
      }
    } else if (m.move === 'sway') {
      const lean = this.steered(from, SWAY);
      for (const b of this.balls) {
        b.vx += lean.x * SWAY.pull * dt;
        b.vy += lean.y * SWAY.pull * dt;
      }
      if (t >= SWAY.secs) this.moveTime = null;
    } else if (m.move === 'bear') {
      BEAR.at.forEach((at, n) => from < at && t >= at && this.quake(n));
      if (t >= BEAR.secs) this.moveTime = null;
    } else if (m.move === 'dragon' && this.landed !== null) {
      if (this.time >= this.landed + DRAGON.coil) this.blast();
    } else if (m.move === 'dragon') {
      const h = (this.head = fly(this.head!, this.steered(from, DRAGON), dt));
      const last = this.flight[this.flight.length - 1];
      if (Math.hypot(h.x - last.x, h.y - last.y) >= 1) this.flight.push({ x: h.x, y: h.y });
      for (const b of this.balls) if (b.id && b.onTable && Math.hypot(b.x - h.x, b.y - h.y) < DRAGON.reach) this.pot(b, 0, true);
      if (t >= DRAGON.secs || !this.objectBalls().length) this.landed = this.time;
    } else if (m.move === 'kick') {
      const k = Math.min(1, t / KICK.grow, (KICK.secs - t) / (KICK.secs - KICK.until));
      cue.r = BALL_R * (1 + (KICK.big - 1) * Math.max(0, k));
      cue.mass = KICK.mass;
      const s = Math.hypot(cue.vx, cue.vy);
      if (t < KICK.until && s > 0 && s < KICK.roll) {
        cue.vx *= KICK.roll / s;
        cue.vy *= KICK.roll / s;
      }
      this.smash(cue);
      if (t >= KICK.secs) {
        this.moveTime = null;
        cue.r = BALL_R;
        cue.mass = 1;
      }
    } else {
      // along the drawn line whatever is in the way
      const path = m.path!;
      let left = from * THREAD_SPEED;
      let i = 1;
      let l = 0;
      for (; i < path.length; left -= l, i++) {
        l = Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y);
        if (left < l) break;
      }
      const done = i >= path.length;
      const [a, b] = done ? [path[path.length - 2], path[path.length - 1]] : [path[i - 1], path[i]];
      const seg = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      const speed = done ? THREAD_SPEED * THREAD_LEAVE : THREAD_SPEED;
      cue.x = done ? b.x : a.x + ((b.x - a.x) * left) / seg;
      cue.y = done ? b.y : a.y + ((b.y - a.y) * left) / seg;
      cue.vx = ((b.x - a.x) / seg) * speed;
      cue.vy = ((b.y - a.y) / seg) * speed;
      cue.mass = done ? 1 : 1e6;
      this.smash(cue, THREAD_REACH);
      if (done) this.moveTime = null;
    }
  }

  /** Which way the player steers at `t`. It is written down as it happens, and read back when the shot is played again. */
  private steered(t: number, { secs, every }: { secs: number; every: number }): Pt {
    const { tilt } = this.mods.wuxia!;
    const k = Math.min(Math.round(secs / every) - 1, Math.floor(t / every + 1e-9));
    if (tilt!.length <= k) tilt!.push({ x: Math.round(this.steer.x * 100) / 100, y: Math.round(this.steer.y * 100) / 100 });
    return tilt![k];
  }

  /** The dragon blows the table apart: everything flies off from the middle, more or less. */
  private blast() {
    const rnd = seeded(this.mods.wuxia!.seed ?? 0);
    const [min, max] = DRAGON.blast;
    for (const b of this.balls.filter((o) => o.onTable).sort((p, q) => p.id - q.id)) {
      const a = Math.atan2(b.y - TABLE_H / 2, b.x - TABLE_W / 2) + (rnd() - 0.5) * 2;
      const v = min + rnd() * (max - min);
      b.vx = Math.cos(a) * v;
      b.vy = Math.sin(a) * v;
    }
    this.moveTime = null;
    this.events.push({ type: 'blast' });
  }

  /** One shake of the bear: every ball jumps some way, and on the last the two halves of the table throw them apart. */
  private quake(n: number) {
    const rnd = seeded((this.mods.wuxia!.seed ?? 0) * 3 + n);
    const [min, max] = BEAR.push[n];
    for (const b of this.balls.filter((o) => o.onTable).sort((p, q) => p.id - q.id)) {
      const a = rnd() * Math.PI * 2;
      const v = min + rnd() * (max - min);
      b.vx += Math.cos(a) * v;
      b.vy += Math.sin(a) * v + (n === 2 ? Math.sign(b.y - TABLE_H / 2) * BEAR.split : 0);
      if (n === 2 && rnd() < BEAR.pots && b.id) this.fling(b, b.vx, b.vy);
    }
    this.events.push({ type: 'quake', n });
  }

  step(dt: number) {
    this.time += dt;
    if (this.moveTime !== null) this.stepMove(dt);
    if (this.moveTime !== null && this.mods.wuxia!.move === 'flash') return; // nothing rolls
    const leaning = this.moveTime !== null && this.mods.wuxia!.move === 'sway';
    const fm = this.mods.feltFrictionMultiplier;
    const mag = this.mods.magneticPocketId !== null ? POCKETS[this.mods.magneticPocketId] : null;

    for (const b of this.balls) {
      if (!b.onTable) continue;
      let s = Math.hypot(b.vx, b.vy);
      if (mag && b.id !== 0 && b.to === null && this.mods.wuxia?.move === 'scorpion' && Math.hypot(mag.x - b.x, mag.y - b.y) < SCORPION.radius) this.take(b, mag.id, TAKEN.drag); // rolling or not
      if (b.to !== null) {
        s = Math.min(TAKEN.top, Math.hypot(b.vx, b.vy) + TAKEN.pull * dt);
        this.take(b, b.to, s);
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.roll += (s * dt) / BALL_R;
        continue;
      }
      if (mag && b.id !== 0 && s > 5) {
        const dx = mag.x - b.x;
        const dy = mag.y - b.y;
        const d = Math.hypot(dx, dy);
        if (d < MAGNET_RADIUS && d > 0.01) {
          const a = MAGNET_PULL * (0.4 + 0.6 * (1 - d / MAGNET_RADIUS));
          b.vx += (dx / d) * a * dt;
          b.vy += (dy / d) * a * dt;
          s = Math.hypot(b.vx, b.vy);
        }
      }
      if (s > 0) {
        const drop = (ROLL_DECEL * fm + LINEAR_DAMP * fm * s) * dt;
        if (drop >= s || (s < SLEEP_SPEED && !leaning)) {
          b.vx = 0;
          b.vy = 0;
        } else {
          const k = (s - drop) / s;
          b.vx *= k;
          b.vy *= k;
        }
      }
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.roll += (Math.hypot(b.vx, b.vy) * dt) / BALL_R;
    }

    this.capturePockets();
    this.resolveBallCollisions(dt);
    this.resolveCushions(dt);
  }

  /** The cue ball cannot be potted while a move has the table, a scorpion sits at it, or the dragon has blown it away. */
  private shutTo(b: SimBall) {
    return b.id === 0 && (this.moveTime !== null || this.mods.wuxia?.move === 'scorpion' || this.mods.wuxia?.move === 'dragon');
  }

  private capturePockets() {
    for (const b of this.balls) {
      if (!b.onTable || this.shutTo(b)) continue;
      for (const p of POCKETS) {
        if (this.sealed.has(p.id) || (b.to !== null && b.to !== p.id)) continue;
        const cap = p.capture + (this.mods.magneticPocketId === p.id ? MAGNET_CAPTURE_BONUS : 0) + (this.mods.wide ?? 0) + (this.moveTime !== null && this.mods.wuxia!.move === 'sway' ? SWAY.wide : 0);
        if ((b.x - p.x) ** 2 + (b.y - p.y) ** 2 < cap * cap) {
          this.pot(b, p.id);
          break;
        }
      }
    }
  }

  /** `hole`: into Flash Step's hole or the dragon, which are no pocket. */
  private pot(b: SimBall, pocketId: number, hole = false) {
    const speed = Math.hypot(b.vx, b.vy);
    b.onTable = false;
    b.vx = 0;
    b.vy = 0;
    const p = POCKETS[pocketId];
    this.events.push(hole ? { type: 'gulp', x: b.x, y: b.y, id: b.id } : { type: 'pot', x: p.x, y: p.y, id: b.id, pocketId, speed });
    if (b.id === 0) {
      this.telemetry.scratch = true;
      return;
    }
    const info = this.info(b.id);
    const earlyEight = info.suit === 'eight' && this.balls.some((o) => o.onTable && o.id !== 0 && this.info(o.id).suit !== 'eight');
    if (earlyEight) this.telemetry.earlyEightPotted = true;
    const pot: PottedBall = {
      id: b.id,
      number: info.number,
      suit: info.suit,
      modifier: info.modifier,
      isMutated: info.isMutated,
      pocketId,
      pocketType: p.type,
      order: this.potOrder++,
      time: this.time,
      bankShot: b.railAfterContact,
      cleanPocket: !b.railAfterContact,
      comboLinks: Math.max(0, b.depth - 1),
      cushionHits: b.cushions,
      earlyEight,
      x: Math.min(TABLE_W, Math.max(0, p.x)),
      y: Math.min(TABLE_H, Math.max(0, p.y)),
    };
    this.telemetry.pots.push(pot);
  }

  private resolveBallCollisions(dt: number) {
    const list = this.balls;
    if (this.ghostId >= 0) {
      const cue = this.cue();
      const g = list.find((b) => b.id === this.ghostId);
      if (!cue || !g || !g.onTable || Math.hypot(cue.x - g.x, cue.y - g.y) >= cue.r + g.r) this.ghostId = -2;
    }
    // One hit at a time, earliest first: a hit can turn a ball away from the next one, or knock it on through the pack.
    const free = list.map(() => dt); // time left after each ball's last hit; it was somewhere else before that
    for (let n = 0; n < MAX_HITS; n++) {
      let back = -1;
      let i = 0;
      let j = 0;
      for (let p = 0; p < list.length; p++) {
        const a = list[p];
        if (!a.onTable || a.to !== null) continue;
        for (let q = p + 1; q < list.length; q++) {
          const b = list[q];
          if (!b.onTable || b.to !== null || (a.id === 0 && b.id === this.ghostId) || (b.id === 0 && a.id === this.ghostId)) continue;
          const since = sinceTouch(b.x - a.x, b.y - a.y, b.vx - a.vx, b.vy - a.vy, a.r + b.r, Math.min(free[p], free[q]));
          if (since > back) [back, i, j] = [since, p, q];
        }
      }
      if (back < 0) break;
      const a = list[i];
      const b = list[j];
      const cueHit = a.id === 0 ? b : b.id === 0 ? a : null;
      if (cueHit && this.ghostId === -1) {
        this.ghostId = cueHit.id;
        this.mods.ghostCollisionRemaining -= 1;
        continue;
      }
      free[i] = free[j] = back;
      let dx = b.x - a.x;
      let dy = b.y - a.y;
      // go back to the moment they touched, so the ball leaves along the line the aim preview draws
      const rvx = b.vx - a.vx;
      const rvy = b.vy - a.vy;
      a.x -= a.vx * back;
      a.y -= a.vy * back;
      b.x -= b.vx * back;
      b.y -= b.vy * back;
      dx -= rvx * back;
      dy -= rvy * back;
      const d = Math.hypot(dx, dy) || 0.0001;
      const nx = dx / d;
      const ny = dy / d;
      // positional separation, mass weighted
      const overlap = a.r + b.r - d;
      const tm = a.mass + b.mass;
      a.x -= nx * overlap * (b.mass / tm);
      a.y -= ny * overlap * (b.mass / tm);
      b.x += nx * overlap * (a.mass / tm);
      b.y += ny * overlap * (a.mass / tm);

      const vn = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
      if (vn <= 0) continue;

      const cue = a.id === 0 ? a : b.id === 0 ? b : null;
      const firstCueHit = cue !== null && !this.cueFirstContact;
      const preVx = cue ? cue.vx : 0;
      const preVy = cue ? cue.vy : 0;

      const aFaster = Math.hypot(a.vx, a.vy) >= Math.hypot(b.vx, b.vy);
      let J = ((1 + BALL_RESTITUTION) * vn) / (1 / a.mass + 1 / b.mass);
      if (firstCueHit) J *= this.mods.firstHitBoost;
      const hit = cue === a ? b : a;
      const cows = firstCueHit && this.mods.wuxia?.move === 'cow' ? ballsBehind(list, hit, cue === a ? nx : -nx, cue === a ? ny : -ny) : [];
      if (cows.length) {
        J = vn; // all of it, so the cue ball does not nudge the first ball after all
        this.events.push({ type: 'through', x: hit.x, y: hit.y, id: cows[0].id });
        for (const c of cows) this.fling(c, c.x - hit.x, c.y - hit.y);
      }
      // with cows behind it, the ball that was hit passes its push on to them
      if (!cows.length || a !== hit) {
        a.vx -= (J / a.mass) * nx;
        a.vy -= (J / a.mass) * ny;
      }
      if (!cows.length || b !== hit) {
        b.vx += (J / b.mass) * nx;
        b.vy += (J / b.mass) * ny;
      }
      a.x += a.vx * back;
      a.y += a.vy * back;
      b.x += b.vx * back;
      b.y += b.vy * back;

      if (firstCueHit && cue) {
        this.cueFirstContact = true;
        this.telemetry.firstContactId = cue === a ? b.id : a.id;
        const ps = Math.hypot(preVx, preVy);
        if (ps > 0 && this.spin.y !== 0) {
          const k = followShare(this.spin, (preVx * nx + preVy * ny) / ps);
          cue.vx += preVx * k;
          cue.vy += preVy * k;
        }
        this.sideSpin *= SIDE_AFTER_HIT;
      }

      if (vn > COUNT_IMPACT) {
        this.telemetry.totalCollisions++;
        // the faster ball before impact is the striker for chain depth
        const striker = aFaster ? a : b;
        const struck = aFaster ? b : a;
        if (striker.depth >= 0 && struck.id !== 0) struck.depth = striker.depth + 1;
        for (const o of [a, b]) {
          o.railAfterContact = false;
          if (o.id !== 0) {
            o.struck++;
            this.telemetry.struckCount[o.id] = o.struck;
          }
        }
        this.events.push({ type: 'clack', x: a.x + nx * a.r, y: a.y + ny * a.r, speed: vn, a: a.id, b: b.id });
        for (const o of [a, b]) if (o.modifier === 'volatile' && !o.volatileFired && this.mods.volatileShockwave) this.shockwave(o);
      }
    }
  }

  private shockwave(src: SimBall) {
    src.volatileFired = true;
    this.events.push({ type: 'volatile', x: src.x, y: src.y, id: src.id });
    for (const o of this.balls) {
      if (o === src || !o.onTable) continue;
      const dx = o.x - src.x;
      const dy = o.y - src.y;
      const d = Math.hypot(dx, dy);
      if (d > VOLATILE_RADIUS || d < 0.01) continue;
      const imp = (VOLATILE_IMPULSE * (1 - d / VOLATILE_RADIUS)) / o.mass;
      o.vx += (dx / d) * imp;
      o.vy += (dy / d) * imp;
      o.railAfterContact = false;
      if (o.id !== 0 && src.depth >= 0 && o.depth < 0) o.depth = src.depth + 1;
    }
  }

  private resolveCushions(dt: number) {
    for (const b of this.balls) {
      if (!b.onTable || b.to !== null) continue;
      const R = b.r;
      const guarded = this.shutTo(b);
      const rest = b.modifier === 'bouncy' ? this.mods.bouncyRestitution : CUSHION_RESTITUTION;
      if (b.x < R) this.hitRail(b, R - b.x, 1, 0, rest, dt);
      else if (b.x > TABLE_W - R) this.hitRail(b, b.x - TABLE_W + R, -1, 0, rest, dt);
      if ((b.y < R || b.y > TABLE_H - R) && !guarded && inMouth(this, b.x, b.y)) {
        // in the gap of a side pocket there are only the two cushion ends to hit
        for (const j of jaws(b.y)) this.hitRound(b, j.x, j.y, R, rest, 'jaw', dt);
      } else if (b.y < R) this.hitRail(b, R - b.y, 0, 1, rest, dt);
      else if (b.y > TABLE_H - R) this.hitRail(b, b.y - TABLE_H + R, 0, -1, rest, dt);

      for (const pid of this.sealed) this.hitRound(b, POCKETS[pid].x, POCKETS[pid].y, R + BUMPER_RADIUS, BUMPER_RESTITUTION, 'bumper', dt);
      if (guarded) for (const p of POCKETS) this.hitRound(b, p.x, p.y, p.capture + (this.mods.wide ?? 0) + 0.4, rest, 'jaw', dt); // clear of the next shot's wider pockets too
    }
  }

  /** `deep` is how far the ball got into the rail. Like a ball hit, the bounce happens at the moment they touched. */
  private hitRail(b: SimBall, deep: number, nx: number, ny: number, rest: number, dt: number) {
    const into = -(b.vx * nx + b.vy * ny);
    const back = into > 0 && deep <= into * dt ? deep / into : 0;
    b.x -= b.vx * back;
    b.y -= b.vy * back;
    if (back === 0) {
      b.x += nx * deep;
      b.y += ny * deep;
    }
    if (into <= 0) return;
    this.bounce(b, nx, ny, rest, 'cushion');
    b.x += b.vx * back;
    b.y += b.vy * back;
  }

  /** A cushion end or a covered pocket: round, and hit when the ball centre is closer than `min`. */
  private hitRound(b: SimBall, x: number, y: number, min: number, rest: number, kind: 'jaw' | 'bumper', dt: number) {
    let dx = b.x - x;
    let dy = b.y - y;
    const back = sinceTouch(dx, dy, b.vx, b.vy, min, dt);
    if (back < 0) return;
    dx -= b.vx * back;
    dy -= b.vy * back;
    const d = Math.hypot(dx, dy) || 0.0001;
    const nx = dx / d;
    const ny = dy / d;
    b.x = x + nx * min;
    b.y = y + ny * min;
    if (b.vx * nx + b.vy * ny >= 0) return;
    this.bounce(b, nx, ny, rest, kind);
    b.x += b.vx * back;
    b.y += b.vy * back;
  }

  private bounce(b: SimBall, nx: number, ny: number, rest: number, kind: 'cushion' | 'jaw' | 'bumper') {
    const speed = Math.abs(b.vx * nx + b.vy * ny);
    Object.assign(b, rebound(b.vx, b.vy, nx, ny, rest, b.id === 0 ? this.sideSpin : 0));
    if (b.id === 0) this.sideSpin *= SIDE_AFTER_RAIL;
    if (kind !== 'bumper') {
      // rattling in off a jaw is not a bank
      if (kind === 'cushion' && speed > 1) {
        b.cushions++;
        b.railAfterContact = true;
        this.telemetry.totalCushionHits++;
        this.telemetry.cushionHitsByBall[b.id] = b.cushions;
      }
      this.events.push({ type: 'cushion', x: b.x - nx * BALL_R, y: b.y - ny * BALL_R, speed, id: b.id });
    } else {
      this.events.push({ type: 'bumper', x: b.x, y: b.y, speed });
    }
  }

  isClear(x: number, y: number, ignoreId = -1): boolean {
    return this.onCloth(x, y) && this.balls.every((b) => !b.onTable || b.id === ignoreId || Math.hypot(b.x - x, b.y - y) >= BALL_R * 2 + 0.05);
  }

  /** Room for a ball here, if no other ball is in the way. */
  onCloth(x: number, y: number): boolean {
    if (x < BALL_R || x > TABLE_W - BALL_R || y < BALL_R || y > TABLE_H - BALL_R) return false;
    for (const p of POCKETS) if (Math.hypot(x - p.x, y - p.y) < p.capture + BALL_R) return false;
    for (const pid of this.sealed) {
      const p = POCKETS[pid];
      if (Math.hypot(x - p.x, y - p.y) < BUMPER_RADIUS + BALL_R + 0.2) return false;
    }
    return true;
  }

  /** Foot spot, else the nearest clear spot walking toward the foot rail, then anywhere. */
  findClearSpot(x = FOOT_SPOT.x, y = FOOT_SPOT.y, ignoreId = -1): { x: number; y: number } {
    if (this.isClear(x, y, ignoreId)) return { x, y };
    for (let r = 1; r < 120; r += 0.5) {
      for (let k = 0; k < 24; k++) {
        const a = (k / 24) * Math.PI * 2;
        const cx = x + Math.cos(a) * r;
        const cy = y + Math.sin(a) * r;
        if (this.isClear(cx, cy, ignoreId)) return { x: cx, y: cy };
      }
    }
    return { x, y };
  }
}

// ── Hit testing ─────────────────────────────────────────────────────
export function hitTestBall(balls: SimBall[], x: number, y: number, radiusMul = 1.35): SimBall | null {
  let best: SimBall | null = null;
  let bestD = BALL_R * radiusMul;
  for (const b of balls) {
    if (!b.onTable) continue;
    const d = Math.hypot(b.x - x, b.y - y);
    if (d <= bestD) {
      best = b;
      bestD = d;
    }
  }
  return best;
}

// ── Aim raycast ─────────────────────────────────────────────────────
export interface Seg {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface AimPrediction {
  cuePath: Seg[];
  ghost: { x: number; y: number } | null;
  targetId: number | null;
  targetDir: { x: number; y: number } | null;
  targetPath: Seg[];
  cueAfter: Seg[];
  through: number[]; // Hit the Cow: the balls that will fly
}

function rayCircle(px: number, py: number, dx: number, dy: number, cx: number, cy: number, r: number): number {
  const ox = px - cx;
  const oy = py - cy;
  const b = ox * dx + oy * dy;
  const c = ox * ox + oy * oy - r * r;
  const disc = b * b - c;
  if (disc < 0) return Infinity;
  // already touching counts as a hit right away, unless it is on its way out
  return b < 0 ? Math.max(-b - Math.sqrt(disc), 1e-4) : Infinity;
}

/** Is a ball at the long rail in front of an open side pocket? */
function inMouth(world: PhysicsWorld, x: number, y: number): boolean {
  return Math.abs(x - TABLE_W / 2) < SIDE_MOUTH && !world.sealed.has(y < TABLE_H / 2 ? 1 : 4);
}

/** Cushion ends on both sides of the side pocket nearest to `y`. */
function jaws(y: number) {
  const edge = y < TABLE_H / 2 ? 0 : TABLE_H;
  return [
    { x: TABLE_W / 2 - SIDE_MOUTH, y: edge },
    { x: TABLE_W / 2 + SIDE_MOUTH, y: edge },
  ];
}

interface Wall {
  t: number;
  nx: number;
  ny: number;
  bumper: boolean;
}

function rayWalls(world: PhysicsWorld, px: number, py: number, dx: number, dy: number): Wall {
  const R = BALL_R;
  let best: Wall = { t: Infinity, nx: 0, ny: 0, bumper: false };
  const test = (at: number, nx: number, ny: number, bumper = false) => {
    const t = Math.max(at, 1e-4); // a ball resting on the rail bounces right away
    if (t < best.t) best = { t, nx, ny, bumper };
  };
  if (dx < 0) test((R - px) / dx, 1, 0);
  if (dx > 0) test((TABLE_W - R - px) / dx, -1, 0);
  if (dy !== 0) {
    const t = ((dy < 0 ? R : TABLE_H - R) - py) / dy;
    const y = dy < 0 ? 0 : TABLE_H;
    if (!inMouth(world, px + dx * t, y)) test(t, 0, -Math.sign(dy));
    else for (const j of jaws(y)) {
      const tj = rayCircle(px, py, dx, dy, j.x, j.y, R);
      test(tj, (px + dx * tj - j.x) / R, (py + dy * tj - j.y) / R);
    }
  }
  for (const pid of world.sealed) {
    const p = POCKETS[pid];
    const min = R + BUMPER_RADIUS;
    const t = rayCircle(px, py, dx, dy, p.x, p.y, min);
    test(t, (px + dx * t - p.x) / min, (py + dy * t - p.y) / min, true);
  }
  return best;
}

/** Distance along the ray to the first open pocket the ball centre would drop into. */
function rayPocket(world: PhysicsWorld, px: number, py: number, dx: number, dy: number): number {
  let t = Infinity;
  for (const p of POCKETS) if (!world.sealed.has(p.id)) t = Math.min(t, rayCircle(px, py, dx, dy, p.x, p.y, p.capture));
  return t;
}

/** Direction after bouncing off `w`. */
function bend(dx: number, dy: number, w: Wall, rest: number, side: number): [number, number] {
  const { vx, vy } = rebound(dx, dy, w.nx, w.ny, w.bumper ? BUMPER_RESTITUTION : rest, side);
  const l = Math.hypot(vx, vy) || 1;
  return [vx / l, vy / l];
}

function traceSimple(world: PhysicsWorld, x: number, y: number, dx: number, dy: number, bounces: number, ignore: number[], maxLen: number, rest: number, side: number): Seg[] {
  const segs: Seg[] = [];
  let left = maxLen;
  for (let k = 0; k <= bounces && left > 0; k++) {
    const w = rayWalls(world, x, y, dx, dy);
    let t = w.t;
    let ballHit = false;
    for (const b of world.balls) {
      if (!b.onTable || ignore.includes(b.id)) continue;
      const tb = rayCircle(x, y, dx, dy, b.x, b.y, BALL_R * 2);
      if (tb < t) {
        t = tb;
        ballHit = true;
      }
    }
    const tp = rayPocket(world, x, y, dx, dy);
    const potted = tp < t;
    t = Math.min(t, tp, left);
    segs.push({ x1: x, y1: y, x2: x + dx * t, y2: y + dy * t });
    left -= t;
    if (ballHit || potted || t !== w.t) break;
    x += dx * t;
    y += dy * t;
    [dx, dy] = bend(dx, dy, w, rest, side);
    side *= SIDE_AFTER_RAIL;
  }
  return segs;
}

/**
 * Predict the cue path: up to `bounces` rail bounces before contact, ghost ball,
 * object-ball direction and (optionally) post-collision paths, with the shot's spin and cards counted in.
 */
export function predictAim(world: PhysicsWorld, dirX: number, dirY: number, opts: { bounces: number; detailed: boolean; skipFirstBall: boolean; spin?: Spin; mods?: ShotMods }): AimPrediction {
  const { spin = { x: 0, y: 0 }, mods = defaultMods() } = opts;
  let side = spin.x;
  const cue = world.cue();
  const out: AimPrediction = { cuePath: [], ghost: null, targetId: null, targetDir: null, targetPath: [], cueAfter: [], through: [] };
  if (!cue || !cue.onTable) return out;
  const len = Math.hypot(dirX, dirY) || 1;
  let dx = dirX / len;
  let dy = dirY / len;
  let x = cue.x;
  let y = cue.y;
  let skipped = !opts.skipFirstBall;
  const ignore = [0];
  for (let k = 0; k <= opts.bounces; k++) {
    const w = rayWalls(world, x, y, dx, dy);
    let tBall = Infinity;
    let hit: SimBall | null = null;
    for (const b of world.balls) {
      if (!b.onTable || ignore.includes(b.id)) continue;
      const t = rayCircle(x, y, dx, dy, b.x, b.y, BALL_R * 2);
      if (t < tBall) {
        tBall = t;
        hit = b;
      }
    }
    if (hit && tBall < w.t && !skipped) {
      // Ghost Ball: the first ball is passed through
      skipped = true;
      ignore.push(hit.id);
      k--;
      continue;
    }
    if (hit && tBall < w.t) {
      const gx = x + dx * tBall;
      const gy = y + dy * tBall;
      out.cuePath.push({ x1: x, y1: y, x2: gx, y2: gy });
      out.ghost = { x: gx, y: gy };
      out.targetId = hit.id;
      const tx = hit.x - gx;
      const ty = hit.y - gy;
      const tl = Math.hypot(tx, ty) || 1;
      out.targetDir = { x: tx / tl, y: ty / tl };
      const objLen = opts.detailed ? 260 : 26;
      if (mods.wuxia?.move === 'cow') out.through = ballsBehind(world.balls, hit, tx / tl, ty / tl).map((b) => b.id);
      const cow = out.through.length > 0; // then the ball that is hit goes nowhere
      if (!cow) out.targetPath = traceSimple(world, hit.x, hit.y, tx / tl, ty / tl, opts.detailed ? 1 : 0, [hit.id, 0], objLen, hit.modifier === 'bouncy' ? mods.bouncyRestitution : CUSHION_RESTITUTION, 0);
      // the cue ball gives up most of its speed along the line of the hit, then follow or draw kicks in
      const dot = dx * out.targetDir.x + dy * out.targetDir.y;
      const lost = ((1 + (cow ? 1 : BALL_RESTITUTION)) * dot * mods.firstHitBoost) / (1 + mods.cueMassMultiplier);
      const kept = 1 + followShare(spin, dot);
      let cx = dx * kept - lost * out.targetDir.x;
      let cy = dy * kept - lost * out.targetDir.y;
      const cl = Math.hypot(cx, cy);
      if (cl > 0.05) {
        cx /= cl;
        cy /= cl;
        out.cueAfter = traceSimple(world, gx, gy, cx, cy, opts.detailed ? 1 : 0, [0, hit.id], opts.detailed ? 140 : 18 * cl, CUSHION_RESTITUTION, side * SIDE_AFTER_HIT);
      }
      return out;
    }
    const tp = rayPocket(world, x, y, dx, dy);
    if (tp < w.t && tp < tBall) {
      out.cuePath.push({ x1: x, y1: y, x2: x + dx * tp, y2: y + dy * tp }); // scratch: the path ends in the pocket
      return out;
    }
    out.cuePath.push({ x1: x, y1: y, x2: x + dx * w.t, y2: y + dy * w.t });
    x += dx * w.t;
    y += dy * w.t;
    [dx, dy] = bend(dx, dy, w, CUSHION_RESTITUTION, side);
    side *= SIDE_AFTER_RAIL;
  }
  return out;
}

/** Pocket the aimed object ball is most likely heading for (Magnetic Pocket auto-target). */
export function aimedPocket(world: PhysicsWorld, pred: AimPrediction): number {
  const cue = world.cue();
  const target = pred.targetId !== null ? world.balls.find((b) => b.id === pred.targetId) : null;
  const ox = target ? target.x : (pred.cuePath.at(-1)?.x2 ?? cue?.x ?? 0);
  const oy = target ? target.y : (pred.cuePath.at(-1)?.y2 ?? cue?.y ?? 0);
  const dir = pred.targetDir;
  let best = 0;
  let bestScore = -Infinity;
  for (const p of POCKETS) {
    if (world.sealed.has(p.id)) continue;
    const px = p.x - ox;
    const py = p.y - oy;
    const pl = Math.hypot(px, py) || 1;
    const score = dir ? (px * dir.x + py * dir.y) / pl : -pl;
    if (score > bestScore) {
      bestScore = score;
      best = p.id;
    }
  }
  return best;
}

// ── Rack layout ─────────────────────────────────────────────────────
/** 15 triangle positions; index 4 is the centre (8-ball) spot, index 0 the apex. */
export function rackPositions(): { x: number; y: number }[] {
  const gap = 0.04;
  const dx = (BALL_R * 2 + gap) * Math.cos(Math.PI / 6);
  const out: { x: number; y: number }[] = [];
  for (let row = 0; row < 5; row++) {
    for (let j = 0; j <= row; j++) {
      out.push({ x: FOOT_SPOT.x + row * dx, y: FOOT_SPOT.y + (j - row / 2) * (BALL_R * 2 + gap) });
    }
  }
  return out;
}

export function shuffle<T>(arr: T[], rnd: () => number = Math.random): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Place balls in a triangle: one 8-ball on the centre spot, the rest shuffled from the apex back. No rack is perfectly tight, or the same break would always pot the same ball. */
export function layoutRack(balls: { id: number; suit: Suit }[], rnd: () => number = Math.random): Map<number, { x: number; y: number }> {
  const loose = () => (rnd() - 0.5) * 0.028; // stays inside the gap between two balls
  const pos = rackPositions().map((p) => ({ x: p.x + loose(), y: p.y + loose() }));
  const out = new Map<number, { x: number; y: number }>();
  const eight = balls.find((b) => b.suit === 'eight');
  const rest = shuffle(balls.filter((b) => b !== eight), rnd);
  if (eight) out.set(eight.id, pos[4]);
  const free = pos.filter((_, i) => !eight || i !== 4);
  rest.forEach((b, i) => out.set(b.id, free[i]));
  return out;
}
