import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BallReturn, traySlot } from '../src/game/ballReturn';
import { createBot } from '../src/game/bot';
import { judge, judgeDuel, legalBalls, pays } from '../src/game/classic';
import { BALL_R, BREAK_POWER, devilAt, DUEL_CHIPS, DUEL_SHOTS, ENDLESS_GROWTH, HEAD_SPOT, LATE_RACK, MAX_SHOT_SPEED, POCKETS, TABLE_H, TABLE_W, TARGET_SCORES, targetFor } from '../src/game/config';
import { defaultMods, layoutRack, makeBall, PhysicsWorld, predictAim, type BallInfo, type Seg, type SimBall } from '../src/game/physics';
import { advanceStreak, EMPTY_STREAK, flushWith, scoreHeat, scoreShot } from '../src/game/scoring';
import { applyBallTransform, bumpUp, dialIn, dropAndCash, ident, mirrorBall, respray, shiftSkipEight, suitFlip, tableWash, wildEight } from '../src/game/transforms';
import type { CardInstance, Ident, PottedBall, RunStreakState, ScoringInput, ShotMods, Spin, Suit } from '../src/game/types';
import { FINISHES, RELIC_BY_ID } from '../src/game/content';
import { adoptSave, devils, freshRunBalls, hasRelicRoom, laserCardToRelic, migrateSave, mine, relicSlots, SAVE_KEY, shelfInUse, TOUR, tourStep, useGameStore } from '../src/store/gameStore';

const suitOf = (n: number): Suit => (n === 8 ? 'eight' : n < 8 ? 'solid' : 'stripe');

function pot(n: number, order: number, extra: Partial<PottedBall> = {}): PottedBall {
  return {
    id: n,
    number: n,
    suit: suitOf(n),
    modifier: null,
    isMutated: false,
    pocketId: 0,
    pocketType: 'corner',
    order,
    time: order,
    bankShot: false,
    cleanPocket: true,
    comboLinks: 0,
    cushionHits: 0,
    earlyEight: false,
    x: 0,
    y: 0,
    ...extra,
  };
}

function input(pots: PottedBall[], over: Partial<ScoringInput> = {}): ScoringInput {
  return {
    pots,
    totalCushionHits: 0,
    totalCollisions: 0,
    scratch: false,
    earlyEightPotted: pots.some((p) => p.earlyEight),
    played: [],
    relics: [],
    finishes: [],
    streak: EMPTY_STREAK,
    potted: [],
    glassPolishUsed: false,
    transformedIds: [],
    racedIds: [],
    lastShot: false,
    coinHeads: false,
    chipsHeld: 0,
    ...over,
  };
}

describe('scoring formula', () => {
  it('potting a number again makes a pair, then three of a kind', () => {
    const first = scoreShot(input([pot(5, 0)]));
    const pair = scoreShot(input([pot(5, 0)], { potted: [5, 9].map(ident) }));
    expect(pair.mult).toBeCloseTo(first.mult + 1.5);
    expect(pair.items.map((i) => i.label)).toContain('Pair of 5s');
    // the third 5 is also the third solid in a row
    expect(scoreShot(input([pot(5, 0)], { potted: [5, 5].map(ident) })).mult).toBeCloseTo(first.mult + 3 + 1);
    // both in one shot
    const both = scoreShot(input([{ ...pot(5, 0), id: 1 }, { ...pot(5, 1), id: 2 }]));
    expect(both.items.filter((i) => i.label === 'Pair of 5s')).toHaveLength(1);
  });

  it('starter basics add a little only when a ball is potted', () => {
    const played = ['chalk_up', 'little_extra', 'tip_jar'];
    const plain = scoreShot(input([pot(1, 0)]));
    const r = scoreShot(input([pot(1, 0)], { played }));
    expect(r.base).toBe(plain.base + 10);
    expect(r.mult).toBeCloseTo(plain.mult + 0.2);
    expect(r.chips).toBe(plain.chips + 1);
    expect(scoreShot(input([], { played })).items).toHaveLength(0);
  });

  it('clean 1 → 2 → 3 from idle scores 3135', () => {
    const r = scoreShot(input([pot(1, 0), pot(2, 1), pot(3, 2)]));
    expect(r.base).toBe(285);
    expect(r.mult).toBeCloseTo(5 + 4.5 + 1.5); // three solids, a run of three, and a flush of three
    expect(r.total).toBe(3135);
    expect(r.nextStreak.lastPottedNumber).toBe(3);
    expect(r.nextStreak.rackRunSequence).toHaveLength(3);
  });

  it('bank shot and combination add mult; glass scores 2.5×', () => {
    const r = scoreShot(input([pot(5, 0, { bankShot: true, cleanPocket: false, comboLinks: 2, modifier: 'glass' })]));
    expect(r.base).toBe(Math.round(100 * 2.5));
    expect(r.mult).toBeCloseTo(1 + 1 + 1.5 + 2);
  });

  it('scratch voids the shot unless Mulligan Chalk is played', () => {
    expect(scoreShot(input([pot(1, 0)], { scratch: true })).total).toBe(0);
    const m = scoreShot(input([pot(1, 0)], { scratch: true, played: ['mulligan_chalk'] }));
    expect(m.total).toBeGreaterThan(0);
    expect(m.mulliganed).toBe(true);
    expect(m.nextStreak.lastPottedNumber).toBe(1);
  });
});

describe('solids and stripes', () => {
  const score = (pots: PottedBall[], over: Partial<ScoringInput> = {}) => scoreShot(input(pots, over));

  it('a solid adds mult, a stripe or an 8 does not', () => {
    expect(score([pot(3, 0)]).mult).toBeCloseTo(2);
    expect(score([pot(11, 0)]).mult).toBeCloseTo(1);
    expect(score([pot(8, 0)]).mult).toBeCloseTo(1);
  });

  it('a flush grows with each ball of the same suit in a row, across shots, and an 8 or the other suit ends it', () => {
    expect([flushWith([], 'solid'), flushWith([12, 3, 5].map(ident), 'solid'), flushWith([3, 5, 12].map(ident), 'solid'), flushWith([3, 8].map(ident), 'solid'), flushWith([8].map(ident), 'eight')]).toEqual([1, 3, 1, 1, 0]);
    expect(score([pot(14, 0)], { potted: [9, 12].map(ident) }).mult).toBeCloseTo(1 + 1);
    expect(score([pot(14, 0), pot(9, 1)]).items.filter((i) => i.label.startsWith('Flush')).map((i) => i.value)).toEqual([0.5]);
    expect(score([pot(14, 0), pot(3, 1)]).items.some((i) => i.label.startsWith('Flush'))).toBe(false);
  });

  it('Snowball counts every solid this rack and Solid Gold pays for each', () => {
    const over = { potted: [1, 12, 5, 13].map(ident) };
    expect(score([pot(3, 0)], { ...over, played: ['snowball'] }).mult - score([pot(3, 0)], over).mult).toBeCloseTo(1.5);
    expect(score([pot(11, 0)], { ...over, played: ['snowball'] }).mult).toBeCloseTo(score([pot(11, 0)], over).mult);
    expect(score([pot(3, 0), pot(5, 1), pot(11, 2)], { played: ['solid_gold'] }).chips).toBe(6);
  });

  it('Racing Stripe turns solids to stripes and nothing else, and pays for that ball only', () => {
    const balls = freshRunBalls();
    expect(applyBallTransform('racing_stripe', balls[2], EMPTY_STREAK)?.next).toMatchObject({ id: 3, number: 3, suit: 'stripe' });
    expect(applyBallTransform('racing_stripe', balls[10], EMPTY_STREAK)).toBeNull();
    expect(applyBallTransform('racing_stripe', balls[7], EMPTY_STREAK)).toBeNull();
    const pots = [pot(3, 0, { suit: 'stripe' }), pot(12, 1)];
    const over = { transformedIds: [3, 12], racedIds: [3] };
    expect(score(pots, { ...over, played: ['racing_stripe'] }).mult - score(pots, over).mult).toBeCloseTo(3);
    const back = [pot(3, 0)]; // resprayed solid again before the shot
    expect(score(back, { ...over, played: ['racing_stripe'] }).mult).toBeCloseTo(score(back, over).mult);
  });

  it('Stripe Fever adds mult for each stripe too, and Power Break pays for every knock', () => {
    const pots = [pot(12, 0), pot(3, 1)];
    const [on, off] = [score(pots, { played: ['stripe_fever'] }), score(pots)];
    expect([on.base - off.base, on.mult - off.mult]).toEqual([170, 0.5]);
    expect(score([pot(3, 0)], { played: ['power_break'], totalCollisions: 30 }).base - score([pot(3, 0)]).base).toBe(150);
    expect(score([], { played: ['power_break'], totalCollisions: 30 }).total).toBe(0);
  });

  it('a resprayed ball counts as the suit it shows', () => {
    const solid15 = { number: 15, suit: 'solid' as const };
    const up = pot(15, 0, { suit: 'solid' });
    expect([score([up]).base - score([pot(15, 0)]).base, score([up]).mult]).toEqual([0, 2]);
    expect([flushWith([solid15], 'solid'), flushWith([solid15], 'stripe')]).toEqual([2, 1]);
    const snowball = (potted: Ident[]) => score([pot(3, 0)], { potted, played: ['snowball'] }).mult - score([pot(3, 0)], { potted }).mult;
    expect(snowball([solid15])).toBeCloseTo(1);
    expect(score([up], { relics: ['elevator_shoes'] }).base).toBe(score([up]).base); // its twin is a 7, which must not cost points
  });

  it('Elevator Shoes and Solid Ground lift solids only', () => {
    const lift = (pots: PottedBall[], relic: string, over: Partial<ScoringInput> = {}) => [score(pots, { ...over, relics: [relic] }), score(pots, over)] as const;
    let [on, off] = lift([pot(3, 0), pot(12, 1)], 'elevator_shoes');
    expect(on.base - off.base).toBe(80);
    [on, off] = lift([pot(3, 0, { modifier: 'glass' })], 'elevator_shoes');
    expect(on.base - off.base).toBe(200);
    [on, off] = lift([pot(3, 0)], 'solid_ground', { potted: [1, 5].map(ident) });
    expect(on.mult - off.mult).toBeCloseTo(2);
    [on, off] = lift([pot(11, 0)], 'solid_ground', { potted: [9, 12].map(ident) });
    expect(on.mult).toBeCloseTo(off.mult);
  });

  it('Underdog goes by the number, so it never doubles up with Cloud 9 on a resprayed ball', () => {
    const times = (pots: PottedBall[]) => score(pots, { relics: ['underdog', 'cloud_nine'] }).total / score(pots).total;
    expect(times([pot(3, 0), pot(5, 1)])).toBe(2);
    expect(times([pot(3, 0, { suit: 'stripe' })])).toBe(2);
    expect(times([pot(3, 0), pot(9, 1)])).toBe(1);
    expect(times([pot(7, 0), pot(8, 1)])).toBe(1);
    expect(times([pot(15, 0, { suit: 'solid' })])).toBe(2); // Cloud 9 alone
    expect(score([], { relics: ['underdog'] }).items).toEqual([]);
  });
});

