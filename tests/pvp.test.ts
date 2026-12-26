import { describe, expect, it } from 'vitest';
import { canUse, isCode, makeCode, newRoom, other, passTurn, PROTOCOL, PVP, PVP_POOL, readMessage, settlePvp, startDuel, stepRoom, useMove, WAIT, type ClientMsg, type Duel, type PvpShot, type Room, type RoomEvent, type RoomMsg, type RoomStep, type Seat, type Table } from '../src/game/pvp';
import { DRAGON } from '../src/game/physics';
import type { MoveId } from '../src/game/types';

const duel = (over: Partial<Duel> = {}): Duel => ({ ...startDuel([['flash', 'cow', 'bear'], ['sway', 'kick', 'dragon']], 0), isBreak: false, ...over });
const shot = { potted: 0, scratch: false, left: 10 };

describe('PvP rules', () => {
  it('takes 1 health a ball from the other player, and the turn passes, pot or not', () => {
    expect(settlePvp(duel(), { ...shot, potted: 2 })).toMatchObject({ hurt: 1, damage: 2, again: false, winner: null, duel: { health: [20, 18], up: 1, turn: 2, dealt: 0 } });
    expect(settlePvp(duel(), shot)).toMatchObject({ damage: 0, duel: { health: [20, 20], up: 1, turn: 2 } });
  });

  it('caps the table move and the shot after it at 8 together', () => {
    const a = settlePvp(duel(), { ...shot, potted: 6, move: 'bear' });
    expect(a).toMatchObject({ damage: 6, again: true, duel: { up: 0, turn: 1, dealt: 6 } });
    const b = settlePvp(a.duel, { ...shot, potted: 5 });
    expect(b).toMatchObject({ damage: 2, duel: { health: [20, 12], up: 1, dealt: 0 } });
    expect(settlePvp(b.duel, { ...shot, potted: 12 }).damage).toBe(8); // a new turn, a new cap
  });

  it('turns the balls of a scratch on the shooter, and the other places the cue ball', () => {
    expect(settlePvp(duel(), { ...shot, potted: 3, scratch: true })).toMatchObject({ hurt: 0, damage: 3, duel: { health: [17, 20], qi: [0, 0], up: 1, ballInHand: true } });
    expect(settlePvp(duel({ health: [2, 1] }), { ...shot, potted: 3, scratch: true }).winner).toBe(1);
    expect(settlePvp(duel(), { ...shot, potted: 1, scratch: true, move: 'sway' })).toMatchObject({ again: false, duel: { up: 1, ballInHand: true } }); // a table move can scratch too
  });

  it('pays Qi as in the duel: 1 a ball without a move, 1 for watching one, 3 at most', () => {
    expect(settlePvp(duel(), { ...shot, potted: 2 }).duel.qi).toEqual([2, 0]);
    expect(settlePvp(duel({ qi: [2, 0] }), { ...shot, potted: 5 }).duel.qi).toEqual([3, 0]);
    expect(settlePvp(duel(), { ...shot, potted: 5, move: 'cow' }).duel.qi).toEqual([0, 0]);
    expect(settlePvp(duel({ carried: 'flash' }), { ...shot, potted: 1 }).duel.qi).toEqual([0, 0]);
    expect(useMove(duel({ qi: [3, 1] }), 'bear').qi).toEqual([0, 2]);
    expect(useMove(duel({ qi: [3, 3] }), 'cow').qi).toEqual([2, 3]);
  });

  it('lets one shot carry one move, and only one you have and can pay for', () => {
    expect(canUse(duel({ qi: [1, 0] }), 'cow')).toBe(true);
    expect(canUse(duel({ qi: [2, 3] }), 'bear')).toBe(false);
    expect(canUse(duel({ qi: [3, 3] }), 'kick')).toBe(false); // the other player's
    expect(canUse(duel({ qi: [3, 0], carried: 'flash' }), 'cow')).toBe(false);
    expect(canUse(duel({ qi: [3, 0], carried: 'flash' }), 'bear')).toBe(true);
    expect(settlePvp(duel({ carried: 'flash' }), shot).duel.carried).toBe(null);
  });

  it('racks again when 3 or fewer are left after a turn, not in the middle of one', () => {
    expect(settlePvp(duel(), { ...shot, left: 4 })).toMatchObject({ rerack: false, duel: { isBreak: false } });
    expect(settlePvp(duel(), { ...shot, left: 3, scratch: true })).toMatchObject({ rerack: true, duel: { isBreak: true, ballInHand: false } });
    expect(settlePvp(duel(), { ...shot, left: 1, move: 'bear' })).toMatchObject({ rerack: false, again: true });
    expect(settlePvp(duel(), { ...shot, left: 0, move: 'bear' })).toMatchObject({ rerack: true, again: false, duel: { up: 1 } }); // nothing left to shoot at
    expect(passTurn(duel(), 2, true)).toMatchObject({ rerack: true, duel: { ballInHand: false } });
  });

  it('deals 2 a ball from turn 21, under the same cap', () => {
    expect(settlePvp(duel({ turn: 20 }), { ...shot, potted: 3 }).damage).toBe(3);
    expect(settlePvp(duel({ turn: 21 }), { ...shot, potted: 3 }).damage).toBe(6);
    expect(settlePvp(duel({ turn: 21 }), { ...shot, potted: 6 }).damage).toBe(8);
  });

  it('ends at 0 health, never below, in the middle of a turn too', () => {
    expect(settlePvp(duel({ health: [20, 2] }), { ...shot, potted: 5, move: 'bear' })).toMatchObject({ winner: 0, damage: 2, again: false, duel: { health: [20, 0] } });
  });
});

