export type Suit = 'solid' | 'stripe' | 'eight';
export type Modifier = 'gold' | 'bouncy' | 'volatile' | 'glass';
/** A special print of a card or relic. */
export type Finish = 'foil' | 'shiny' | 'shadow';
export type Archetype = 'physics' | 'chaos' | 'scoring' | 'rule' | 'transform';
export type PocketType = 'corner' | 'side';

export type Mode = 'chalked' | 'devil' | 'classic' | 'wuxia';
/** Easy, Normal, Hard: for the Devil and the Classic bot. */
/** Devil's Dealing: one shot each at any ball, or solids and stripes with another shot for potting your own. */
export type Rules = 'chalked' | 'classic';
export type Level = 0 | 1 | 2;
/** What the Devil brings to the table: just a cue, his cards, or cards and deals. */
export type Stakes = 0 | 1 | 2;
export type Side = 'you' | 'bot';

export type Phase =
  | 'MENU'
  | 'DEAL' // the Devil has put a contract on the table
  | 'AIMING'
  | 'SIMULATING'
  | 'SCORING'
  | 'SHOP'
  | 'VENUE_CLEAR'
  | 'GAME_OVER'
  | 'VICTORY';

/** A persistent object ball slot. `id` never changes; number/suit are mutable. */
export interface RunBall {
  id: number; // 1..15, more on a Wuxia trial table (cue ball is 0 and never in runBalls)
  originalNumber: number;
  originalSuit: Suit;
  number: number;
  suit: Suit;
  modifier: Modifier | null;
  shatteredInVenue: boolean;
  /** Glass wear: separate shots this ball was struck without being potted (resets per venue). */
  glassHits: number;
}

export interface Ident {
  number: number;
  suit: Suit;
}

export type TempOverrides = Record<number, Ident>;

export interface RunStreakState {
  rackRunSequence: Ident[];
  lastPottedNumber: number | null;
}

export interface Spin {
  x: number; // -1 left .. +1 right
  y: number; // -1 draw .. +1 follow
}

export interface CardInstance {
  uid: string;
  cardId: string;
  finish?: Finish;
}

export interface PlayedCard {
  uid: string;
  cardId: string;
  finish?: Finish; // copied from the card in hand when the play is applied
  targets?: number[]; // ball ids, in pick order
  choice?: 'solid' | 'stripe';
  pocketId?: number | null; // Magnetic Pocket (null = auto aimed pocket)
  changed?: number[]; // balls that became another number or suit
  tipped?: boolean; // paid by Chameleon Chalk, which may be sold before the shot
}

/** Physics hooks for one shot (derived from played cards, relics and boss). */
export interface ShotMods {
  ghostCollisionRemaining: number;
  cueMassMultiplier: number;
  powerMultiplier: number;
  firstHitBoost: number;
  magneticPocketId: number | null;
  feltFrictionMultiplier: number;
  bouncyRestitution: number;
  volatileShockwave: boolean;
  /** cm that every pocket reaches further. */
  wide?: number;
  /** Wuxia: the ultimate this shot is, or carries. */
  wuxia?: MoveShot;
}

export type MoveId = 'flash' | 'scorpion' | 'cow' | 'sway' | 'monkey' | 'kick' | 'bear' | 'dragon';

export interface Pt {
  x: number;
  y: number;
}

/** Everything a move needs to play out the same way twice. */
export interface MoveShot {
  move: MoveId;
  path?: Pt[]; // Monkey: the line drawn. Flash Step: its two holes
  tilt?: Pt[]; // Shake the Head: which way the table leaned, 5 times a second, up to now. The dragon: which way it was led, 10 times
  seed?: number; // Bear, Dragon
}

export interface PottedBall {
  id: number;
  number: number;
  suit: Suit;
  modifier: Modifier | null;
  isMutated: boolean;
  pocketId: number;
  pocketType: PocketType;
  order: number;
  time: number;
  bankShot: boolean;
  cleanPocket: boolean;
  comboLinks: number;
  cushionHits: number;
  /** An 8-ball dropped while at least one non-8 object ball was still on the table. */
  earlyEight: boolean;
  x: number;
  y: number;
}

export interface ShotTelemetry {
  pots: PottedBall[];
  cushionHitsByBall: Record<number, number>;
  totalCushionHits: number;
  totalCollisions: number;
  scratch: boolean;
  earlyEightPotted: boolean;
  struckCount: Record<number, number>;
  firstContactId: number | null;
}

export interface LineItem {
  label: string;
  kind: 'base' | 'flat' | 'mult' | 'times' | 'chips' | 'info' | 'bust';
  value: number;
  source: 'ball' | 'trick' | 'card' | 'relic' | 'rule';
  relicSlot?: number;
  ballId?: number;
  x?: number;
  y?: number;
  coin?: 'heads' | 'tails'; // flipped on the table before this line counts
}

export interface ScoringInput {
  pots: PottedBall[];
  totalCushionHits: number;
  totalCollisions: number;
  scratch: boolean;
  earlyEightPotted: boolean;
  played: string[]; // card ids in play order
  relics: string[]; // relic ids in slot order
  finishes: { finish: Finish; name: string; relicSlot?: number }[]; // on the played cards, then on the relics
  streak: RunStreakState;
  potted: Ident[]; // by earlier shots this rack
  glassPolishUsed: boolean;
  transformedIds: number[];
  racedIds: number[]; // of those, the ones Racing Stripe changed
  lastShot: boolean; // no shots left after this one
  chipsHeld: number;
  coinHeads: boolean; // for Double or Nothing, flipped by the caller
  cut?: number; // the Devil's own multiplier
}

export interface StreakStep {
  ballId: number;
  length: number;
  bonus: number;
  extended: boolean;
}

export interface ScoringResult {
  total: number;
  base: number;
  mult: number;
  items: LineItem[];
  chips: number;
  nextStreak: RunStreakState;
  steps: StreakStep[];
  glassPolishUsed: boolean;
  busted: 'scratch' | 'early8' | null;
  early8Bust: boolean;
  mulliganed: boolean;
  bonusChalkNext: number;
  lockNextCard: boolean;
}

export type TargetingKind = 'balls' | 'choice' | 'pocket';

export interface TargetingState {
  uid: string;
  cardId: string;
  kind: TargetingKind;
  picks: number[];
  max: number;
  min: number;
}

export interface HoverSnapshot {
  ballId: number;
  x: number; // css px inside the canvas box
  y: number;
  r: number;
}

export interface ShopCardOffer {
  cardId: string;
  finish?: Finish;
  price: number;
  sold: boolean;
}
export interface ShopRelicOffer {
  relicId: string;
  finish?: Finish;
  price: number;
  sold: boolean;
}

export interface ShopState {
  cards: ShopCardOffer[];
  relics: ShopRelicOffer[];
  modifier: { modifier: Modifier; price: number; sold: boolean };
  repaintUsed: boolean;
  removalUsed: boolean;
  rerolls: number;
}

export interface RackPayout {
  base: number;
  shots: number;
  shotsLeft: number;
  earnedDuringRack: number;
  eightBonus: number;
  total: number;
}