describe('run streak', () => {
  const s = (seq: number[]): RunStreakState => ({ rackRunSequence: seq.map((n) => ({ number: n, suit: suitOf(n) })), lastPottedNumber: seq.at(-1) ?? null });

  it('extends across shots and resets on a non-match', () => {
    const a = advanceStreak(EMPTY_STREAK, [pot(1, 0)], false);
    const b = advanceStreak(a.streak, [pot(2, 0)], false);
    expect(b.steps[0]).toMatchObject({ length: 2, bonus: 1.5, extended: true });
    const c = advanceStreak(b.streak, [pot(3, 0)], false);
    expect(c.steps[0]).toMatchObject({ length: 3, bonus: 3 });
    const d = advanceStreak(c.streak, [pot(7, 0)], false);
    expect(d.steps[0]).toMatchObject({ length: 1, bonus: 0, extended: false });
    expect(d.streak.lastPottedNumber).toBe(7);
  });

  it('duplicate number breaks the streak', () => {
    const r = advanceStreak(s([1, 2]), [pot(2, 0)], false);
    expect(r.streak.rackRunSequence).toHaveLength(1);
  });

  it('Bridge Shot accepts +1..+3 gaps (7 → 9) but not +4', () => {
    expect(advanceStreak(s([7]), [pot(9, 0)], true).steps[0].extended).toBe(true);
    expect(advanceStreak(s([2]), [pot(5, 0)], true).steps[0].extended).toBe(true);
    expect(advanceStreak(s([2]), [pot(6, 0)], true).steps[0].extended).toBe(false);
    expect(advanceStreak(s([7]), [pot(9, 0)], false).steps[0].extended).toBe(false);
  });

  it('a 0-pot shot resets unless Bridge Shot or Scorekeeper’s Tab', () => {
    expect(scoreShot(input([], { streak: s([1, 2]) })).nextStreak).toEqual(EMPTY_STREAK);
    expect(scoreShot(input([], { streak: s([1, 2]), played: ['bridge_shot'] })).nextStreak.lastPottedNumber).toBe(2);
    expect(scoreShot(input([], { streak: s([1, 2]), relics: ['scorekeepers_tab'] })).nextStreak.lastPottedNumber).toBe(2);
  });

  it('Straight Flush doubles same-suit steps and pays $2', () => {
    const base = scoreShot(input([pot(3, 0)], { streak: s([1, 2]) }));
    const sf = scoreShot(input([pot(3, 0)], { streak: s([1, 2]), relics: ['straight_flush'] }));
    expect(sf.mult - base.mult).toBeCloseTo(3);
    expect(sf.chips - base.chips).toBe(2);
    // mixed suits: chips but no doubling
    const mixed: RunStreakState = { rackRunSequence: [{ number: 1, suit: 'solid' }, { number: 2, suit: 'stripe' }], lastPottedNumber: 2 };
    const m = scoreShot(input([pot(3, 0)], { streak: mixed, relics: ['straight_flush'] }));
    expect(m.mult).toBeCloseTo(base.mult);
    expect(m.chips).toBe(2);
  });
});

describe('Cloud 9 and friends', () => {
  const total = (pots: PottedBall[], over: Partial<ScoringInput> = {}) => scoreShot(input(pots, over)).total;

  it('Cloud 9 doubles a shot once for any ball over 9', () => {
    const relics = ['cloud_nine'];
    expect(total([pot(9, 0)], { relics })).toBe(total([pot(9, 0)]));
    expect(total([pot(10, 0)], { relics })).toBe(2 * total([pot(10, 0)]));
    expect(total([pot(10, 0), pot(14, 1)], { relics })).toBe(2 * total([pot(10, 0), pot(14, 1)]));
  });

  it('Lucky 7 pays $7 and Small Fry feeds balls 1 to 3', () => {
    const relics = ['lucky_seven', 'small_fry'];
    expect(scoreShot(input([pot(7, 0), pot(3, 1)], { relics })).chips).toBe(7);
    expect(scoreShot(input([pot(3, 0), pot(4, 1)], { relics })).base).toBe(scoreShot(input([pot(3, 0), pot(4, 1)])).base + 100);
  });

  it('Hold My Beer, Last Call and Double or Nothing multiply only when they should', () => {
    const beer = { played: ['hold_my_beer'] };
    expect(total([pot(1, 0), pot(5, 1)], beer)).toBe(2 * total([pot(1, 0), pot(5, 1)]));
    expect(total([pot(1, 0)], beer)).toBe(total([pot(1, 0)]));
    expect(scoreShot(input([], beer)).chips).toBe(-3);
    const call = { played: ['last_call'] };
    expect(total([pot(9, 0)], { ...call, lastShot: true })).toBe(3 * total([pot(9, 0)]));
    expect(total([pot(1, 0)], call)).toBe(total([pot(1, 0)]));
    const coin = { played: ['double_or_nothing'] };
    expect(total([pot(9, 0)], { ...coin, coinHeads: true })).toBe(2 * total([pot(9, 0)]));
    expect(total([pot(1, 0)], coin)).toBe(total([pot(1, 0)]));
    expect(scoreShot(input([pot(1, 0)], coin)).items.at(-1)?.coin).toBe('tails');
    expect(scoreShot(input([], coin)).items).toEqual([]); // nothing to double, no flip
  });

  it('Lowballing cuts every shop price from the moment it is bought', () => {
    const g = useGameStore;
    g.getState().newRun();
    const offer = (relicId: string, price: number) => ({ relicId, price, sold: false });
    g.setState({
      phase: 'SHOP',
      chips: 50,
      relics: [],
      shop: { cards: [{ cardId: 'rail_tax', price: 7, sold: false }], relics: [offer('lowballing', 9), offer('small_fry', 9)], modifier: { modifier: 'gold', price: 6, sold: false }, repaintUsed: false, removalUsed: false, rerolls: 0 },
    });
    const paid = (act: () => void) => {
      const before = g.getState().chips;
      act();
      return before - g.getState().chips;
    };
    expect(paid(() => g.getState().buyRelic(0))).toBe(9);
    expect(paid(() => g.getState().buyRelic(1))).toBe(6);
    expect(paid(() => g.getState().buyCard(0))).toBe(5);
    expect(paid(() => g.getState().buyModifier(1))).toBe(4);
    expect(paid(() => g.getState().repaint(2, 'respray'))).toBe(3);
    expect(g.getState().runBalls[1]).toMatchObject({ number: 2, suit: 'stripe' });
    expect(paid(() => g.getState().reroll())).toBe(2);
    g.setState({ chips: 1 });
    expect(paid(() => g.getState().reroll())).toBe(0);
  });
});

describe('transforms', () => {
  it('number shifts skip 8 and stop at 1 going down', () => {
    expect(shiftSkipEight(6, 2)).toBe(9);
    expect(shiftSkipEight(7, 2)).toBe(9);
    expect(shiftSkipEight(10, -2)).toBe(7);
    expect(shiftSkipEight(9, -2)).toBe(7);
    expect(shiftSkipEight(14, 2)).toBe(1);
    expect(shiftSkipEight(1, -2)).toBe(1);
    expect(shiftSkipEight(5, 3)).toBe(9);
    expect(shiftSkipEight(11, -3)).toBe(7);
  });

  it('suit flip twins, bump/drop update suits, drop pays only when lowered', () => {
    expect(suitFlip({ number: 3, suit: 'solid' })).toEqual({ number: 11, suit: 'stripe' });
    expect(suitFlip({ number: 15, suit: 'stripe' })).toEqual({ number: 7, suit: 'solid' });
    expect(bumpUp({ number: 7, suit: 'solid' })).toEqual({ number: 9, suit: 'stripe' });
    expect(dropAndCash({ number: 10, suit: 'stripe' })).toEqual({ next: { number: 7, suit: 'solid' }, chips: 2 });
    expect(dropAndCash({ number: 1, suit: 'solid' }).chips).toBe(0);
  });

  it('going up past 15 starts over at 1', () => {
    expect(shiftSkipEight(15, 1)).toBe(1);
    expect(shiftSkipEight(15, 3)).toBe(3);
    expect(bumpUp({ number: 15, suit: 'stripe' })).toEqual({ number: 2, suit: 'solid' });
  });

  it('respray swaps the suit and keeps the number', () => {
    const solid15 = { number: 15, suit: 'solid' as const };
    expect(respray({ number: 15, suit: 'stripe' })).toEqual(solid15);
    expect(respray(solid15)).toEqual({ number: 15, suit: 'stripe' });
    expect(respray({ number: 8, suit: 'eight' })).toEqual({ number: 8, suit: 'eight' });
    // the other suit cards still swap the suit of a resprayed ball, and a new number brings its usual suit
    expect(suitFlip(solid15)).toEqual({ number: 7, suit: 'stripe' });
    expect(tableWash([{ id: 15, ...solid15 }], 'stripe')).toEqual({ 15: { number: 7, suit: 'stripe' } });
    expect(bumpUp(solid15)).toEqual({ number: 2, suit: 'solid' });
    expect(dropAndCash(solid15).next).toEqual({ number: 13, suit: 'stripe' });
    const balls = freshRunBalls();
    expect(applyBallTransform('respray', balls[14], EMPTY_STREAK)?.next).toMatchObject({ id: 15, ...solid15 });
    expect(applyBallTransform('respray', balls[7], EMPTY_STREAK)).toBeNull();
  });

  it('wild eight, mirror ball, dial in, table wash', () => {
    expect(wildEight({ number: 4, suit: 'solid' })).toEqual({ number: 8, suit: 'eight' });
    expect(wildEight({ number: 8, suit: 'eight' })).toEqual({ number: 15, suit: 'stripe' });
    const balls = freshRunBalls();
    const src = { ...balls[11], modifier: 'gold' as const };
    const m = mirrorBall(balls[2], src);
    expect(m).toMatchObject({ id: 3, number: 12, suit: 'stripe', modifier: 'gold', originalNumber: 3 });
    expect(dialIn(EMPTY_STREAK)).toEqual({ number: 1, suit: 'solid' });
    expect(dialIn({ rackRunSequence: [{ number: 7, suit: 'solid' }], lastPottedNumber: 7 })).toEqual({ number: 8, suit: 'eight' });
    expect(dialIn({ rackRunSequence: [{ number: 15, suit: 'stripe' }], lastPottedNumber: 15 })).toEqual({ number: 15, suit: 'stripe' });
    const wash = tableWash([{ id: 1, number: 1, suit: 'solid' }, { id: 8, number: 8, suit: 'eight' }, { id: 12, number: 12, suit: 'stripe' }], 'stripe');
    expect(wash).toEqual({ 1: { number: 9, suit: 'stripe' }, 12: { number: 12, suit: 'stripe' } });
  });
});