/** A room with a clock of its own and a coin that falls as told. */
function room(timer = 20) {
  let state: Room = newRoom('ABCD', timer, 0);
  let now = 0;
  const luck: number[] = [];
  let wakeAt: number | null = null;
  const said: { to: Seat; msg: RoomMsg }[] = [];
  const go = (e: RoomEvent): RoomStep => {
    const frozen = JSON.stringify(state);
    const r = stepRoom(state, e, now, () => luck.shift() ?? 0);
    expect(JSON.stringify(state)).toBe(frozen); // the room that goes in is left alone
    state = JSON.parse(JSON.stringify(r.state)); // as storage would give it back
    expect(state).toEqual(r.state);
    wakeAt = r.wakeAt;
    said.push(...r.send);
    return r;
  };
  const it = {
    get s() { return state; },
    get now() { return now; },
    get wakeAt() { return wakeAt; },
    luck,
    join: (key: string, v = PROTOCOL) => go({ t: 'join', key, v }),
    gone: (seat: Seat) => go({ t: 'gone', seat }),
    say: (seat: Seat, msg: ClientMsg) => go({ t: 'msg', seat, msg: readMessage(JSON.stringify(msg))! }),
    wait: (ms: number) => { now += ms; },
    /** Sleep until the room wants to be woken. */
    alarm: () => { now = wakeAt!; return go({ t: 'wake' }); },
    /** What one player was told since the last time this was asked. */
    told: (seat: Seat) => { const mine = said.filter((m) => m.to === seat).map((m) => m.msg); said.length = 0; return mine; },
    start: () => { it.join('a'); it.join('b'); },
    /** Through ban and draft: seat 1 picks first, so seat 0 shoots first. */
    draft: (a: MoveId[] = ['flash', 'cow', 'bear'], b: MoveId[] = ['sway', 'kick', 'dragon'], ban: MoveId = 'monkey') => {
      it.start();
      it.say(0, { t: 'ban', move: ban });
      luck.push(0, 0.9);
      it.say(1, { t: 'ban', move: ban });
      for (let i = 0; i < 3; i++) { it.say(1, { t: 'pick', move: b[i] }); it.say(0, { t: 'pick', move: a[i] }); }
    },
    ready: () => { it.say(0, { t: 'ready', n: state.n }); it.say(1, { t: 'ready', n: state.n }); },
    /** The one who is up shoots and these balls drop. */
    play: (pots: number[] = [], over: Partial<PvpShot> = {}, scratch = false) => {
      it.ready();
      const seat = state.duel!.up;
      it.say(seat, { t: 'shot', n: state.n, shot: { ...hit, cue: state.table?.cue ?? hit.cue, ...over } });
      expect(state.step).toBe('roll');
      return it.say(seat, after(pots, scratch));
    },
  };
  /** The report of a shot that potted these. */
  const after = (pots: number[], scratch = false): Extract<ClientMsg, { t: 'table' }> => {
    const up = state.table?.balls ?? Array.from({ length: 15 }, (_, i) => ({ id: i + 1, x: 100 + i * 7, y: 50 }));
    return { t: 'table', n: state.n, pots, scratch, table: { cue: scratch ? null : { x: 40, y: 40 }, balls: up.filter((b) => !pots.includes(b.id)) } };
  };
  return Object.assign(it, { after }); // `s`, `now` and `wakeAt` stay live
}
const hit: PvpShot = { cue: { x: 63.5, y: 63.5 }, dx: 1, dy: 0, power: 0.5, spin: { x: 0, y: 0 } };

