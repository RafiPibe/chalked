import { create } from 'zustand';
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware';
import {
  BASE_CHALK,
  devilAt,
  DUEL_CHIPS,
  DUEL_SHOTS,
  HAND_SIZE,
  LOAN_START,
  MAX_RELICS,
  PRICES,
  RACK_CHIPS_BASE,
  RACK_CHIPS_PER_SHOT,
  RACKS_PER_VENUE,
  SHOTS_PER_RACK,
  suitForNumber,
  TABLE_CLEAR_BONUS,
  TARGET_SCORES,
  targetFor,
  VENUES,
} from '../game/config';
import { judge, judgeDuel, otherGroup, pays, type Group, type Ruling } from '../game/classic';
import { BOSSES, CARD_BY_ID, cardCost, CARDS, DEALS, devilDeck, FINISH_BY_ID, FINISHES, MODIFIERS, RELIC_BY_ID, RELICS, shopPrice, STARTER_DECK } from '../game/content';
import { defaultMods, shuffle } from '../game/physics';
import { EMPTY_STREAK, scoreShot } from '../game/scoring';
import { applyBallTransform, effectiveIdent, isMutated, ident, mirrorBall, sameIdent, shiftSkipEight, suitFlip, tableWash } from '../game/transforms';
import type {
  CardInstance,
  Finish,
  HoverSnapshot,
  Level,
  Mode,
  Rules,
  Modifier,
  Phase,
  PlayedCard,
  RackPayout,
  RunBall,
  RunStreakState,
  ScoringResult,
  ShopState,
  ShotMods,
  ShotTelemetry,
  Side,
  Spin,
  TargetingState,
  TempOverrides,
} from '../game/types';

// ── Pure helpers (exported for tests) ───────────────────────────────

export function freshRunBalls(): RunBall[] {
  return Array.from({ length: 15 }, (_, i) => {
    const n = i + 1;
    const suit = suitForNumber(n);
    return { id: n, originalNumber: n, originalSuit: suit, number: n, suit, modifier: null, shatteredInVenue: false, glassHits: 0 };
  });
}

/** The part of the state a card play can touch, and what an undo snapshot restores. */
export interface TurnSlice {
  runBalls: RunBall[];
  hand: CardInstance[];
  deck: CardInstance[];
  discard: CardInstance[];
  chalk: number;
  chips: number;
  tempOverrides: TempOverrides;
  played: PlayedCard[];
}

export interface PlayContext {
  relics: string[];
  streak: RunStreakState;
  tableIds: number[];
  lockedCardUid: string | null;
}

export function drawCards(s: Pick<TurnSlice, 'hand' | 'deck' | 'discard'>, count: number) {
  let deck = s.deck.slice();
  let discard = s.discard.slice();
  const hand = s.hand.slice();
  for (let i = 0; i < count; i++) {
    if (deck.length === 0) {
      if (discard.length === 0) break;
      deck = shuffle(discard);
      discard = [];
    }
    hand.push(deck.shift()!);
  }
  return { hand, deck, discard };
}

/** Can this ball be picked for this targeting card (given picks so far)? */
export function canTarget(cardId: string, ball: RunBall | undefined, picks: number[], tableIds: number[]): boolean {
  const def = CARD_BY_ID[cardId];
  if (!ball || !def?.targeting || !tableIds.includes(ball.id)) return false;
  if (picks.includes(ball.id)) return false;
  return def.targeting.eligible ? def.targeting.eligible(ball) : true;
}

/** Too few balls on the table that this card can change. It may still be played, for its finish. */
export function playsBlank(cardId: string, runBalls: RunBall[], tableIds: number[]): boolean {
  const t = CARD_BY_ID[cardId]?.targeting;
  return t?.kind === 'balls' && runBalls.filter((b) => canTarget(cardId, b, [], tableIds)).length < t.min;
}

/** Apply one card play to a turn slice. Returns null if the play is not legal. */
export function applyPlay(s: TurnSlice, play: PlayedCard, ctx: PlayContext): TurnSlice | null {
  const def = CARD_BY_ID[play.cardId];
  const inHand = s.hand.find((c) => c.uid === play.uid);
  if (!def || !inHand || play.uid === ctx.lockedCardUid || s.chalk < cardCost(inHand)) return null;

  let next: TurnSlice = {
    ...s,
    hand: s.hand.filter((c) => c.uid !== play.uid),
    played: [...s.played, { ...play, finish: inHand.finish }],
    chalk: s.chalk - cardCost(inHand),
  };
  if (def.archetype === 'transform' && ctx.relics.includes('chameleon_chalk')) next.chips += 2;

  if (!play.targets?.length && playsBlank(play.cardId, s.runBalls, ctx.tableIds)) return next;

  const byId = (id: number) => next.runBalls.find((b) => b.id === id);
  switch (play.cardId) {
    case 'chalk_reserve': {
      next.chalk += 1;
      next = { ...next, ...drawCards(next, 1) };
      break;
    }
    case 'suit_flip':
    case 'fresh_coat':
    case 'bump_up':
    case 'drop_and_cash':
    case 'wild_eight':
    case 'dial_in': {
      const targets = play.targets ?? [];
      if (targets.length === 0) return null;
      let balls = next.runBalls;
      for (const id of targets) {
        const ball = balls.find((b) => b.id === id);
        if (!ball || !ctx.tableIds.includes(id)) return null;
        const r = applyBallTransform(play.cardId, ball, ctx.streak);
        if (!r) return null;
        balls = balls.map((b) => (b.id === id ? r.next : b));
        next.chips += r.chips;
      }
      next.runBalls = balls;
      break;
    }
    case 'mirror_ball': {
      const [t, src] = play.targets ?? [];
      const target = byId(t);
      const source = byId(src);
      if (!target || !source || t === src) return null;
      next.runBalls = next.runBalls.map((b) => (b.id === t ? mirrorBall(target, source) : b));
      break;
    }
    case 'table_wash': {
      if (!play.choice) return null;
      const onTable = next.runBalls.filter((b) => ctx.tableIds.includes(b.id)).map((b) => ({ id: b.id, number: b.number, suit: b.suit }));
      next.tempOverrides = { ...next.tempOverrides, ...tableWash(onTable, play.choice) };
      break;
    }
  }
  return next;
}

const toCard = ({ uid, cardId, finish }: PlayedCard): CardInstance => ({ uid, cardId, finish });