describe('physics', () => {
  const info = (suits: Record<number, Suit>) => (id: number): BallInfo => ({ number: id, suit: suits[id] ?? suitOf(id), modifier: null, isMutated: false });

  it('aim preview ends in a pocket instead of bouncing off the rail', () => {
    const w = new PhysicsWorld();
    w.balls = [makeBall(0, TABLE_W / 2, 60), makeBall(1, TABLE_W / 2, 30)];
    const pred = predictAim(w, 0, -1, { bounces: 2, detailed: true, skipFirstBall: false });
    expect(pred.targetPath).toHaveLength(1);
    expect(pred.targetPath[0].y2).toBeCloseTo(POCKETS[1].y + POCKETS[1].capture); // stops at the side pocket
    w.balls = [makeBall(0, TABLE_W / 2, 60)];
    const scratch = predictAim(w, 0, -1, { bounces: 2, detailed: true, skipFirstBall: false });
    expect(scratch.cuePath).toHaveLength(1);
  });

  it('a ball rolling along the rail passes the side pocket, one sent into it drops', () => {
    const roll = (x: number, y: number, dx: number, dy: number, power = 0.5) => {
      const w = new PhysicsWorld();
      w.balls = [makeBall(0, x, y)];
      const path = predictAim(w, dx, dy, { bounces: 0, detailed: false, skipFirstBall: false }).cuePath[0];
      w.beginShot(dx, dy, power, { x: 0, y: 0 }, defaultMods(), info({}));
      let passed = false;
      for (let i = 0; i < 2000 && !w.isSettled(); i++) {
        w.tick();
        passed ||= w.balls[0].x > TABLE_W / 2 + 20;
      }
      return { in: w.telemetry.scratch && !passed, passed, path };
    };
    for (const y of [BALL_R, BALL_R + 1, TABLE_H - BALL_R]) expect(roll(60, y, 1, 0).passed).toBe(true);
    expect(roll(60, BALL_R + 3, 1, -0.03).passed).toBe(true); // brushing the rail on the way
    for (const off of [-4, 0, 4]) expect(roll(TABLE_W / 2 + off, 60, 0, -1).in).toBe(true);
    const slant = roll(TABLE_W / 2 - 60, 60, 1, -1);
    expect(slant.in).toBe(true);
    expect(slant.path.y2).toBeLessThan(BALL_R); // the aim line goes in too
  });

  it('separates overlapping balls in one step', () => {
    const w = new PhysicsWorld();
    w.balls = [makeBall(1, 100, 60), makeBall(2, 102, 60)];
    w.step(1 / 600);
    const [a, b] = w.balls;
    expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(BALL_R * 2 - 1e-9);
  });

  it('a full-power break stays on the table, never overlaps, and settles', { timeout: 30_000 }, () => {
    const w = new PhysicsWorld();
    const ids = Array.from({ length: 15 }, (_, i) => ({ id: i + 1, suit: suitOf(i + 1) }));
    const layout = layoutRack(ids, () => 0.42);
    w.balls = [makeBall(0, HEAD_SPOT.x, HEAD_SPOT.y), ...ids.map((b) => makeBall(b.id, layout.get(b.id)!.x, layout.get(b.id)!.y))];
    const mods = { ...defaultMods(), powerMultiplier: 1.35 };
    w.beginShot(1, 0.01, 1, { x: 0, y: 0 }, mods, info({}));
    let ticks = 0;
    while (!w.isSettled() && ticks < 60 * 40) {
      for (let i = 0; i < 10; i++) {
        w.step(1 / 600);
        for (const b of w.balls) {
          if (!b.onTable) continue;
          expect(b.x).toBeGreaterThanOrEqual(BALL_R - 1e-6);
          expect(b.x).toBeLessThanOrEqual(TABLE_W - BALL_R + 1e-6);
          expect(b.y).toBeGreaterThanOrEqual(BALL_R - 1e-6);
          expect(b.y).toBeLessThanOrEqual(TABLE_H - BALL_R + 1e-6);
        }
      }
      ticks++;
    }
    expect(w.isSettled()).toBe(true);
    expect(w.telemetry.totalCollisions).toBeGreaterThan(5);
    const on = w.balls.filter((b) => b.onTable);
    for (let i = 0; i < on.length; i++) for (let j = i + 1; j < on.length; j++) expect(Math.hypot(on[i].x - on[j].x, on[i].y - on[j].y)).toBeGreaterThan(BALL_R * 2 - 0.05);
  });

  it('fast ball cannot tunnel through the cushion', () => {
    const w = new PhysicsWorld();
    w.balls = [makeBall(0, 50, 60)];
    w.beginShot(0, 1, 1, { x: 0, y: 0 }, { ...defaultMods(), powerMultiplier: 1.35 }, info({}));
    for (let i = 0; i < 60; i++) w.tick();
    const c = w.balls[0];
    expect(c.y).toBeLessThanOrEqual(TABLE_H - BALL_R + 1e-6);
    expect(w.telemetry.totalCushionHits).toBeGreaterThan(0);
    expect(MAX_SHOT_SPEED * 1.35 * (1 / 600)).toBeLessThan(BALL_R);
  });

  /** Roll ball `id` straight into corner pocket 5 with the given other balls on the table. */
  function potInto(eightId: number, others: number[], suits: Record<number, Suit>) {
    const w = new PhysicsWorld();
    const p = POCKETS[5];
    w.balls = [makeBall(0, 30, 30), makeBall(eightId, p.x - 20, p.y - 20), ...others.map((id, i) => makeBall(id, 60 + i * 10, 30))];
    w.beginShot(0, 0, 0, { x: 0, y: 0 }, defaultMods(), info(suits));
    const b = w.balls[1];
    b.vx = 120;
    b.vy = 120;
    for (let i = 0; i < 120 && !w.isSettled(); i++) w.tick();
    return w.telemetry;
  }

  it('Early-8: busts with non-8s left, safe when only 8s remain, Early Eight card overrides', () => {
    // 1 eight-ball, non-8s remain → early
    const t1 = potInto(8, [1, 2], {});
    expect(t1.pots[0].suit).toBe('eight');
    expect(t1.earlyEightPotted).toBe(true);
    expect(scoreShot(input(t1.pots)).busted).toBe('early8');
    const saved = scoreShot(input(t1.pots, { played: ['early_eight'] }));
    expect(saved.busted).toBeNull();
    expect(saved.items.some((i) => i.label === 'Early Eight' && i.value === 3)).toBe(true);
    // 2+ eight-balls and nothing else left → legal
    const t2 = potInto(8, [4], { 4: 'eight' });
    expect(t2.earlyEightPotted).toBe(false);
    expect(scoreShot(input(t2.pots)).busted).toBeNull();
    // 2 eights plus a non-8 → early
    const t3 = potInto(8, [4, 5], { 4: 'eight' });
    expect(t3.earlyEightPotted).toBe(true);
    // 0 eight-balls on the table (8 transformed away) → potting never busts
    const t0 = potInto(3, [1, 2], { 8: 'stripe' });
    expect(t0.pots[0].suit).toBe('solid');
    expect(t0.earlyEightPotted).toBe(false);
  });
});