describe('PvP room: getting in', () => {
  it('makes codes that cannot be misread', () => {
    let n = 0;
    for (let i = 0; i < 50; i++) expect(isCode(makeCode(() => (n = (n + 0.137) % 1)))).toBe(true);
    expect(isCode('ABIO')).toBe(false);
    expect(isCode('abcd')).toBe(false);
  });

  it('starts the bans when the second player sits down', () => {
    const r = room();
    expect(r.join('a')).toMatchObject({ seat: 0 });
    expect(r.s.phase).toBe('lobby');
    expect(r.told(0)).toMatchObject([{ t: 'room', room: { code: 'ABCD', phase: 'lobby', rival: 'none', seat: 0 } }]);
    expect(r.join('b')).toMatchObject({ seat: 1 });
    expect(r.told(1)).toMatchObject([{ t: 'room', room: { phase: 'ban', rival: 'here', seat: 1, left: 20_000, timer: 20 } }]);
  });

  it('turns away a third player and an old page', () => {
    const r = room();
    expect(r.join('a', PROTOCOL - 1)).toMatchObject({ refused: 'version' });
    r.start();
    expect(r.join('c')).toMatchObject({ refused: 'full' });
    expect(r.join('a')).toMatchObject({ seat: 0 });
  });

  it('waits for a host who stepped out, and gives up an empty room after 10 minutes', () => {
    const r = room();
    r.join('a');
    r.gone(0);
    expect(r.wakeAt).toBe(WAIT.empty);
    r.join('b');
    expect(r.s.phase).toBe('lobby');
    r.join('a');
    expect(r.s.phase).toBe('ban');
    const q = room();
    q.join('a');
    q.wait(5000);
    q.gone(0);
    expect(q.alarm()).toMatchObject({ empty: true });
    expect(q.now).toBe(5000 + WAIT.empty);
  });

  it('only takes a timer it knows', () => {
    expect([10, 45, 7, NaN].map((t) => newRoom('ABCD', t, 0).timer)).toEqual([10_000, 45_000, 20_000, 20_000]);
  });
});

