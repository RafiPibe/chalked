import { BALL_R, POCKETS, TABLE_H, TABLE_W } from './config';
import type { MoveId, Pt, Spin } from './types';
import { isTableMove, MOVE_BY_ID, MOVES, QI_MAX, shutOut } from './wuxia';

/**
 * Wuxia against a friend: the rules, the messages, and the room both players sit in.
 * The game and the room server (server/) both run this file, so it knows nothing of the screen, the network or the clock on the wall.
 */

/** Goes up whenever the messages or the rules change, so an old page is told to refresh. */
export const PROTOCOL = 1;

export const PVP = {
  health: 20,
  damage: 1, // for each ball
  cap: 8, // damage a turn, the table move and the shot together
  sudden: 21, // from this turn on
  suddenDamage: 2,
  rerackAt: 3, // balls left after a turn, or fewer
  moves: 3,
  timers: [10, 20, 30, 45], // seconds
  timer: 20,
};
/** Milliseconds the room waits. */
export const WAIT = {
  afterMove: 8_000, // left to shoot after a table move, at least
  grace: 1_500, // after zero, for the shot the browser plays by itself
  table: 25_000, // for the shooter's table
  ready: 8_000, // for both screens to finish the last shot
  flip: 3_000, // a coin on screen
  rejoin: 60_000,
  empty: 600_000, // with nobody in the room
};
/** What is drafted from: all eight, the dragon too. */
export const PVP_POOL: MoveId[] = MOVES.map((m) => m.id);

/** Where a player sits: 0 made the room, 1 joined it. */
export type Seat = 0 | 1;
export const other = (seat: Seat): Seat => (seat ? 0 : 1);
type Both<T> = [T, T];

// ── Rules ───────────────────────────────────────────────────────────
export interface Duel {
  moves: Both<MoveId[]>;
  health: Both<number>;
  qi: Both<number>;
  up: Seat;
  turn: number; // from 1, both players' turns
  dealt: number; // damage so far this turn
  carried: MoveId | null; // as in WuxiaState
  isBreak: boolean;
  ballInHand: boolean;
}

export const startDuel = (moves: Both<MoveId[]>, up: Seat): Duel => ({ moves, health: [PVP.health, PVP.health], qi: [0, 0], up, turn: 1, dealt: 0, carried: null, isBreak: true, ballInHand: false });

const put = <T>(pair: Both<T>, seat: Seat, v: T): Both<T> => (seat ? [pair[0], v] : [v, pair[1]]);
const earn = (qi: Both<number>, seat: Seat, n: number) => put(qi, seat, Math.min(QI_MAX, qi[seat] + n));

export const canUse = (d: Duel, id: MoveId) => d.moves[d.up].includes(id) && d.qi[d.up] >= MOVE_BY_ID[id].cost && !shutOut(d, id);

/** The move leaves the hand: its Qi is gone, and the other side gets 1 for having to watch. */
export const useMove = (d: Duel, id: MoveId): Duel => ({ ...d, qi: earn(put(d.qi, d.up, d.qi[d.up] - MOVE_BY_ID[id].cost), other(d.up), 1) });

export interface PvpRuling {
  duel: Duel;
  hurt: Seat;
  damage: number;
  again: boolean; // a table move was played, the shot is still to come
  rerack: boolean;
  winner: Seat | null;
}

/** The table goes to the other player, with a fresh rack when there is little left on it. */
export function passTurn(d: Duel, left: number, ballInHand: boolean): Pick<PvpRuling, 'duel' | 'rerack'> {
  const rerack = left <= PVP.rerackAt;
  return { rerack, duel: { ...d, up: other(d.up), turn: d.turn + 1, dealt: 0, carried: null, isBreak: rerack || d.isBreak, ballInHand: !rerack && ballInHand } };
}