describe('aim line', () => {
  it('a full-power cut sends the ball exactly where the preview points', () => {
    for (const offset of [0.5, 2, 3.5, 5]) {
      const w = new PhysicsWorld();
      w.balls = [makeBall(0, 60, 60), makeBall(1, 140, 60 + offset)];
      const { targetDir } = predictAim(w, 1, 0, { bounces: 0, detailed: false, skipFirstBall: false });
      w.beginShot(1, 0, 1, { x: 0, y: 0 }, defaultMods(), () => ({ number: 1, suit: 'solid', modifier: null, isMutated: false }));
      const ball = w.balls[1];
      for (let i = 0; i < 600 && ball.vx === 0; i++) w.step(1 / 600);
      expect(ball.vy / ball.vx).toBeCloseTo(targetDir!.y / targetDir!.x, 3);
    }
  });

  const plain = () => ({ number: 1, suit: 'solid' as const, modifier: null, isMutated: false });
  const angle = (x: number, y: number) => Math.atan2(y, x);
  const along = (s: Seg) => angle(s.x2 - s.x1, s.y2 - s.y1);
  /** Shoot along (dx, dy) until `done`, and give back the ball it is about. */
  const play = (w: PhysicsWorld, dx: number, dy: number, spin: Spin, mods: ShotMods, id: number, done: (b: SimBall) => boolean) => {
    w.beginShot(dx, dy, 0.9, spin, mods, plain);
    const ball = w.balls.find((b) => b.id === id)!;
    for (let i = 0; i < 3000 && !done(ball); i++) w.step(1 / 600);
    return ball;
  };
  const centre = { x: 0, y: 0 };
  const laser = { bounces: 2, detailed: true, skipFirstBall: false };

  it('a bank leaves the rail along the line, whatever the side spin', () => {
    for (const x of [-1, -0.4, 0, 0.4, 1]) {
      for (const [dx, dy] of [[1, -1], [-1, -1], [1, 3], [-3, 1], [0.05, 1]]) {
        const w = new PhysicsWorld();
        w.balls = [makeBall(0, 80, 60)];
        const path = predictAim(w, dx, dy, { ...laser, spin: { x, y: 0 } }).cuePath;
        const cue = play(w, dx, dy, { x, y: 0 }, defaultMods(), 0, (b) => b.cushions === 1);
        expect(angle(cue.vx, cue.vy)).toBeCloseTo(along(path[1]), 6);
        // on the line, not only parallel to it
        const a = along(path[1]);
        expect((cue.x - path[1].x1) * Math.sin(a) - (cue.y - path[1].y1) * Math.cos(a)).toBeCloseTo(0, 2);
      }
    }
  });

  it('side spin throws the ball along the rail, to the side it was struck on', () => {
    for (const x of [-1, 1]) {
      const w = new PhysicsWorld();
      w.balls = [makeBall(0, 80, 60)];
      const cue = play(w, 0, -1, { x, y: 0 }, defaultMods(), 0, (b) => b.cushions === 1);
      expect(Math.sign(cue.vx)).toBe(x); // going up the screen, right is right
    }
  });

  it('the cue ball leaves a hit along the line with follow, draw, side, Heavy Cue and Power Break', () => {
    const shots: [Spin, Partial<ShotMods>][] = [[centre, {}], [{ x: 0, y: 1 }, {}], [{ x: 0, y: -1 }, {}], [{ x: 1, y: -0.5 }, {}], [centre, { cueMassMultiplier: 2 }], [centre, { firstHitBoost: 1.25 }]];
    for (const [spin, over] of shots) {
      for (const offset of [1, 3, 5]) {
        const w = new PhysicsWorld();
        w.balls = [makeBall(0, 60, 60), makeBall(1, 140, 60 + offset)];
        const mods = { ...defaultMods(), ...over };
        const { cueAfter } = predictAim(w, 1, 0, { ...laser, spin, mods });
        const cue = play(w, 1, 0, spin, mods, 0, () => w.telemetry.firstContactId !== null);
        expect(angle(cue.vx, cue.vy)).toBeCloseTo(along(cueAfter[0]), 6);
      }
    }
  });

  it('a banked object ball follows its line, bouncy or not', () => {
    for (const modifier of [null, 'bouncy'] as const) {
      const w = new PhysicsWorld();
      w.balls = [makeBall(0, 40, 80), makeBall(1, 80, 50, modifier)];
      const { targetPath } = predictAim(w, 40, -30, laser);
      const ball = play(w, 40, -30, centre, defaultMods(), 1, (b) => b.cushions === 1);
      expect(angle(ball.vx, ball.vy)).toBeCloseTo(along(targetPath[1]), 6);
    }
  });

  it('a covered pocket bounces the line where it bounces the ball', () => {
    const w = new PhysicsWorld();
    w.sealed = new Set([2]);
    w.balls = [makeBall(0, 200, 54)];
    const path = predictAim(w, 1, -0.95, laser).cuePath;
    const cue = play(w, 1, -0.95, centre, defaultMods(), 0, () => w.events.some((e) => e.type === 'bumper'));
    expect(angle(cue.vx, cue.vy)).toBeCloseTo(along(path[1]), 6);
  });

  it('the ball the line points at is hit first, also on a thin cut or in a tight cluster', () => {
    for (let i = 0; i < 40; i++) {
      const w = new PhysicsWorld();
      w.balls = [makeBall(0, 60 + i / 40, 60), makeBall(1, 140, 60 + BALL_R * 2 - 0.004)];
      play(w, 1, 0, centre, defaultMods(), 0, () => w.cue()!.x > 150);
      expect(w.telemetry.firstContactId).toBe(1);
      // two balls almost level: the lower one is a hair closer, and comes last in the list
      w.balls = [makeBall(0, 60 + i / 40, 60), makeBall(1, 140.1, 60 - BALL_R - 0.05), makeBall(2, 140, 60 + BALL_R + 0.05)];
      play(w, 1, 0, centre, defaultMods(), 0, () => w.telemetry.firstContactId !== null);
      expect(w.telemetry.firstContactId).toBe(2);
    }
  });

  it('a hit goes through a tight row at once, in whatever order the balls are listed', () => {
    const w = new PhysicsWorld();
    const row = [1, 2, 3, 4, 5].map((id) => makeBall(id, 120 + id * (BALL_R * 2 + 0.01), 60));
    w.balls = [makeBall(0, 60, 60), ...row.reverse()];
    play(w, 1, 0, centre, defaultMods(), 0, () => w.telemetry.firstContactId !== null);
    w.step(1 / 600);
    const v = [1, 2, 3, 4, 5].map((id) => w.balls.find((b) => b.id === id)!.vx);
    expect(v[4]).toBeGreaterThan(300);
    for (const slow of v.slice(0, 4)) expect(slow).toBeLessThan(100);
  });

  it('a line into a side pocket never slips past it and off the table', () => {
    for (let x = 119; x < 135; x += 0.05) {
      const w = new PhysicsWorld();
      w.balls = [makeBall(0, x + 12, 30)];
      for (const s of predictAim(w, -12, -27, laser).cuePath) expect(s.y2).toBeGreaterThan(-5);
    }
  });

  it('a ball resting on the rail or against another ball does not send the line through it', () => {
    const w = new PhysicsWorld();
    w.balls = [makeBall(0, 60, 40), makeBall(1, 90, BALL_R)];
    for (const s of predictAim(w, 28, -33, laser).targetPath) expect(Math.min(s.y1, s.y2)).toBeGreaterThan(BALL_R - 0.01);
    w.balls = [makeBall(0, 60, 60), makeBall(1, 100, 60), makeBall(2, 100 + 2 * BALL_R, 60)];
    expect(predictAim(w, 1, 0, laser).targetPath.at(-1)!.x2).toBeCloseTo(100, 2);
  });
});

describe('undo rollback before shooting', () => {
  beforeEach(() => {
    useGameStore.getState().newRun();
    const hand = [
      { uid: 'a', cardId: 'suit_flip' },
      { uid: 'b', cardId: 'bump_up' },
      { uid: 'c', cardId: 'chalk_reserve' },
    ];
    const st = useGameStore.getState();
    const snapshot = { runBalls: freshRunBalls(), hand, deck: st.deck, discard: [], chalk: 3, chips: st.chips, tempOverrides: {}, played: [] };
    useGameStore.setState({ ...snapshot, turnSnapshot: snapshot, tableIds: Array.from({ length: 15 }, (_, i) => i + 1), lockedCardUid: null });
  });

  it('unplaying one card reverts only its mutation and Chalk', () => {
    const s = useGameStore.getState();
    expect(s.playCard('a')).toBe(true);
    expect(useGameStore.getState().pickTarget(3)).toBe(true);
    expect(useGameStore.getState().playCard('b')).toBe(true);
    useGameStore.getState().pickTarget(5);
    expect(useGameStore.getState().confirmTargeting()).toBe(true);
    let st = useGameStore.getState();
    expect(st.runBalls[2]).toMatchObject({ number: 11, suit: 'stripe' });
    expect(st.runBalls[4]).toMatchObject({ number: 7, suit: 'solid' });
    expect(st.chalk).toBe(1);

    st.unplayCard('a');
    st = useGameStore.getState();
    expect(st.runBalls[2]).toMatchObject({ number: 3, suit: 'solid' });
    expect(st.runBalls[4]).toMatchObject({ number: 7 });
    expect(st.chalk).toBe(2);
    expect(st.hand.map((c) => c.uid)).toContain('a');
  });

  it('a card with nothing to pick plays blank, and comes back to hand if a target returns', () => {
    const g = useGameStore;
    // 3 is the only solid left
    const runBalls = freshRunBalls().map((b) => (b.number < 8 && b.id !== 3 ? { ...b, suit: 'stripe' as const } : b));
    const hand = [{ uid: 'x', cardId: 'racing_stripe' }, { uid: 'y', cardId: 'racing_stripe', finish: 'foil' as const }];
    g.setState({ runBalls, hand, turnSnapshot: { ...g.getState().turnSnapshot!, runBalls, hand } });

    g.getState().playCard('x');
    expect(g.getState().targeting?.cardId).toBe('racing_stripe'); // a solid is up, so it has to be picked
    g.getState().pickTarget(3);
    const before = g.getState().runBalls;

    expect(g.getState().playCard('y')).toBe(true);
    expect(g.getState().targeting).toBeNull();
    expect(g.getState().played.map((p) => [p.uid, p.finish])).toEqual([['x', undefined], ['y', 'foil']]);
    expect(g.getState().chalk).toBe(1);
    expect(g.getState().runBalls).toEqual(before);

    g.getState().unplayCard('x'); // the 3 is a solid again
    expect(g.getState().played).toEqual([]);
    expect(g.getState().hand.map((c) => c.uid).sort()).toEqual(['x', 'y']);
    expect(g.getState().chalk).toBe(3);
  });

  it('Mirror Ball plays blank with one ball left', () => {
    const g = useGameStore;
    g.setState({ tableIds: [3], hand: [{ uid: 'm', cardId: 'mirror_ball' }] });
    expect(g.getState().playCard('m')).toBe(true);
    expect([g.getState().targeting, g.getState().played.length]).toEqual([null, 1]);
  });

  it('Clear Selected Cards restores the full pre-shot snapshot', () => {
    const s = useGameStore.getState();
    s.playCard('c');
    s.playCard('a');
    useGameStore.getState().pickTarget(1);
    expect(useGameStore.getState().runBalls[0].number).toBe(9);
    useGameStore.getState().clearPlayed();
    const st = useGameStore.getState();
    expect(st.runBalls[0]).toMatchObject({ number: 1, suit: 'solid' });
    expect(st.chalk).toBe(3);
    expect(st.hand).toHaveLength(3);
    expect(st.played).toHaveLength(0);
  });

  it('Respray plays on a ball for the run, and remembers its suit once potted', () => {
    const g = useGameStore;
    g.setState({ hand: [{ uid: 'r', cardId: 'respray' }], chalk: 3 });
    g.getState().playCard('r');
    expect(g.getState().pickTarget(8)).toBe(false);
    g.getState().pickTarget(15);
    g.getState().pickTarget(3); // up to 2, and each goes its own way
    expect(g.getState().chalk).toBe(2);
    expect(g.getState().runBalls[14]).toMatchObject({ number: 15, suit: 'solid' });
    expect(g.getState().runBalls[2]).toMatchObject({ number: 3, suit: 'stripe' });
    g.getState().fireShot(0);
    const ids = g.getState().tableIds.filter((id) => id !== 15);
    g.getState().resolveShot({ pots: [pot(15, 0, { suit: 'solid' })], cushionHitsByBall: {}, totalCushionHits: 0, totalCollisions: 0, scratch: false, earlyEightPotted: false, struckCount: {}, firstContactId: 15 }, ids);
    expect(g.getState().potted).toEqual([{ number: 15, suit: 'solid' }]);
  });

  it('cancelling targeting spends no Chalk', () => {
    const s = useGameStore.getState();
    s.playCard('a');
    expect(useGameStore.getState().targeting?.cardId).toBe('suit_flip');
    useGameStore.getState().cancelTargeting();
    expect(useGameStore.getState().chalk).toBe(3);
    expect(useGameStore.getState().hand).toHaveLength(3);
  });
});