describe('PvP room: ban and draft', () => {
  it('bans the move both chose, and keeps a lone choice secret', () => {
    const r = room();
    r.start();
    r.told(0);
    r.say(0, { t: 'ban', move: 'dragon' });
    expect(r.told(1)).toMatchObject([{ t: 'room', room: { bans: ['hidden', null] } }]);
    r.say(0, { t: 'ban', move: 'cow' }); // too late to change it
    r.say(1, { t: 'ban', move: 'dragon' });
    expect(r.s).toMatchObject({ phase: 'draft', banned: 'dragon', bans: ['dragon', 'dragon'], until: WAIT.flip + 20_000 });
  });

  it.each([[0, 'dragon'], [0.9, 'kick']] as const)('tosses a coin between two different bans (%s)', (coin, banned) => {
    const r = room();
    r.start();
    r.say(0, { t: 'ban', move: 'dragon' });
    r.luck.push(coin);
    r.say(1, { t: 'ban', move: 'kick' });
    expect(r.s).toMatchObject({ banned, until: 2 * WAIT.flip + 20_000 });
  });

  it('drafts one each in turn, and who drafts second shoots first', () => {
    const r = room();
    r.start();
    r.say(0, { t: 'ban', move: 'dragon' });
    r.luck.push(0, 0.9); // seat 1 picks first
    r.say(1, { t: 'ban', move: 'dragon' });
    const pick = (seat: Seat, move: MoveId) => r.say(seat, { t: 'pick', move });
    pick(0, 'cow'); // not up
    pick(1, 'dragon'); // banned
    expect(r.s.moves).toEqual([[], []]);
    pick(1, 'cow');
    pick(1, 'bear'); // twice in a row
    pick(0, 'cow'); // taken
    expect(r.s.moves).toEqual([[], ['cow']]);
    pick(0, 'bear');
    pick(1, 'sway');
    pick(0, 'kick');
    pick(1, 'flash');
    r.told(0);
    pick(0, 'monkey');
    expect(r.s).toMatchObject({ phase: 'play', step: 'sync', moves: [['bear', 'kick', 'monkey'], ['cow', 'sway', 'flash']], duel: { up: 0, turn: 1, isBreak: true } });
    expect(r.told(0)).toMatchObject([{ t: 'room', room: { phase: 'play' } }]);
  });

  it('chooses for whoever runs out of time', () => {
    const r = room();
    r.start();
    r.say(1, { t: 'ban', move: 'kick' });
    r.luck.push(0.5, 0.9, 0.9); // seat 0 bans the fifth move, seat 1 wins both coins
    r.alarm();
    expect(r.s).toMatchObject({ phase: 'draft', bans: [PVP_POOL[4], 'kick'], banned: 'kick', first: 1 });
    for (let i = 0; i < 6; i++) r.alarm();
    const all = r.s.moves.flat();
    expect(r.s.phase).toBe('play');
    expect(new Set(all).size).toBe(6);
    expect(all).not.toContain('kick');
  });
});

