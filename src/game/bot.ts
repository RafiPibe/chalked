import { effectiveOf, groupDuel, groupOf, ranOut, useGameStore } from '../store/gameStore';
import { pays } from './classic';
import { BALL_R, MAX_SHOT_SPEED, POCKETS, SCORE, SIDE_MOUTH, TABLE_H, TABLE_W } from './config';
import { cardCost } from './content';
import { defaultMods, PhysicsWorld } from './physics';
import { scoreShot } from './scoring';
import { applyBallTransform, isMutated, suitFlip } from './transforms';
import type { CardInstance, Ident, Level, PottedBall, ScoringInput, Suit } from './types';

/**
 * Reads the table and picks a shot and cards for whoever's turn it is in the store.
 * The Devil, the Classic bot and the balance script all play with it.
 */
const st = () => useGameStore.getState();
const gauss = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());
/** Chance that a normal error stays within `t` standard deviations. */
const within = (t: number) => Math.tanh((t * 2) / Math.sqrt(2 * Math.PI) * 1.05);

export interface Shot {
  ballId: number;
  pocket: number;
  dx: number;
  dy: number;
  power: number;
  p: number; // chance to pot
  pMagnet: number;
}

export interface Plan {
  value: number;
  shot: Shot | null;
  cards: CardInstance[];
  wash?: 'solid' | 'stripe';
}

const ON_BALL = ['suit_flip', 'fresh_coat', 'bump_up', 'drop_and_cash', 'dial_in', 'wild_eight'];
/** Cards the bot has no plan for. */
export const UNUSED = ['mirror_ball', 'ghost_ball'];

const speedFor = (dist: number, end = 0) => Math.sqrt(end * end + 110 * dist) + 0.42 * dist;

const fakePot = (id: number, who: Ident, pocketId: number, mutated: boolean): PottedBall => ({
  id, ...who, modifier: st().runBalls.find((b) => b.id === id)?.modifier ?? null, isMutated: mutated, pocketId, pocketType: POCKETS[pocketId].type,
  order: 0, time: 0, bankShot: false, cleanPocket: true, comboLinks: 0, cushionHits: 0, earlyEight: false, x: 0, y: 0,
});

export const infoFor = (id: number) => {
  const r = effectiveOf(st(), id)!;
  return { ...r.eff, modifier: r.ball.modifier, isMutated: r.mutated };
};

/** Devil's Dealing by Classic rules: would a ball of this suit score for whoever is up? */
const mayPot = (suit: Suit) => !groupDuel(st()) || pays(suit, groupOf(st(), st().turn), ranOut(st(), st().turn));
/** What another shot is worth, on top of the points of the one that earns it. */
const AGAIN = 120;