describe('break shot', () => {
  it('is free, then later shots cost one each', () => {
    const st = () => useGameStore.getState();
    st().newRun();
    const ids = Array.from({ length: 15 }, (_, i) => i + 1);
    const none = { pots: [], cushionHitsByBall: {}, totalCushionHits: 0, totalCollisions: 0, scratch: false, earlyEightPotted: false, struckCount: {}, firstContactId: null };
    expect(st().isBreak).toBe(true);
    expect(st().fireShot(0).powerMultiplier).toBe(BREAK_POWER);
    expect(st().shotsLeft).toBe(7);
    st().resolveShot(none, ids);
    st().endScoring(ids);
    expect(st().isBreak).toBe(false);
    expect(st().fireShot(0).powerMultiplier).toBe(1);
    expect(st().shotsLeft).toBe(6);
  });
});

describe('relic selling', () => {
  it('sells for half price between shots, not mid-shot', () => {
    const st = () => useGameStore.getState();
    st().newRun();
    useGameStore.setState({ relics: ['bankers_glove', 'velvet_cue'], chips: 10 });
    st().sellRelic(0); // AIMING: Banker's Glove costs $9, sells for $4
    expect(st().relics).toEqual(['velvet_cue']);
    expect(st().chips).toBe(14);
    useGameStore.setState({ phase: 'SIMULATING' });
    st().sellRelic(0);
    expect(st().relics).toEqual(['velvet_cue']);
  });
});

describe('score fire', () => {
  it('starts at double the target, not on a narrow win', () => {
    for (const s of [0, 200, 270, 310, 399]) expect(scoreHeat(s, 200)).toBe(0);
    expect(scoreHeat(400, 200)).toBeCloseTo(0.3);
    expect(scoreHeat(1200, 200)).toBeCloseTo(1);
    expect(scoreHeat(9000, 200)).toBe(1);
  });
});

describe('potted rail', () => {
  it('keeps the order balls dropped and gives back re-spotted and re-racked ones', () => {
    const st = () => useGameStore.getState();
    st().newRun();
    const all = Array.from({ length: 15 }, (_, i) => i + 1);
    st().setTableIds(all);
    for (const id of [9, 8, 3]) st().addPotted(id);
    st().setTableIds(all.filter((id) => ![9, 3].includes(id))); // the 8 was re-spotted
    expect(st().pottedIds).toEqual([9, 3]);
    st().setTableIds(all);
    expect(st().pottedIds).toEqual([]);
  });
});

describe('finishes', () => {
  const st = () => useGameStore.getState();

  it('adds every +50 before any ×2, and nothing on a shot that pots nothing', () => {
    const plain = scoreShot(input([pot(1, 0)]));
    const finishes = [{ finish: 'shiny' as const, name: 'A', relicSlot: 0 }, { finish: 'foil' as const, name: 'B' }, { finish: 'shiny' as const, name: 'C' }, { finish: 'shadow' as const, name: 'D' }];
    const r = scoreShot(input([pot(1, 0)], { finishes }));
    expect(r.base).toBe(plain.base + 50);
    expect(r.mult).toBeCloseTo(plain.mult * 4);
    expect(r.total).toBe(Math.round((plain.base + 50) * plain.mult * 4));
    expect(scoreShot(input([], { finishes })).items).toEqual([]);
  });

  it('the shop never offers a second Shiny', () => {
    const shinies = () => {
      st().continueFromVenue();
      return [...st().shop!.cards, ...st().shop!.relics].filter((o) => o.finish === 'shiny').length;
    };
    st().newRun();
    const seen = Array.from({ length: 400 }, shinies);
    expect(Math.max(...seen)).toBe(1);
    useGameStore.setState({ relics: ['velvet_cue'], relicFinishes: { velvet_cue: 'shiny' } });
    expect(Array.from({ length: 400 }, shinies).every((n) => n === 0)).toBe(true);
  });

  it('a card keeps its finish through play, unplay and the discard pile, and Shadow makes it cheaper', () => {
    st().newRun();
    const card = { uid: 'x', cardId: 'heavy_cue', finish: 'shadow' as const };
    useGameStore.setState({ hand: [card], deck: [], discard: [], turnSnapshot: { ...st().turnSnapshot!, hand: [card], deck: [], discard: [] } });
    const chalk = st().chalk;
    expect(st().playCard('x')).toBe(true);
    expect(st().chalk).toBe(chalk);
    st().unplayCard('x');
    expect(st().hand).toEqual([card]);
    st().playCard('x');
    st().fireShot(0);
    st().resolveShot({ pots: [], cushionHitsByBall: {}, totalCushionHits: 0, totalCollisions: 0, scratch: false, earlyEightPotted: false, struckCount: {}, firstContactId: null }, st().tableIds);
    st().endScoring(st().tableIds);
    expect([...st().hand, ...st().deck, ...st().discard]).toEqual([card]);
  });

  it('a discarded card stays gone when cards are taken back, and the next shot refills the hand', () => {
    st().newRun();
    const card = (uid: string, cardId = 'chalk_up') => ({ uid, cardId });
    const hand = [card('a'), card('b', 'chalk_reserve')];
    const deck = ['c', 'd', 'e', 'f', 'g', 'h'].map((u) => card(u));
    useGameStore.setState({ hand, deck, discard: [], turnSnapshot: { ...st().turnSnapshot!, hand, deck, discard: [] } });
    st().playCard('b'); // draws c
    expect(st().discardCard('c')).toBe(false); // drawn during this shot
    expect(st().discardCard('a')).toBe(true);
    st().clearPlayed();
    expect(st().hand.map((c) => c.uid)).toEqual(['b']);
    expect(st().discard.map((c) => c.uid)).toEqual(['a']);
    st().fireShot(0);
    st().resolveShot({ pots: [], cushionHitsByBall: {}, totalCushionHits: 0, totalCollisions: 0, scratch: false, earlyEightPotted: false, struckCount: {}, firstContactId: null }, st().tableIds);
    st().endScoring(st().tableIds);
    expect(st().hand.map((c) => c.uid)).toEqual(['b', 'c', 'd', 'e', 'f']);
  });

  it('a Shadow relic fits when the slots are full, and selling it takes its slot away', () => {
    st().newRun();
    const relics = ['bankers_glove', 'corner_lover', 'heavy_felt', 'glass_polish', 'high_roller'];
    const offer = (relicId: string, finish?: 'shadow') => ({ relicId, finish, price: 1, sold: false });
    useGameStore.setState({ relics, chips: 50, phase: 'SHOP', shop: { cards: [], relics: [offer('velvet_cue'), offer('laser_sight', 'shadow')], modifier: { modifier: 'gold', price: 5, sold: false }, repaintUsed: false, removalUsed: false, rerolls: 0 } });
    st().buyRelic(0);
    expect(st().relics).toHaveLength(5);
    st().buyRelic(1);
    expect(st().relics).toHaveLength(6);
    expect(relicSlots(st())).toBe(6);
    const chips = st().chips;
    st().sellRelic(5); // $12 + $3 for the finish, half back
    expect(st().chips).toBe(chips + 7);
    expect(relicSlots(st())).toBe(5);
    expect(st().relicFinishes).toEqual({});
  });
});

describe('old saves', () => {
  it('swaps the Laser Sight card for the relic everywhere a save can hold it', () => {
    useGameStore.getState().newRun();
    const s = useGameStore.getState();
    const laser = { uid: 'old', cardId: 'laser_sight' };
    const shop = { cards: [{ cardId: 'laser_sight', price: 5, sold: false }], relics: [], modifier: { modifier: 'gold' as const, price: 5, sold: false }, repaintUsed: false, removalUsed: false, rerolls: 0 };
    const old = { ...s, deck: [...s.deck, laser], hand: [...s.hand, laser], discard: [laser], played: [laser], shop, turnSnapshot: { ...s.turnSnapshot!, hand: [...s.hand, laser] } };
    const next = laserCardToRelic(old);
    expect(next.relics).toEqual(['laser_sight']);
    expect(next.hand).toEqual(s.hand);
    expect(JSON.stringify({ ...next, relics: [] })).not.toContain('laser_sight');
    expect(laserCardToRelic({ ...old, relics: ['a', 'b', 'c', 'd', 'e'] }).relics).toHaveLength(5);
    expect(laserCardToRelic(s).relics).toEqual([]);
  });

  it('whoever read all the old hints is not shown the tour', () => {
    const s = useGameStore.getState();
    const hintOf = (hint: number, from = 2) => migrateSave({ ...s, hint }, from).hint;
    expect([0, 1, 2, 3].map((h) => hintOf(h))).toEqual([0, 1, 1, TOUR.length]);
    expect(hintOf(3, 3)).toBe(3);
  });

  it('a duel from before the two choices were split keeps its cards and deals', () => {
    for (const level of [0, 1, 2] as const) {
      const { stakes: _, ...old } = { ...useGameStore.getState(), mode: 'devil' as const, level };
      expect(migrateSave(old as never, 5)).toMatchObject({ level, stakes: level });
    }
  });

  it('Fresh Coat in an old save becomes Respray, wherever it is', () => {
    useGameStore.getState().newRun('devil');
    const s = useGameStore.getState();
    const coat = { uid: 'old', cardId: 'fresh_coat', finish: 'foil' as const };
    const shop = { cards: [{ cardId: 'fresh_coat', price: 5, sold: false }], relics: [], modifier: { modifier: 'gold' as const, price: 5, sold: false }, repaintUsed: false, removalUsed: false, rerolls: 0 };
    const old = { ...s, deck: [coat], hand: [coat], discard: [coat], played: [coat], shop, turnSnapshot: { ...s.turnSnapshot!, hand: [coat] }, bench: { ...s.bench!, deck: [coat] } };
    const now = migrateSave(old, 4);
    expect(JSON.stringify(now)).not.toContain('fresh_coat');
    expect([now.hand[0], now.bench!.deck[0], now.turnSnapshot!.hand[0]]).toEqual(Array(3).fill({ ...coat, cardId: 'respray' }));
    expect(now.shop!.cards[0].cardId).toBe('respray');
    expect(migrateSave({ ...old, bench: null, turnSnapshot: null, shop: null }, 4).hand[0].cardId).toBe('respray');
  });

  it('a save from before Respray keeps the balls potted so far, on both sides of a duel', () => {
    useGameStore.getState().newRun('devil');
    const { potted: _, bench, ...s } = useGameStore.getState();
    const { potted: _b, ...theirs } = bench!;
    const old = { ...s, pottedNumbers: [3, 12], bench: { ...theirs, pottedNumbers: [8] } };
    const now = migrateSave(old as never, 3);
    expect([now.potted, now.bench!.potted]).toEqual([[3, 12].map(ident), [ident(8)]]);
  });
});