describe('PvP room: playing', () => {
  it('starts the clock when both screens are ready, or after 8 seconds', () => {
    const r = room();
    r.draft();
    r.say(0, { t: 'ready', n: 0 });
    expect(r.s.step).toBe('sync');
    r.told(0);
    r.say(1, { t: 'ready', n: 0 });
    expect(r.told(1)).toEqual([{ t: 'clock', left: 20_000 }]);
    const q = room(10);
    q.draft();
    q.say(0, { t: 'ready', n: 0 });
    q.alarm();
    expect(q.s).toMatchObject({ step: 'aim', until: WAIT.ready + 10_000 });
  });

  it('plays a shot: passed on, settled from the shooter, and the same table for both', () => {
    const r = room();
    r.draft();
    r.ready();
    r.told(0);
    r.say(0, { t: 'aim', aim: { ...hit } });
    r.say(0, { t: 'shot', n: 0, shot: hit });
    expect(r.told(1)).toMatchObject([{ t: 'aim', aim: { dx: 1 } }, { t: 'shot', n: 0, shot: { power: 0.5 } }]);
    r.say(1, r.after([9, 10])); // the watcher saw it differently, and first
    expect(r.s.step).toBe('roll');
    const mine = r.after([1]);
    r.say(0, mine);
    expect(r.told(0)).toMatchObject([{ t: 'settled', n: 1, table: mine.table, hurt: 1, damage: 1, again: false, winner: null, duel: { health: [20, 19], qi: [1, 0], up: 1 } }]);
    expect(r.s).toMatchObject({ step: 'sync', table: mine.table, left: 20_000 });
  });

  it('listens only to the player who is up, in the right phase, about the right shot', () => {
    const r = room();
    r.draft();
    r.say(0, { t: 'shot', n: 0, shot: hit }); // the screens are not done
    expect(r.s.step).toBe('sync');
    r.ready();
    r.told(0);
    r.say(1, { t: 'shot', n: 0, shot: hit });
    r.say(1, { t: 'aim', aim: hit });
    r.say(0, { t: 'shot', n: 5, shot: hit });
    r.say(0, { t: 'shot', n: 0, shot: { ...hit, move: 'bear', seed: 1 } }); // no Qi
    r.say(0, r.after([1]));
    r.say(0, { t: 'ban', move: 'cow' });
    r.say(0, { t: 'pick', move: 'cow' });
    r.say(0, { t: 'rematch' });
    expect(r.s).toMatchObject({ phase: 'play', step: 'aim', n: 0, shot: null });
    r.play([1, 2]);
    r.ready();
    r.say(1, { t: 'shot', n: 1, shot: { ...hit, cue: { x: 41, y: 40 } } }); // the cue ball lies at 40, 40
    expect(r.s.step).toBe('aim');
    r.say(1, { t: 'shot', n: 1, shot: { ...hit, cue: { x: 40, y: 40 } } });
    r.say(1, { ...r.after([3]), n: 0 }); // about the shot before
    r.say(1, r.after([1])); // that ball is long gone
    r.say(1, { ...r.after([3]), pots: [] }); // one ball missing
    expect(r.s.step).toBe('roll');
    r.say(1, r.after([3]));
    expect(r.s).toMatchObject({ step: 'sync', n: 2 });
  });

  it('sends back what is so to a browser that shot in vain', () => {
    const r = room();
    r.draft();
    r.ready();
    r.told(1);
    r.say(1, { t: 'shot', n: 0, shot: hit });
    expect(r.told(1)).toMatchObject([{ t: 'room', room: { step: 'aim', duel: { up: 0 } } }]);
  });

  it('stops the clock for a table move and leaves at least 8 seconds after it', () => {
    const r = room();
    r.draft();
    r.play([1, 2, 3]); // seat 0 has 3 Qi
    r.play();
    r.ready();
    r.wait(15_000);
    r.say(0, { t: 'shot', n: 2, shot: { ...hit, cue: { x: 40, y: 40 }, move: 'bear', seed: 4 } });
    expect(r.s.duel!.qi).toEqual([0, 1]);
    r.wait(9_000);
    r.say(0, r.after([4, 5, 6, 7, 8]));
    expect(r.s).toMatchObject({ left: WAIT.afterMove, duel: { up: 0, turn: 3, dealt: 5, health: [20, 12] } });
    r.ready();
    r.say(0, { t: 'shot', n: 3, shot: { ...hit, cue: { x: 40, y: 40 } } });
    r.say(0, r.after([9, 10, 11, 12])); // 9 in the turn, 8 count
    expect(r.s).toMatchObject({ duel: { up: 1, health: [20, 9], isBreak: true }, table: null }); // 3 left: racked
  });

  it('passes the steering on, and keeps it for whoever comes back', () => {
    const r = room();
    r.draft(['flash', 'cow', 'bear'], ['sway', 'kick', 'dragon']);
    r.play();
    r.play([1, 2, 3]);
    r.play();
    r.ready();
    r.say(1, { t: 'shot', n: 3, shot: { ...hit, cue: { x: 40, y: 40 }, move: 'sway', power: 0 } });
    r.told(0);
    r.say(1, { t: 'steer', tilt: [{ x: 1, y: 0 }, { x: 0, y: 1 }] });
    r.say(0, { t: 'steer', tilt: [{ x: 0, y: 0 }] }); // the watcher does not steer
    expect(r.told(0)).toEqual([{ t: 'steer', tilt: [{ x: 1, y: 0 }, { x: 0, y: 1 }] }]);
    expect(r.join('a').send[0]).toMatchObject({ to: 0, msg: { t: 'room', room: { shot: { move: 'sway', tilt: [{ x: 1, y: 0 }, { x: 0, y: 1 }] } } } });
  });

  it('takes the steering of a whole dragon flight, and wants the seed of its blast', () => {
    const r = room();
    r.draft(['flash', 'cow', 'dragon'], ['sway', 'kick', 'bear']);
    r.play([1, 2, 3]);
    r.play();
    r.ready();
    const fly = (seed?: number) => r.say(0, { t: 'shot', n: 2, shot: { ...hit, cue: { x: 40, y: 40 }, move: 'dragon', power: 0, seed } });
    fly();
    expect(r.s.step).toBe('aim');
    fly(7);
    const samples = Math.round(DRAGON.secs / DRAGON.every);
    for (let i = 0; i < samples; i += 5) r.say(0, { t: 'steer', tilt: Array(5).fill({ x: 1, y: 0 }), pearl: { x: i, y: 9 } });
    expect(r.s.shot!.tilt).toHaveLength(samples);
    expect(r.told(1).pop()).toMatchObject({ t: 'steer', pearl: { x: samples - 5, y: 9 } });
  });

  it('skips a turn when nothing comes, a moment after zero', () => {
    const r = room();
    r.draft();
    r.ready();
    r.wait(20_000 + WAIT.grace - 1);
    r.say(0, { t: 'shot', n: 0, shot: hit }); // just in time
    expect(r.s.step).toBe('roll');
    const q = room();
    q.draft();
    q.ready();
    q.alarm();
    expect(q.now).toBe(20_000 + WAIT.grace);
    expect(q.told(0).at(-1)).toMatchObject({ t: 'settled', skipped: true, damage: 0, duel: { up: 1, turn: 2, isBreak: true } });
    q.ready();
    q.wait(60_000); // a late alarm: the shot finds its turn over
    q.say(1, { t: 'shot', n: 1, shot: hit });
    expect(q.s).toMatchObject({ n: 2, duel: { up: 0 } });
  });

  it('takes the table of the watcher when the shooter sends none, and undoes the shot when nobody does', () => {
    const r = room();
    r.draft();
    r.play([1, 2, 3]);
    r.play();
    r.ready();
    r.say(0, { t: 'shot', n: 2, shot: { ...hit, cue: { x: 40, y: 40 } } });
    r.say(1, r.after([4]));
    r.alarm();
    expect(r.s).toMatchObject({ n: 3, duel: { health: [20, 16], up: 1 } });
    r.play();
    r.ready();
    const { table } = r.s;
    r.say(0, { t: 'shot', n: 4, shot: { ...hit, cue: { x: 40, y: 40 }, move: 'bear', seed: 1 } });
    r.alarm();
    expect(r.s).toMatchObject({ n: 5, table, duel: { up: 1, qi: [3, 0], health: [20, 16] } }); // the Qi is back too
  });
});