/** One shot or table move, once the balls lie still. `useMove` has been paid already. */
export function settlePvp(d: Duel, r: { potted: number; scratch: boolean; move?: MoveId | null; left: number }): PvpRuling {
  const byItself = isTableMove(r.move);
  const hurt = r.scratch ? d.up : other(d.up);
  const damage = Math.min(r.potted * (d.turn >= PVP.sudden ? PVP.suddenDamage : PVP.damage), PVP.cap - d.dealt, d.health[hurt]);
  const next: Duel = {
    ...d,
    health: put(d.health, hurt, d.health[hurt] - damage),
    qi: r.scratch || r.move || d.carried ? d.qi : earn(d.qi, d.up, r.potted),
    dealt: d.dealt + damage,
    carried: r.move === 'flash' ? 'flash' : d.carried,
    isBreak: d.isBreak && byItself,
    ballInHand: false,
  };
  const winner = next.health[hurt] ? null : other(hurt);
  // with nothing left to hit there is no shot to wait for
  const again = winner === null && byItself && !r.scratch && r.left > 0;
  if (again || winner !== null) return { duel: next, hurt, damage, again, rerack: false, winner };
  return { hurt, damage, again, winner, ...passTurn({ ...next, isBreak: false }, r.left, r.scratch) };
}

// ── Messages ────────────────────────────────────────────────────────
export interface Table {
  cue: Pt | null; // null: potted, for the next player to place
  balls: (Pt & { id: number })[];
}
export interface PvpShot {
  cue: Pt; // where it was struck from
  dx: number;
  dy: number;
  power: number;
  spin: Spin;
  move?: MoveId;
  pocket?: number; // Scorpion
  path?: Pt[]; // Monkey, Flash Step
  seed?: number; // Bear, Dragon
  tilt?: Pt[]; // Shake the Head, Dragon: filled in by the room as it is steered
}
/** What the other player is doing with the cue. */
export type PvpAim = Omit<PvpShot, 'cue' | 'seed' | 'tilt'> & { cue: Pt | null };

/** The first thing a browser says. */
export interface Hello {
  t: 'join';
  key: string; // made up by the browser, and kept to get the same seat back
  v: number; // its PROTOCOL
}
export type ClientMsg =
  | { t: 'ban' | 'pick'; move: MoveId }
  | { t: 'rematch' | 'leave' }
  | { t: 'aim'; aim: PvpAim }
  | { t: 'shot'; n: number; shot: PvpShot }
  | { t: 'steer'; tilt: Pt[]; pearl?: Pt } // the pearl is only for show
  | { t: 'table'; n: number; table: Table; pots: number[]; scratch: boolean }
  | { t: 'ready'; n: number };

export type RoomMsg =
  | { t: 'room'; room: RoomView }
  | { t: 'aim'; aim: PvpAim }
  | { t: 'shot'; n: number; shot: PvpShot }
  | { t: 'steer'; tilt: Pt[]; pearl?: Pt }
  | ({ t: 'settled'; skipped: boolean } & Pick<RoomView, 'n' | 'table' | 'rack'> & PvpRuling)
  | { t: 'clock'; left: number }
  | { t: 'rival'; here: boolean }
  | { t: 'refused'; why: 'full' | 'version' | 'missing' };

const MAX_POINTS = 50; // in one message
const MAX_TILT = 200; // in one move, the longest being the dragon: 8 seconds, 10 a second
const num = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && v >= min && v <= max;
const isPt = (v: any): v is Pt => !!v && num(v.x, -TABLE_W, TABLE_W * 2) && num(v.y, -TABLE_W, TABLE_W * 2);
const isPts = (v: unknown): v is Pt[] => Array.isArray(v) && v.length <= MAX_POINTS && v.every(isPt);
const isMove = (v: unknown): v is MoveId => PVP_POOL.includes(v as MoveId);
const onCloth = (p: Pt) => num(p.x, 0, TABLE_W) && num(p.y, 0, TABLE_H);
const isAim = (v: any): v is PvpAim =>
  !!v && num(v.dx, -1e4, 1e4) && num(v.dy, -1e4, 1e4) && (v.dx !== 0 || v.dy !== 0) && num(v.power, 0, 1) && !!v.spin && num(v.spin.x, -1, 1) && num(v.spin.y, -1, 1) &&
  (v.cue === null || isPt(v.cue)) && (v.move === undefined || isMove(v.move)) && (v.pocket === undefined || (Number.isInteger(v.pocket) && num(v.pocket, 0, POCKETS.length - 1))) && (v.path === undefined || isPts(v.path));