/** Rewind to the snapshot and re-apply the given plays in order (dropping any that became illegal). */
export function replayPlays(snapshot: TurnSlice, plays: PlayedCard[], ctx: PlayContext): TurnSlice {
  let s: TurnSlice = { ...snapshot, played: [] };
  for (const p of plays) s = applyPlay(s, p, ctx) ?? s;
  return s;
}

export function deriveShotMods(played: string[], relics: string[], boss: string | null, magneticPocket: number | null): ShotMods {
  const m = defaultMods();
  if (played.includes('heavy_cue')) m.cueMassMultiplier = 2;
  if (played.includes('ghost_ball')) m.ghostCollisionRemaining = 1;
  if (played.includes('power_break')) {
    m.powerMultiplier = 1.35;
    m.firstHitBoost = 1.25;
  }
  if (played.includes('magnetic_pocket')) m.magneticPocketId = magneticPocket;
  if (relics.includes('heavy_felt')) m.feltFrictionMultiplier *= 1.2;
  if (boss === 'slick_slate') m.feltFrictionMultiplier *= 0.65;
  return m;
}

const randInt = (a: number, b: number) => a + Math.floor(Math.random() * (b - a + 1));

/** Most stock is plain. A Shadow card would be wasted on one that is already free. */
function rollFinish(cost = 1): Finish | undefined {
  let roll = Math.random();
  const hit = FINISHES.find((f) => (roll -= f.chance) < 0)?.id;
  return hit === 'shadow' && cost === 0 ? undefined : hit;
}
type Owned = Pick<Data, 'relics' | 'relicFinishes' | 'deck' | 'hand' | 'discard'>;
const ownsShiny = (s: Owned) => [...Object.values(s.relicFinishes), ...[...s.deck, ...s.hand, ...s.discard].map((c) => c.finish)].includes('shiny');
const finishPrice = (f?: Finish) => (f ? FINISH_BY_ID[f].price : 0);

function makeShop(s: Owned): ShopState {
  // one Shiny per run: stacked ×2s would decide the game on shop luck
  let shiny = ownsShiny(s);
  const roll = (cost?: number) => {
    const finish = rollFinish(cost);
    if (finish !== 'shiny') return finish;
    if (shiny) return undefined;
    shiny = true;
    return finish;
  };
  const cards = shuffle(CARDS.filter((c) => !c.basic))
    .slice(0, 3)
    .map((c) => {
      const finish = roll(c.cost);
      const price = Math.min(PRICES.cardMax, randInt(PRICES.cardMin, PRICES.cardMax) + (c.archetype === 'transform' ? 1 : 0));
      return { cardId: c.id, finish, price: price + finishPrice(finish), sold: false };
    });
  const relics = shuffle(RELICS.filter((r) => !s.relics.includes(r.id) && (!r.rare || Math.random() < 0.25)))
    .slice(0, 2)
    .map((r) => {
      const finish = roll();
      return { relicId: r.id, finish, price: r.price + finishPrice(finish), sold: false };
    });
  const mod = MODIFIERS[randInt(0, MODIFIERS.length - 1)].id;
  return { cards, relics, modifier: { modifier: mod, price: PRICES.modifier, sold: false }, repaintUsed: false, removalUsed: false, rerolls: 0 };
}

/** Saves from before version 2 can hold Laser Sight as a card. Take the cards out and hand over the relic if there is room. */
export function laserCardToRelic(s: Data): Data {
  const keep = (c: { cardId: string }) => c.cardId !== 'laser_sight';
  const strip = <T extends TurnSlice>(t: T): T => ({ ...t, deck: t.deck.filter(keep), hand: t.hand.filter(keep), discard: t.discard.filter(keep), played: t.played.filter(keep) });
  const owned = ![...s.deck, ...s.hand, ...s.discard, ...s.played].every(keep);
  return {
    ...strip(s),
    turnSnapshot: s.turnSnapshot && strip(s.turnSnapshot),
    shop: s.shop && { ...s.shop, cards: s.shop.cards.filter(keep) },
    relics: owned && s.relics.length < MAX_RELICS ? [...s.relics, 'laser_sight'] : s.relics,
  };
}

// ── Store ───────────────────────────────────────────────────────────

export interface ShotResolution {
  result: ScoringResult;
  respotIds: number[];
  shatterIds: number[];
  ballInHand: boolean;
  phantomSwap: boolean;
}

export interface EndScoringOutcome {
  clearBonus: number;
  won: boolean;
  respawn: boolean;
}

/** What each side of a duel has of its own. On the Devil's turn his things are the live ones and yours wait on the `bench`. */
const SEAT = [
  'deck', 'hand', 'discard', 'played', 'chalk', 'chips', 'relics', 'relicFinishes', 'rackRunStreak', 'pottedNumbers', 'currentScore', 'shotsLeft',
  'glassPolishUsed', 'rackChipsEarned', 'lastShotHadEight', 'bonusChalkNext', 'pendingLock', 'lockedCardUid',
] as const;
type Seat = Pick<Data, (typeof SEAT)[number]>;

interface Data {
  mode: Mode;
  level: Level;
  turn: Side;
  bench: Seat | null; // Devil's Dealing only
  deal: string | null; // on offer, in the DEAL phase
  curse: string | null; // the deal you took, for this rack
  rules: Rules; // Devil's Dealing only
  classic: { group: Group | null; call: string; again?: boolean }; // your group (the bot has the other), what the referee last said, and whether the last shot earned another
  phase: Phase;
  venueIndex: number;
  rackIndex: number;
  targetScore: number;
  currentScore: number;
  shotsLeft: number;
  /** The first shot on a fresh rack: free (does not use a shot), and a whiff is not mocked. */
  isBreak: boolean;
  chalk: number;
  chips: number;
  deck: CardInstance[];
  hand: CardInstance[];
  discard: CardInstance[];
  played: PlayedCard[];
  lockedCardUid: string | null;
  runBalls: RunBall[];
  tempOverrides: TempOverrides;
  rackRunStreak: RunStreakState;
  relics: string[];
  relicFinishes: Record<string, Finish>; // by relic id, only the special ones
  bossTwists: string[];
  activeBoss: string | null;
  sealedPockets: number[];
  intro: 'block' | 'laugh' | 'leave' | null; // opening of a boss rack, run by the engine
  tableIds: number[];
  pottedNumbers: number[]; // scored since the balls were racked, for pairs and flushes
  pottedIds: number[]; // off the table this rack, in the order they dropped
  turnSnapshot: TurnSlice | null;
  glassPolishUsed: boolean;
  rackChipsEarned: number;
  lastShotHadEight: boolean;
  bonusChalkNext: number;
  pendingLock: boolean;
  ballInHand: boolean;
  shop: ShopState | null;
  payout: RackPayout | null;
  tableNonce: number;
  tableLoadKind: 'rack' | 'respawn';
  runScore: number;
  bestRunScore: number;
  muted: boolean;
  soundVolume: number; // 0..1
  musicVolume: number; // 0..1
  screenShake: boolean;
  spin: Spin;
  uid: number;
  hasRun: boolean;
  /** Where the run was left for the title screen, or null when none is waiting. */
  saved: Phase | null;
  // transient UI
  targeting: TargetingState | null;
  hover: HoverSnapshot | null;
  previewCardId: string | null;
  breakdown: ScoringResult | null;
  breakdownShown: number;
  flashRelic: number | null;
  coinInAir: boolean;
  inspectorOpen: boolean;
  lastClearBonus: number;
}