describe('the Bouncer', () => {
  it('seals one more pocket for each boss before him, up to 4, and leaves a corner open', () => {
    const st = () => useGameStore.getState();
    for (let i = 0; i < 100; i++) {
      const venueIndex = i % 5;
      st().newRun();
      useGameStore.setState({ venueIndex, rackIndex: 1, bossTwists: Array(4).fill('bouncer'), phase: 'SHOP' });
      st().leaveShop();
      const sealed = st().sealedPockets;
      expect(new Set(sealed).size).toBe([1, 2, 3, 4, 4][venueIndex]);
      expect([0, 2, 3, 5].some((p) => !sealed.includes(p))).toBe(true);
    }
  });
});

describe('save and quit', () => {
  const st = () => useGameStore.getState();

  it('parks a run on the title screen and picks it up where it was', () => {
    st().newRun();
    useGameStore.setState({ chips: 23, relics: ['small_fry'], runScore: 5_000_000, venueIndex: 1 });
    const { hand, tableIds, tableNonce } = st();
    expect(st().saveAndQuit()).toBe(true);
    expect([st().phase, st().saved, st().hasRun]).toEqual(['MENU', 'AIMING', true]);
    expect(st().bestRunScore).toBe(5_000_000); // kept even if a new game replaces this one
    st().recoverAfterReload(); // closing the tab on the title screen changes nothing
    expect([st().phase, st().saved]).toEqual(['MENU', 'AIMING']);
    st().resumeRun();
    expect(st()).toMatchObject({ phase: 'AIMING', saved: null, chips: 23, relics: ['small_fry'], hand, tableIds, tableNonce });
    useGameStore.setState({ bestRunScore: 0 });
  });

  it('waits for a shot to finish, and a new or ended run leaves nothing to continue', () => {
    st().newRun();
    for (const phase of ['SIMULATING', 'SCORING'] as const) {
      useGameStore.setState({ phase });
      expect(st().saveAndQuit()).toBe(false);
    }
    useGameStore.setState({ phase: 'SHOP' });
    expect(st().saveAndQuit()).toBe(true);
    st().newRun('classic');
    expect([st().phase, st().saved]).toEqual(['AIMING', null]);
    st().quitToMenu();
    expect([st().saveAndQuit(), st().saved]).toEqual([false, null]);
  });
});

describe('a reload loses nothing and wins nothing', () => {
  const st = () => useGameStore.getState();
  const tele = (pots: PottedBall[] = [], extra = {}) => ({ pots, cushionHitsByBall: {}, totalCushionHits: 0, totalCollisions: 0, scratch: false, earlyEightPotted: false, struckCount: {}, firstContactId: null, ...extra });
  afterEach(() => useGameStore.setState({ bestRunScore: 0 }));
  const left = (...gone: number[]) => freshRunBalls().map((b) => b.id).filter((id) => !gone.includes(id));

  it('while the points are counted: the rack is settled as it would have been', () => {
    st().newRun();
    useGameStore.setState({ isBreak: false, shotsLeft: 1, targetScore: 50 });
    st().fireShot(0);
    st().resolveShot(tele([pot(5, 0)]), left(5));
    st().recoverAfterReload();
    expect(st()).toMatchObject({ phase: 'VENUE_CLEAR', hasRun: true, played: [] });

    st().newRun(); // last ball down, not enough points yet: the clear bonus is paid and the balls come back
    useGameStore.setState({ isBreak: false, targetScore: 99_999 });
    st().fireShot(0);
    st().resolveShot(tele([pot(5, 0)]), []);
    st().recoverAfterReload();
    expect(st()).toMatchObject({ phase: 'AIMING', lastClearBonus: 500, isBreak: true });
    expect(st().tableIds).toHaveLength(15);
  });

  it('while the balls roll: the shot is kept to be played again, break and cards included', () => {
    st().newRun();
    const uid = st().hand[0].uid;
    st().playCard(uid);
    const mods = st().fireShot(0, { dx: 1, dy: 0, power: 1, spin: { x: 0, y: 0.5 } });
    st().recoverAfterReload();
    expect(st()).toMatchObject({ phase: 'SIMULATING', isBreak: true, shotsLeft: 7, shot: { dx: 1, power: 1, spin: { y: 0.5 }, mods } });
    expect(st().played.map((p) => p.uid)).toEqual([uid]);
    st().resolveShot(tele(), left());
    expect(st().shot).toBeNull();
  });
});

describe('what a shot pays', () => {
  const st = () => useGameStore.getState();
  const tele = (pots: PottedBall[] = [], extra = {}) => ({ pots, cushionHitsByBall: {}, totalCushionHits: 0, totalCollisions: 0, scratch: false, earlyEightPotted: false, struckCount: {}, firstContactId: null, ...extra });
  const ids = freshRunBalls().map((b) => b.id);
  /** An ordinary shot with these cards in hand. */
  const hold = (cards: string[], over = {}) => {
    st().newRun();
    const hand: CardInstance[] = cards.map((cardId, i) => ({ uid: `h${i}`, cardId }));
    useGameStore.setState({ hand, deck: [], discard: [], chalk: 9, isBreak: false, ...over });
    const { runBalls, deck, discard, chalk, chips, tempOverrides, played } = st();
    useGameStore.setState({ turnSnapshot: { runBalls, hand, deck, discard, chalk, chips, tempOverrides, played } });
  };

  it('a scratch on the last ball earns no clear bonus', () => {
    hold([]);
    st().fireShot(0);
    st().resolveShot(tele([pot(5, 0)], { scratch: true }), []);
    expect(st().endScoring([])).toMatchObject({ clearBonus: 0, won: false });
  });

  it('the break pays no Combination, later shots do', () => {
    const total = (isBreak: boolean) => {
      hold([], { isBreak });
      st().fireShot(0);
      return st().resolveShot(tele([pot(12, 0, { comboLinks: 3 })]), ids.filter((i) => i !== 12)).result.mult;
    };
    expect([total(true), total(false)]).toEqual([1, 4]);
  });

  it('chips from cards count for the double pay on the 8', () => {
    hold(['drop_and_cash']);
    st().playCard('h0');
    st().pickTarget(5);
    st().confirmTargeting();
    const won = st().chips - st().turnSnapshot!.chips;
    expect(won).toBeGreaterThan(0);
    st().fireShot(0);
    expect(st().rackChipsEarned).toBe(won);
  });

  it('a sale stands when cards are taken back', () => {
    hold(['tip_jar'], { relics: ['bankers_glove'], chips: 10 });
    st().playCard('h0');
    st().sellRelic(0);
    st().clearPlayed();
    expect(st()).toMatchObject({ chips: 14, relics: [] });
  });

  it('a card played over a Table Wash works on the ball you see', () => {
    hold(['table_wash', 'bump_up', 'respray', 'suit_flip']);
    st().playCard('h0');
    st().chooseWash('stripe');
    st().playCard('h1');
    st().pickTarget(3); // washed to 11
    st().confirmTargeting();
    const ball = st().runBalls[2];
    expect([ball.number, st().tempOverrides[3]]).toEqual([13, undefined]);
    expect(st().playCard('h2')).toBe(true);
    expect(st().targeting?.cardId).toBe('respray');
    expect(st().played.map((p) => p.changed?.includes(3))).toEqual([true, true]);
  });

  it('a second copy of a card that counts once plays blank', () => {
    hold(['magnetic_pocket', 'magnetic_pocket', 'suit_flip', 'suit_flip']);
    st().playCard('h0');
    st().choosePocket(2);
    expect(st().playCard('h1')).toBe(true);
    expect(st().targeting).toBeNull();
    st().playCard('h2');
    st().pickTarget(1);
    st().playCard('h3');
    expect(st().targeting?.cardId).toBe('suit_flip'); // changes to balls add up
  });

  it('taking Chalk Reserve back and playing it again draws the same card', () => {
    st().newRun();
    const card = (uid: string, cardId = 'tip_jar') => ({ uid, cardId });
    useGameStore.setState({ hand: [card('r', 'chalk_reserve'), ...['a', 'b', 'c', 'd'].map((u) => card(u))], deck: [], discard: Array.from({ length: 12 }, (_, i) => card(`x${i}`)), isBreak: false, phase: 'SCORING', breakdown: null });
    st().endScoring(ids);
    const drawn = new Set<string>();
    for (let i = 0; i < 10; i++) {
      st().playCard('r');
      drawn.add(st().hand.at(-1)!.uid);
      st().clearPlayed();
    }
    expect(drawn.size).toBe(1);
  });

  it('by Classic rules Last Call waits for the shot that really is the last, and a scratch does not use up Glass Polish', () => {
    const { result } = (() => {
      hold(['last_call']);
      useGameStore.setState({ mode: 'devil', rules: 'classic', classic: { group: 'solid', call: '' }, shotsLeft: 1 });
      st().playCard('h0');
      st().fireShot(0);
      return st().resolveShot(tele([pot(5, 0)]), ids.filter((i) => i !== 5));
    })();
    expect(result.items.some((i) => i.label === 'Last Call')).toBe(false);
    expect(st().shotsLeft).toBe(1);
    expect(scoreShot(input([pot(5, 0)], { relics: ['glass_polish'], scratch: true })).glassPolishUsed).toBe(false);
  });

  it('a voided shot pays no chips, but Hold My Beer still costs', () => {
    const gold = pot(7, 0, { modifier: 'gold' });
    const over = { relics: ['pocket_change', 'lucky_seven'], played: ['tip_jar'] };
    expect(scoreShot(input([gold], over)).chips).toBe(13);
    const void_ = scoreShot(input([gold], { ...over, scratch: true }));
    expect([void_.chips, void_.items.filter((i) => i.kind === 'chips')]).toEqual([0, []]);
    expect(scoreShot(input([], { played: ['hold_my_beer'], scratch: true })).chips).toBe(-3);
  });

  it('Chameleon Chalk has paid for the cards it saw, also once it is sold', () => {
    hold(['suit_flip', 'tip_jar'], { relics: ['chameleon_chalk'], chips: 10 });
    st().playCard('h0');
    st().pickTarget(3);
    st().playCard('h1');
    expect(st().chips).toBe(12);
    st().sellRelic(0); // half of $10
    st().unplayCard('h1');
    expect(st().chips).toBe(17);
    st().unplayCard('h0');
    expect(st().chips).toBe(15);
  });

  it('Encore is not sold in the middle of the rack it lengthened', () => {
    hold([], { relics: ['encore'] });
    st().sellRelic(0);
    expect(st().relics).toEqual(['encore']);
    useGameStore.setState({ phase: 'SHOP' });
    st().sellRelic(0);
    expect(st().relics).toEqual([]);
  });

  it('the coin lands the same way however often the shot is replayed', () => {
    hold(['double_or_nothing']);
    st().playCard('h0');
    st().fireShot(0, { dx: 1, dy: 0, power: 1, spin: { x: 0, y: 0 } });
    const rolling = st();
    const totals = Array.from({ length: 12 }, () => {
      useGameStore.setState(rolling);
      return st().resolveShot(tele([pot(5, 0)]), ids.filter((i) => i !== 5)).result.total;
    });
    expect(new Set(totals).size).toBe(1);
  });

  it('Mulligan Chalk keeps a Run through a scratch, and side pockets give Corner Lover nothing to double', () => {
    const streak: RunStreakState = { rackRunSequence: [{ number: 4, suit: 'solid' }], lastPottedNumber: 4 };
    expect(scoreShot(input([], { scratch: true, played: ['mulligan_chalk'], streak })).nextStreak).toEqual(streak);
    const side = pot(5, 0, { pocketType: 'side' });
    const r = scoreShot(input([side], { relics: ['corner_lover', 'solid_ground', 'straight_flush'], streak, potted: [4].map(ident) }));
    expect(r.mult).toBeCloseTo(2);
  });
});