describe('PvP room: leaving and coming back', () => {
  it('gives 60 seconds to come back, with the match going on', () => {
    const r = room();
    r.draft();
    r.ready();
    r.told(0);
    r.gone(0);
    expect(r.told(1)).toEqual([{ t: 'rival', here: false }]);
    r.alarm(); // seat 0 misses its turn
    expect(r.s.duel!.up).toBe(1);
    r.wait(1000);
    r.told(0);
    r.join('a');
    expect(r.told(0)).toMatchObject([{ t: 'room', room: { seat: 0, phase: 'play', duel: { up: 1 }, moves: [['flash', 'cow', 'bear'], ['sway', 'kick', 'dragon']] } }]);
    r.gone(0);
    const left = r.now;
    while (r.s.phase === 'play') r.alarm();
    expect(r.now).toBe(left + WAIT.rejoin);
    expect(r.s).toMatchObject({ phase: 'over', winner: 1, why: 'gone' });
  });

  it('ends at once when someone leaves on purpose', () => {
    const r = room();
    r.draft();
    r.say(0, { t: 'leave' });
    expect(r.told(1).at(-1)).toMatchObject({ t: 'room', room: { phase: 'over', winner: 1, why: 'left', rival: 'none' } });
    expect(r.join('c')).toMatchObject({ refused: 'full' });
    const q = room();
    q.join('a');
    q.say(0, { t: 'leave' }); // before anyone came, the seat is free again
    expect(q.join('c')).toMatchObject({ seat: 0 });
  });

  it('plays a match to its end, and again when both want to', () => {
    const r = room();
    r.draft(['cow', 'flash', 'bear']);
    let guard = 0;
    while (r.s.phase === 'play' && guard++ < 60) r.play(r.s.duel!.up === 0 ? (r.s.table?.balls ?? [{ id: 1 }, { id: 2 }]).slice(0, 2).map((b) => b.id) : []);
    expect(r.s).toMatchObject({ phase: 'over', winner: 0, why: 'health', duel: { health: [20, 0], turn: 19 } });
    r.gone(1);
    r.say(0, { t: 'rematch' });
    r.told(0);
    r.join('b');
    r.say(1, { t: 'rematch' });
    expect(r.s).toMatchObject({ phase: 'ban', moves: [[], []], winner: null, duel: null, n: 0 });
    expect(r.told(1).at(-1)).toMatchObject({ t: 'room', room: { phase: 'ban', again: [false, false] } });
  });

  it('does not lose the wish for a rematch over a refresh', () => {
    const r = room();
    r.start();
    r.say(1, { t: 'leave' });
    expect(r.s.phase).toBe('over');
    const q = room();
    q.draft();
    q.gone(1);
    while (q.s.phase === 'play') q.alarm();
    q.join('b');
    q.say(0, { t: 'rematch' });
    q.gone(0);
    q.say(1, { t: 'rematch' });
    expect(q.s.phase).toBe('over');
    q.join('a');
    expect(q.s.phase).toBe('ban');
  });
});

