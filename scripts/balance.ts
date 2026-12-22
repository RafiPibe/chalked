/**
 * Balance bot: plays whole runs on the real store and physics, with human-sized aiming error.
 *   npm run balance -- runs 400 0.6      win rate and score per rack, for an aim error in degrees (0.3 sharp, 0.6 decent, 1.2 casual)
 *   npm run balance -- items 40 0.6      what each card, relic and finish adds to a rack's score (slow; 400+ for steady numbers)
 *   TARGETS=300,700,... npm run balance  try 12 other target scores
 */
import { BALL_R, HEAD_SPOT, MAX_SHOT_SPEED, PRICES, POCKETS, RACKS_PER_VENUE, SCORE, SIDE_MOUTH, TABLE_H, TABLE_W, TARGET_SCORES } from '../src/game/config';
import { cardCost, CARDS, FINISHES, RELICS, shopPrice } from '../src/game/content';
import { aimedPocket, defaultMods, layoutRack, makeBall, PhysicsWorld, predictAim } from '../src/game/physics';
import { scoreShot } from '../src/game/scoring';
import { applyBallTransform, isMutated, suitFlip } from '../src/game/transforms';
import type { CardInstance, Finish, Ident, PottedBall, ScoringInput } from '../src/game/types';
import { effectiveOf, hasRelicRoom, useGameStore } from '../src/store/gameStore';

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
const gauss = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());
const pick = <T>(a: T[]) => a[Math.floor(Math.random() * a.length)];
/** Chance that a normal error stays within `t` standard deviations. */
const within = (t: number) => Math.tanh((t * 2) / Math.sqrt(2 * Math.PI) * 1.05);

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
const infoFor = (id: number) => {
  const r = effectiveOf(st(), id)!;
  return { ...r.eff, modifier: r.ball.modifier, isMutated: r.mutated };
};

// ── Reading the table ───────────────────────────────────────────────
interface Shot {
  ballId: number;
  pocket: number;
  dx: number;
  dy: number;
  power: number;
  p: number; // chance to pot
  pMagnet: number;
}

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

const aimError = () => (st().relics.includes('laser_sight') ? sigma * 0.65 : sigma); // seeing the whole path helps
const speedFor = (dist: number, end = 0) => Math.sqrt(end * end + 110 * dist) + 0.42 * dist;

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

const fakePot = (id: number, who: Ident, pocketId: number, mutated: boolean): PottedBall => ({
  id, ...who, modifier: st().runBalls.find((b) => b.id === id)?.modifier ?? null, isMutated: mutated, pocketId, pocketType: POCKETS[pocketId].type,
  order: 0, time: 0, bankShot: false, cleanPocket: true, comboLinks: 0, cushionHits: 0, earlyEight: false, x: 0, y: 0,
});

// ── Choosing cards and a shot ───────────────────────────────────────
interface Plan {
  value: number;
  shot: Shot | null;
  cards: CardInstance[];
  wash?: 'solid' | 'stripe';
}
const ON_BALL = ['suit_flip', 'bump_up', 'drop_and_cash', 'dial_in', 'wild_eight'];
const UNUSED = ['mirror_ball', 'ghost_ball']; // the bot has no plan for these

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
    if (ball.suit !== wash) ball = { ...ball, ...suitFlip(ball) };
    changed.push(ball.id);
  }
  const lone = world.objectBalls().every((b) => b.id === shot.ballId || infoFor(b.id).suit === 'eight');
  const early = ball.suit === 'eight' && !lone;
  if (early && !ids.includes('early_eight')) return -1;
  const input: ScoringInput = {
    pots: [{ ...fakePot(ball.id, { number: ball.number, suit: ball.suit, plus: ball.plus }, shot.pocket, isMutated(run, ball)), earlyEight: early }],
    totalCushionHits: 3, totalCollisions: 3, scratch: false, earlyEightPotted: early,
    played: ids, relics: s.relics,
    finishes: [...cards.map((c) => ({ finish: c.finish, name: '' })), ...s.relics.map((id) => ({ finish: s.relicFinishes[id], name: '' }))].flatMap((f) => (f.finish ? [{ finish: f.finish, name: '' }] : [])),
    streak: s.rackRunStreak, pottedNumbers: s.pottedNumbers, glassPolishUsed: s.glassPolishUsed, transformedIds: changed,
    lastShot: !s.isBreak && s.shotsLeft === 1, coinHeads: false,
  };
  const r = scoreShot(input);
  // a longer run pays again on later shots, if the next number is still up
  const next = world.objectBalls().some((b) => b.id !== shot.ballId && infoFor(b.id).number === ball.number + 1);
  const later = next ? r.base * SCORE.runStep * r.nextStreak.rackRunSequence.length * 0.35 : 0;
  const p = ids.includes('magnetic_pocket') ? shot.pMagnet : shot.p;
  const coin = ids.includes('double_or_nothing') ? 1.5 : 1;
  return p * (r.total * coin + later + r.chips * 12) * (ids.includes('mulligan_chalk') ? 1.04 : 1);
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
  const any = world.objectBalls().find((b) => infoFor(b.id).suit !== 'eight');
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