const isTable = (v: any): v is Table => !!v && (v.cue === null || isPt(v.cue)) && Array.isArray(v.balls) && v.balls.length <= 15 && v.balls.every((b: any) => isPt(b) && Number.isInteger((b as any).id));

const parsed = (text: string): any => {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};
export function readHello(text: string): Hello | null {
  const m = parsed(text);
  return m && m.t === 'join' && typeof m.key === 'string' && num(m.key.length, 8, 64) && typeof m.v === 'number' ? m : null;
}
/** What came in over the wire, or null if it is not a message. Nothing past this has to doubt its shape. */
export function readMessage(text: string): ClientMsg | null {
  const m = parsed(text);
  const ok: Record<ClientMsg['t'], () => boolean> = {
    ban: () => isMove(m.move),
    pick: () => isMove(m.move),
    rematch: () => true,
    leave: () => true,
    aim: () => isAim(m.aim),
    shot: () => Number.isInteger(m.n) && isAim(m.shot) && !!m.shot.cue && ((m.shot as PvpShot).seed === undefined || num((m.shot as PvpShot).seed, 0, 2 ** 32)),
    steer: () => isPts(m.tilt) && (m.pearl === undefined || isPt(m.pearl)),
    table: () => Number.isInteger(m.n) && isTable(m.table) && Array.isArray(m.pots) && m.pots.every(Number.isInteger) && typeof m.scratch === 'boolean',
    ready: () => Number.isInteger(m.n),
  };
  return m && Object.hasOwn(ok, m.t) && ok[m.t as ClientMsg['t']]() ? m : null;
}

// ── The room ────────────────────────────────────────────────────────
interface Sitting {
  key: string; // known only to the browser that sits here, to come back after a refresh
  goneAt: number | null;
  again: boolean; // wants a rematch
}
type Report = Extract<ClientMsg, { t: 'table' }>;

export interface Room {
  code: string;
  timer: number; // ms
  madeAt: number;
  seats: Both<Sitting | null>;
  phase: 'lobby' | 'ban' | 'draft' | 'play' | 'over';
  until: number | null; // when the present wait is over
  bans: Both<MoveId | null>;
  banned: MoveId | null;
  first: Seat; // picks first, and so shoots second
  moves: Both<MoveId[]>;
  duel: Duel | null;
  /** In play: both screens finish the last shot, then someone aims, then the balls roll. */
  step: 'sync' | 'aim' | 'roll';
  n: number; // shots, table moves and skipped turns settled so far, so nothing late counts for the wrong one
  left: number; // ms on the clock of the player who is up
  ready: Both<boolean>;
  table: Table | null; // null: the rack that `rack` lays out
  rack: number; // seed
  shot: PvpShot | null; // rolling now
  before: Duel | null; // as it was before that shot
  reports: Both<Report | null>;
  winner: Seat | null;
  why: 'health' | 'gone' | 'left' | null;
}

/** What one player may know of the room. */
export type RoomView = Pick<Room, 'code' | 'phase' | 'banned' | 'first' | 'moves' | 'duel' | 'step' | 'n' | 'table' | 'rack' | 'shot' | 'winner' | 'why'> & {
  seat: Seat;
  timer: number; // s
  left: number | null; // ms on the clock now, null when it stands still
  rival: 'none' | 'here' | 'away';
  rivalLeft: number | null; // ms an absent one has to come back
  bans: Both<MoveId | 'hidden' | null>; // the other one's stays hidden until both are in
  again: Both<boolean>;
};

export type RoomEvent = { t: 'join'; key: string; v: number } | { t: 'gone'; seat: Seat } | { t: 'msg'; seat: Seat; msg: ClientMsg } | { t: 'wake' };

export interface RoomStep {
  state: Room;
  send: { to: Seat; msg: RoomMsg }[];
  wakeAt: number | null;
  seat?: Seat; // of who joined
  refused?: Exclude<Extract<RoomMsg, { t: 'refused' }>['why'], 'missing'>;
  empty?: boolean; // nobody came back, throw the room away
}

const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // no I or O
export const makeCode = (rnd: () => number) => Array.from({ length: 4 }, () => LETTERS[Math.floor(rnd() * LETTERS.length)]).join('');
export const isCode = (s: string) => s.length === 4 && [...s].every((c) => LETTERS.includes(c));

