/**
 * Balance bot: plays whole runs on the real store and physics, with human-sized aiming error.
 *   npm run balance -- runs 400 0.6      win rate and score per rack, for an aim error in degrees (0.3 sharp, 0.6 decent, 1.2 casual)
 *   npm run balance -- items 40 0.6      what each card, relic and finish adds to a rack's score (slow; 400+ for steady numbers)
 *   npm run balance -- duel 200 0.6      the same runs against the Devil, for all he can bring on Easy, Normal and Hard
 *   CELL=1,2 npm run balance -- duel 200 0.6      only one of those: what he brings, then the level (0 to 2 each)
 *   npm run balance -- duel 200 0.6 1 classic   and by Classic rules (solids and stripes, go again)
 *   npm run balance -- deals 100 0.6     Hard again, signing the same deal before every rack, one deal at a time
 *   npm run balance -- classic 200 0.6   plain 8-ball against each bot
 *   npm run balance -- trial 40 0.6      Wuxia: how often each trial table is cleared, and with how many stars (CELL=1,8 for only those tables)
 *   npm run balance -- wuxia-duel 100 0.6     Wuxia: matches won against each rival
 *   npm run balance -- wuxia-pvp 200 0.6     Wuxia online: how long matches are, and who wins by first shooter and by move (DRAFT=dragon,bear,... drafts in that order instead of at random)
 *   QI=0,1 COST=flash:2,cow:2 npm run balance -- wuxia-pvp 200     try other Qi to start with (first shooter, then second) and other costs
 *   TARGETS=300,700,... npm run balance  try 12 other target scores
 *   START=underdog,respray npm run balance   every run starts with these relics and cards
 *   ONLY=underdog,respray npm run balance -- items 400   test just these
 */
import { createBot, infoFor, UNUSED } from '../src/game/bot';
import { BREAK_POWER, CLASSIC_AIM, devilAt, HEAD_SPOT, PRICES, RACKS_PER_VENUE, TARGET_SCORES } from '../src/game/config';
import { BOSSES, CARD_BY_ID, CARDS, DEALS, FINISHES, LEVELS, RELIC_BY_ID, RELICS, shopPrice, STAKES } from '../src/game/content';
import { legalBalls, otherGroup } from '../src/game/classic';
import { aimedPocket, defaultMods, layoutRack, makeBall, PhysicsWorld, predictAim } from '../src/game/physics';
import { canUse, other, PVP, PVP_POOL, settlePvp, startDuel, useMove, type Seat } from '../src/game/pvp';
import type { CardInstance, Finish, Level, Mode, MoveId, Rules, Stakes } from '../src/game/types';
import { canArm, DUEL_MOVES, DUEL_POOL, isTableMove, layoutShape, MOVE_BY_ID, TABLES } from '../src/game/wuxia';
import { devils, globalRack, hasRelicRoom, shelfInUse, useGameStore } from '../src/store/gameStore';

const env = (globalThis as any).process.env as Record<string, string | undefined>;
const START = env.START?.split(',') ?? [];
const ONLY = env.ONLY?.split(',') ?? [];
const wanted = (id: string) => !ONLY.length || ONLY.includes(id);

const st = () => useGameStore.getState();
const world = new PhysicsWorld();
let sigma = 0.6; // aiming error, degrees

