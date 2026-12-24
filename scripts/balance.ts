/**
 * Balance bot: plays whole runs on the real store and physics, with human-sized aiming error.
 *   npm run balance -- runs 400 0.6      win rate and score per rack, for an aim error in degrees (0.3 sharp, 0.6 decent, 1.2 casual)
 *   npm run balance -- items 40 0.6      what each card, relic and finish adds to a rack's score (slow; 400+ for steady numbers)
 *   npm run balance -- duel 200 0.6      the same runs against the Devil, on Easy, Normal and Hard
 *   npm run balance -- duel 200 0.6 1 classic   and by Classic rules (solids and stripes, go again)
 *   npm run balance -- deals 100 0.6     Hard again, signing the same deal before every rack, one deal at a time
 *   npm run balance -- classic 200 0.6   plain 8-ball against each bot
 *   TARGETS=300,700,... npm run balance  try 12 other target scores
 */
import { createBot, infoFor, UNUSED } from '../src/game/bot';
import { CLASSIC_AIM, devilAt, HEAD_SPOT, PRICES, RACKS_PER_VENUE, TARGET_SCORES } from '../src/game/config';
import { BOSSES, CARDS, DEALS, FINISHES, LEVELS, RELICS, shopPrice } from '../src/game/content';
import { legalBalls, otherGroup } from '../src/game/classic';
import { aimedPocket, defaultMods, layoutRack, makeBall, PhysicsWorld, predictAim } from '../src/game/physics';
import type { CardInstance, Finish, Level, Mode, Rules } from '../src/game/types';
import { devils, globalRack, hasRelicRoom, shelfInUse, useGameStore } from '../src/store/gameStore';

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
  if (st().turn === 'bot') return st().mode === 'classic' ? CLASSIC_AIM[st().level] : devilAt(st().level, globalRack(st())).aim;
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
  const p = bot.choose();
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

// ── Shopping ────────────────────────────────────────────────────────
/** How much the bot wants each thing, from the `items` report. Anything not listed is 1. */
const WANT: Record<string, number> = {
  corner_lover: 3, laser_sight: 2.2, heavy_felt: 1.8, velvet_cue: 1.8, chameleon_chalk: 1.3, house_painter: 1.2,
  stripe_fever: 2.5, solid_surge: 2, snowball: 1.4, solid_gold: 0.8, rail_tax: 2, clean_sweep: 2, dial_in: 1.8, magnetic_pocket: 1.4, suit_flip: 1.2, heavy_cue: 1.3, power_break: 1.3,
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
function playRun(n: number, mode: Mode = 'chalked', level: Level = 0, deal?: string | null): RackLog[] {
  seed(n);
  st().newRun(mode, level, rules);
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
  for (const level of [0, 1, 2] as const) {
    const all = Array.from({ length: count }, (_, i) => playRun(from + i, 'devil', level));
    log(`${LEVELS[level]}, ${rules} rules, aim error ${sigma}°: ${wins(all)}`);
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
    for (const r of RELICS) if (!c.relics.includes(r.id)) test(r.id, [], [r.id]);
    for (const d of CARDS) if (!UNUSED.includes(d.id)) test(d.id, [card(d.id)], []);
    for (const f of FINISHES) {
      test(`relic:${f.id}`, [], ['high_roller'], { high_roller: f.id });
      test(`card:${f.id}`, [card('mulligan_chalk', f.id)], []);
    }
  }
}

const env = (globalThis as any).process.env as Record<string, string | undefined>;
// try other targets (12 numbers) without touching config
env.TARGETS?.split(',').forEach((v, i) => (TARGET_SCORES[Math.floor(i / RACKS_PER_VENUE)][i % RACKS_PER_VENUE] = Number(v)));
const [mode, count = mode === 'items' ? '40' : '200', err = '0.6', from = '1', rules = 'chalked'] = (globalThis as any).process.argv.slice(2) as [string, string, string, string, Rules];
sigma = Number(err);
if (mode === 'items') items(Number(count), Number(from));
else if (mode === 'duel') duels(Number(count), Number(from));
else if (mode === 'deals') deals(Number(count), Number(from));
else if (mode === 'classic') classics(Number(count), Number(from));
else runs(Number(count), Number(from));