describe('late relics', () => {
  const st = () => useGameStore.getState();
  const late = () => st().shop!.relics.filter((r) => RELIC_BY_ID[r.relicId].late).length;

  it('one is on the shelf from rack 6 on, never before', () => {
    for (let n = 1; n <= 14; n++) {
      st().newRun();
      useGameStore.setState({ venueIndex: Math.floor((n - 1) / 3), rackIndex: (n - 1) % 3 });
      for (let i = 0; i < 20; i++) {
        st().continueFromVenue();
        expect(late()).toBe(n >= LATE_RACK ? 1 : 0);
      }
    }
  });

  it('Trophy Shelf fits a full rack, makes room for one more, and stays while that one needs it', () => {
    const five = ['bankers_glove', 'corner_lover', 'heavy_felt', 'glass_polish', 'high_roller'];
    const s = { relics: five, relicFinishes: {} };
    expect([hasRelicRoom(s), hasRelicRoom(s, undefined, 'trophy_shelf')]).toEqual([false, true]);
    const six = { ...s, relics: [...five, 'trophy_shelf'] };
    expect([relicSlots(six), hasRelicRoom(six), shelfInUse(six, 5)]).toEqual([7, true, false]);
    const seven = { ...s, relics: [...six.relics, 'encore'] };
    expect([hasRelicRoom(seven), shelfInUse(seven, 5), shelfInUse(seven, 0)]).toEqual([false, true, false]);
  });

  it('Encore adds a shot, Full House counts relics, High Stakes counts chips up to a point', () => {
    st().newRun();
    useGameStore.setState({ relics: ['encore'], phase: 'SHOP' });
    st().leaveShop();
    expect(st().shotsLeft).toBe(8);
    const mult = (relics: string[], chipsHeld = 0) => scoreShot(input([pot(12, 0)], { relics, chipsHeld })).mult;
    expect(mult(['full_house', 'encore', 'laser_sight'])).toBeCloseTo(1.9);
    expect([mult(['high_stakes'], 0), mult(['high_stakes'], 10), mult(['high_stakes'], 90)]).toEqual([1, 2, 4]);
  });
});

describe('storage', () => {
  const st = () => useGameStore.getState();
  afterEach(() => vi.unstubAllGlobals());

  it('blocked or full storage does not stop the game', () => {
    const no = () => {
      throw new Error('blocked');
    };
    vi.stubGlobal('localStorage', { getItem: no, setItem: no, removeItem: no });
    expect(() => st().newRun()).not.toThrow();
    expect(st().phase).toBe('AIMING');
  });

  it('the title screen takes over a run another tab saved, a game being played does not', () => {
    const box: Record<string, string> = {};
    vi.stubGlobal('localStorage', { getItem: (k: string) => box[k] ?? null, setItem: (k: string, v: string) => void (box[k] = v), removeItem: (k: string) => void delete box[k] });
    st().newRun();
    useGameStore.setState({ chips: 77 });
    const other = box[SAVE_KEY];
    st().quitToMenu();
    box[SAVE_KEY] = other;
    adoptSave();
    expect(st()).toMatchObject({ phase: 'MENU', saved: 'AIMING', hasRun: true, chips: 77 });
    st().resumeRun();
    useGameStore.setState({ chips: 5 });
    adoptSave();
    expect(st()).toMatchObject({ phase: 'AIMING', chips: 5 });

    // on Game over: going to the menu may not write over the run the other tab started
    useGameStore.setState({ phase: 'GAME_OVER', hasRun: false });
    box[SAVE_KEY] = other;
    adoptSave();
    st().toggleMute();
    expect(st().phase).toBe('MENU');
    st().toggleMute();
    expect(JSON.parse(box[SAVE_KEY]).state).toMatchObject({ chips: 77 });
  });

  it('a shot another tab has under way is finished, not undone, when it is continued here', () => {
    const box: Record<string, string> = {};
    vi.stubGlobal('localStorage', { getItem: (k: string) => box[k] ?? null, setItem: (k: string, v: string) => void (box[k] = v), removeItem: (k: string) => void delete box[k] });
    st().newRun();
    useGameStore.setState({ isBreak: false });
    st().fireShot(0, { dx: 1, dy: 0, power: 1, spin: { x: 0, y: 0 } });
    const rolling = box[SAVE_KEY];
    st().quitToMenu();
    box[SAVE_KEY] = rolling;
    adoptSave();
    st().setSettings({ musicVolume: 0.2 }); // writes the save again
    expect(st()).toMatchObject({ phase: 'MENU', saved: 'SIMULATING' });
    st().resumeRun();
    expect(st()).toMatchObject({ phase: 'SIMULATING', saved: null, shotsLeft: 6, shot: { power: 1 } });
  });

  it('a save made mid-shot before shots were kept gets that shot back', () => {
    st().newRun();
    useGameStore.setState({ phase: 'SIMULATING', shot: null, isBreak: false, shotsLeft: 0 });
    st().recoverAfterReload();
    expect(st()).toMatchObject({ phase: 'AIMING', shotsLeft: 1 });
  });
});

describe('endless', () => {
  it('carries a won run on, with targets that keep multiplying', () => {
    const st = () => useGameStore.getState();
    st().newRun();
    useGameStore.setState({ venueIndex: 3, rackIndex: 2, targetScore: TARGET_SCORES[3][2], currentScore: 99999, phase: 'SCORING' });
    const relics = ['tip_jar'];
    useGameStore.setState({ relics });
    st().endScoring(st().tableIds);
    expect(st().phase).toBe('VICTORY');
    st().goEndless();
    expect([st().phase, st().hasRun]).toEqual(['SHOP', true]);
    let last = TARGET_SCORES[3][2];
    for (let i = 0; i < 15; i++) {
      st().leaveShop();
      expect([st().venueIndex, st().rackIndex]).toEqual([4 + Math.floor(i / 3), i % 3]);
      expect(st().targetScore / last).toBeCloseTo(ENDLESS_GROWTH, 1);
      expect(st().activeBoss).toBe(i % 3 === 2 ? st().bossTwists[(4 + Math.floor(i / 3)) % 4] : null);
      last = st().targetScore;
      useGameStore.setState({ currentScore: last, phase: 'SCORING' });
      st().endScoring(st().tableIds);
      expect(st().phase).toBe('VENUE_CLEAR'); // never a second victory
      st().continueFromVenue();
    }
    expect(st().relics).toEqual(relics);
    expect(targetFor(0, 0)).toBe(TARGET_SCORES[0][0]);
  });
});

describe('Classic rules', () => {
  const all = Array.from({ length: 15 }, (_, i) => i + 1);
  const shot = (first: number | null, ids: number[] = [], extra = {}) => ({ firstContactId: first, pots: ids.map((n, i) => pot(n, i)), scratch: false, totalCushionHits: 1, ...extra });

  it('leaves the table open after the break, then the first clean pot picks the groups', () => {
    expect(judge(true, null, all, shot(1, [3]))).toMatchObject({ foul: null, group: null, again: true });
    expect(judge(true, null, all, shot(1))).toMatchObject({ foul: null, again: false });
    expect(judge(false, null, all, shot(1, [11, 2]))).toMatchObject({ group: 'stripe', again: true });
    expect(judge(false, null, all, shot(1, [11], { scratch: true }))).toMatchObject({ foul: 'scratch', group: null, again: false });
  });
  it('calls fouls', () => {
    expect(judge(false, 'solid', all, shot(null)).foul).toBe('miss');
    expect(judge(false, 'solid', all, shot(9, [1])).foul).toBe('wrong');
    expect(judge(false, null, all, shot(8)).foul).toBe('wrong');
    expect(judge(false, 'solid', all, shot(1, [], { totalCushionHits: 0 })).foul).toBe('rail');
    expect(judge(false, 'solid', all, shot(1, [12]))).toMatchObject({ foul: null, again: false }); // only theirs went in
  });
  it('is decided on the 8', () => {
    expect(legalBalls('solid', [8, 9, 10])).toEqual([8]);
    expect(judge(false, 'solid', [8, 9], shot(8, [8])).over).toBe('win');
    expect(judge(false, 'solid', [8, 9], shot(8, [8], { scratch: true })).over).toBe('loss');
    expect(judge(false, 'solid', [1, 8, 9], shot(1, [1, 8])).over).toBe('loss'); // it was not the 8's turn yet
    expect(judge(true, null, all, shot(1, [8]))).toMatchObject({ over: null, respotEight: true, again: true });
  });
  it('plays through the store: turns, ball in hand, the end', () => {
    const st = () => useGameStore.getState();
    st().newRun('classic', 1);
    expect([st().phase, st().turn, st().hand.length]).toEqual(['AIMING', 'you', 0]);
    const play = (first: number | null, ids: number[] = []) => {
      st().fireShot(0);
      st().resolveClassic({ ...shot(first, ids), cushionHitsByBall: {}, totalCollisions: 1, earlyEightPotted: false, struckCount: {} }, st().tableIds.filter((id) => !ids.includes(id)));
    };
    play(1); // dry break
    expect(st().turn).toBe('bot');
    play(9, [9]); // the bot takes stripes and stays
    expect([st().turn, st().classic.group]).toEqual(['bot', 'solid']);
    play(null);
    expect([st().turn, st().ballInHand]).toEqual(['you', true]);
    play(1, [1, 2, 3, 4, 5, 6, 7]);
    play(8, [8]);
    expect([st().phase, st().hasRun, st().classic.call]).toEqual(['VICTORY', false, 'You sank the 8']);
  });
});

