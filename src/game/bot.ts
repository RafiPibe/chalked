import { effectiveOf, groupDuel, groupOf, ranOut, useGameStore } from '../store/gameStore';
import { pays } from './classic';
import { BALL_R, MAX_SHOT_SPEED, POCKETS, SCORE, SIDE_MOUTH, TABLE_H, TABLE_W } from './config';
import { cardCost } from './content';
import { defaultMods, DRAGON, fly, onTheWay, PhysicsWorld, SWAY, type Head } from './physics';
import { scoreShot } from './scoring';
import { applyBallTransform, isMutated, suitFlip } from './transforms';
import type { CardInstance, Ident, Level, MoveId, MoveShot, PottedBall, Pt, ScoringInput, Suit } from './types';
import { MOVE_BY_ID, smoothPath, trialMods, trialPower } from './wuxia';

/**
 * Reads the table and picks a shot and cards for whoever's turn it is in the store.
 * The Devil, the Classic bot and the balance script all play with it.
 */
const st = () => useGameStore.getState();
const inTrial = () => st().wuxia?.game === 'trial';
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

/** An ultimate and how to play it: which pocket, which shot, what line or lean. */
export interface MovePlan extends Omit<MoveShot, 'seed'> {
  gain: number; // balls it should pot
  pocket?: number;
  shot?: Pick<Shot, 'dx' | 'dy' | 'power'>;
}

/** Ways of playing each move the bot tries out, by level. */
const TRIES = [3, 8, 16];
/** Balls a move has to be worth on top of a plain shot, for each Qi it costs. */
const QI_WORTH = 0.35;