/** `aimError` is how far off it shoots, in degrees (one standard deviation). It also prefers shots it is likely to make. */
export function createBot(world: PhysicsWorld, aimError: () => number) {
  const blocked = (x1: number, y1: number, x2: number, y2: number, skip: number[]) => {
    const l = Math.hypot(x2 - x1, y2 - y1) || 1;
    const ux = (x2 - x1) / l;
    const uy = (y2 - y1) / l;
    return world.balls.some((b) => {
      if (!b.onTable || skip.includes(b.id)) return false;
      const t = (b.x - x1) * ux + (b.y - y1) * uy;
      return t > 0 && t < l && Math.abs((b.x - x1) * uy - (b.y - y1) * ux) < BALL_R * 1.95;
    });
  };

  function findShots(cx: number, cy: number): Shot[] {
    const out: Shot[] = [];
    const err = (aimError() * Math.PI) / 180;
    for (const b of world.objectBalls()) {
      for (const p of POCKETS) {
        if (world.sealed.has(p.id)) continue;
        // a side pocket is entered through its mouth, which narrows the flatter the angle
        const side = p.type === 'side';
        const py = side ? (p.y < 0 ? 0 : TABLE_H) : p.y;
        const d = Math.hypot(p.x - b.x, py - b.y) || 1;
        const ux = (p.x - b.x) / d;
        const uy = (py - b.y) / d;
        const gap = side ? SIDE_MOUTH * Math.abs(uy) - BALL_R + 0.6 : p.capture - 0.6; // a jaw can still knock it in
        if (gap < 0.5) continue;
        const gx = b.x - ux * BALL_R * 2;
        const gy = b.y - uy * BALL_R * 2;
        if (gx < BALL_R || gx > TABLE_W - BALL_R || gy < BALL_R || gy > TABLE_H - BALL_R) continue;
        const D = Math.hypot(gx - cx, gy - cy) || 1;
        const dx = (gx - cx) / D;
        const dy = (gy - cy) / D;
        const cos = dx * ux + dy * uy;
        if (cos < 0.25 || blocked(cx, cy, gx, gy, [0, b.id]) || blocked(b.x, b.y, p.x, py, [0, b.id])) continue;
        const need = speedFor(D, speedFor(d) / (0.96 * cos)) * 1.35;
        if (need > MAX_SHOT_SPEED) continue;
        const spread = Math.hypot((D * err) / (BALL_R * 2 * cos), 0.01);
        const open = Math.atan(gap / d);
        out.push({ ballId: b.id, pocket: p.id, dx, dy, power: Math.max(0.3, need / MAX_SHOT_SPEED), p: within(open / spread), pMagnet: within((open * 1.6) / spread) });
      }
    }
    return out;
  }

  function subsets(hand: CardInstance[], chalk: number): CardInstance[][] {
    let out: CardInstance[][] = [[]];
    for (const c of hand) {
      if (UNUSED.includes(c.cardId) || c.uid === st().lockedCardUid) continue;
      out = out.concat(out.filter((s) => s.reduce((n, q) => n + cardCost(q), cardCost(c)) <= chalk).map((s) => [...s, c]));
    }
    return out;
  }

  function worth(shot: Shot, cards: CardInstance[], wash?: 'solid' | 'stripe'): number {
    const s = st();
    const ids = cards.map((c) => c.cardId);
    const run = s.runBalls.find((b) => b.id === shot.ballId)!;
    let ball = { ...run, ...infoFor(shot.ballId) };
    const changed: number[] = [];
    for (const id of ids) {
      if (!ON_BALL.includes(id)) continue;
      const r = applyBallTransform(id, ball, s.rackRunStreak);
      if (!r) return -1;
      ball = { ...ball, ...r.next };
      changed.push(ball.id);
    }
    if (wash && ball.suit !== 'eight') {
      if (ball.suit !== wash) {
        ball = { ...ball, ...suitFlip(ball) };
        changed.push(ball.id);
      }
    }
    const lone = world.objectBalls().every((b) => b.id === shot.ballId || infoFor(b.id).suit === 'eight');
    const ruled = groupDuel(s);
    const gone = ruled && ranOut(s, s.turn);
    if (!mayPot(ball.suit)) return -1;
    const early = ball.suit === 'eight' && !lone && !gone;
    if (early && !ids.includes('early_eight')) return -1;
    const input: ScoringInput = {
      pots: [{ ...fakePot(ball.id, { number: ball.number, suit: ball.suit }, shot.pocket, isMutated(run, ball)), earlyEight: early }],
      totalCushionHits: 3, totalCollisions: 3, scratch: false, earlyEightPotted: early,
      played: ids, relics: s.relics,
      finishes: [...cards.map((c) => ({ finish: c.finish, name: '' })), ...s.relics.map((id) => ({ finish: s.relicFinishes[id], name: '' }))].flatMap((f) => (f.finish ? [{ finish: f.finish, name: '' }] : [])),
      streak: s.rackRunStreak, pottedNumbers: s.pottedNumbers, glassPolishUsed: s.glassPolishUsed, transformedIds: changed,
      lastShot: !s.isBreak && s.shotsLeft === 1, chipsHeld: s.chips, coinHeads: false,
    };
    const r = scoreShot(input);
    // a longer run pays again on later shots, if the next number is still up
    const next = world.objectBalls().some((b) => b.id !== shot.ballId && infoFor(b.id).number === ball.number + 1);
    const later = next ? r.base * SCORE.runStep * r.nextStreak.rackRunSequence.length * 0.35 : 0;
    const p = ids.includes('magnetic_pocket') ? shot.pMagnet : shot.p;
    const coin = ids.includes('double_or_nothing') ? 1.5 : 1;
    const again = ruled && !gone && ball.suit !== 'eight' ? AGAIN : 0;
    return p * (r.total * coin + later + again + r.chips * 12) * (ids.includes('mulligan_chalk') ? 1.04 : 1);
  }

  function plan(cx: number, cy: number, withCards = true): Plan {
    const s = st();
    const shots = findShots(cx, cy).map((shot) => ({ shot, v: worth(shot, []) })).sort((a, b) => b.v - a.v).slice(0, 10);
    let best: Plan = { value: 0, shot: null, cards: [] };
    for (const cards of withCards ? subsets(s.hand, s.chalk) : [[]]) {
      const washes = cards.some((c) => c.cardId === 'table_wash') ? (['solid', 'stripe'] as const) : [undefined];
      for (const wash of washes) for (const { shot } of shots) {
        const value = worth(shot, cards, wash) - cards.length * 0.01;
        if (value > best.value) best = { value, shot, cards, wash };
      }
    }
    return best;
  }

  /** On a break or with nothing on: whatever adds points if something happens to drop. */
  function luckyCards(): CardInstance[] {
    const any = world.objectBalls().find((b) => infoFor(b.id).suit !== 'eight' && mayPot(infoFor(b.id).suit));
    if (!any) return [];
    const shot: Shot = { ballId: any.id, pocket: 0, dx: 1, dy: 0, power: 1, p: 1, pMagnet: 1 };
    const skip = [...ON_BALL, 'table_wash', 'magnetic_pocket'];
    let best = { v: -1, cards: [] as CardInstance[] };
    for (const cards of subsets(st().hand.filter((c) => !skip.includes(c.cardId)), st().chalk)) {
      const harder = cards.filter((c) => c.cardId === 'power_break' || c.cardId === 'heavy_cue').length;
      const v = worth(shot, cards) * [0.22, 0.58, 0.75][Math.min(2, harder)]; // measured chance that a break pots something
      if (v > best.v) best = { v, cards };
    }
    return best.cards;
  }

  /** Play one card of the plan, aimed at the ball or pocket it was picked for. */
  function play(p: Plan, card: CardInstance) {
    if (!st().playCard(card.uid)) return;
    const kind = st().targeting?.kind;
    if (kind === 'balls') {
      if (st().pickTarget(p.shot!.ballId) && st().targeting) st().confirmTargeting();
    } else if (kind === 'choice') st().chooseWash(p.wash!);
    else if (kind === 'pocket') st().choosePocket(p.shot!.pocket);
    if (st().targeting) st().cancelTargeting();
  }

  /** Ball in hand: the spot with the best shot out of 40 tries. */
  function spot(value: (x: number, y: number) => number = (x, y) => plan(x, y, false).value) {
    let best = { v: -1, ...world.findClearSpot(TABLE_W / 4, TABLE_H / 2, 0) };
    for (let i = 0; i < 40; i++) {
      const x = BALL_R + Math.random() * (TABLE_W - 2 * BALL_R);
      const y = BALL_R + Math.random() * (TABLE_H - 2 * BALL_R);
      if (!world.isClear(x, y, 0)) continue;
      const v = value(x, y);
      if (v > best.v) best = { v, x, y };
    }
    return { x: best.x, y: best.y };
  }

  /** The shot to play and the cards to play first. */
  function choose(): Plan & { shot: Shot } {
    const cue = world.cue()!;
    const racked = st().isBreak;
    let p: Plan = racked ? { value: 0, shot: null, cards: luckyCards() } : plan(cue.x, cue.y);
    let aim = p.shot;
    if (!aim) {
      p = { ...p, cards: luckyCards() };
      // full power at the pack, or a firm hit at the nearest ball
      const own = world.objectBalls().filter((b) => infoFor(b.id).suit !== 'eight' && mayPot(infoFor(b.id).suit));
      const t = (own.length ? own : world.objectBalls()).reduce((a, b) => (Math.hypot(a.x - cue.x, a.y - cue.y) < Math.hypot(b.x - cue.x, b.y - cue.y) ? a : b));
      aim = { ballId: t.id, pocket: 0, dx: t.x - cue.x, dy: t.y - cue.y, power: racked ? 1 : 0.7, p: 0, pMagnet: 0 };
    }
    return { ...p, shot: aim };
  }

  const pots = (x: number, y: number, legal: number[]) => findShots(x, y).filter((s) => legal.includes(s.ballId)).sort((a, b) => b.p - a.p);

  /** Classic: how good a spot is for the cue ball, by the easiest pot from it. */
  const lookFrom = (x: number, y: number, legal: number[]) => pots(x, y, legal)[0]?.p ?? 0;

  /** Play the shot on a copy of the table: does it go in, does the cue ball stay up, and what is left for the next one? */
  function rehearse(shot: Shot, legal: number[]): number {
    const copy = new PhysicsWorld();
    copy.balls = world.balls.map((b) => ({ ...b }));
    copy.beginShot(shot.dx, shot.dy, shot.power, { x: 0, y: 0 }, defaultMods(), infoFor);
    for (let i = 0; i < 60 * 20 && !copy.isSettled(); i++) copy.tick();
    const { scratch, pots: down } = copy.telemetry;
    if (scratch || (shot.ballId !== 8 && down.some((p) => p.id === 8))) return 0;
    if (!down.some((p) => p.id === shot.ballId)) return shot.p * 0.3;
    const left = legal.filter((id) => copy.balls.some((b) => b.id === id && b.onTable));
    const cue = copy.cue()!;
    return shot.p * (0.6 + 0.4 * createBot(copy, aimError).lookFrom(cue.x, cue.y, left.length ? left : [8]));
  }

  /** Classic: Easy takes any of the four likeliest pots, Normal the likeliest, Hard also thinks about the shot after. */
  function choosePot(level: Level, legal: number[]): Shot {
    const cue = world.cue()!;
    if (!st().isBreak) {
      const shots = pots(cue.x, cue.y, legal);
      if (shots.length && level === 0) return shots[Math.floor(Math.random() * Math.min(4, shots.length))];
      if (shots.length && level === 1) return shots[0];
      if (shots.length) return shots.slice(0, 4).map((shot) => ({ shot, v: rehearse(shot, legal) })).reduce((a, b) => (b.v > a.v ? b : a)).shot;
    }
    // the break, or nothing to pot: hit the nearest ball it can see
    const far = (b: { x: number; y: number }) => Math.hypot(b.x - cue.x, b.y - cue.y);
    const own = world.objectBalls().filter((b) => legal.includes(b.id));
    const seen = own.filter((b) => !blocked(cue.x, cue.y, b.x, b.y, [0, b.id]));
    const t = (seen.length ? seen : own).reduce((a, b) => (far(a) < far(b) ? a : b));
    return { ballId: t.id, pocket: 0, dx: t.x - cue.x, dy: t.y - cue.y, power: st().isBreak ? 1 : 0.5, p: 0, pMagnet: 0 };
  }

  /** What the hands make of it: a little off line, a little off pace. */
  function wobble(shot: Pick<Shot, 'dx' | 'dy' | 'power'>) {
    const a = Math.atan2(shot.dy, shot.dx) + (gauss() * aimError() * Math.PI) / 180;
    return { dx: Math.cos(a), dy: Math.sin(a), power: Math.min(1, shot.power * (1 + gauss() * 0.08)) };
  }

  return { spot, choose, play, wobble, lookFrom, choosePot };
}