function play(p: Plan) {
  for (const c of p.cards) {
    if (!st().playCard(c.uid)) continue;
    const kind = st().targeting?.kind;
    if (kind === 'balls') {
      if (st().pickTarget(p.shot!.ballId) && st().targeting) st().confirmTargeting();
    } else if (kind === 'choice') st().chooseWash(p.wash!);
    else if (kind === 'pocket') st().choosePocket(p.shot!.pocket);
    if (st().targeting) st().cancelTargeting();
  }
}

function takeShot() {
  const cue = world.cue()!;
  if (st().ballInHand) {
    let best = { v: -1, x: cue.x, y: cue.y };
    for (let i = 0; i < 40; i++) {
      const x = BALL_R + Math.random() * (TABLE_W - 2 * BALL_R);
      const y = BALL_R + Math.random() * (TABLE_H - 2 * BALL_R);
      if (!world.isClear(x, y, 0)) continue;
      const v = plan(x, y, false).value;
      if (v > best.v) best = { v, x, y };
    }
    Object.assign(cue, { x: best.x, y: best.y });
    st().setBallInHand(false);
  }
  for (const c of st().hand.filter((h) => h.cardId === 'chalk_reserve')) st().playCard(c.uid);
  const racked = st().isBreak;
  let p: Plan = racked ? { value: 0, shot: null, cards: luckyCards() } : plan(cue.x, cue.y);
  let aim = p.shot;
  if (!aim) {
    p = { ...p, cards: luckyCards() };
    // full power at the pack, or a firm hit at the nearest ball
    const t = world.objectBalls().reduce((a, b) => (Math.hypot(a.x - cue.x, a.y - cue.y) < Math.hypot(b.x - cue.x, b.y - cue.y) ? a : b));
    aim = { ballId: t.id, pocket: 0, dx: t.x - cue.x, dy: t.y - cue.y, power: racked ? 1 : 0.7, p: 0, pMagnet: 0 };
  }
  play(p);
  const a = Math.atan2(aim.dy, aim.dx) + (gauss() * aimError() * Math.PI) / 180;
  const dx = Math.cos(a);
  const dy = Math.sin(a);
  const power = Math.min(1, aim.power * (1 + gauss() * 0.08));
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

// ── Shopping ────────────────────────────────────────────────────────
/** How much the bot wants each thing, from the `items` report. Anything not listed is 1. */
const WANT: Record<string, number> = {
  corner_lover: 3, laser_sight: 2.2, heavy_felt: 1.8, velvet_cue: 1.8, chameleon_chalk: 1.3, house_painter: 1.2,
  stripe_fever: 2.5, solid_surge: 2, rail_tax: 2, clean_sweep: 2, dial_in: 1.8, magnetic_pocket: 1.4, suit_flip: 1.2, heavy_cue: 1.3, power_break: 1.3,
  cloud_nine: 3.6, double_or_nothing: 2, last_call: 1.3, small_fry: 1.1, lucky_seven: 0.8, lowballing: 1.2, hold_my_beer: 0.6,
  mulligan_chalk: 0.5, wild_eight: 0.5, bridge_shot: 0.7,
};
const FINISH_WANT: Record<Finish, number> = { foil: 1.2, shiny: 1.5, shadow: 1.2 };
const want = (id: string, finish?: Finish) => (WANT[id] ?? 1) * (finish ? FINISH_WANT[finish] : 1) + (finish === 'shiny' ? 3 : finish === 'foil' ? 0.5 : 0);

function shop() {
  for (let guard = 0; guard < 12; guard++) {
    const s = st();
    const sh = s.shop!;
    const owned = [...s.deck, ...s.hand, ...s.discard];
    const offers = [
      ...sh.relics.map((o, i) => ({ v: want(o.relicId, o.finish) * 1.6, price: shopPrice(o.price, s.relics), ok: !o.sold && hasRelicRoom(s, o.finish), buy: () => st().buyRelic(i) })),
      // Chalk limits how many cards a shot can use, so each further good one matters less
      ...sh.cards.map((o, i) => ({ v: want(o.cardId, o.finish) * (owned.length < 7 ? 1 : 0.5), price: shopPrice(o.price, s.relics), ok: !o.sold && !UNUSED.includes(o.cardId), buy: () => st().buyCard(i) })),
      { v: sh.modifier.modifier === 'gold' || sh.modifier.modifier === 'glass' ? 0.7 : 0, price: shopPrice(sh.modifier.price, s.relics), ok: !sh.modifier.sold && s.runBalls.some((b) => !b.modifier), buy: () => st().buyModifier(pick(st().runBalls.filter((b) => !b.modifier)).id) },
    ].filter((o) => o.ok && o.price <= s.chips && o.v >= 0.6).sort((a, b) => b.v - a.v);
    // full slots: trade the weakest relic for something clearly better
    const weakest = s.relics.map((id, i) => ({ i, v: want(id, s.relicFinishes[id]) * 1.6 })).sort((a, b) => a.v - b.v)[0];
    const better = hasRelicRoom(s) ? undefined : sh.relics.find((o) => !o.sold && want(o.relicId, o.finish) * 1.6 > weakest.v * 1.4 && shopPrice(o.price, s.relics) <= s.chips);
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
}

function playRun(n: number): RackLog[] {
  seed(n);
  st().newRun();
  const out: RackLog[] = [];
  for (let guard = 0; guard < 400; guard++) {
    syncTable();
    const s = st();
    if (s.phase === 'AIMING') {
      takeShot();
      const e = st();
      if (e.phase !== 'AIMING') out.push({ score: e.currentScore, won: e.phase !== 'GAME_OVER', chips: e.chips, shotsLeft: e.shotsLeft });
    } else if (s.phase === 'VENUE_CLEAR') s.continueFromVenue();
    else if (s.phase === 'SHOP') {
      shop();
      st().leaveShop();
    } else break;
  }
  return out;
}

function runs(count: number, from: number) {
  const all = Array.from({ length: count }, (_, i) => playRun(from + i));
  log(`${count} runs, aim error ${sigma}°: ${((100 * all.filter((r) => r.length === 12 && r[11].won).length) / count).toFixed(1)}% won`);
  TARGET_SCORES.flat().forEach((target, i) => {
    const r = all.flatMap((run) => run[i] ?? []);
    if (!r.length) return;
    const median = r.map((x) => x.score).sort((a, b) => a - b)[r.length >> 1];
    log(`rack ${i + 1}: target ${target}, reached ${((100 * r.length) / count).toFixed(0)}%, cleared ${(100 * avg(r.map((x) => +x.won))).toFixed(0)}%, median ${median}, shots left ${avg(r.map((x) => x.shotsLeft)).toFixed(1)}, chips $${avg(r.map((x) => x.chips)).toFixed(0)}`);
  });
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
const [mode, count = mode === 'items' ? '40' : '200', err = '0.6', from = '1'] = (globalThis as any).process.argv.slice(2) as string[];
sigma = Number(err);
if (mode === 'items') items(Number(count), Number(from));
else runs(Number(count), Number(from));