export const newRoom = (code: string, timer: number, now: number): Room => ({
  code, timer: (PVP.timers.includes(timer) ? timer : PVP.timer) * 1000, madeAt: now, seats: [null, null], phase: 'lobby', until: null, ...blank(),
});
const blank = () => ({
  bans: [null, null] as Room['bans'], banned: null, first: 0 as Seat, moves: [[], []] as Room['moves'], duel: null, step: 'sync' as const, n: 0, left: 0, ready: [false, false] as Room['ready'],
  table: null, rack: 0, shot: null, before: null, reports: [null, null] as Room['reports'], winner: null, why: null,
});

const here = (r: Room, seat: Seat) => r.seats[seat]?.goneAt === null;
const live = (r: Room) => r.phase === 'ban' || r.phase === 'draft' || r.phase === 'play';
const picker = (r: Room): Seat => ((r.moves[0].length + r.moves[1].length) % 2 ? other(r.first) : r.first);
const plus = (at: number | null, ms: number) => (at === null ? null : at + ms);
/** The browser gets a moment after zero to shoot by itself. */
const dueAt = (r: Room) => plus(r.until, r.phase === 'play' && r.step === 'aim' ? WAIT.grace : 0);
const emptySince = (r: Room) => (here(r, 0) || here(r, 1) ? null : Math.max(r.madeAt, ...r.seats.map((s) => s?.goneAt ?? 0)));

export function viewOf(r: Room, seat: Seat, now: number): RoomView {
  const { code, phase, banned, first, moves, duel, step, n, table, rack, shot, winner, why } = r;
  const them = other(seat);
  const running = phase === 'ban' || phase === 'draft' || (phase === 'play' && step === 'aim');
  return {
    code, phase, banned, first, moves, duel, step, n, table, rack, shot, winner, why, seat,
    timer: r.timer / 1000,
    left: running && r.until ? Math.max(0, r.until - now) : null,
    rival: !r.seats[them] ? 'none' : here(r, them) ? 'here' : 'away',
    rivalLeft: live(r) && r.seats[them] && !here(r, them) ? Math.max(0, r.seats[them].goneAt! + WAIT.rejoin - now) : null,
    bans: phase === 'ban' ? put<MoveId | 'hidden' | null>(r.bans, them, r.bans[them] && 'hidden') : r.bans,
    again: [!!r.seats[0]?.again, !!r.seats[1]?.again],
  };
}