describe('PvP messages', () => {
  it('drops what is not a message', () => {
    for (const bad of ['', '{', 'null', '1', '[]', '{}', '{"t":"toString"}', '{"t":"ban","move":"punch"}', '{"t":"ready","n":"0"}', '{"t":"steer","tilt":[{"x":null,"y":0}]}']) expect(readMessage(bad)).toBe(null);
    const send = (over: object) => readMessage(JSON.stringify({ t: 'shot', n: 0, shot: { ...hit, ...over } }));
    expect(send({})).not.toBe(null);
    for (const over of [{ power: 2 }, { dx: 0, dy: 0 }, { cue: null }, { spin: { x: 9, y: 0 } }, { pocket: 6 }, { path: Array(51).fill({ x: 1, y: 1 }) }]) expect(send(over)).toBe(null);
    const table: Table = { cue: null, balls: [{ id: 1, x: 5, y: 5 }] };
    expect(readMessage(JSON.stringify({ t: 'table', n: 1, table, pots: [2], scratch: true }))).not.toBe(null);
    expect(readMessage(JSON.stringify({ t: 'table', n: 1, table: { ...table, balls: 'x' }, pots: [], scratch: true }))).toBe(null);
  });

  it('has the pool and the numbers that were agreed', () => {
    expect(PVP_POOL).toHaveLength(8);
    expect(PVP).toMatchObject({ health: 20, damage: 1, cap: 8, timer: 20, moves: 3 });
    expect([other(0), other(1)]).toEqual([1, 0]);
  });
});