interface Actions {
  newRun(mode?: Mode, level?: Level, rules?: Rules): void;
  answerDeal(sign: boolean): void;
  quitToMenu(): void;
  saveAndQuit(): boolean;
  resumeRun(): void;
  recoverAfterReload(): void;
  playCard(uid: string): boolean;
  discardCard(uid: string): boolean;
  unplayCard(uid: string): void;
  clearPlayed(): void;
  pickTarget(ballId: number): boolean;
  confirmTargeting(): boolean;
  chooseWash(suit: 'solid' | 'stripe'): boolean;
  choosePocket(pocketId: number | null): boolean;
  cancelTargeting(): void;
  fireShot(aimedPocket: number): ShotMods;
  resolveShot(t: ShotTelemetry, tableIds: number[]): ShotResolution;
  endScoring(tableIds: number[]): EndScoringOutcome;
  resolveClassic(t: ShotTelemetry, tableIds: number[]): Ruling;
  continueFromVenue(): void;
  goEndless(): void;
  leaveShop(): void;
  buyCard(i: number): void;
  buyRelic(i: number): void;
  buyModifier(ballId: number): void;
  repaint(ballId: number, op: 'flip' | 'up' | 'down'): void;
  removeCard(uid: string): void;
  reroll(): void;
  sellRelic(slot: number): void;
  setTableIds(ids: number[]): void;
  addPotted(id: number): void;
  setHover(h: HoverSnapshot | null): void;
  setPreviewCard(id: string | null): void;
  setSpin(s: Spin): void;
  setBallInHand(v: boolean): void;
  setBreakdownShown(n: number): void;
  setIntro(intro: Data['intro']): void;
  setFlashRelic(i: number | null): void;
  setCoinInAir(v: boolean): void;
  toggleMute(): void;
  setSettings(patch: Partial<Pick<Data, 'muted' | 'soundVolume' | 'musicVolume' | 'screenShake'>>): void;
  toggleInspector(v?: boolean): void;
}

export type GameStore = Data & Actions;

const initialData = (): Data => ({
  mode: 'chalked',
  level: 0,
  rules: 'chalked',
  turn: 'you',
  bench: null,
  deal: null,
  curse: null,
  classic: { group: null, call: '' },
  phase: 'MENU',
  venueIndex: 0,
  rackIndex: 0,
  targetScore: TARGET_SCORES[0][0],
  currentScore: 0,
  shotsLeft: SHOTS_PER_RACK,
  isBreak: true,
  chalk: BASE_CHALK,
  chips: 0,
  deck: [],
  hand: [],
  discard: [],
  played: [],
  lockedCardUid: null,
  runBalls: freshRunBalls(),
  tempOverrides: {},
  rackRunStreak: EMPTY_STREAK,
  relics: [],
  relicFinishes: {},
  bossTwists: [],
  activeBoss: null,
  sealedPockets: [],
  intro: null,
  tableIds: [],
  pottedNumbers: [],
  pottedIds: [],
  turnSnapshot: null,
  glassPolishUsed: false,
  rackChipsEarned: 0,
  lastShotHadEight: false,
  bonusChalkNext: 0,
  pendingLock: false,
  ballInHand: false,
  shop: null,
  payout: null,
  tableNonce: 0,
  tableLoadKind: 'rack',
  runScore: 0,
  bestRunScore: 0,
  muted: false,
  soundVolume: 1,
  musicVolume: 0.5,
  screenShake: true,
  spin: { x: 0, y: 0 },
  uid: 0,
  hasRun: false,
  saved: null,
  targeting: null,
  hover: null,
  previewCardId: null,
  breakdown: null,
  breakdownShown: 0,
  flashRelic: null,
  coinInAir: false,
  inspectorOpen: false,
  lastClearBonus: 0,
});

const memory: Record<string, string> = {};
const safeStorage: StateStorage = {
  getItem: (k) => (typeof localStorage !== 'undefined' ? localStorage.getItem(k) : (memory[k] ?? null)),
  setItem: (k, v) => {
    if (typeof localStorage !== 'undefined') localStorage.setItem(k, v);
    else memory[k] = v;
  },
  removeItem: (k) => {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(k);
    else delete memory[k];
  },
};

/** Relics sell back for half their shop price, between shots or in the shop. */
export const relicSellPrice = (id: string, finish?: Finish) => Math.floor(((RELIC_BY_ID[id]?.price ?? 0) + finishPrice(finish)) / 2);
/** Every Shadow relic brings its own slot. */
export const relicSlots = (s: Pick<Data, 'relics' | 'relicFinishes'>) => MAX_RELICS + s.relics.filter((id) => s.relicFinishes[id] === 'shadow').length;
export const hasRelicRoom = (s: Pick<Data, 'relics' | 'relicFinishes'>, finish?: Finish) => finish === 'shadow' || s.relics.length < relicSlots(s);
export const canSellRelic = (s: Pick<Data, 'phase' | 'turn'>) => s.phase === 'SHOP' || (s.phase === 'AIMING' && s.turn === 'you');

/** The state with your own hand, score and relics in it, whoever's turn it is. */
export const mine = <T extends Data>(s: T): T => (s.turn === 'bot' && s.bench ? { ...s, ...s.bench } : s);
/** The Devil's side of a duel. */
export const devils = (s: Data): Seat | null => (s.turn === 'bot' ? s : s.bench);