describe("Devil's Dealing", () => {
  const st = () => useGameStore.getState();
  const score = (points: number) => {
    useGameStore.setState({ currentScore: st().currentScore + points, phase: 'SCORING', shotsLeft: st().shotsLeft - (st().isBreak ? 0 : 1) });
    st().endScoring(st().tableIds);
  };

  it('swaps seats every shot and settles when whoever is behind runs out', () => {
    st().newRun('devil', 1, 'chalked', 1);
    expect([st().phase, st().turn, st().shotsLeft]).toEqual(['AIMING', 'you', DUEL_SHOTS]);
    const hand = st().hand;
    const chips = st().chips;
    score(100); // the break costs no shot
    expect([st().turn, st().currentScore, st().shotsLeft]).toEqual(['bot', 0, DUEL_SHOTS]);
    expect(st().hand.every((c) => c.uid.startsWith('d'))).toBe(true);
    expect([mine(st()).hand, mine(st()).currentScore, devils(st())!.currentScore]).toEqual([hand, 100, 0]);
    expect(st().playCard(hand[0].uid)).toBe(false); // your cards are out of reach on his turn
    for (let i = 0; i < DUEL_SHOTS * 2 - 1; i++) score(10);
    expect([st().phase, st().turn, st().currentScore]).toEqual(['VENUE_CLEAR', 'you', 140]);
    expect(st().chips).toBe(chips + DUEL_CHIPS);
    expect(st().bestRunScore).toBe(0);
  });
  it('ends the run when the Devil is ahead', () => {
    st().newRun('devil', 0);
    score(0);
    for (let i = 0; i < DUEL_SHOTS * 2 && st().phase === 'AIMING'; i++) score(st().turn === 'bot' ? 50 : 0);
    expect([st().phase, st().hasRun, st().turn]).toEqual(['GAME_OVER', false, 'you']);
  });
  it('the Devil starts soft, gets worse every rack, and keeps up with endless targets', () => {
    for (const stakes of [0, 1, 2] as const) {
      const cuts = Array.from({ length: 15 }, (_, i) => devilAt(1, stakes, i + 1).cut);
      expect(cuts[0]).toBeLessThan(1);
      expect(cuts.every((c, i) => !i || c >= cuts[i - 1])).toBe(true);
      expect(cuts[14] / cuts[11]).toBeCloseTo(targetFor(4, 2) / targetFor(3, 2), 0);
    }
  });
  it('Classic rules: your own pay and go again, theirs pay nothing, and every ball pays once yours are gone', () => {
    expect(judgeDuel(true, null, false, ['solid'], false)).toEqual({ group: null, again: true });
    expect(judgeDuel(false, null, false, ['eight', 'stripe', 'solid'], false)).toEqual({ group: 'stripe', again: true });
    expect(judgeDuel(false, null, false, ['stripe'], true)).toEqual({ group: null, again: false });
    expect(judgeDuel(false, 'solid', false, ['stripe'], false).again).toBe(false);
    expect(judgeDuel(false, 'solid', true, ['stripe'], false).again).toBe(false); // no more extra shots
    expect([pays('stripe', 'solid', false), pays('stripe', 'solid', true), pays('stripe', null, false)]).toEqual([false, true, true]);

    st().newRun('devil', 0, 'classic');
    const play = (ids: number[], extra = {}) => {
      const from = st().currentScore;
      st().fireShot(0);
      const left = st().tableIds.filter((id) => !ids.includes(id));
      const r = st().resolveShot({ pots: ids.map((n, i) => pot(n, i, { earlyEight: n === 8 })), firstContactId: ids[0] ?? 1, scratch: false, totalCushionHits: 0, cushionHitsByBall: {}, totalCollisions: 1, earlyEightPotted: ids.includes(8), struckCount: {}, ...extra }, left);
      const scored = st().currentScore - from;
      st().endScoring(st().tableIds);
      return [scored > 0, r.result.busted, st().turn];
    };
    expect(play([1])).toEqual([true, null, 'you']); // the break: still open
    expect(st().classic.group).toBe(null);
    expect(play([2])).toEqual([true, null, 'you']);
    expect([st().classic.group, st().shotsLeft]).toEqual(['solid', DUEL_SHOTS]); // potting your own costs no shot
    expect(play([9])).toEqual([false, null, 'bot']);
    expect(mine(st()).shotsLeft).toBe(DUEL_SHOTS - 1);
    expect(play([3])).toEqual([false, null, 'you']); // yours is worth nothing to him either
    useGameStore.setState({ targetScore: 1e9 });
    expect(play([4, 5, 6, 7])).toEqual([true, null, 'you']);
    expect(st().classic.call).toBe('Your solids are gone, pot any ball');
    expect(play([8, 10])).toEqual([true, null, 'bot']); // the 8 is fair now too
    expect(play([], { scratch: true })).toEqual([false, 'scratch', 'you']);
    st().leaveShop();
    expect(st().classic).toEqual({ group: null, call: '' });
  });
  it('never offers Gold teeth to a deck that cannot feel it', () => {
    for (let i = 0; i < 80; i++) {
      st().newRun('devil', 0, 'chalked', 2); // three cards in the deck
      expect(st().deal).not.toBe('gold_teeth');
    }
  });
  it('what he brings and how good he is are separate choices', () => {
    for (const level of [0, 1, 2] as const) {
      const brings = ([0, 1, 2] as const).map((stakes) => {
        st().newRun('devil', level, 'chalked', stakes);
        return [st().level, devils(st())!.deck.length > 0, st().phase];
      });
      expect(brings).toEqual([[level, false, 'AIMING'], [level, true, 'AIMING'], [level, true, 'DEAL']]);
    }
    for (let n = 1; n <= 12; n++) {
      const [easy, normal, hard] = ([0, 1, 2] as const).map((l) => devilAt(l, 0, n).aim);
      expect(easy > normal && normal > hard).toBe(true);
    }
  });
  it('Hard always takes his best shot, Easy any of his best four', () => {
    st().newRun('devil', 2);
    const w = new PhysicsWorld();
    const at = [[0, 60, 60], [3, 180, 40], [12, 200, 90], [5, 100, 30], [9, 150, 80]];
    w.balls = at.map(([id, x, y]) => makeBall(id, x, y));
    useGameStore.setState({ isBreak: false, tableIds: [3, 12, 5, 9] });
    const picks = ([0, 1, 2] as const).map((level) => {
      const shots = Array.from({ length: 60 }, () => createBot(w, () => 1).choose(level).shot);
      return new Set(shots.map((s) => `${s.ballId} ${s.pocket}`)).size;
    });
    expect(picks).toEqual([4, 2, 1]);
  });
  it('offers a deal when the stakes say so, and the curse only lasts the rack', () => {
    st().newRun('devil', 0, 'chalked', 2);
    expect(st().phase).toBe('DEAL');
    useGameStore.setState({ deal: 'blood_money' });
    st().answerDeal(true);
    expect([st().phase, st().chips, st().shotsLeft, devils(st())!.shotsLeft]).toEqual(['AIMING', 20, DUEL_SHOTS - 1, DUEL_SHOTS]);
    st().leaveShop();
    expect([st().phase, st().curse, st().shotsLeft]).toEqual(['DEAL', null, DUEL_SHOTS]);
    useGameStore.setState({ deal: 'loan' });
    st().answerDeal(true);
    expect(st().relics).toHaveLength(1);
    expect(devils(st())!.currentScore).toBeGreaterThan(0);
    st().leaveShop();
    st().answerDeal(false);
    expect([st().phase, st().curse, devils(st())!.currentScore]).toEqual(['AIMING', null, 0]);
  });
});

describe('ball return', () => {
  it('brings a ball from every pocket to its own slot in the tray without them running through each other', () => {
    const ret = new BallReturn();
    const ids: number[] = [];
    for (let i = 0; i < 15; i++) {
      ids.push(i + 1);
      ret.add(i + 1, i % 6);
      for (let k = 0; k < 9; k++) ret.step(1 / 60, ids);
    }
    let landed = 0;
    for (let k = 0; k < 600; k++) {
      landed += ret.step(1 / 60, ids);
      const riding = ret.balls.filter((b) => b.d !== null && b.age > 0.6);
      for (const a of riding) for (const b of riding) if (a.id < b.id && a.right === b.right) expect(Math.abs(a.d! - b.d!)).toBeGreaterThan(BALL_R);
    }
    expect(landed).toBeGreaterThan(0);
    for (const b of ret.balls) {
      expect(b.d).toBeNull();
      const slot = traySlot(ids.indexOf(b.id));
      expect(Math.hypot(b.x - slot.x, b.y - slot.y)).toBeLessThan(0.01);
    }
    ret.step(1 / 60, [2]);
    expect(ret.balls.map((b) => b.id)).toEqual([2]);
  });
});

describe('first-game tour', () => {
  const st = () => useGameStore.getState();
  const next = () => st().setSettings({ hint: Math.max(1, st().hint) + 1 });
  beforeEach(() => st().setSettings({ hint: 0 }));

  it('goes round the screen, then waits for a shot, then for a pot', () => {
    st().newRun();
    const seen = [];
    for (; tourStep(st()) !== 'shoot'; next()) seen.push(tourStep(st()));
    expect(seen).toEqual(['ball', 'run', 'cards', 'chalk', 'relics', 'shots', 'spin']);
    st().fireShot(0);
    expect(TOUR[st().hint]).toBe('combos');
    useGameStore.setState({ phase: 'AIMING' });
    expect(tourStep(st())).toBeNull();
    useGameStore.setState({ potted: [4].map(ident) });
    expect(tourStep(st())).toBe('combos');
    next();
    expect(tourStep(st())).toBe('recap');
    next();
    expect(tourStep(st())).toBeNull();
  });

  it('Classic only explains shooting, and leaves the rest for a scored game', () => {
    st().newRun('classic');
    expect(tourStep(st())).toBe('shoot');
    st().fireShot(0);
    useGameStore.setState({ phase: 'AIMING' });
    expect(tourStep(st())).toBeNull();
    st().newRun();
    expect(tourStep(st())).toBe('ball');
  });

  it('the first shop has its own tour, whether or not the first one is over', () => {
    for (const [mode, hint] of [['chalked', TOUR.indexOf('combos')], ['devil', TOUR.length]] as const) {
      st().setSettings({ hint, shopHint: 0 });
      st().newRun(mode);
      st().continueFromVenue();
      const seen = [];
      for (; tourStep(st()); st().setSettings({ shopHint: st().shopHint + 1 })) seen.push(tourStep(st()));
      expect(seen).toEqual(['buyCards', 'buyRelics', 'sell', 'modify', 'repaint', 'remove', 'table', ...FINISHES.map((f) => f.id)]);
      expect(st().hint).toBe(hint);
      st().newRun(mode);
      st().continueFromVenue();
      expect(tourStep(st())).toBeNull();
    }
  });
});
