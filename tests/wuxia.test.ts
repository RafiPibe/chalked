import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createBot, infoFor } from '../src/game/bot';
import { BALL_R, HEAD_SPOT, POCKETS, TABLE_H, TABLE_W } from '../src/game/config';
import { defaultMods, DRAGON, FLASH, KICK, layoutRack, makeBall, onTheWay, PhysicsWorld, SCORPION, predictAim, type BallInfo } from '../src/game/physics';
import type { MoveShot, ShotMods } from '../src/game/types';
import { useGameStore } from '../src/store/gameStore';
import { canPay, DUEL_POOL, layoutShape, MOVES, movesFor, nearCueSpot, payFor, settleDuel, settleTrial, smoothPath, startWuxia, TABLES, type WuxiaState } from '../src/game/wuxia';

const plain = (id: number): BallInfo => ({ number: id, suit: 'solid', modifier: null, isMutated: false });
const rng = (n: number) => () => ((n = (n * 16807) % 2147483647) / 2147483647);
const settle = (w: PhysicsWorld, max = 60 * 40) => {
  for (let i = 0; i < max && !w.isSettled(); i++) w.tick();
};

describe('physics without a move', () => {
  it('plain shots end where they always did', () => {
    const w = new PhysicsWorld();
    const layout = layoutRack(Array.from({ length: 15 }, (_, i) => ({ id: i + 1, suit: i === 7 ? 'eight' as const : 'solid' as const })), rng(5));
    w.balls = [makeBall(0, 63.5, 63.5), ...[...layout].map(([id, p]) => makeBall(id, p.x, p.y))];
    const seen: string[] = [];
    for (const [dx, dy, power, x, y, boost] of [[1, 0.01, 1, 0, 0, 3], [-1, 0.4, 0.7, 0.5, 0.5, 1], [0.2, -1, 0.9, -1, 0, 1], [1, 1, 0.5, 0, -1, 1], [-0.3, 1, 1, 0, 0, 1], [1, -0.2, 0.8, 1, 1, 1]]) {
      const cue = w.cue()!;
      if (!cue.onTable) Object.assign(cue, w.findClearSpot(63.5, 63.5, 0), { onTable: true });
      w.beginShot(dx, dy, power, { x, y }, { ...defaultMods(), powerMultiplier: boost }, plain);
      settle(w);
      seen.push(w.balls.map((b) => (b.onTable ? `${b.x.toFixed(9)},${b.y.toFixed(9)}` : '-')).join(' '));
    }
    expect(seen).toMatchSnapshot();
  });
});

const trial = (over: Partial<WuxiaState> = {}, table = 0): WuxiaState => ({ ...startWuxia({ game: 'trial', table }), ...over });
const duel = (over: Partial<WuxiaState> = {}): WuxiaState => ({ ...startWuxia({ game: 'duel', moves: ['flash', 'cow', 'bear'], rival: ['sway', 'kick', 'monkey'] }), ...over });
const you = (n: number) => ({ you: n, bot: 0 });