const ON_BALL = ['suit_flip', 'respray', 'racing_stripe', 'bump_up', 'drop_and_cash', 'dial_in', 'wild_eight'];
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
/** How many of its best shots the bot picks between, by level. Thinking a shot ahead, as in Classic, won the Devil nothing: too much is left to chance. */
const PICKS = [4, 2, 1];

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
        out.push({ ballId: b.id, pocket: p.id, dx, dy, power: inTrial() ? trialPower(Math.max(0.3, need / MAX_SHOT_SPEED)) : Math.max(0.3, need / MAX_SHOT_SPEED), p: within(open / spread), pMagnet: within((open * 1.6) / spread) });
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
    const raced: number[] = [];
    for (const id of ids) {
      if (!ON_BALL.includes(id)) continue;
      const r = applyBallTransform(id, ball, s.rackRunStreak);
      if (!r) return -1;
      ball = { ...ball, ...r.next };
      changed.push(ball.id);
      if (id === 'racing_stripe') raced.push(ball.id);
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
      totalCushionHits: 3, totalCollisions: s.isBreak ? 30 : 3, scratch: false, earlyEightPotted: early,
      played: ids, relics: s.relics,
      finishes: [...cards.map((c) => ({ finish: c.finish, name: '' })), ...s.relics.map((id) => ({ finish: s.relicFinishes[id], name: '' }))].flatMap((f) => (f.finish ? [{ finish: f.finish, name: '' }] : [])),
      streak: s.rackRunStreak, potted: s.potted, glassPolishUsed: s.glassPolishUsed, transformedIds: changed, racedIds: raced,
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

  function plan(cx: number, cy: number, withCards = true, level: Level = 2): Plan {
    const s = st();
    const shots = findShots(cx, cy).map((shot) => ({ shot, v: worth(shot, []) })).sort((a, b) => b.v - a.v).slice(0, 10);
    const best = new Map<Shot, Plan>();
    for (const cards of withCards ? subsets(s.hand, s.chalk) : [[]]) {
      const washes = cards.some((c) => c.cardId === 'table_wash') ? (['solid', 'stripe'] as const) : [undefined];
      for (const wash of washes) for (const { shot } of shots) {
        const value = worth(shot, cards, wash) - cards.length * 0.01;
        if (value > (best.get(shot)?.value ?? 0)) best.set(shot, { value, shot, cards, wash });
      }
    }
    const plans = [...best.values()].sort((a, b) => b.value - a.value);
    if (!plans.length) return { value: 0, shot: null, cards: [] };
    return plans[Math.floor(Math.random() * Math.min(PICKS[level], plans.length))];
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
  function choose(level: Level = 2): Plan & { shot: Shot } {
    const cue = world.cue()!;
    const racked = st().isBreak;
    let p: Plan = racked ? { value: 0, shot: null, cards: luckyCards() } : plan(cue.x, cue.y, true, level);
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

  /** Play a shot on a copy of the table and count what drops. Potting the cue ball gives them all away. */
  function tryOut(shot: Pick<Shot, 'dx' | 'dy' | 'power'>, wuxia?: MoveShot, pocket: number | null = null): number {
    const copy = new PhysicsWorld();
    copy.balls = world.balls.filter((b) => b.onTable).map((b) => ({ ...b }));
    copy.beginShot(shot.dx, shot.dy, shot.power, { x: 0, y: 0 }, { ...defaultMods(), ...(inTrial() && trialMods(shot.power)), magneticPocketId: pocket, wuxia }, infoFor);
    for (let i = 0; i < 60 * 12 && !copy.isSettled(); i++) copy.tick();
    return copy.telemetry.pots.length * (copy.telemetry.scratch ? -1 : 1);
  }

  const still = { dx: 1, dy: 0, power: 0 };
  const any = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];

  /** One way of playing a move, worth trying out. Null when it has no use here. */
  function idea(move: MoveId, n: number, shots: Shot[]): Omit<MovePlan, 'gain'> | null {
    const cue = world.cue()!;
    const objs = world.objectBalls();
    const at = (b: Pt, power: number) => ({ dx: b.x - cue.x, dy: b.y - cue.y, power });
    if (move === 'sway') {
      const a = (n / 8) * Math.PI * 2;
      const b = a + (n < 8 ? 0 : (Math.random() - 0.5) * Math.PI * 1.5);
      return { move, tilt: Array.from({ length: Math.round(SWAY.secs / SWAY.every) }, (_, i, half = SWAY.secs / SWAY.every / 2) => ({ x: Math.cos(i < half ? a : b), y: Math.sin(i < half ? a : b) })) };
    }
    if (move === 'dragon') {
      // always at the ball it gets to soonest, a turn counting for more or less each time
      let h: Head = { x: cue.x, y: cue.y, a: 0 };
      let left = objs;
      const turn = 5 + Math.random() * 40;
      const tilt = Array.from({ length: Math.round(DRAGON.secs / DRAGON.every) }, () => {
        const far = (b: Pt) => Math.hypot(b.x - h.x, b.y - h.y) + turn * (1 - Math.cos(Math.atan2(b.y - h.y, b.x - h.x) - h.a));
        const b = left.length ? left.reduce((p, q) => (far(q) < far(p) ? q : p)) : h;
        const l = Math.hypot(b.x - h.x, b.y - h.y) || 1;
        const lean = { x: (b.x - h.x) / l, y: (b.y - h.y) / l };
        for (let i = 0; i < 6; i++) {
          h = fly(h, lean, DRAGON.every / 6);
          left = left.filter((o) => Math.hypot(o.x - h.x, o.y - h.y) >= DRAGON.reach);
        }
        return lean;
      });
      return { move, tilt };
    }
    if (move === 'bear') return n < 3 ? { move } : null;
    if (move === 'kick') return { move, shot: at(any(objs), 1) };
    if (move === 'scorpion') {
      const shot = shots[n] ?? at(any(objs), 0.9);
      return { move, shot, pocket: shots[n]?.pocket ?? Math.floor(Math.random() * POCKETS.length) };
    }
    if (move === 'monkey') {
      const path = smoothPath([cue, any(objs), any(objs), any(objs)].map(({ x, y }) => ({ x, y })));
      return path && { move, path };
    }
    if (move === 'cow') return { move, shot: at(any(objs), 0.8) };
    return null;
  }

  /** Wuxia: the move worth its Qi right now, or null for a plain shot. Tries one idea a step, so it can be spread over frames. `plain` is what a plain shot should pot. */
  function* considerMoves(level: Level, moves: MoveId[], plain?: number): Generator<void, MovePlan | null> {
    const cue = world.cue()!;
    const shots = findShots(cue.x, cue.y).sort((a, b) => b.p - a.p);
    const now = plain ?? shots[0]?.p ?? 0.1;
    let best: { plan: MovePlan; over: number } | null = null;
    const offer = (plan: MovePlan) => {
      const over = plan.gain - now - MOVE_BY_ID[plan.move].cost * QI_WORTH;
      if (over > (best?.over ?? 0)) best = { plan, over };
    };
    for (const move of moves) {
      if (move === 'flash') {
        // what it swallows on the way, and the shot it leaves
        const from = { x: cue.x, y: cue.y };
        const worthOf = (x: number, y: number) => onTheWay(world.balls, from, { x, y }).length + findShots(x, y).reduce((a, s) => Math.max(a, s.p), 0);
        const to = spot(worthOf);
        offer({ move, path: [from, to], gain: worthOf(to.x, to.y) });
        yield;
        continue;
      }
      let sum = 0;
      for (let n = 0; n < TRIES[level]; n++) {
        const i = idea(move, n, shots);
        if (!i) break;
        const pots = tryOut(i.shot ? wobble(i.shot) : still, { move, path: i.path, tilt: i.tilt, seed: Math.floor(Math.random() * 1e9) }, i.pocket);
        sum += pots;
        // the bear cannot be aimed, so it is judged on its average; the rest on their best try, which was partly luck
        if (move === 'bear') offer({ ...i, gain: sum / (n + 1) - (n < 2 ? 9 : 0) });
        else offer({ ...i, gain: pots * (move === 'sway' || move === 'monkey' || move === 'dragon' ? 0.95 : 0.7) });
        yield;
      }
    }
    return (best as { plan: MovePlan } | null)?.plan ?? null;
  }

  return { spot, choose, play, wobble, lookFrom, choosePot, tryOut, considerMoves };
}