/** Is this a duel over solids and stripes? */
export const groupDuel = (s: Pick<Data, 'mode' | 'rules'>) => s.mode === 'devil' && s.rules === 'classic';
export const groupOf = (s: Pick<Data, 'classic'>, side: Side) => (side === 'you' ? s.classic.group : otherGroup(s.classic.group));
/** How many of their own balls a side still has on the table. A card that washes the table for one shot does not count. */
export const ownLeft = (s: Pick<Data, 'classic' | 'runBalls' | 'tableIds'>, side: Side) => s.runBalls.filter((b) => b.suit === groupOf(s, side) && s.tableIds.includes(b.id)).length;
/** This side has a group and none of it is left. */
export const ranOut = (s: Pick<Data, 'classic' | 'runBalls' | 'tableIds'>, side: Side) => !!s.classic.group && !ownLeft(s, side);

/** Balls rolling, or their points being counted. */
export const inShot = (phase: Phase) => phase === 'SIMULATING' || phase === 'SCORING';
const bestOf = (s: Data) => (s.mode === 'chalked' ? Math.max(s.bestRunScore, s.runScore) : s.bestRunScore);
const spareRelics = (s: Pick<Data, 'relics'>) => RELICS.filter((r) => !r.rare && !s.relics.includes(r.id));
/** Points the Devil starts with when you owe him for a relic. */
export const loanStart = (s: Pick<Data, 'venueIndex' | 'rackIndex'>) => Math.round((targetFor(s.venueIndex, s.rackIndex) * LOAN_START) / 10) * 10;
/** A deal you could take right now. */
const rollDeal = (s: Data) =>
  shuffle(DEALS.filter((d) => (d.id === 'loan' ? hasRelicRoom(s) && spareRelics(s).length > 0 : d.id === 'gold_teeth' ? s.runBalls.filter((b) => !b.modifier && !b.shatteredInVenue).length > 2 : true)))[0].id;

export const globalRack = (s: Pick<Data, 'venueIndex' | 'rackIndex'>) => s.venueIndex * RACKS_PER_VENUE + s.rackIndex + 1;
/** The rack after this one: what the player is shopping for. */
export const nextRackOf = (s: Pick<Data, 'venueIndex' | 'rackIndex' | 'bossTwists'>) => {
  const last = s.rackIndex === RACKS_PER_VENUE - 1;
  const venue = last ? s.venueIndex + 1 : s.venueIndex;
  const rack = last ? 0 : s.rackIndex + 1;
  return { venue, rack, target: targetFor(venue, rack), boss: bossOf(s, venue, rack) };
};

/** Each venue's last rack has a boss; endless goes round the same four again. */
const bossOf = (s: Pick<Data, 'bossTwists'>, venue: number, rack: number) => (rack === RACKS_PER_VENUE - 1 ? (s.bossTwists[venue % VENUES.length] ?? null) : null);

export const venueName = (i: number) => VENUES[i] ?? `Endless ${i - VENUES.length + 1}`;

const slice = (s: Data): TurnSlice => ({
  runBalls: s.runBalls,
  hand: s.hand,
  deck: s.deck,
  discard: s.discard,
  chalk: s.chalk,
  chips: s.chips,
  tempOverrides: s.tempOverrides,
  played: s.played,
});

const ctxOf = (s: Data): PlayContext => ({ relics: s.relics, streak: s.rackRunStreak, tableIds: s.tableIds, lockedCardUid: s.lockedCardUid });