describe('Solo trial rules', () => {
  const shot = { potted: 0, scratch: false, left: 20, shotsLeft: 5 };

  it('pays 1 Qi for every 2 balls, keeps the rest, and holds 3', () => {
    let w = trial({ qi: you(0) });
    w = settleTrial(w, { ...shot, potted: 1 }).w;
    expect([w.qi.you, w.toward]).toEqual([0, 1]);
    w = settleTrial(w, { ...shot, potted: 4 }).w;
    expect([w.qi.you, w.toward]).toEqual([2, 1]);
    expect(settleTrial(w, { ...shot, potted: 9 }).w.qi.you).toBe(3);
  });

  it('pays nothing for a shot that pots the cue ball', () => {
    const { w } = settleTrial(trial({ qi: you(0), toward: 1 }), { ...shot, potted: 4, scratch: true });
    expect([w.qi.you, w.toward]).toEqual([0, 1]);
  });

  it('pays nothing for what a move pots', () => {
    expect(settleTrial(trial({ qi: you(0) }), { ...shot, potted: 6, move: 'sway' }).w.qi.you).toBe(0);
    expect(settleTrial(trial({ qi: you(0) }), { ...shot, potted: 6, move: 'kick' }).w.qi.you).toBe(0);
  });

  it('is won when the table is empty, also on the last shot and with the cue ball down', () => {
    expect(settleTrial(trial(), { potted: 1, scratch: true, left: 0, shotsLeft: 0 })).toMatchObject({ over: 'win', w: { stars: 1 } });
    expect(settleTrial(trial(), { ...shot, left: 0, shotsLeft: 1 }).w.stars).toBe(2);
    expect(settleTrial(trial(), { ...shot, left: 0, shotsLeft: 3 }).w.stars).toBe(3);
  });

  it('is lost with no shots left, unless a table move can still be paid for', () => {
    expect(settleTrial(trial({ qi: you(1) }, 1), { ...shot, shotsLeft: 0 }).over).toBe(null); // Flash Step
    expect(settleTrial(trial({ qi: you(0) }, 3), { ...shot, shotsLeft: 0 }).over).toBe('loss');
  });

  it('teaches one move a table, with the Qi to try it once', () => {
    expect(TABLES.map((_, i) => movesFor(i).length)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    MOVES.forEach((m, i) => expect(canPay(trial({}, i), 'you', m.id)).toBe(true));
    expect(trial({}, 7).qi.you).toBe(3);
  });
});

describe('Master duel rules', () => {
  it('pays 1 Qi a ball, but not for balls potted with a move', () => {
    expect(settleDuel(duel(), 'you', { potted: 2, scratch: false, move: null })).toMatchObject({ again: true, w: { qi: { you: 2 }, balls: { you: 2 } } });
    expect(settleDuel(duel(), 'you', { potted: 2, scratch: false, move: 'cow' })).toMatchObject({ again: true, w: { qi: { you: 0 }, balls: { you: 2 } } });
  });

  it('gives the balls of a scratch, and the table, to the other side', () => {
    expect(settleDuel(duel(), 'you', { potted: 3, scratch: true, move: null })).toMatchObject({ again: false, w: { balls: { you: 0, bot: 3 }, qi: { you: 0, bot: 0 } } });
  });

  it('leaves you your shot after a table move that pots nothing', () => {
    expect(settleDuel(duel(), 'you', { potted: 0, scratch: false, move: 'bear' }).again).toBe(true);
    expect(settleDuel(duel(), 'you', { potted: 0, scratch: false, move: 'cow' }).again).toBe(false);
  });

  it('is won by 8 balls a round, twice', () => {
    const w = duel({ balls: { you: 7, bot: 7 } });
    expect(settleDuel(w, 'you', { potted: 1, scratch: false, move: null })).toMatchObject({ round: 'you', match: null });
    expect(settleDuel(w, 'you', { potted: 1, scratch: true, move: null }).round).toBe('bot');
    expect(settleDuel({ ...w, rounds: { you: 0, bot: 1 } }, 'bot', { potted: 1, scratch: false, move: null }).match).toBe('bot');
  });

  it('gives the side that watches a move 1 Qi', () => {
    expect(payFor(duel({ qi: { you: 3, bot: 1 }, armed: 'bear' }), 'you').qi).toEqual({ you: 0, bot: 2 });
    expect(payFor(trial({ qi: you(3), armed: 'flash' }), 'you').qi).toEqual({ you: 2, bot: 0 });
  });
});

describe('trial tables', () => {
  it.each(TABLES.map((t, i) => [t.name, i] as const))('%s is laid out cleanly', (_, i) => {
    const balls = layoutShape(i);
    expect(balls.length).toBeGreaterThanOrEqual(12);
    expect(balls.length).toBeLessThanOrEqual(45);
    balls.forEach((a, n) => {
      expect(a.x > BALL_R && a.x < TABLE_W - BALL_R && a.y > BALL_R && a.y < TABLE_H - BALL_R).toBe(true);
      expect(nearCueSpot(a)).toBe(false);
      for (const p of POCKETS) expect(Math.hypot(a.x - p.x, a.y - p.y)).toBeGreaterThan(p.capture + BALL_R);
      for (const b of balls.slice(n + 1)) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(BALL_R * 2);
    });
  });
});

describe("the monkey's thread", () => {
  it('is cut to length, kept on the cloth and led around the pockets', () => {
    const p = smoothPath([{ x: 60, y: 60 }, { x: -50, y: -50 }, { x: 400, y: 0 }, { x: 60, y: 300 }])!;
    expect(p.length).toBeLessThanOrEqual(48);
    expect(p[0]).toEqual({ x: 60, y: 60 });
    for (const q of p) {
      expect(q.x >= BALL_R && q.x <= TABLE_W - BALL_R && q.y >= BALL_R && q.y <= TABLE_H - BALL_R).toBe(true);
      for (const k of POCKETS) expect(Math.hypot(q.x - k.x, q.y - k.y)).toBeGreaterThan(k.capture);
    }
  });

  it('needs more than a twitch', () => {
    expect(smoothPath([{ x: 60, y: 60 }, { x: 62, y: 61 }])).toBe(null);
  });
});

describe('the moves on the table', () => {
  const put = (...at: [number, number][]) => {
    const w = new PhysicsWorld();
    w.balls = at.map(([x, y], id) => makeBall(id, x, y));
    return w;
  };
  const mods = (wuxia: MoveShot, over: Partial<ShotMods> = {}): ShotMods => ({ ...defaultMods(), ...over, wuxia });
  const fire = (w: PhysicsWorld, m: ShotMods, power = 0.6, dx = 1, dy = 0) => {
    w.beginShot(dx, dy, power, { x: 0, y: 0 }, m, plain);
    settle(w);
  };
  const ends = (w: PhysicsWorld) => w.balls.map((b) => [b.onTable, b.x, b.y]);
  /** A character of balls with the cue ball beside it. */
  const crowd = () => put([60, 63], ...layoutShape(3).map((b): [number, number] => [b.x, b.y]));

  it('Flash Step swallows every ball on its way and no other, and the cue ball comes out at the end', () => {
    const w = put([40, 60], [80, 60], [120, 60 + FLASH.reach - 0.1], [160, 60 - FLASH.reach - 0.1], [200, 62], [230, 60], [26, 60]);
    const way = onTheWay(w.balls, { x: 40, y: 60 }, { x: 200, y: 60 }).map((b) => b.id);
    fire(w, mods({ move: 'flash', path: [{ x: 40, y: 60 }, { x: 200, y: 60 }] }), 0);
    expect(w.telemetry.pots.map((p) => p.id)).toEqual([1, 2, 4]); // the last lay where it came out
    expect(way).toEqual([1, 2, 4]);
    expect(w.telemetry.scratch).toBe(false);
    expect(w.cue()).toMatchObject({ x: 200, y: 60, onTable: true });
    expect(w.balls.filter((b) => b.onTable && b.id).map((b) => [b.x, b.y])).toEqual([[160, 60 - FLASH.reach - 0.1], [230, 60], [26, 60]]);
  });

  it('Cow leaves the first ball and pots what is behind it', () => {
    const w = put([60, 63], [100, 63], [130, 63]);
    expect(predictAim(w, 1, 0, { bounces: 0, detailed: false, skipFirstBall: false, mods: mods({ move: 'cow' }) }).through).toEqual([2]);
    fire(w, mods({ move: 'cow' }), 0.3);
    expect(w.balls[1].x).toBeCloseTo(100, 1);
    expect(w.telemetry.pots.map((p) => p.id)).toEqual([2]);
    expect(w.events.some((e) => e.type === 'through')).toBe(true);
  });

  it('Scorpion drags in every ball it reaches, still or fast, past what is in the way, but never the cue ball', () => {
    const p = POCKETS[2];
    // 1 is hit away from the pocket at full power, 2 and 3 lie still one behind the other, 4 is out of reach
    const w = put([p.x - 20, 30], [p.x - 40, 30], [p.x - 55, 50], [p.x - 45, 41], [p.x - SCORPION.radius - 5, 90]);
    fire(w, mods({ move: 'scorpion' }, { magneticPocketId: 2, wide: 2.5 }), 1, -1);
    expect(w.telemetry.pots.map((q) => [q.id, q.pocketId]).sort()).toEqual([[1, 2], [2, 2], [3, 2]]);
    const c = put([p.x - 20, 20], [40, 90]);
    fire(c, mods({ move: 'scorpion' }, { magneticPocketId: 2, wide: 2.5 }), 0.4, 1, -1); // straight at it
    expect(c.telemetry.scratch).toBe(false);
    fire(c, { ...defaultMods(), wide: 2.5 }, 0); // nor on the next shot, from where it stopped
    expect(c.telemetry.scratch).toBe(false);
  });

  it('Bear sends about half the balls home', () => {
    const n = [1, 2, 3, 4, 5, 6].map((seed) => {
      const w = crowd();
      fire(w, mods({ move: 'bear', seed }), 0);
      return w.telemetry.pots.length / (w.balls.length - 1);
    });
    for (const share of n) expect(share).toBeGreaterThan(0.3);
  });

  it('Cow with nothing behind is a plain shot', () => {
    const [a, b] = [put([60, 63], [100, 60]), put([60, 63], [100, 60])];
    expect(predictAim(a, 1, 0, { bounces: 0, detailed: false, skipFirstBall: false, mods: mods({ move: 'cow' }) }).through).toEqual([]);
    fire(a, mods({ move: 'cow' }));
    fire(b, defaultMods());
    expect(ends(a)).toEqual(ends(b));
  });

  it('Kick grows the cue ball, rolls over the rack, and is never potted while big', () => {
    const w = crowd();
    w.beginShot(1, 0.6, 1, { x: 0, y: 0 }, mods({ move: 'kick' }), plain);
    let big = 0;
    for (let i = 0; i < 60 * 40 && !w.isSettled(); i++) {
      w.tick();
      big = Math.max(big, w.cue()!.r);
      if (w.moveTime !== null) expect(w.cue()!.onTable).toBe(true);
    }
    expect(big).toBeCloseTo(BALL_R * KICK.big, 5);
    expect(w.cue()!.r).toBe(BALL_R);
    expect(w.telemetry.pots.length).toBeGreaterThan(10);
  });

  it('Monkey takes the cue ball along its line and through what is on it', () => {
    const w = put([60, 63], [90, 63]);
    const path = smoothPath([{ x: 60, y: 63 }, { x: 120, y: 63 }, { x: 120, y: 100 }])!;
    w.beginShot(1, 0, 0, { x: 0, y: 0 }, mods({ move: 'monkey', path }), plain);
    while (w.moveTime !== null) w.tick();
    expect(Math.hypot(w.cue()!.x - 120, w.cue()!.y - 100)).toBeLessThan(5);
    settle(w);
    expect(w.telemetry.pots.map((p) => p.id)).toEqual([1]);
  });

  it('Shake the Head rolls every ball where you lean, and writes down how', () => {
    const w = put([60, 63], [90, 40], [130, 90]);
    const m = mods({ move: 'sway' });
    w.steer = { x: 1, y: 0 };
    w.beginShot(1, 0, 0, { x: 0, y: 0 }, m, plain);
    while (w.moveTime !== null) w.tick();
    expect(w.balls[1].x).toBeGreaterThan(150);
    expect(w.cue()!.x).toBeGreaterThan(120);
    expect(w.mods.wuxia!.tilt).toHaveLength(30);
    expect(m.wuxia!.tilt).toBe(undefined); // what the store saved is not written to behind its back
  });

  it('Dragon flies where it is led, eats what it meets and nothing else, and leaves the cue ball', () => {
    const w = put([60, 63], [100, 63 + DRAGON.reach - 1], [140, 63], [140, 63 + DRAGON.reach + 4], [20, 20]);
    w.steer = { x: 1, y: 0 };
    w.beginShot(1, 0, 0, { x: 0, y: 0 }, mods({ move: 'dragon' }), plain);
    while (w.landed === null) w.tick();
    expect(w.telemetry.pots.map((p) => p.id)).toEqual([1, 2]);
    expect(w.telemetry.scratch).toBe(false);
    expect(w.cue()).toMatchObject({ x: 60, y: 63, onTable: true });
    expect(w.mods.wuxia!.tilt).toHaveLength(DRAGON.secs / DRAGON.every);
    for (const p of w.flight) expect(p.x >= 0 && p.x <= TABLE_W && p.y >= 0 && p.y <= TABLE_H).toBe(true);
  });

  it('Dragon blows what it left everywhere, and the cue ball never drops', () => {
    for (let seed = 0; seed < 8; seed++) {
      const w = crowd();
      const n = w.objectBalls().length;
      w.beginShot(-1, 0, 0, { x: 0, y: 0 }, mods({ move: 'dragon', seed }), plain); // led nowhere, into the rail
      while (w.moveTime !== null) w.tick();
      expect(w.objectBalls().length).toBeGreaterThan(n / 2);
      expect(w.balls.filter((b) => b.onTable).every((b) => Math.hypot(b.vx, b.vy) > 50)).toBe(true); // some have already hit each other
      expect(w.events.filter((e) => e.type === 'blast')).toHaveLength(1);
      settle(w);
      expect(w.isSettled()).toBe(true);
      expect(w.telemetry.scratch).toBe(false);
    }
  });

  it('Dragon lands as soon as there is nothing left to eat, and stays out of duels', () => {
    const w = put([60, 63], [90, 63]);
    w.steer = { x: 1, y: 0 };
    w.beginShot(1, 0, 0, { x: 0, y: 0 }, mods({ move: 'dragon' }), plain);
    for (let i = 0; i < 60; i++) w.tick();
    expect(w.landed).not.toBe(null);
    expect(DUEL_POOL.map((m) => m.id)).not.toContain('dragon');
  });

  it('Bear throws the same way for the same seed only', () => {
    const [a, b, c] = [crowd(), crowd(), crowd()];
    fire(a, mods({ move: 'bear', seed: 7 }), 0);
    fire(b, mods({ move: 'bear', seed: 7 }), 0);
    fire(c, mods({ move: 'bear', seed: 8 }), 0);
    expect(ends(a)).toEqual(ends(b));
    expect(ends(a)).not.toEqual(ends(c));
    expect(a.cue()!.onTable).toBe(true);
    expect(a.events.filter((e) => e.type === 'quake')).toHaveLength(3);
  });

  it('Bear throws the same after a reload, which forgets the potted balls', () => {
    const [a, b] = [crowd(), crowd()];
    a.balls[3].onTable = false;
    b.balls.splice(3, 1);
    fire(a, mods({ move: 'bear', seed: 7 }), 0);
    fire(b, mods({ move: 'bear', seed: 7 }), 0);
    expect(ends(a).filter((_, i) => i !== 3)).toEqual(ends(b));
  });

  it.each(['flash', 'scorpion', 'cow', 'sway', 'monkey', 'kick', 'bear', 'dragon'] as const)('%s played again from a save ends the same', (move) => {
    const w = crowd();
    const m = mods({ move, seed: 3, path: move === 'monkey' ? smoothPath([{ x: 60, y: 63 }, { x: 200, y: 80 }, { x: 160, y: 20 }])! : move === 'flash' ? [{ x: 60, y: 63 }, { x: 230, y: 70 }] : undefined }, move === 'scorpion' ? { magneticPocketId: 2 } : {});
    const power = move === 'sway' || move === 'bear' || move === 'monkey' || move === 'dragon' ? 0 : 0.8;
    let i = 0;
    w.beginShot(1, 0.1, power, { x: 0, y: 0 }, m, plain);
    for (; !w.isSettled(); i++) {
      w.steer = { x: Math.cos(i / 40), y: Math.sin(i / 40) };
      w.tick();
    }
    const again = crowd();
    again.beginShot(1, 0.1, power, { x: 0, y: 0 }, JSON.parse(JSON.stringify(move === 'sway' || move === 'dragon' ? { ...m, wuxia: w.mods.wuxia } : m)), plain);
    settle(again);
    expect(ends(again)).toEqual(ends(w));
  });
});

describe('a game of Wuxia in the store', () => {
  const st = () => useGameStore.getState();
  const shot = { dx: 1, dy: 0, power: 1, spin: { x: 0, y: 0 } };
  const pots = (n: number) => Array.from({ length: n }, (_, i) => ({ id: i + 1 })) as never[];
  const ids = (from: number) => st().runBalls.map((b) => b.id).filter((id) => id >= from);
  const win = (table: number, shotsLeft = 9) => {
    st().newRun('wuxia', 0, 'chalked', 0, { game: 'trial', table });
    st().fireShot(0, shot);
    useGameStore.setState({ shotsLeft });
    return st().resolveWuxia({ pots: pots(3), scratch: false }, []);
  };
  beforeEach(() => useGameStore.setState({ trialStars: [], hint: 99 }));

  it('takes the Qi in the same write as the shot, and a table move uses no shot', () => {
    st().newRun('wuxia', 0, 'chalked', 0, { game: 'trial', table: 3 });
    const { shotsLeft } = st();
    const seen: unknown[] = [];
    expect(st().armMove('kick')).toBe(false); // not learned yet
    expect(st().armMove('sway')).toBe(true);
    const stop = useGameStore.subscribe((s) => seen.push([s.phase, s.wuxia!.qi.you, s.shot?.mods.wuxia?.move]));
    st().fireShot(0, shot);
    stop();
    expect(seen).toEqual([['SIMULATING', 0, 'sway']]);
    expect(st().shotsLeft).toBe(shotsLeft);
    st().resolveWuxia({ pots: pots(3), scratch: false }, ids(4));
    expect(st()).toMatchObject({ phase: 'AIMING', shotsLeft, wuxia: { qi: { you: 0 } } });
  });

  it('is put back for free when chosen twice', () => {
    st().newRun('wuxia');
    st().armMove('flash');
    st().armMove('flash');
    expect(st().wuxia).toMatchObject({ armed: null, qi: { you: 1 } });
  });

  it('lets one shot carry one move', () => {
    st().newRun('wuxia', 0, 'chalked', 0, { game: 'trial', table: 6 });
    const { shotsLeft } = st();
    st().armMove('flash');
    st().fireShot(0, shot, { path: [{ x: 60, y: 63 }, { x: 200, y: 63 }] });
    st().resolveWuxia({ pots: pots(4), scratch: false }, ids(5));
    expect(st()).toMatchObject({ shotsLeft, wuxia: { qi: { you: 2 }, toward: 0 } }); // no shot used, and nothing back for the 4
    expect(st().armMove('cow')).toBe(false);
    expect(st().armMove('flash')).toBe(false);
    useGameStore.setState({ wuxia: { ...st().wuxia!, qi: you(3) } });
    expect(st().armMove('sway')).toBe(true); // a table move is no part of the shot
    st().armMove(null);
    expect(st().fireShot(0, shot).wuxia).toBeUndefined();
    st().resolveWuxia({ pots: [], scratch: false }, ids(1));
    expect(st().armMove('cow')).toBe(true);
  });

  it('keeps the best stars, through other games too', () => {
    expect(win(0, 9).over).toBe('win');
    expect(win(0, 0).over).toBe('win');
    st().newRun('classic');
    expect(st()).toMatchObject({ trialStars: [3], wuxia: null });
  });

  it('can end a table with Flash Step, and a duel shot after one earns no Qi', () => {
    st().newRun('wuxia');
    st().armMove('flash');
    st().fireShot(0, shot, { path: [{ x: 60, y: 63 }, { x: 200, y: 63 }] });
    expect(st().resolveWuxia({ pots: pots(13), scratch: false }, []).over).toBe('win');
    st().newRun('wuxia', 1, 'chalked', 0, { game: 'duel', moves: ['flash', 'cow', 'bear'], rival: ['sway', 'kick', 'monkey'] });
    useGameStore.setState({ isBreak: false, wuxia: { ...st().wuxia!, qi: { you: 1, bot: 0 }, armed: 'flash' } });
    st().fireShot(0, shot, { path: [{ x: 60, y: 63 }, { x: 200, y: 63 }] });
    st().resolveWuxia({ pots: pots(2), scratch: false }, ids(3));
    expect(st()).toMatchObject({ turn: 'you', phase: 'AIMING', wuxia: { carried: 'flash', balls: { you: 2 }, qi: { you: 0, bot: 1 } } });
    st().fireShot(0, shot);
    st().resolveWuxia({ pots: pots(1), scratch: false }, ids(4));
    expect(st().wuxia).toMatchObject({ carried: null, balls: { you: 3 }, qi: { you: 0 } });
    st().fireShot(0, shot);
    st().resolveWuxia({ pots: pots(1), scratch: false }, ids(5));
    expect(st().wuxia!.qi.you).toBe(1);
  });

  it('is over when the shots are, but not while a table move can be paid for', () => {
    st().newRun('wuxia', 0, 'chalked', 0, { game: 'trial', table: 3 });
    useGameStore.setState({ shotsLeft: 1 });
    st().fireShot(0, shot);
    st().resolveWuxia({ pots: [], scratch: false }, ids(1));
    expect(st()).toMatchObject({ phase: 'AIMING', shotsLeft: 0 });
    expect(st().classic.call).toContain('No shots left');
    st().armMove('sway');
    st().fireShot(0, shot);
    expect(st().resolveWuxia({ pots: [], scratch: false }, ids(1)).over).toBe('loss');
    expect(st()).toMatchObject({ phase: 'GAME_OVER', trialStars: [] });
  });

  it('racks the balls again after a round, and the other side breaks', () => {
    st().newRun('wuxia', 1, 'chalked', 0, { game: 'duel', moves: ['flash', 'cow', 'bear'], rival: ['sway', 'kick', 'monkey'] });
    const { tableNonce } = st();
    st().fireShot(0, shot);
    expect(st().resolveWuxia({ pots: pots(8), scratch: false }, ids(9))).toMatchObject({ newRack: true, over: null });
    expect(st()).toMatchObject({ phase: 'AIMING', turn: 'bot', isBreak: true, tableNonce: tableNonce + 1, wuxia: { rounds: { you: 1, bot: 0 }, balls: { you: 0 }, qi: { you: 0 } } });
    st().fireShot(0, shot);
    st().resolveWuxia({ pots: pots(8), scratch: true }, ids(9)); // the rival scratches them all to you
    expect(st().phase).toBe('VICTORY');
  });

  it('has no Endless to go to', () => {
    win(0);
    st().goEndless();
    expect(st().phase).toBe('VICTORY');
  });

  it('comes back from a save in the middle of leaning the table', () => {
    st().newRun('wuxia', 0, 'chalked', 0, { game: 'trial', table: 3 });
    st().armMove('sway');
    st().fireShot(0, shot);
    st().steerShot([{ x: 1, y: 0 }]);
    st().recoverAfterReload();
    expect(st()).toMatchObject({ phase: 'SIMULATING', wuxia: { qi: { you: 0 } }, shot: { mods: { wuxia: { move: 'sway', tilt: [{ x: 1, y: 0 }] } } } });
  });
});

describe('the rival', () => {
  const st = () => useGameStore.getState();
  beforeEach(() => void vi.spyOn(Math, 'random').mockImplementation(rng(11)));
  afterEach(() => void vi.restoreAllMocks());
  const weigh = (w: PhysicsWorld, moves: MoveShot['move'][], level: 0 | 2 = 2) => {
    const thought = createBot(w, () => 0.3).considerMoves(level, moves);
    let r = thought.next();
    while (!r.done) r = thought.next();
    return r.value;
  };

  it('sees a ball that only the Cow can pot', () => {
    st().newRun('wuxia', 2, 'chalked', 0, { game: 'duel', moves: ['flash', 'cow', 'bear'], rival: ['cow', 'kick', 'sway'] });
    const w = new PhysicsWorld();
    // the near ball hides the far one, and both are in line with the bottom right pocket
    w.balls = [makeBall(0, 195, 68), makeBall(1, 220, 93), makeBall(2, 236, 109)];
    const plan = weigh(w, ['cow'])!;
    expect(plan.move).toBe('cow');
    w.beginShot(plan.shot!.dx, plan.shot!.dy, plan.shot!.power, { x: 0, y: 0 }, { ...defaultMods(), wuxia: { move: 'cow' } }, infoFor);
    settle(w);
    expect(w.telemetry.pots.map((p) => p.id)).toContain(2);
  });

  it('keeps its Qi when it has no move to pay for', () => {
    st().newRun('wuxia', 2, 'chalked', 0, { game: 'duel', moves: ['flash', 'cow', 'bear'], rival: ['cow', 'kick', 'sway'] });
    const w = new PhysicsWorld();
    w.balls = [makeBall(0, 60, 60), makeBall(1, 100, 60)];
    expect(weigh(w, [])).toBeNull();
    useGameStore.setState({ turn: 'bot', isBreak: false });
    expect(st().armMove('kick')).toBe(false); // no Qi yet
    expect(st().armMove('bear')).toBe(false); // not one of its moves
  });

  it('plays a whole duel to its end', () => {
    st().newRun('wuxia', 2, 'chalked', 0, { game: 'duel', moves: ['scorpion', 'cow', 'bear'], rival: ['sway', 'kick', 'monkey'] });
    const w = new PhysicsWorld();
    const bot = createBot(w, () => 0.4);
    let rack = -1;
    let shots = 0;
    const seen = new Set<string>();
    for (; st().phase === 'AIMING' && shots < 200; shots++) {
      if (st().tableNonce !== rack) {
        rack = st().tableNonce;
        const at = layoutRack(st().runBalls);
        w.balls = [makeBall(0, HEAD_SPOT.x, HEAD_SPOT.y), ...st().runBalls.map((b) => makeBall(b.id, at.get(b.id)!.x, at.get(b.id)!.y))];
        st().setTableIds(st().runBalls.map((b) => b.id));
      }
      const { turn, wuxia, isBreak } = st();
      if (st().ballInHand) {
        Object.assign(w.cue()!, w.findClearSpot(HEAD_SPOT.x, HEAD_SPOT.y, 0), { onTable: true });
        st().setBallInHand(false);
      }
      const plan = isBreak ? null : weigh(w, wuxia!.moves[turn].filter((id) => canPay(wuxia!, turn, id)), 0);
      if (plan) {
        expect(st().armMove(plan.move)).toBe(true);
        seen.add(plan.move);
        if (plan.pocket !== undefined) st().aimMove(plan.pocket);
      }
      const shot = bot.wobble(plan ? (plan.shot ?? { dx: 1, dy: 0, power: 0 }) : bot.choosePot(2, w.objectBalls().map((b) => b.id)));
      const mods = st().fireShot(0, { ...shot, spin: { x: 0, y: 0 } }, plan ? { path: plan.path, tilt: plan.tilt, seed: shots } : undefined);
      w.beginShot(shot.dx, shot.dy, shot.power, { x: 0, y: 0 }, mods, infoFor);
      settle(w);
      st().resolveWuxia(w.telemetry, w.objectBalls().map((b) => b.id));
      if (w.telemetry.scratch) w.cue()!.onTable = false;
      expect(Math.min(st().wuxia!.qi.you, st().wuxia!.qi.bot)).toBeGreaterThanOrEqual(0);
    }
    expect(['VICTORY', 'GAME_OVER']).toContain(st().phase);
    expect(Math.max(st().wuxia!.rounds.you, st().wuxia!.rounds.bot)).toBe(2);
    expect(seen.size).toBeGreaterThan(0);
  }, 30_000);
});
