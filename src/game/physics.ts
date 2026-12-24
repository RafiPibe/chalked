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
import type { Modifier, PottedBall, ShotMods, ShotTelemetry, Spin, Suit } from './types';

export interface SimBall {
  id: number; // 0 = cue
  x: number;
  y: number;
  vx: number;
  vy: number;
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
  | { type: 'volatile'; x: number; y: number; id: number };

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
  return { id, x, y, vx: 0, vy: 0, mass: 1, onTable: true, modifier, roll: Math.random() * 6, cushions: 0, railAfterContact: false, depth: id === 0 ? 0 : -1, struck: 0, volatileFired: false };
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
    this.mods = mods;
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
      b.cushions = 0;
      b.railAfterContact = false;
      b.depth = b.id === 0 ? 0 : -1;
      b.struck = 0;
      b.volatileFired = false;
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
    return this.balls.every((b) => !b.onTable || (b.vx === 0 && b.vy === 0));
  }

  step(dt: number) {
    this.time += dt;
    const fm = this.mods.feltFrictionMultiplier;
    const mag = this.mods.magneticPocketId !== null ? POCKETS[this.mods.magneticPocketId] : null;

    for (const b of this.balls) {
      if (!b.onTable) continue;
      let s = Math.hypot(b.vx, b.vy);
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
        if (drop >= s || s < SLEEP_SPEED) {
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

  private capturePockets() {
    for (const b of this.balls) {
      if (!b.onTable) continue;
      for (const p of POCKETS) {
        if (this.sealed.has(p.id)) continue;
        const cap = p.capture + (this.mods.magneticPocketId === p.id ? MAGNET_CAPTURE_BONUS : 0);
        if ((b.x - p.x) ** 2 + (b.y - p.y) ** 2 < cap * cap) {
          this.pot(b, p.id);
          break;
        }
      }
    }
  }

  private pot(b: SimBall, pocketId: number) {
    const speed = Math.hypot(b.vx, b.vy);
    b.onTable = false;
    b.vx = 0;
    b.vy = 0;
    const p = POCKETS[pocketId];
    this.events.push({ type: 'pot', x: p.x, y: p.y, id: b.id, pocketId, speed });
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
    const minD = BALL_R * 2;
    if (this.ghostId >= 0) {
      const cue = this.cue();
      const g = list.find((b) => b.id === this.ghostId);
      if (!cue || !g || !g.onTable || Math.hypot(cue.x - g.x, cue.y - g.y) >= minD) this.ghostId = -2;
    }
    // One hit at a time, earliest first: a hit can turn a ball away from the next one, or knock it on through the pack.
    const free = list.map(() => dt); // time left after each ball's last hit; it was somewhere else before that
    for (let n = 0; n < MAX_HITS; n++) {
      let back = -1;
      let i = 0;
      let j = 0;
      for (let p = 0; p < list.length; p++) {
        const a = list[p];
        if (!a.onTable) continue;
        for (let q = p + 1; q < list.length; q++) {
          const b = list[q];
          if (!b.onTable || (a.id === 0 && b.id === this.ghostId) || (b.id === 0 && a.id === this.ghostId)) continue;
          const since = sinceTouch(b.x - a.x, b.y - a.y, b.vx - a.vx, b.vy - a.vy, minD, Math.min(free[p], free[q]));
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
      const overlap = minD - d;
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
      a.vx -= (J / a.mass) * nx;
      a.vy -= (J / a.mass) * ny;
      b.vx += (J / b.mass) * nx;
      b.vy += (J / b.mass) * ny;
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
        this.events.push({ type: 'clack', x: a.x + nx * BALL_R, y: a.y + ny * BALL_R, speed: vn, a: a.id, b: b.id });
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
    const R = BALL_R;
    for (const b of this.balls) {
      if (!b.onTable) continue;
      const rest = b.modifier === 'bouncy' ? this.mods.bouncyRestitution : CUSHION_RESTITUTION;
      if (b.x < R) this.hitRail(b, R - b.x, 1, 0, rest, dt);
      else if (b.x > TABLE_W - R) this.hitRail(b, b.x - TABLE_W + R, -1, 0, rest, dt);
      if ((b.y < R || b.y > TABLE_H - R) && inMouth(this, b.x, b.y)) {
        // in the gap of a side pocket there are only the two cushion ends to hit
        for (const j of jaws(b.y)) this.hitRound(b, j.x, j.y, R, rest, 'jaw', dt);
      } else if (b.y < R) this.hitRail(b, R - b.y, 0, 1, rest, dt);
      else if (b.y > TABLE_H - R) this.hitRail(b, b.y - TABLE_H + R, 0, -1, rest, dt);

      for (const pid of this.sealed) this.hitRound(b, POCKETS[pid].x, POCKETS[pid].y, R + BUMPER_RADIUS, BUMPER_RESTITUTION, 'bumper', dt);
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
    if (x < BALL_R || x > TABLE_W - BALL_R || y < BALL_R || y > TABLE_H - BALL_R) return false;
    for (const p of POCKETS) if (Math.hypot(x - p.x, y - p.y) < p.capture + BALL_R) return false;
    for (const pid of this.sealed) {
      const p = POCKETS[pid];
      if (Math.hypot(x - p.x, y - p.y) < BUMPER_RADIUS + BALL_R + 0.2) return false;
    }
    return this.balls.every((b) => !b.onTable || b.id === ignoreId || Math.hypot(b.x - x, b.y - y) >= BALL_R * 2 + 0.05);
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
  const out: AimPrediction = { cuePath: [], ghost: null, targetId: null, targetDir: null, targetPath: [], cueAfter: [] };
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
      out.targetPath = traceSimple(world, hit.x, hit.y, tx / tl, ty / tl, opts.detailed ? 1 : 0, [hit.id, 0], objLen, hit.modifier === 'bouncy' ? mods.bouncyRestitution : CUSHION_RESTITUTION, 0);
      // the cue ball gives up most of its speed along the line of the hit, then follow or draw kicks in
      const dot = dx * out.targetDir.x + dy * out.targetDir.y;
      const lost = ((1 + BALL_RESTITUTION) * dot * mods.firstHitBoost) / (1 + mods.cueMassMultiplier);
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