/** Same seed, same luck, so two rule sets can be compared fairly. */
function seed(n: number) {
  let a = n * 7919 + 1;
  Math.random = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pick = <T>(a: T[]) => a[Math.floor(Math.random() * a.length)];

// ── Table glue (what engine.ts does around a shot) ──────────────────
let nonce = -1;
function syncTable() {
  const s = st();
  if (s.tableNonce === nonce) return;
  nonce = s.tableNonce;
  const balls = s.runBalls.filter((b) => !b.shatteredInVenue);
  const layout = layoutRack(balls);
  world.balls = [makeBall(0, HEAD_SPOT.x, HEAD_SPOT.y), ...balls.map((b) => makeBall(b.id, layout.get(b.id)!.x, layout.get(b.id)!.y, b.modifier))];
  world.sealed = new Set(s.sealedPockets);
  world.mods = defaultMods();
  s.setTableIds(balls.map((b) => b.id));
}
const aimError = () => {
  if (st().turn === 'bot') return st().mode === 'classic' || st().mode === 'wuxia' ? CLASSIC_AIM[st().level] : devilAt(st().level, st().stakes, globalRack(st())).aim;
  if (st().curse === 'blind_faith') return sigma * 1.5; // a guess: you have to judge the cut yourself
  return st().relics.includes('laser_sight') ? sigma * 0.65 : sigma; // seeing the whole path helps
};
const bot = createBot(world, aimError);

function takeShot() {
  const cue = world.cue()!;
  if (st().ballInHand) {
    Object.assign(cue, bot.spot());
    st().setBallInHand(false);
  }
  for (const c of st().hand.filter((h) => h.cardId === 'chalk_reserve')) st().playCard(c.uid);
  const p = bot.choose(st().turn === 'bot' ? st().level : 2);
  for (const c of p.cards) bot.play(p, c);
  const { dx, dy, power } = bot.wobble(p.shot);
  const mods = st().fireShot(aimedPocket(world, predictAim(world, dx, dy, { bounces: 0, detailed: false, skipFirstBall: false })));
  world.beginShot(dx, dy, power, { x: 0, y: 0 }, mods, infoFor);
  for (let i = 0; i < 60 * 40 && !world.isSettled(); i++) world.tick();
  world.events = [];

  const tele = world.telemetry;
  const res = st().resolveShot(tele, world.objectBalls().map((b) => b.id));
  for (const id of res.respotIds) Object.assign(world.balls.find((b) => b.id === id)!, world.findClearSpot(), { vx: 0, vy: 0, onTable: true });
  for (const id of res.shatterIds) world.balls.find((b) => b.id === id)!.onTable = false;
  if (tele.scratch) Object.assign(cue, world.findClearSpot(HEAD_SPOT.x, HEAD_SPOT.y, 0), { vx: 0, vy: 0, onTable: true });
  if (res.phantomSwap) {
    const eight = world.objectBalls().find((b) => infoFor(b.id).suit === 'eight');
    const others = world.objectBalls().filter((b) => infoFor(b.id).suit !== 'eight');
    if (eight && others.length) {
      const o = pick(others);
      [eight.x, o.x, eight.y, o.y] = [o.x, eight.x, o.y, eight.y];
    }
  }
  st().setTableIds(world.objectBalls().map((b) => b.id));
  st().endScoring(world.objectBalls().map((b) => b.id));
}

/** Classic: play the shot and put the cue ball or the 8 back as the ruling says (settleClassic in engine.ts). */
function classicShot() {
  const s = st();
  const you = s.turn === 'you';
  const legal = legalBalls(you ? s.classic.group : otherGroup(s.classic.group), s.tableIds);
  const cue = world.cue()!;
  if (s.ballInHand) {
    Object.assign(cue, bot.spot((x, y) => bot.lookFrom(x, y, legal)), { onTable: true });
    s.setBallInHand(false);
  }
  const { dx, dy, power } = bot.wobble(bot.choosePot(you ? 1 : s.level, legal)); // you: take the likeliest pot
  world.beginShot(dx, dy, power, { x: 0, y: 0 }, s.fireShot(0), infoFor);
  for (let i = 0; i < 60 * 40 && !world.isSettled(); i++) world.tick();
  world.events = [];
  const r = st().resolveClassic(world.telemetry, world.objectBalls().map((b) => b.id));
  if (r.respotEight) Object.assign(world.balls.find((b) => b.id === 8)!, world.findClearSpot(), { vx: 0, vy: 0, onTable: true });
  if (r.foul && !r.over) cue.onTable = false;
  return { you, foul: !!r.foul, pots: world.telemetry.pots.length };
}

// ── Wuxia ───────────────────────────────────────────────────────────
const used: Partial<Record<MoveId, { n: number; pots: number }>> = {};

function wuxiaTable() {
  if (st().tableNonce === nonce) return;
  if (st().wuxia!.game === 'duel') return syncTable();
  nonce = st().tableNonce;
  world.balls = [makeBall(0, HEAD_SPOT.x, HEAD_SPOT.y), ...layoutShape(st().wuxia!.table).map((b, i) => makeBall(i + 1, b.x, b.y))];
  world.sealed = new Set();
}

function wuxiaStep(level: Level) {
  const s = st();
  const w = s.wuxia!;
  const cue = world.cue()!;
  const ids = world.objectBalls().map((b) => b.id);
  if (s.ballInHand) {
    Object.assign(cue, bot.spot((x, y) => bot.lookFrom(x, y, ids)), { onTable: true });
    s.setBallInHand(false);
  }
  // a plain shot: in a trial the best of a few that a person would think of, tried out twice each
  let shot: { dx: number; dy: number; power: number } = bot.choosePot(level, ids);
  let plain: number | undefined;
  if (w.game === 'trial') {
    const ideas = [shot, { ...shot, power: Math.min(1, shot.power * 1.5) }, ...Array.from({ length: 6 }, () => { const b = pick(world.objectBalls()); return { dx: b.x - cue.x, dy: b.y - cue.y, power: 1 }; })];
    const tried = ideas.map((i) => ({ i, v: (bot.tryOut(bot.wobble(i)) + bot.tryOut(bot.wobble(i))) / 2 })).reduce((a, b) => (b.v > a.v ? b : a));
    shot = tried.i;
    plain = tried.v * 0.7;
  }
  const can = s.isBreak ? [] : w.moves[s.turn].filter((id) => canArm(w, s.turn, id) && (s.shotsLeft > 0 || w.game === 'duel' || isTableMove(id)));
  const thought = bot.considerMoves(level, can, s.shotsLeft > 0 || w.game === 'duel' ? plain : -1);
  let r = thought.next();
  while (!r.done) r = thought.next();
  let plan = r.value;
  if (!plan && w.game === 'trial' && s.shotsLeft <= 0) plan = { move: can[0], gain: 0, tilt: undefined };
  if (plan) {
    st().armMove(plan.move);
    if (plan.pocket !== undefined) st().aimMove(plan.pocket);
    shot = plan.shot ?? { dx: 1, dy: 0, power: 0 };
  }
  const go = shot.power ? bot.wobble(shot) : shot;
  const mods = st().fireShot(0, { ...go, spin: { x: 0, y: 0 } }, plan ? { path: plan.path, tilt: plan.tilt, seed: Math.floor(Math.random() * 1e9) } : undefined);
  world.beginShot(go.dx, go.dy, go.power, { x: 0, y: 0 }, mods, infoFor);
  for (let i = 0; i < 60 * 40 && !world.isSettled(); i++) world.tick();
  world.events = [];
  const id = mods.wuxia?.move;
  if (id) {
    const u = (used[id] ??= { n: 0, pots: 0 });
    u.n++;
    u.pots += world.telemetry.pots.length;
  } else {
    const u = ((used as Record<string, { n: number; pots: number }>).plain ??= { n: 0, pots: 0 });
    u.n++;
    u.pots += world.telemetry.pots.length;
  }
  const out = st().resolveWuxia(world.telemetry, world.objectBalls().map((b) => b.id));
  if (out.foul) cue.onTable = false;
}

const usage = () => {
  log('  ' + Object.entries(used).map(([id, u]) => `${id} ${u!.n}× ${(u!.pots / u!.n).toFixed(1)}`).join(', '));
  for (const k of Object.keys(used)) delete used[k as MoveId];
};

function trials(count: number, from: number) {
  const only = env.CELL?.split(',').map((n) => Number(n) - 1);
  TABLES.forEach((t, table) => {
    if (only && !only.includes(table)) return;
    const games = Array.from({ length: count }, (_, i) => {
      seed(from + i);
      st().newRun('wuxia', 0, 'chalked', 0, { game: 'trial', table });
      for (let n = 0; n < 60 && st().phase === 'AIMING'; n++) {
        wuxiaTable();
        wuxiaStep(1);
      }
      return { won: st().phase === 'VICTORY', left: st().tableIds.length, stars: st().wuxia!.stars };
    });
    const lost = games.filter((g) => !g.won);
    log(`${table + 1} ${t.name.padEnd(9)} ${layoutShape(table).length} balls, ${t.shots} shots: ${(100 * avg(games.map((g) => +g.won))).toFixed(0)}% cleared, stars ${[1, 2, 3].map((n) => games.filter((g) => g.stars === n).length).join('/')}, ${avg(lost.map((g) => g.left)).toFixed(1)} left when lost`);
    usage();
  });
}

function wuxiaDuels(count: number, from: number) {
  for (const level of [0, 1, 2] as const) {
    const games = Array.from({ length: count }, (_, i) => {
      seed(from + i);
      const three = () => DUEL_POOL.map((m) => ({ id: m.id, at: Math.random() })).sort((a, b) => a.at - b.at).slice(0, DUEL_MOVES).map((m) => m.id);
      st().newRun('wuxia', level, 'chalked', 0, { game: 'duel', moves: three(), rival: three() });
      let n = 0;
      for (; n < 400 && st().phase === 'AIMING'; n++) {
        wuxiaTable();
        wuxiaStep(st().turn === 'you' ? 1 : level);
      }
      return { won: st().phase === 'VICTORY', stuck: st().phase === 'AIMING', n };
    });
    log(`${LEVELS[level]}: ${(100 * avg(games.map((g) => +g.won))).toFixed(0)}% won, ${games.filter((g) => g.stuck).length} stuck, ${avg(games.map((g) => g.n)).toFixed(0)} shots a match`);
    usage();
  }
}

// ── Wuxia online ────────────────────────────────────────────────────
interface PvpLog {
  winner: Seat | null; // null: still going after 300 shots
  shooter: Seat; // who had the first turn
  moves: [MoveId[], MoveId[]];
  used: Partial<Record<MoveId | 'plain', [n: number, pots: number, damage: number]>>;
  turns: number;
  own: number; // turns the winner had
  scratches: number;
  racks: number;
  left: number; // health the winner has left
  longest: number; // seconds the balls rolled, at most
}

/** One match between two equal players, by the rules the room uses. */
function pvpMatch(n: number): PvpLog {
  seed(n);
  const pool = PVP_POOL.map((id) => ({ id, at: Math.random() })).sort((a, b) => a.at - b.at).map((m) => m.id);
  const banned = pool.pop()!;
  const order = env.DRAFT ? (env.DRAFT.split(',') as MoveId[]).filter((id) => id !== banned) : pool;
  const first: Seat = Math.random() < 0.5 ? 0 : 1; // picks first, so shoots second
  const drafted = [0, 1].map((k) => order.filter((_, i) => i % 2 === k).slice(0, PVP.moves));
  const shooter = other(first);
  let d = startDuel(first ? [drafted[1], drafted[0]] : [drafted[0], drafted[1]], shooter);
  const [qiFirst = 0, qiSecond = 0] = env.QI?.split(',').map(Number) ?? [];
  d = { ...d, qi: shooter ? [qiSecond, qiFirst] : [qiFirst, qiSecond] };
  st().newRun('wuxia', 1, 'chalked', 0, { game: 'duel', moves: d.moves[0], rival: d.moves[1] });
  const out: PvpLog = { winner: null, shooter, moves: d.moves, used: {}, turns: 0, own: 0, scratches: 0, racks: 0, left: 0, longest: 0 };
  let rack = true;
  for (let k = 0; k < 300 && out.winner === null; k++) {
    if (rack) {
      const at = layoutRack(st().runBalls);
      world.balls = [makeBall(0, HEAD_SPOT.x, HEAD_SPOT.y), ...st().runBalls.map((b) => makeBall(b.id, at.get(b.id)!.x, at.get(b.id)!.y))];
      out.racks++;
    }
    const cue = world.cue()!;
    const ids = world.objectBalls().map((b) => b.id);
    useGameStore.setState({ isBreak: d.isBreak, tableIds: ids }); // all the bot looks at
    if (d.ballInHand) Object.assign(cue, bot.spot((x, y) => bot.lookFrom(x, y, ids)), { onTable: true });
    const thought = bot.considerMoves(1, d.moves[d.up].filter((id) => canUse(d, id)));
    let r = thought.next();
    while (!r.done) r = thought.next();
    const plan = r.value;
    const shot = plan ? plan.shot && bot.wobble(plan.shot) : bot.wobble(bot.choosePot(1, ids));
    const { dx, dy, power } = shot ?? { dx: 1, dy: 0, power: 0 };
    world.beginShot(dx, dy, power, { x: 0, y: 0 }, { ...defaultMods(), powerMultiplier: d.isBreak ? BREAK_POWER : 1, magneticPocketId: plan?.pocket ?? null, wuxia: plan ? { move: plan.move, path: plan.path, tilt: plan.tilt, seed: Math.floor(Math.random() * 1e9) } : undefined }, infoFor);
    for (let i = 0; i < 60 * 40 && !world.isSettled(); i++) world.tick();
    world.events = [];
    const { pots, scratch } = world.telemetry;
    if (scratch) cue.onTable = false;
    const { turn } = d;
    const ruling = settlePvp(plan ? useMove(d, plan.move) : d, { potted: pots.length, scratch, move: plan?.move, left: world.objectBalls().length });
    const u = (out.used[plan?.move ?? 'plain'] ??= [0, 0, 0]);
    u[0]++;
    u[1] += pots.length;
    u[2] += scratch ? -ruling.damage : ruling.damage;
    out.longest = Math.max(out.longest, world.time);
    if (scratch) out.scratches++;
    d = ruling.duel;
    rack = ruling.rerack;
    if (ruling.winner !== null) Object.assign(out, { winner: ruling.winner, turns: turn, own: ruling.winner === shooter ? Math.ceil(turn / 2) : Math.floor(turn / 2), left: d.health[ruling.winner] });
  }
  return out;
}

function pvpReport(all: PvpLog[]) {
  const done = all.filter((g) => g.winner !== null);
  const pct = (a: boolean[]) => {
    const p = avg(a.map(Number));
    return `${(100 * p).toFixed(1)}% ±${(196 * Math.sqrt((p * (1 - p)) / (a.length || 1))).toFixed(1)}`; // 95% sure
  };
  const mid = (a: number[], at: number) => a.sort((x, y) => x - y)[Math.floor((a.length - 1) * at)];
  const turns = done.map((g) => g.turns);
  log(`${all.length} matches, aim error ${sigma}°, ${env.DRAFT ? `drafted in the order ${env.DRAFT}` : 'drafted at random'}${env.QI ? `, Qi ${env.QI}` : ''}${env.COST ? `, ${env.COST}` : ''}, ${all.length - done.length} stuck`);
  log(`first shooter wins ${pct(done.map((g) => g.winner === g.shooter))}`);
  log(`turns: middle ${mid(turns, 0.5)}, 1 in 10 under ${mid(turns, 0.1)}, 1 in 10 over ${mid(turns, 0.9)}, ${Math.min(...turns)} to ${Math.max(...turns)}; sudden death in ${pct(done.map((g) => g.turns >= PVP.sudden))}`);
  log(`over before the winner's third turn: ${done.filter((g) => g.own < 3).length}; winner's turns: middle ${mid(done.map((g) => g.own), 0.5)}, fewest ${Math.min(...done.map((g) => g.own))}`);
  log(`winner's health left ${avg(done.map((g) => g.left)).toFixed(1)}, racks ${avg(done.map((g) => g.racks)).toFixed(1)}, scratches ${avg(done.map((g) => g.scratches)).toFixed(1)}, longest shot ${Math.max(...all.map((g) => g.longest)).toFixed(1)} s`);
  log('move       wins when owned   used a match   pots   damage a use   a Qi');
  for (const id of [...PVP_POOL, 'plain'] as const) {
    const [n, pots, damage] = [0, 1, 2].map((i) => done.reduce((a, g) => a + (g.used[id]?.[i] ?? 0), 0));
    const own = id === 'plain' ? [] : done.flatMap((g) => g.moves.flatMap((m, seat) => (m.includes(id) ? [g.winner === seat] : [])));
    const each = (v: number) => (n ? (v / n).toFixed(1) : '-');
    log(`${id.padEnd(10)} ${(own.length ? pct(own) : '').padEnd(17)} ${(n / (own.length || done.length)).toFixed(2).padEnd(14)} ${each(pots).padEnd(6)} ${each(damage).padEnd(14)} ${id === 'plain' ? '' : each(damage / MOVE_BY_ID[id].cost)}`);
  }
}

/** Every match has its own seed, so they are shared out over the cores and come out the same. */
async function wuxiaPvp(count: number, from: number) {
  const { process } = globalThis as any;
  const { Worker, isMainThread, parentPort, workerData } = process.getBuiltinModule('node:worker_threads');
  const play = (k: number, of: number) => Array.from({ length: count }, (_, i) => i).filter((i) => i % of === k).map((i) => pvpMatch(from + i));
  if (!isMainThread) return parentPort.postMessage(play(workerData.k, workerData.of));
  const of = Math.min(count, Math.max(1, process.getBuiltinModule('node:os').availableParallelism() - 4));
  const parts = await Promise.all(Array.from({ length: of }, (_, k) => new Promise<PvpLog[]>((done, fail) => new Worker(new URL(import.meta.url), { argv: process.argv.slice(2), workerData: { k, of } }).once('message', done).once('error', fail))));
  pvpReport(parts.flat());
}

// ── Shopping ────────────────────────────────────────────────────────
/** How much the bot wants each thing, from the `items` report. Anything not listed is 1. */
const WANT: Record<string, number> = {
  corner_lover: 3, laser_sight: 2.2, heavy_felt: 1.8, velvet_cue: 1.8, chameleon_chalk: 1.3, house_painter: 1.2,
  stripe_fever: 2.5, solid_surge: 2, snowball: 1.4, solid_gold: 0.8, rail_tax: 2, clean_sweep: 2, dial_in: 1.8, magnetic_pocket: 1.4, suit_flip: 1.2, respray: 1.2, racing_stripe: 1.2, heavy_cue: 1.3, power_break: 1.3,
  cloud_nine: 3.6, underdog: 2.8, elevator_shoes: 1.8, solid_ground: 1.2, double_or_nothing: 2, last_call: 1.3, small_fry: 1.1, lucky_seven: 0.8, lowballing: 1.2, hold_my_beer: 0.6,
  mulligan_chalk: 0.5, wild_eight: 0.5, bridge_shot: 0.7,
  trophy_shelf: 1.6, encore: 2.5, full_house: 3, high_stakes: 2.5,
};
const FINISH_WANT: Record<Finish, number> = { foil: 1.2, shiny: 1.5, shadow: 1.2 };
const want = (id: string, finish?: Finish) => (WANT[id] ?? 1) * (finish ? FINISH_WANT[finish] : 1) + (finish === 'shiny' ? 3 : finish === 'foil' ? 0.5 : 0);

function shop() {
  for (let guard = 0; guard < 12; guard++) {
    const s = st();
    const sh = s.shop!;
    const owned = [...s.deck, ...s.hand, ...s.discard];
    const offers = [
      ...sh.relics.map((o, i) => ({ v: want(o.relicId, o.finish) * 1.6, price: shopPrice(o.price, s.relics), ok: !o.sold && hasRelicRoom(s, o.finish, o.relicId), buy: () => st().buyRelic(i) })),
      // Chalk limits how many cards a shot can use, so each further good one matters less
      ...sh.cards.map((o, i) => ({ v: want(o.cardId, o.finish) * (owned.length < 7 ? 1 : 0.5), price: shopPrice(o.price, s.relics), ok: !o.sold && !UNUSED.includes(o.cardId), buy: () => st().buyCard(i) })),
      { v: sh.modifier.modifier === 'gold' || sh.modifier.modifier === 'glass' ? 0.7 : 0, price: shopPrice(sh.modifier.price, s.relics), ok: !sh.modifier.sold && s.runBalls.some((b) => !b.modifier), buy: () => st().buyModifier(pick(st().runBalls.filter((b) => !b.modifier)).id) },
      // the highest stripe turns solid: same base, one more mult
      { v: 1, price: shopPrice(PRICES.repaint, s.relics), ok: !sh.repaintUsed && s.runBalls.some((b) => b.suit === 'stripe'), buy: () => st().repaint(s.runBalls.filter((b) => b.suit === 'stripe').reduce((a, b) => (b.number > a.number ? b : a)).id, 'respray') },
    ].filter((o) => o.ok && o.price <= s.chips && o.v >= 0.6).sort((a, b) => b.v - a.v);
    // full slots: trade the weakest relic for something clearly better
    const weakest = s.relics.map((id, i) => ({ i, v: want(id, s.relicFinishes[id]) * 1.6 })).filter(({ i }) => !shelfInUse(s, i)).sort((a, b) => a.v - b.v)[0];
    const better = hasRelicRoom(s) ? undefined : sh.relics.find((o) => !o.sold && !hasRelicRoom(s, o.finish, o.relicId) && want(o.relicId, o.finish) * 1.6 > weakest.v * 1.4 && shopPrice(o.price, s.relics) <= s.chips);
    if (better) st().sellRelic(weakest.i);
    else if (offers.length) offers[0].buy();
    else if (s.chips >= shopPrice(PRICES.reroll + sh.rerolls, s.relics) + 8) st().reroll();
    else break;
  }
}

// ── Reports ─────────────────────────────────────────────────────────
const log = (...a: unknown[]) => console.log(...a);
const avg = (a: number[]) => a.reduce((x, y) => x + y, 0) / (a.length || 1);

interface RackLog {
  score: number;
  won: boolean;
  chips: number;
  shotsLeft: number;
  devil: number;
  boss: string | null;
}

/** `deal` puts the same offer on the table before every rack and signs it; null turns every offer down. */
function playRun(n: number, mode: Mode = 'chalked', level: Level = 0, deal?: string | null, stakes: Stakes = level): RackLog[] {
  seed(n);
  st().newRun(mode, level, rules, stakes);
  if (START.length) useGameStore.setState({ relics: START.filter((id) => RELIC_BY_ID[id]), deck: [...st().deck, ...START.filter((id) => CARD_BY_ID[id]).map((cardId) => ({ uid: `s${cardId}`, cardId }))] });
  const out: RackLog[] = [];
  for (let guard = 0; guard < 800; guard++) {
    syncTable();
    const s = st();
    if (s.phase === 'AIMING') {
      takeShot();
      const e = st();
      if (e.phase !== 'AIMING') out.push({ score: e.currentScore, won: e.phase !== 'GAME_OVER', chips: e.chips, shotsLeft: e.shotsLeft, devil: devils(e)?.currentScore ?? 0, boss: s.activeBoss });
    } else if (s.phase === 'DEAL') {
      if (deal) useGameStore.setState({ deal });
      s.answerDeal(deal === undefined ? Math.random() < 0.5 : !!deal);
    }
    else if (s.phase === 'VENUE_CLEAR') s.continueFromVenue();
    else if (s.phase === 'SHOP') {
      shop();
      st().leaveShop();
    } else if (s.phase === 'VICTORY') s.goEndless();
    else break;
  }
  return out;
}

/** Share of runs that won the Grand Final, and how far those got in endless. */
function wins(all: RackLog[][]) {
  const won = all.filter((r) => r[11]?.won);
  return `${((100 * won.length) / all.length).toFixed(1)}% won, then ${avg(won.map((r) => r.filter((x) => x.won).length - 12)).toFixed(1)} racks of endless`;
}

function runs(count: number, from: number) {
  const all = Array.from({ length: count }, (_, i) => playRun(from + i));
  log(`${count} runs, aim error ${sigma}°: ${wins(all)}`);
  TARGET_SCORES.flat().forEach((target, i) => {
    const r = all.flatMap((run) => run[i] ?? []);
    if (!r.length) return;
    const median = r.map((x) => x.score).sort((a, b) => a - b)[r.length >> 1];
    log(`rack ${i + 1}: target ${target}, reached ${((100 * r.length) / count).toFixed(0)}%, cleared ${(100 * avg(r.map((x) => +x.won))).toFixed(0)}%, median ${median}, shots left ${avg(r.map((x) => x.shotsLeft)).toFixed(1)}, chips $${avg(r.map((x) => x.chips)).toFixed(0)}`);
  });
  for (const b of BOSSES) {
    log(`${b.name}, as boss 1 to 4: cleared ${[2, 5, 8, 11].map((i) => all.flatMap((run) => (run[i]?.boss === b.id ? [+run[i].won] : []))).map((w) => `${(100 * avg(w)).toFixed(0)}% of ${w.length}`).join(', ')}`);
  }
}

function duels(count: number, from: number) {
  const mid = (a: number[]) => a.sort((x, y) => x - y)[a.length >> 1];
  for (const stakes of [0, 1, 2] as const) for (const level of [0, 1, 2] as const) {
    if (env.CELL && env.CELL !== `${stakes},${level}`) continue;
    const all = Array.from({ length: count }, (_, i) => playRun(from + i, 'devil', level, undefined, stakes));
    log(`${STAKES[stakes]}, ${LEVELS[level]}, ${rules} rules, aim error ${sigma}°: ${wins(all)}`);
    for (let i = 0; i < 12; i++) {
      const r = all.flatMap((run) => run[i] ?? []);
      if (r.length) log(`  rack ${i + 1}: reached ${((100 * r.length) / count).toFixed(0)}%, won ${(100 * avg(r.map((x) => +x.won))).toFixed(0)}%, median ${mid(r.map((x) => x.score))} against ${mid(r.map((x) => x.devil))}, chips $${avg(r.map((x) => x.chips)).toFixed(0)}`);
    }
  }
}

function deals(count: number, from: number) {
  for (const deal of [null, ...DEALS.map((d) => d.id)]) {
    const all = Array.from({ length: count }, (_, i) => playRun(from + i, 'devil', 2, deal));
    log(`${(deal ?? 'no deals').padEnd(14)} ${avg(all.map((r) => r.slice(0, 12).filter((x) => x.won).length)).toFixed(1)} racks, ${wins(all)}`);
  }
}

function classics(count: number, from: number) {
  for (const level of [0, 1, 2] as const) {
    const games = Array.from({ length: count }, (_, i) => {
      seed(from + i);
      st().newRun('classic', level);
      syncTable();
      const shots: ReturnType<typeof classicShot>[] = [];
      while (st().phase === 'AIMING' && shots.length < 300) shots.push(classicShot());
      const visits = shots.reduce<number[]>((a, x, k) => (x.you ? a : k && !shots[k - 1].you ? [...a.slice(0, -1), a.at(-1)! + 1] : [...a, 1]), []);
      return { won: st().phase === 'VICTORY', stuck: st().phase === 'AIMING', shots, longest: Math.max(0, ...visits), sank8: st().classic.call.includes('but') || st().classic.call.includes('early') };
    });
    const per = (you: boolean, f: (x: ReturnType<typeof classicShot>) => boolean) => avg(games.map((g) => g.shots.filter((x) => x.you === you && f(x)).length)).toFixed(1);
    log(`${LEVELS[level]}, aim error ${sigma}°: ${(100 * avg(games.map((g) => +g.won))).toFixed(1)}% won, ${games.filter((g) => g.stuck).length} stuck, your shots ${per(true, () => true)} (${per(true, (x) => x.foul)} fouls), bot's ${per(false, () => true)} (${per(false, (x) => x.foul)} fouls), its longest visit ${avg(games.map((g) => g.longest)).toFixed(1)}, lost on the 8 ${(100 * avg(games.map((g) => +g.sank8))).toFixed(0)}%`);
  }
}

/** One rack played out in full (no target), always the same luck for every item. */
function rackScore(n: number, setup: { cards?: CardInstance[]; relics?: string[]; finishes?: Record<string, Finish> }) {
  seed(n);
  st().newRun();
  const deck = [...st().deck, ...st().hand, ...(setup.cards ?? [])];
  useGameStore.setState({ relics: setup.relics ?? [], relicFinishes: setup.finishes ?? {}, targetScore: Infinity, deck, hand: [], chips: 20 });
  const drawn = deck.slice(-5).reverse().concat(deck.slice(0, -5));
  useGameStore.setState({ hand: drawn.slice(0, 5), deck: drawn.slice(5) });
  useGameStore.setState({ turnSnapshot: { ...st().turnSnapshot!, hand: st().hand, deck: st().deck } });
  const before = st().chips;
  while (st().phase === 'AIMING') {
    syncTable();
    takeShot();
  }
  return { score: st().currentScore, chips: st().chips - before };
}

function items(count: number, from: number) {
  const card = (cardId: string, finish?: Finish): CardInstance => ({ uid: `t${cardId}${finish ?? ''}`, cardId, finish });
  const contexts: Record<string, { cards: CardInstance[]; relics: string[] }> = {
    early: { cards: [], relics: [] },
    solid: { cards: ['solid_surge', 'snowball', 'respray'].map((c) => card(c)), relics: ['velvet_cue', 'house_painter'] },
    mid: { cards: ['stripe_fever', 'clean_sweep', 'dial_in'].map((c) => card(c)), relics: ['velvet_cue', 'house_painter'] },
  };
  for (const [ctx, c] of Object.entries(contexts)) {
    let plain: { score: number; chips: number } | undefined; // the first test: the same rack with nothing added
    const test = (name: string, cards: CardInstance[], relics: string[], finishes: Record<string, Finish> = {}) => {
      const r = Array.from({ length: count }, (_, i) => rackScore(from + i, { cards: [...c.cards, ...cards], relics: [...c.relics, ...relics], finishes }));
      const score = avg(r.map((x) => x.score));
      const chips = avg(r.map((x) => x.chips));
      plain ??= { score, chips };
      log(`${ctx} ${name.padEnd(18)} ${((100 * score) / plain.score - 100).toFixed(1).padStart(6)}% score, $${(chips - plain.chips).toFixed(1)}`);
    };
    test('nothing', [], []);
    for (const r of RELICS) if (!c.relics.includes(r.id) && wanted(r.id)) test(r.id, [], [r.id]);
    for (const d of CARDS) if (!UNUSED.includes(d.id) && wanted(d.id)) test(d.id, [card(d.id)], []);
    if (!ONLY.length) for (const f of FINISHES) {
      test(`relic:${f.id}`, [], ['high_roller'], { high_roller: f.id });
      test(`card:${f.id}`, [card('mulligan_chalk', f.id)], []);
    }
  }
}

// try other targets (12 numbers) or costs without touching the game
env.COST?.split(',').forEach((v) => (MOVE_BY_ID[v.split(':')[0] as MoveId].cost = Number(v.split(':')[1])));
env.TARGETS?.split(',').forEach((v, i) => (TARGET_SCORES[Math.floor(i / RACKS_PER_VENUE)][i % RACKS_PER_VENUE] = Number(v)));
const [mode, count = mode === 'items' ? '40' : '200', err = '0.6', from = '1', rules = 'chalked'] = (globalThis as any).process.argv.slice(2) as [string, string, string, string, Rules];
sigma = Number(err);
if (mode === 'items') items(Number(count), Number(from));
else if (mode === 'duel') duels(Number(count), Number(from));
else if (mode === 'deals') deals(Number(count), Number(from));
else if (mode === 'classic') classics(Number(count), Number(from));
else if (mode === 'trial') trials(Number(count), Number(from));
else if (mode === 'wuxia-duel') wuxiaDuels(Number(count), Number(from));
else if (mode === 'wuxia-pvp') void wuxiaPvp(Number(count), Number(from));
else runs(Number(count), Number(from));