export const useGameStore = create<GameStore>()(
  persist(
    (set, get) => {
      /** Begin a turn: draw up to 5, reset Chalk, snapshot for undo. */
      const startTurn = (): Partial<Data> => {
        const s = get();
        const cursed = (id: string) => s.turn === 'you' && s.curse === id;
        const drawn = drawCards(s, Math.max(0, (cursed('gold_teeth') ? 3 : HAND_SIZE) - s.hand.length));
        let locked: string | null = null;
        if (s.pendingLock && s.activeBoss === 'tax_collector' && drawn.hand.length) locked = drawn.hand[randInt(0, drawn.hand.length - 1)].uid;
        const chalk = BASE_CHALK + s.bonusChalkNext + (s.relics.includes('high_roller') && s.chips >= 15 ? 1 : 0) - (cursed('marked_card') ? 1 : 0);
        const patch: Partial<Data> = {
          ...drawn,
          chalk,
          bonusChalkNext: 0,
          pendingLock: false,
          lockedCardUid: locked,
          played: [],
          tempOverrides: {},
          targeting: null,
          phase: 'AIMING',
        };
        const merged = { ...s, ...patch } as Data;
        patch.turnSnapshot = slice(merged);
        return patch;
      };

      const setupRack = (venueIndex: number, rackIndex: number, freshVenue: boolean) => {
        const s = get();
        let runBalls = s.runBalls;
        if (freshVenue) runBalls = runBalls.map((b) => ({ ...b, shatteredInVenue: false, glassHits: 0 }));
        const activeBoss = bossOf(s, venueIndex, rackIndex);
        // one pocket as the first boss, one more for every boss before him, up to 4; one corner always stays open, or the rack is near unwinnable
        const corners = shuffle([0, 2, 3, 5]).slice(1);
        const sealedPockets = activeBoss === 'bouncer' ? shuffle([1, 4, ...corners]).slice(0, Math.min(4, venueIndex + 1)) : [];
        const allCards = shuffle([...s.deck, ...s.hand, ...s.discard, ...s.played.map(toCard)]);
        set({
          venueIndex,
          rackIndex,
          runBalls,
          activeBoss,
          sealedPockets,
          targetScore: targetFor(venueIndex, rackIndex),
          currentScore: 0,
          shotsLeft: SHOTS_PER_RACK,
          isBreak: true,
          rackRunStreak: EMPTY_STREAK,
          pottedNumbers: [],
          glassPolishUsed: false,
          rackChipsEarned: 0,
          lastShotHadEight: false,
          pendingLock: false,
          ballInHand: false,
          deck: allCards,
          hand: [],
          discard: [],
          played: [],
          shop: null,
          payout: null,
          breakdown: null,
          tableIds: runBalls.filter((b) => !b.shatteredInVenue).map((b) => b.id),
          tableNonce: s.tableNonce + 1,
          tableLoadKind: 'rack',
          curse: null,
          classic: { group: null, call: '' },
        });
        if (s.mode === 'devil') {
          const hell = devilDeck(venueIndex).map((cardId, i) => ({ uid: `d${i}`, cardId }));
          const { currentScore, rackRunStreak, pottedNumbers, glassPolishUsed, rackChipsEarned, lastShotHadEight, pendingLock } = get();
          set({
            shotsLeft: DUEL_SHOTS,
            bench: {
              currentScore, rackRunStreak, pottedNumbers, glassPolishUsed, rackChipsEarned, lastShotHadEight, pendingLock,
              deck: s.level === 0 ? [] : shuffle(hell), hand: [], discard: [], played: [], chalk: BASE_CHALK, chips: 0, relics: [], relicFinishes: {}, shotsLeft: DUEL_SHOTS, bonusChalkNext: 0, lockedCardUid: null,
            },
          });
          if (s.level === 2) return set({ phase: 'DEAL', deal: rollDeal(get()) });
        }
        set(startTurn()); // in a duel you always break: the break is a free shot, and worth a lot
      };

      /** Duel: put a side in the shooter's seat, and the other one's things on the bench. */
      const sit = (side: Side) => {
        const s = get();
        if (s.turn === side || !s.bench) return;
        set({ ...s.bench, bench: Object.fromEntries(SEAT.map((k) => [k, s[k]])) as Seat, turn: side });
      };

      /** Duel: pass the table on, or settle the rack once whoever is behind has no shots left. */
      const passTable = (): 'won' | 'lost' | null => {
        const you = mine(get());
        const devil = devils(get())!;
        const ahead = you.currentScore >= devil.currentScore;
        if (ahead ? devil.shotsLeft <= 0 : you.shotsLeft <= 0) {
          sit('you');
          if (ahead) winRack({ base: DUEL_CHIPS, shots: 0 });
          else finishRun('GAME_OVER');
          return ahead ? 'won' : 'lost';
        }
        if (get().bench!.shotsLeft > 0 && !get().classic.again) sit(get().turn === 'you' ? 'bot' : 'you');
        // only for the flames on the score: this far ahead of the other side, and never of next to nothing
        set({ targetScore: Math.max(get().bench!.currentScore, targetFor(get().venueIndex, get().rackIndex) / 2) });
        set(startTurn());
        return null;
      };

      const winRack = ({ base, shots }: { base: number; shots: number }) => {
        const s = get();
        const eightBonus = s.lastShotHadEight ? base + shots + s.rackChipsEarned : 0;
        const payout: RackPayout = { base, shots, shotsLeft: s.shotsLeft, earnedDuringRack: s.rackChipsEarned, eightBonus, total: base + shots + eightBonus };
        set({ chips: s.chips + payout.total, payout });
        const lastVenue = s.venueIndex === VENUES.length - 1;
        const lastRack = s.rackIndex === RACKS_PER_VENUE - 1;
        if (lastVenue && lastRack) finishRun('VICTORY');
        else set({ phase: 'VENUE_CLEAR', bestRunScore: bestOf(s) }); // rack summary, then the shop
      };

      const finishRun = (phase: Phase) => {
        const s = get();
        set({ phase, bestRunScore: bestOf(s), hasRun: false, turnSnapshot: null, targeting: null });
      };

      const commitPlay = (play: PlayedCard): boolean => {
        const s = get();
        const next = applyPlay(slice(s), play, ctxOf(s));
        if (!next) return false;
        set({ ...next, targeting: null });
        return true;
      };

      return {
        ...initialData(),

        newRun(mode = 'chalked', level = 0, rules = 'chalked') {
          const prev = get();
          let uid = 0;
          const deck = shuffle(STARTER_DECK.map((cardId) => ({ uid: `c${uid++}`, cardId })));
          set({
            ...initialData(),
            bestRunScore: prev.bestRunScore,
            muted: prev.muted,
            soundVolume: prev.soundVolume,
            musicVolume: prev.musicVolume,
            screenShake: prev.screenShake,
            tableNonce: prev.tableNonce,
            uid,
            deck,
            chips: 4,
            bossTwists: shuffle(BOSSES.map((b) => b.id)),
            hasRun: true,
            mode,
            level,
            rules,
          });
          if (mode === 'classic') set({ phase: 'AIMING', deck: [], tableIds: get().runBalls.map((b) => b.id), tableNonce: prev.tableNonce + 1, tableLoadKind: 'rack' });
          else setupRack(0, 0, true);
        },

        /** Take the Devil's deal or wave it away. Either way the rack starts. */
        answerDeal(sign) {
          const s = get();
          if (s.phase !== 'DEAL' || !s.deal) return;
          if (sign) {
            const plain = () => shuffle(s.runBalls.filter((b) => !b.modifier && !b.shatteredInVenue)).slice(0, 3).map((b) => b.id);
            const patch: Partial<Data> = { curse: s.deal };
            if (s.deal === 'blood_money') Object.assign(patch, { chips: s.chips + 16, shotsLeft: s.shotsLeft - 1 });
            if (s.deal === 'blind_faith') patch.chips = s.chips + 20;
            if (s.deal === 'greased_palm') patch.chips = s.chips + 12;
            if (s.deal === 'loan') {
              patch.relics = [...s.relics, shuffle(spareRelics(s))[0].id];
              patch.bench = { ...s.bench!, currentScore: loanStart(s) };
            }
            if (s.deal === 'marked_card') Object.assign(patch, { deck: shuffle([...s.deck, { uid: `c${s.uid}`, cardId: shuffle(CARDS.filter((c) => !c.basic))[0].id, finish: 'foil' as const }]), uid: s.uid + 1 });
            if (s.deal === 'gold_teeth') {
              const ids = plain();
              patch.runBalls = s.runBalls.map((b) => (ids.includes(b.id) ? { ...b, modifier: 'gold' as const } : b));
            }
            set(patch);
          }
          set({ deal: null });
          set(startTurn());
        },

        quitToMenu() {
          finishRun('MENU');
        },

        /** Leave the run where it is. Not while a shot is being played: only the table between shots is saved. */
        saveAndQuit() {
          const s = get();
          if (!s.hasRun || s.phase === 'MENU' || inShot(s.phase)) return false;
          set({ phase: 'MENU', saved: s.phase, bestRunScore: bestOf(s), targeting: null, hover: null, previewCardId: null, inspectorOpen: false });
          return true;
        },

        resumeRun() {
          const { saved } = get();
          if (saved) set({ phase: saved, saved: null });
        },

        recoverAfterReload() {
          const s = get();
          if (!s.hasRun) {
            if (s.phase !== 'MENU' && s.phase !== 'GAME_OVER' && s.phase !== 'VICTORY') set({ phase: 'MENU' });
            return;
          }
          set({ targeting: null, hover: null, breakdown: null, previewCardId: null, inspectorOpen: false });
          if (s.phase === 'SIMULATING' || s.phase === 'SCORING') {
            // a shot was interrupted by the reload: settle the turn without its result
            set({ discard: [...s.discard, ...s.played.map(toCard)], played: [], tempOverrides: {} });
            if (s.mode === 'devil') passTable();
            else if (s.mode === 'chalked' && s.shotsLeft <= 0) finishRun('GAME_OVER');
            else set(startTurn());
          }
        },

        playCard(uid) {
          const s = get();
          if (s.phase !== 'AIMING') return false;
          const card = s.hand.find((c) => c.uid === uid);
          if (!card || uid === s.lockedCardUid) return false;
          const def = CARD_BY_ID[card.cardId];
          if (s.chalk < cardCost(card)) return false;
          if (def.targeting && !playsBlank(def.id, s.runBalls, s.tableIds)) {
            set({ targeting: { uid, cardId: def.id, kind: def.targeting.kind, picks: [], min: def.targeting.min, max: def.targeting.max } });
            return true;
          }
          return commitPlay({ uid, cardId: def.id });
        },

        /** Throw a card away; the next shot draws a new one. Only cards held since the shot began, or taking back Chalk Reserve could dig through the deck. */
        discardCard(uid) {
          const s = get();
          const snap = s.turnSnapshot;
          const card = s.hand.find((c) => c.uid === uid);
          if (s.phase !== 'AIMING' || !card || uid === s.lockedCardUid || !snap?.hand.some((c) => c.uid === uid)) return false;
          const drop = (t: TurnSlice) => ({ hand: t.hand.filter((c) => c.uid !== uid), discard: [...t.discard, card] });
          set({ ...drop(s), turnSnapshot: { ...snap, ...drop(snap) }, targeting: null });
          return true;
        },

        unplayCard(uid) {
          const s = get();
          if (s.phase !== 'AIMING' || !s.turnSnapshot) return;
          const rest = s.played.filter((p) => p.uid !== uid);
          set({ ...replayPlays(s.turnSnapshot, rest, ctxOf(s)), targeting: null });
        },

        clearPlayed() {
          const s = get();
          if (s.phase !== 'AIMING' || !s.turnSnapshot) return;
          set({ ...s.turnSnapshot, played: [], targeting: null });
        },

        pickTarget(ballId) {
          const s = get();
          const t = s.targeting;
          if (!t || t.kind !== 'balls') return false;
          const ball = s.runBalls.find((b) => b.id === ballId);
          // Mirror Ball: the source may be any other ball on the table
          const ok = t.cardId === 'mirror_ball' ? !!ball && s.tableIds.includes(ballId) && !t.picks.includes(ballId) : canTarget(t.cardId, ball, t.picks, s.tableIds);
          if (!ok) return false;
          const picks = [...t.picks, ballId];
          if (picks.length >= t.max) return commitPlay({ uid: t.uid, cardId: t.cardId, targets: picks });
          set({ targeting: { ...t, picks } });
          return true;
        },

        confirmTargeting() {
          const t = get().targeting;
          if (!t || t.kind !== 'balls' || t.picks.length < t.min) return false;
          return commitPlay({ uid: t.uid, cardId: t.cardId, targets: t.picks });
        },

        chooseWash(suit) {
          const t = get().targeting;
          if (!t || t.kind !== 'choice') return false;
          return commitPlay({ uid: t.uid, cardId: t.cardId, choice: suit });
        },

        choosePocket(pocketId) {
          const t = get().targeting;
          if (!t || t.kind !== 'pocket') return false;
          if (pocketId !== null && get().sealedPockets.includes(pocketId)) return false;
          return commitPlay({ uid: t.uid, cardId: t.cardId, pocketId });
        },

        cancelTargeting() {
          set({ targeting: null });
        },

        fireShot(aimedPocket) {
          const s = get();
          const mp = s.played.find((p) => p.cardId === 'magnetic_pocket');
          const pocket = mp ? (mp.pocketId ?? aimedPocket) : null;
          const mods = deriveShotMods(
            s.played.map((p) => p.cardId),
            s.relics,
            s.activeBoss,
            pocket,
          );
          set({ phase: 'SIMULATING', classic: { ...s.classic, call: '', again: false }, shotsLeft: s.isBreak ? s.shotsLeft : s.shotsLeft - 1, turnSnapshot: null, targeting: null, hover: null, previewCardId: null });
          return mods;
        },

        resolveShot(t, tableIds) {
          const s = get();
          const ruled = groupDuel(s);
          const group = groupOf(s, s.turn);
          const gone = ranOut(s, s.turn);
          // by Classic rules the other side's balls are worth nothing, and the 8 is fair once your own are gone
          const pots = ruled ? t.pots.filter((p) => pays(p.suit, group, gone)).map((p) => (gone ? { ...p, earlyEight: false } : p)) : t.pots;
          const washIds = Object.keys(s.tempOverrides).map(Number);
          const transformedIds = [...new Set([...s.played.filter((p) => CARD_BY_ID[p.cardId]?.archetype === 'transform').flatMap((p) => p.targets ?? []), ...washIds])];
          const result = scoreShot({
            pots,
            totalCushionHits: t.totalCushionHits,
            totalCollisions: t.totalCollisions,
            scratch: t.scratch,
            earlyEightPotted: t.earlyEightPotted && !(ruled && gone),
            played: s.played.map((p) => p.cardId),
            relics: s.relics,
            finishes: [
              ...s.played.map((p) => ({ finish: p.finish, name: CARD_BY_ID[p.cardId].name })),
              ...s.relics.map((id, relicSlot) => ({ finish: s.relicFinishes[id], name: RELIC_BY_ID[id].name, relicSlot })),
            ].flatMap(({ finish, ...f }) => (finish ? [{ finish, ...f }] : [])),
            streak: s.rackRunStreak,
            pottedNumbers: s.pottedNumbers,
            glassPolishUsed: s.glassPolishUsed,
            transformedIds,
            lastShot: !s.isBreak && s.shotsLeft === 0,
            coinHeads: Math.random() < 0.5,
            cut: s.mode === 'devil' && s.turn === 'bot' ? Math.round(devilAt(s.level, globalRack(s)).cut * (s.curse === 'greased_palm' ? 13 : 10)) / 10 : undefined,
          });
          const chips = Math.max(0, s.chips + result.chips); // Hold My Beer can only take what you have

          let shotsLeft = s.shotsLeft;
          if (result.mulliganed && !s.isBreak) shotsLeft += 1; // the break was free already
          if (result.early8Bust) shotsLeft = Math.max(0, shotsLeft - 1);

          const respotIds = result.early8Bust ? t.pots.filter((p) => p.earlyEight).map((p) => p.id) : [];
          const remaining = [...tableIds, ...respotIds];

          // Glass wear
          const shatterIds: number[] = [];
          const potted = new Set(t.pots.map((p) => p.id));
          const runBalls = s.runBalls.map((b) => {
            if (b.modifier !== 'glass' || potted.has(b.id) || !remaining.includes(b.id)) return b;
            const struck = t.struckCount[b.id] ?? 0;
            if (struck === 0) return b;
            const glassHits = b.glassHits + 1;
            if (struck >= 2 || glassHits >= 2) {
              shatterIds.push(b.id);
              return { ...b, glassHits, shatteredInVenue: true };
            }
            return { ...b, glassHits };
          });

          const nothing = t.pots.length === 0;
          const onTable = remaining.filter((id) => !shatterIds.includes(id));
          let classic = s.classic;
          if (ruled) {
            const you = s.turn === 'you';
            const r = judgeDuel(s.isBreak, group, gone, t.pots.map((p) => p.suit), !!result.busted || t.scratch);
            if (r.again && !s.isBreak) shotsLeft += 1;
            const yours = you ? r.group : otherGroup(r.group);
            const after = { classic: { ...s.classic, group: yours }, runBalls, tableIds: onTable };
            const call = yours !== s.classic.group ? `You have ${yours}s` : ranOut(after, 'you') && !ranOut(s, 'you') ? `Your ${yours}s are gone, pot any ball` : ranOut(after, 'bot') && !ranOut(s, 'bot') ? `The Devil's ${otherGroup(yours)}s are gone, he may pot any ball` : t.pots.length > pots.length ? `${you ? "The Devil's" : 'Your'} ball, no points` : '';
            classic = { group: yours, call, again: r.again };
          }
          set({
            phase: 'SCORING',
            breakdown: result,
            breakdownShown: 0,
            coinInAir: false,
            currentScore: s.currentScore + result.total,
            runScore: s.turn === 'you' ? s.runScore + result.total : s.runScore,
            chips,
            rackChipsEarned: s.rackChipsEarned + chips - s.chips,
            rackRunStreak: result.nextStreak,
            pottedNumbers: result.busted ? s.pottedNumbers : [...s.pottedNumbers, ...pots.map((p) => p.number)],
            glassPolishUsed: result.glassPolishUsed,
            bonusChalkNext: s.bonusChalkNext + result.bonusChalkNext,
            pendingLock: s.activeBoss === 'tax_collector' && result.lockNextCard,
            lastShotHadEight: pots.some((p) => p.suit === 'eight') && !result.early8Bust,
            ballInHand: t.scratch,
            shotsLeft,
            runBalls,
            classic,
            tableIds: onTable,
          });
          return {
            result,
            respotIds,
            shatterIds,
            ballInHand: t.scratch,
            phantomSwap: s.activeBoss === 'phantom_8' && (t.scratch || nothing),
          };
        },

        endScoring(tableIds) {
          const s = get();
          const discard = [...s.discard, ...s.played.map(toCard)];
          set({ tempOverrides: {}, played: [], discard, tableIds, breakdown: null, isBreak: false });
          let score = s.currentScore;
          let runScore = s.runScore;
          let clearBonus = 0;
          const tableEmpty = tableIds.length === 0;
          if (tableEmpty && s.mode === 'chalked' && score < s.targetScore) {
            clearBonus = TABLE_CLEAR_BONUS * globalRack(s);
            score += clearBonus;
            runScore += clearBonus;
          }
          set({ currentScore: score, runScore, lastClearBonus: clearBonus });

          if (s.mode === 'chalked') {
            if (score >= s.targetScore) {
              winRack({ base: RACK_CHIPS_BASE, shots: RACK_CHIPS_PER_SHOT * s.shotsLeft });
              return { clearBonus, won: true, respawn: false };
            }
            if (s.shotsLeft <= 0) {
              finishRun('GAME_OVER');
              return { clearBonus, won: false, respawn: false };
            }
          }
          if (s.mode === 'devil') {
            const settled = passTable();
            if (settled) return { clearBonus, won: settled === 'won', respawn: false };
          } else set(startTurn());
          if (tableEmpty) {
            const ids = s.runBalls.filter((b) => !b.shatteredInVenue).map((b) => b.id);
            const { bench } = get();
            set({ tableIds: ids, tableNonce: s.tableNonce + 1, tableLoadKind: 'respawn', isBreak: true, pottedNumbers: [], classic: { group: null, call: get().classic.call }, bench: bench && { ...bench, pottedNumbers: [] } });
          }
          return { clearBonus, won: false, respawn: tableEmpty };
        },

        /** Classic: no points, just the rules of 8-ball. */
        resolveClassic(t, tableIds) {
          const s = get();
          const you = s.turn === 'you';
          const r = judge(s.isBreak, you ? s.classic.group : otherGroup(s.classic.group), s.tableIds, t);
          const ids = r.respotEight ? [...tableIds, 8] : tableIds;
          const group = you ? r.group : otherGroup(r.group);
          const why = r.foul && { scratch: 'scratched', miss: 'hit nothing', wrong: 'hit the wrong ball first', rail: 'never reached a rail' }[r.foul];
          const call = r.over
            ? r.over === 'win'
              ? `${you ? 'You' : 'The bot'} sank the 8`
              : `${you ? 'You' : 'The bot'} sank the 8 ${why ? `but ${why}` : 'too early'}`
            : why
              ? `${you ? 'You' : 'The bot'} ${why}`
              : group !== s.classic.group
                ? `You have ${group}s`
                : '';
          set({ classic: { group, call, again: r.again && !r.over }, tableIds: ids, isBreak: false, ballInHand: !!r.foul && !r.over });
          if (r.over) finishRun((r.over === 'win') === you ? 'VICTORY' : 'GAME_OVER');
          else set({ turn: r.again === you ? 'you' : 'bot', phase: 'AIMING' });
          return r;
        },

        continueFromVenue() {
          set({ phase: 'SHOP', shop: makeShop(get()) });
        },

        /** Carry a won run on past the Grand Final. */
        goEndless() {
          if (get().phase !== 'VICTORY' || get().mode === 'classic') return;
          set({ hasRun: true });
          get().continueFromVenue();
        },

        leaveShop() {
          const s = get();
          const nextRack = s.rackIndex + 1;
          if (nextRack >= RACKS_PER_VENUE) setupRack(s.venueIndex + 1, 0, true);
          else setupRack(s.venueIndex, nextRack, false);
        },

        buyCard(i) {
          const s = get();
          const offer = s.shop?.cards[i];
          if (!s.shop || !offer || offer.sold) return;
          const price = shopPrice(offer.price, s.relics);
          if (s.chips < price) return;
          const cards = s.shop.cards.map((c, k) => (k === i ? { ...c, sold: true } : c));
          set({ chips: s.chips - price, deck: [...s.deck, { uid: `c${s.uid}`, cardId: offer.cardId, finish: offer.finish }], uid: s.uid + 1, shop: { ...s.shop, cards } });
        },

        buyRelic(i) {
          const s = get();
          const offer = s.shop?.relics[i];
          if (!s.shop || !offer || offer.sold || !hasRelicRoom(s, offer.finish)) return;
          const price = shopPrice(offer.price, s.relics);
          if (s.chips < price) return;
          const relics = s.shop.relics.map((r, k) => (k === i ? { ...r, sold: true } : r));
          const relicFinishes = offer.finish ? { ...s.relicFinishes, [offer.relicId]: offer.finish } : s.relicFinishes;
          set({ chips: s.chips - price, relicFinishes, relics: [...s.relics, offer.relicId], shop: { ...s.shop, relics } });
        },

        buyModifier(ballId) {
          const s = get();
          const m = s.shop?.modifier;
          if (!s.shop || !m || m.sold) return;
          const price = shopPrice(m.price, s.relics);
          if (s.chips < price) return;
          set({
            chips: s.chips - price,
            runBalls: s.runBalls.map((b) => (b.id === ballId ? { ...b, modifier: m.modifier as Modifier, glassHits: 0 } : b)),
            shop: { ...s.shop, modifier: { ...m, sold: true } },
          });
        },

        repaint(ballId, op) {
          const s = get();
          const price = shopPrice(PRICES.repaint, s.relics);
          if (!s.shop || s.shop.repaintUsed || s.chips < price) return;
          const ball = s.runBalls.find((b) => b.id === ballId);
          if (!ball) return;
          const next = { ...ball, ...(op === 'flip' ? suitFlip(ball) : ident(shiftSkipEight(ball.number, op === 'up' ? 3 : -3))) };
          if (sameIdent(ball, next)) return;
          set({ chips: s.chips - price, runBalls: s.runBalls.map((b) => (b.id === ballId ? next : b)), shop: { ...s.shop, repaintUsed: true } });
        },

        removeCard(uid) {
          const s = get();
          const price = shopPrice(PRICES.removal, s.relics);
          if (!s.shop || s.shop.removalUsed || s.chips < price) return;
          if (s.deck.length + s.hand.length + s.discard.length <= 5) return;
          set({
            chips: s.chips - price,
            deck: s.deck.filter((c) => c.uid !== uid),
            hand: s.hand.filter((c) => c.uid !== uid),
            discard: s.discard.filter((c) => c.uid !== uid),
            shop: { ...s.shop, removalUsed: true },
          });
        },

        reroll() {
          const s = get();
          if (!s.shop) return;
          const cost = shopPrice(PRICES.reroll + s.shop.rerolls, s.relics);
          if (s.chips < cost) return;
          const fresh = makeShop(s);
          set({ chips: s.chips - cost, shop: { ...fresh, repaintUsed: s.shop.repaintUsed, removalUsed: s.shop.removalUsed, rerolls: s.shop.rerolls + 1 } });
        },

        sellRelic(slot) {
          const s = get();
          if (!canSellRelic(s)) return;
          const id = s.relics[slot];
          if (!id) return;
          const { [id]: finish, ...relicFinishes } = s.relicFinishes;
          set({ chips: s.chips + relicSellPrice(id, finish), relicFinishes, relics: s.relics.filter((_, i) => i !== slot) });
        },

        setTableIds(ids) {
          const s = get();
          const off = s.runBalls.filter((b) => !b.shatteredInVenue && !ids.includes(b.id)).map((b) => b.id);
          // keeps the order they dropped in; re-spotted and re-racked balls leave the rail
          set({ tableIds: ids, pottedIds: [...s.pottedIds.filter((id) => off.includes(id)), ...off.filter((id) => !s.pottedIds.includes(id))] });
        },
        addPotted(id) {
          const s = get();
          if (!s.pottedIds.includes(id)) set({ pottedIds: [...s.pottedIds, id] });
        },
        setHover(h) {
          const cur = get().hover;
          if (cur?.ballId === h?.ballId && (cur === null) === (h === null)) return;
          set({ hover: h });
        },
        setPreviewCard(id) {
          if (get().previewCardId !== id) set({ previewCardId: id });
        },
        setSpin(spin) {
          set({ spin });
        },
        setBallInHand(v) {
          set({ ballInHand: v });
        },
        setBreakdownShown(n) {
          set({ breakdownShown: n });
        },
        setIntro(intro) {
          set({ intro });
        },
        setCoinInAir(coinInAir) {
          set({ coinInAir });
        },
        setFlashRelic(i) {
          set({ flashRelic: i });
        },
        setSettings(patch) {
          set(patch);
        },
        toggleMute() {
          set({ muted: !get().muted });
        },
        toggleInspector(v) {
          set({ inspectorOpen: v ?? !get().inspectorOpen });
        },
      };
    },
    {
      name: 'chalked.v1',
      version: 2,
      migrate: (old) => laserCardToRelic(old as Data) as GameStore,
      storage: createJSONStorage(() => safeStorage),
      partialize: (s) => {
        const { targeting: _t, hover: _h, previewCardId: _p, breakdown: _b, breakdownShown: _bs, flashRelic: _f, coinInAir: _c, inspectorOpen: _i, intro: _in, ...rest } = s;
        return Object.fromEntries(Object.entries(rest).filter(([, v]) => typeof v !== 'function')) as Partial<GameStore>;
      },
    },
  ),
);

// ── Selectors / derived helpers ─────────────────────────────────────

export function effectiveOf(s: Pick<Data, 'runBalls' | 'tempOverrides'>, id: number) {
  const b = s.runBalls.find((r) => r.id === id);
  if (!b) return null;
  const eff = effectiveIdent(b, s.tempOverrides);
  return { ball: b, eff, mutated: isMutated(b, eff) };
}

export function bridgeActive(s: Pick<Data, 'played'>) {
  return s.played.some((p) => p.cardId === 'bridge_shot');
}