/** Everything that can happen to a room. The state that goes in is left as it was. */
export function stepRoom(state: Room, event: RoomEvent, now: number, rnd: () => number): RoomStep {
  const r = structuredClone(state);
  const send: RoomStep['send'] = [];
  const both = (msg: RoomMsg) => send.push({ to: 0, msg }, { to: 1, msg });
  const show = (...to: Seat[]) => to.forEach((seat) => send.push({ to: seat, msg: { t: 'room', room: viewOf(r, seat, now) } }));
  const any = <T>(a: T[]) => a[Math.floor(rnd() * a.length)];

  function startBans() {
    Object.assign(r, blank(), { phase: 'ban', until: now + r.timer });
    for (const s of r.seats) s!.again = false;
    show(0, 1);
  }
  function endBans() {
    const [a, b] = r.bans as Both<MoveId>;
    r.banned = any([a, b]);
    r.first = rnd() < 0.5 ? 0 : 1;
    r.phase = 'draft';
    r.until = now + WAIT.flip * (a === b ? 1 : 2) + r.timer; // one coin for who picks first, one more if the bans differ
    show(0, 1);
  }
  function pick(seat: Seat, move: MoveId) {
    r.moves[seat].push(move);
    r.until = now + r.timer;
    if (r.moves.every((m) => m.length === PVP.moves)) {
      Object.assign(r, { phase: 'play', duel: startDuel(r.moves, other(r.first)), rack: newRack() });
      finishScreens(r.timer);
    }
    show(0, 1);
  }
  const newRack = () => Math.floor(rnd() * 2 ** 31);
  const openMoves = () => PVP_POOL.filter((m) => m !== r.banned && !r.moves[0].includes(m) && !r.moves[1].includes(m));

  /** Nobody's clock runs until both have seen what happened. */
  function finishScreens(left: number) {
    Object.assign(r, { step: 'sync', left, ready: [false, false], shot: null, before: null, reports: [null, null], until: now + WAIT.ready });
  }
  function startClock() {
    r.step = 'aim';
    r.until = now + r.left;
    both({ t: 'clock', left: r.left });
  }
  function settled(ruling: PvpRuling, table: Table | null, skipped = false) {
    r.n++;
    r.duel = ruling.duel;
    r.table = ruling.rerack ? null : table;
    if (ruling.rerack) r.rack = newRack();
    finishScreens(ruling.again ? Math.max(WAIT.afterMove, r.left) : r.timer);
    both({ t: 'settled', skipped, n: r.n, table: r.table, rack: r.rack, ...ruling });
    if (ruling.winner !== null) finish(ruling.winner, 'health');
  }
  /** The turn passes with the table as it was. */
  function skip(duel: Duel) {
    const left = r.table ? r.table.balls.length : 15;
    settled({ hurt: other(duel.up), damage: 0, again: false, winner: null, ...passTurn(duel, left, duel.ballInHand) }, r.table, true);
  }
  function settle(report: Report) {
    const { table, pots, scratch } = report;
    settled(settlePvp(r.duel!, { potted: pots.length, scratch, move: r.shot!.move, left: table.balls.length }), table);
  }
  function finish(winner: Seat, why: Room['why']) {
    Object.assign(r, { phase: 'over', winner, why, until: null, shot: null });
    show(0, 1);
  }

  /** The wait is over and what we waited for has not come. */
  function timeUp() {
    if (r.phase === 'ban') {
      r.bans = [r.bans[0] ?? any(PVP_POOL), r.bans[1] ?? any(PVP_POOL)];
      endBans();
    } else if (r.phase === 'draft') pick(picker(r), any(openMoves()));
    else if (r.step === 'sync') startClock();
    else if (r.step === 'aim') skip(r.duel!);
    else {
      const watched = r.reports[other(r.duel!.up)];
      if (watched) settle(watched);
      else skip(r.before!); // the shot never happened
    }
  }
  /** Everything that is due by now, so a late alarm changes nothing. */
  function catchUp() {
    for (;;) {
      const lost = live(r) && ([0, 1] as Seat[]).filter((s) => !here(r, s) && now >= r.seats[s]!.goneAt! + WAIT.rejoin).sort((a, b) => r.seats[a]!.goneAt! - r.seats[b]!.goneAt!);
      if (lost && lost.length) finish(other(lost[0]), 'gone');
      const due = dueAt(r);
      if (due === null || now < due) return;
      timeUp();
    }
  }

  function mayShoot(seat: Seat, n: number, s: PvpShot): boolean {
    const d = r.duel;
    if (r.phase !== 'play' || r.step !== 'aim' || !d || d.up !== seat || n !== r.n) return false;
    if (!onCloth(s.cue)) return false;
    const lay = r.table?.cue;
    if (!d.isBreak && !d.ballInHand && lay && Math.hypot(lay.x - s.cue.x, lay.y - s.cue.y) > 0.01) return false;
    if (!s.move) return true;
    if (!canUse(d, s.move)) return false;
    if (s.move === 'flash') return s.path?.length === 2;
    if (s.move === 'monkey') return !!s.path && s.path.length > 1;
    if (s.move === 'scorpion') return s.pocket !== undefined;
    return (s.move !== 'bear' && s.move !== 'dragon') || s.seed !== undefined;
  }
  /** Every ball that was up is now either still up or potted, once, and the cue ball is there unless it was potted. */
  function adds(m: Report): boolean {
    const was = r.table ? r.table.balls.map((b) => b.id) : Array.from({ length: 15 }, (_, i) => i + 1);
    const now = [...m.table.balls.map((b) => b.id), ...m.pots];
    const inside = (p: Pt) => num(p.x, -BALL_R, TABLE_W + BALL_R) && num(p.y, -BALL_R, TABLE_H + BALL_R);
    return now.length === was.length && was.every((id) => now.includes(id)) && m.table.balls.every(inside) && (m.scratch ? m.table.cue === null : !!m.table.cue && inside(m.table.cue));
  }

  function hear(seat: Seat, m: ClientMsg) {
    const theirs = other(seat);
    const up = r.phase === 'play' && r.duel!.up === seat;
    switch (m.t) {
      case 'ban':
        if (r.phase !== 'ban' || r.bans[seat]) return;
        r.bans[seat] = m.move;
        return r.bans[theirs] ? endBans() : show(0, 1);
      case 'pick':
        if (r.phase === 'draft' && picker(r) === seat && openMoves().includes(m.move)) pick(seat, m.move);
        return;
      case 'aim':
        if (up && r.step === 'aim') send.push({ to: theirs, msg: { t: 'aim', aim: m.aim } });
        return;
      case 'shot': {
        if (!mayShoot(seat, m.n, m.shot)) return show(seat); // what it showed was not so
        const { tilt: _, ...shot } = m.shot;
        const steered = shot.move === 'sway' || shot.move === 'dragon';
        r.left = Math.max(0, r.until! - now);
        Object.assign(r, { step: 'roll', shot: steered ? { ...shot, tilt: [] } : shot, before: r.duel, until: now + WAIT.table });
        if (shot.move) r.duel = useMove(r.duel!, shot.move);
        send.push({ to: theirs, msg: { t: 'shot', n: m.n, shot: r.shot! } });
        return;
      }
      case 'steer':
        if (!up || r.step !== 'roll' || !r.shot!.tilt || r.shot!.tilt.length + m.tilt.length > MAX_TILT) return;
        r.shot!.tilt.push(...m.tilt);
        send.push({ to: theirs, msg: { t: 'steer', tilt: m.tilt, pearl: m.pearl } });
        return;
      case 'table':
        if (r.phase !== 'play' || r.step !== 'roll' || m.n !== r.n || !adds(m)) return;
        if (up) return settle(m);
        r.reports[seat] = m;
        return;
      case 'ready':
        if (r.phase !== 'play' || r.step !== 'sync' || m.n !== r.n) return;
        r.ready[seat] = true;
        if (r.ready[theirs]) startClock();
        return;
      case 'rematch':
        if (r.phase !== 'over') return;
        r.seats[seat]!.again = true;
        return r.seats[theirs]?.again && here(r, 0) && here(r, 1) ? startBans() : show(0, 1);
      case 'leave':
        if (live(r)) finish(theirs, 'left');
        r.seats[seat] = null;
        if (r.phase === 'over' && r.seats[theirs]) show(theirs);
        return;
    }
  }

  const out: Pick<RoomStep, 'seat' | 'refused'> = {};
  catchUp();
  if (event.t === 'join') {
    const back = r.seats.findIndex((s) => s?.key === event.key);
    // a seat someone left is only free again while no match has been played
    const at = back >= 0 ? back : r.phase === 'lobby' ? r.seats.indexOf(null) : -1;
    if (event.v !== PROTOCOL) out.refused = 'version';
    else if (at < 0) out.refused = 'full';
    else {
      const seat = (out.seat = at as Seat);
      r.seats[seat] = { key: event.key, again: !!r.seats[seat]?.again, goneAt: null };
      const agreed = r.phase === 'lobby' || (r.phase === 'over' && r.seats.every((s) => s?.again));
      if (agreed && here(r, 0) && here(r, 1)) startBans();
      else {
        show(seat);
        send.push({ to: other(seat), msg: { t: 'rival', here: true } });
      }
    }
  } else if (event.t === 'gone' && here(r, event.seat)) {
    r.seats[event.seat]!.goneAt = now;
    send.push({ to: other(event.seat), msg: { t: 'rival', here: false } });
  } else if (event.t === 'msg' && here(r, event.seat)) hear(event.seat, event.msg);

  const alone = emptySince(r);
  const waits = [dueAt(r), plus(alone, WAIT.empty), ...(live(r) ? r.seats.map((s) => plus(s!.goneAt, WAIT.rejoin)) : [])].filter((t) => t !== null);
  // nobody hears what is said to an empty seat
  return { state: r, send: send.filter((m) => here(r, m.to)), wakeAt: waits.length ? Math.min(...waits) : null, ...out, ...(alone !== null && now >= alone + WAIT.empty && { empty: true }) };
}
