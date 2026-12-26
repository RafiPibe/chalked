import type { Archetype, Finish, Modifier, RunBall, TargetingKind } from './types';

export interface CardDef {
  id: string;
  name: string;
  cost: number;
  archetype: Archetype;
  text: string;
  permanent?: boolean;
  basic?: boolean;
  targeting?: { kind: TargetingKind; min: number; max: number; eligible?: (b: RunBall) => boolean };
}

const nonEight = (b: RunBall) => b.suit !== 'eight';
const anyBall = () => true;

export const CARDS: CardDef[] = [
  { id: 'magnetic_pocket', name: 'Magnetic Pocket', cost: 2, archetype: 'physics', text: 'Pick a pocket. It pulls nearby balls in this shot.', targeting: { kind: 'pocket', min: 0, max: 1 } },
  { id: 'heavy_cue', name: 'Heavy Cue', cost: 1, archetype: 'chaos', text: 'Cue ball weighs double. Plows through clusters.' },
  { id: 'ghost_ball', name: 'Ghost Ball', cost: 2, archetype: 'chaos', text: 'Cue ball passes through the first ball it touches.' },
  { id: 'power_break', name: 'Power Break', cost: 1, archetype: 'chaos', text: '+35% shot power. +5 base every time two balls hit.' },
  { id: 'stripe_fever', name: 'Stripe Fever', cost: 1, archetype: 'scoring', text: 'Stripes potted score their value twice and add +0.5× mult.' },
  { id: 'solid_surge', name: 'Solid Surge', cost: 1, archetype: 'scoring', text: 'Solids potted gain +60 base and +0.8× mult.' },
  { id: 'snowball', name: 'Snowball', cost: 1, archetype: 'scoring', text: 'Solids potted add +0.5× mult for each solid potted this rack.' },
  { id: 'solid_gold', name: 'Solid Gold', cost: 1, archetype: 'scoring', text: 'Every solid potted pays $3.' },
  { id: 'rail_tax', name: 'Rail Tax', cost: 1, archetype: 'scoring', text: '+20 base for every cushion touched by any ball.' },
  { id: 'clean_sweep', name: 'Clean Sweep', cost: 1, archetype: 'scoring', text: 'Double Clean Pocket bonuses. +0.5× mult per clean pot.' },
  { id: 'mulligan_chalk', name: 'Mulligan Chalk', cost: 0, archetype: 'rule', text: 'Scratch and you get the shot back. Its points and your Run are kept.' },
  { id: 'early_eight', name: 'Early Eight', cost: 2, archetype: 'rule', text: '8-balls score normally and add +3.0× mult. No bust.' },
  { id: 'chalk_reserve', name: 'Chalk Reserve', cost: 0, archetype: 'rule', text: '+1 Chalk this shot. Draw 1 card.' },
  { id: 'suit_flip', name: 'Suit Flip', cost: 1, archetype: 'transform', permanent: true, text: 'Flip 1 ball to its color twin (3↔11).', targeting: { kind: 'balls', min: 1, max: 1, eligible: nonEight } },
  { id: 'respray', name: 'Respray', cost: 1, archetype: 'transform', permanent: true, text: 'Up to 2 solids turn into stripes, or back. They keep their numbers.', targeting: { kind: 'balls', min: 1, max: 2, eligible: nonEight } },
  { id: 'racing_stripe', name: 'Racing Stripe', cost: 1, archetype: 'transform', permanent: true, text: 'Turn 1 solid into a stripe, same number. +3× mult if potted this shot.', targeting: { kind: 'balls', min: 1, max: 1, eligible: (b) => b.suit === 'solid' } },
  { id: 'bump_up', name: 'Bump Up', cost: 1, archetype: 'transform', permanent: true, text: 'Up to 2 non-8 balls go up by 2 (skips 8). After 15 comes 1.', targeting: { kind: 'balls', min: 1, max: 2, eligible: nonEight } },
  { id: 'drop_and_cash', name: 'Drop & Cash', cost: 1, archetype: 'transform', permanent: true, text: 'Up to 2 non-8 balls go down by 2 (skips 8). +$2 each.', targeting: { kind: 'balls', min: 1, max: 2, eligible: nonEight } },
  { id: 'mirror_ball', name: 'Mirror Ball', cost: 2, archetype: 'transform', permanent: true, text: 'The first ball you pick becomes a copy of the second.', targeting: { kind: 'balls', min: 2, max: 2, eligible: anyBall } },
  { id: 'table_wash', name: 'Table Wash', cost: 2, archetype: 'transform', text: 'All non-8 balls turn solid, or all stripe, for this shot.', targeting: { kind: 'choice', min: 0, max: 0 } },
  { id: 'wild_eight', name: 'Wild Eight', cost: 2, archetype: 'transform', permanent: true, text: 'Turn 1 ball into an 8. An 8 becomes Stripe 15.', targeting: { kind: 'balls', min: 1, max: 1, eligible: anyBall } },
  { id: 'bridge_shot', name: 'Bridge Shot', cost: 1, archetype: 'rule', text: 'Run gaps up to +3 keep your streak (7→9). So does a miss.' },
  { id: 'hold_my_beer', name: 'Hold My Beer', cost: 1, archetype: 'chaos', text: 'Pot 2+ balls: ×2 mult. Pot nothing: lose $3.' },
  { id: 'last_call', name: 'Last Call', cost: 2, archetype: 'rule', text: '×3 mult on the last shot of the rack.' },
  { id: 'double_or_nothing', name: 'Double or Nothing', cost: 1, archetype: 'chaos', text: 'Flip a coin. Heads: ×2 mult. Tails: nothing happens.' },
  // Starter basics: deliberately weak, never sold in the shop.
  { id: 'chalk_up', name: 'Chalk Up', cost: 1, archetype: 'scoring', basic: true, text: '+10 base if you pot a ball.' },
  { id: 'little_extra', name: 'Little Extra', cost: 1, archetype: 'scoring', basic: true, text: '+0.2× mult if you pot a ball.' },
  { id: 'tip_jar', name: 'Tip Jar', cost: 1, archetype: 'rule', basic: true, text: '+$1 if you pot a ball.' },
  { id: 'dial_in', name: 'Dial In', cost: 1, archetype: 'transform', permanent: true, text: 'Set 1 ball to your next Run number.', targeting: { kind: 'balls', min: 1, max: 1, eligible: anyBall } },
];

export const CARD_BY_ID: Record<string, CardDef> = Object.fromEntries(CARDS.map((c) => [c.id, c]));

export const STARTER_DECK: string[] = ['chalk_up', 'little_extra', 'tip_jar'];

export interface RelicDef {
  id: string;
  name: string;
  text: string;
  price: number;
  rare?: boolean; // left out of most shops
  late?: boolean; // only sold from LATE_RACK on
}

export const RELICS: RelicDef[] = [
  { id: 'bankers_glove', name: "Banker's Glove", text: 'Each bank shot grants +$3.', price: 9 },
  { id: 'corner_lover', name: 'Corner Lover', text: 'Corner pots +1.0× mult. Side pots give no trick mult.', price: 11 },
  { id: 'heavy_felt', name: 'Heavy Felt', text: '+10% felt friction. +50 base per potted ball.', price: 8 },
  { id: 'chain_reaction', name: 'Chain Reaction', text: '2+ ball collisions in a shot: +1 Chalk next shot.', price: 9 },
  { id: 'glass_polish', name: 'Glass Polish', text: 'First Solid potted each rack doubles its base value.', price: 8 },
  { id: 'high_roller', name: 'High Roller', text: '+1 Chalk every shot while holding $15+.', price: 10 },
  { id: 'velvet_cue', name: 'Velvet Cue', text: 'Clean Pocket bonuses +40.', price: 9 },
  { id: 'pocket_change', name: 'Pocket Change', text: 'Every object ball potted grants +$1.', price: 8 },
  { id: 'chameleon_chalk', name: 'Chameleon Chalk', text: 'Transform cards grant +$2. Balls transformed this shot add +0.5× when potted.', price: 10 },
  { id: 'house_painter', name: 'House Painter', text: 'Balls you changed the number or suit of add +70 base when potted.', price: 9 },
  { id: 'scorekeepers_tab', name: "Scorekeeper's Tab", text: 'Shots that pot nothing keep your Run Streak. A scratch still ends it.', price: 9 },
  { id: 'straight_flush', name: 'Straight Flush', text: 'Every Run step grants +$2, and its mult doubles if the whole run shares a suit.', price: 10 },
  { id: 'laser_sight', name: 'Laser Sight', text: 'Aim preview shows 2 rail bounces and object-ball paths.', price: 12 },
  { id: 'cloud_nine', name: 'Cloud 9', text: '×2 mult if you pot a ball higher than 9.', price: 16, rare: true },
  { id: 'lowballing', name: 'Lowballing', text: 'Everything in the shop is 25% off.', price: 9 },
  { id: 'lucky_seven', name: 'Lucky 7', text: 'Every 7 potted pays $7.', price: 8 },
  { id: 'small_fry', name: 'Small Fry', text: 'Balls 1 to 3 add +100 base when potted.', price: 9 },
  { id: 'elevator_shoes', name: 'Elevator Shoes', text: 'Solids score the value of their stripe twin (3 pays as 11).', price: 10 },
  { id: 'solid_ground', name: 'Solid Ground', text: 'A Flush of solids pays triple.', price: 9 },
  { id: 'underdog', name: 'Underdog', text: '×2 mult if every ball you pot is 7 or lower.', price: 16, rare: true },
  { id: 'trophy_shelf', name: 'Trophy Shelf', text: 'Brings its own relic slot and one more.', price: 14, late: true },
  { id: 'encore', name: 'Encore', text: '+1 shot every rack.', price: 16, late: true },
  { id: 'full_house', name: 'Full House', text: '+0.3× mult for every relic you own.', price: 15, late: true },
  { id: 'high_stakes', name: 'High Stakes', text: '+0.1× mult for every $1 you hold, up to +3×.', price: 14, late: true },
];

/** What a shop price comes to for this player. Rounded down, never free. */
export const shopPrice = (price: number, relics: string[]) => (relics.includes('lowballing') ? Math.max(1, Math.floor(price * 0.75)) : price);

export const RELIC_BY_ID: Record<string, RelicDef> = Object.fromEntries(RELICS.map((r) => [r.id, r]));

export interface ModifierDef {
  id: Modifier;
  name: string;
  text: string;
  color: string;
}

export const MODIFIERS: ModifierDef[] = [
  { id: 'gold', name: 'Gold', text: '+$4 when potted.', color: '#e8b64a' },
  { id: 'bouncy', name: 'Bouncy', text: 'Keeps far more speed off cushions.', color: '#55c7d8' },
  { id: 'volatile', name: 'Volatile', text: 'First hit each shot blasts nearby balls outward.', color: '#ff5a36' },
  { id: 'glass', name: 'Glass', text: '2.5× value when potted. Shatters for the venue if struck on 2 shots unpotted (or twice in one).', color: '#bfe6ff' },
];

export const MODIFIER_BY_ID = Object.fromEntries(MODIFIERS.map((m) => [m.id, m])) as Record<Modifier, ModifierDef>;

export interface FinishDef {
  id: Finish;
  name: string;
  card: [adds: string, when: string]; // as printed on the coaster beside a card
  relic: string;
  price: number; // added to the shop price
  chance: number; // per item on the shop shelves
}

export const FINISHES: FinishDef[] = [
  { id: 'foil', name: 'Foil', card: ['+50 base', 'if you pot a ball'], relic: '+50 base if you pot a ball.', price: 3, chance: 0.13 },
  { id: 'shadow', name: 'Shadow', card: ['−1 chalk', 'to play it'], relic: '+1 relic slot.', price: 3, chance: 0.06 },
  { id: 'shiny', name: 'Shiny', card: ['×2 mult', 'on its shot'], relic: '×2 mult.', price: 5, chance: 0.06 },
];

export const FINISH_BY_ID = Object.fromEntries(FINISHES.map((f) => [f.id, f])) as Record<Finish, FinishDef>;

export const finishName = (name: string, finish?: Finish) => (finish ? `${FINISH_BY_ID[finish].name} ${name}` : name);
export const cardCost = (c: { cardId: string; finish?: Finish }) => Math.max(0, CARD_BY_ID[c.cardId].cost - (c.finish === 'shadow' ? 1 : 0));

export interface BossDef {
  id: string;
  name: string;
  text: string;
}

export const BOSSES: BossDef[] = [
  { id: 'bouncer', name: 'The Bouncer', text: 'Seals pockets with brass bumpers: 1 as your first boss, up to 4 as your last.' },
  { id: 'slick_slate', name: 'Slick Slate', text: 'Felt friction −35%.' },
  { id: 'tax_collector', name: 'Tax Collector', text: 'Pot nothing and a card in your next hand is locked.' },
  { id: 'phantom_8', name: 'Phantom 8', text: 'On a scratch or a miss, an 8-ball swaps places with another ball.' },
];

export const BOSS_BY_ID: Record<string, BossDef> = Object.fromEntries(BOSSES.map((b) => [b.id, b]));

/** What the Devil draws from: two more cards every venue. */
const DEVIL_CARDS = ['chalk_up', 'little_extra', 'rail_tax', 'power_break', 'stripe_fever', 'double_or_nothing', 'solid_surge', 'magnetic_pocket', 'clean_sweep', 'last_call'];
export const devilDeck = (venue: number) => DEVIL_CARDS.slice(0, 4 + venue * 2);

export interface DealDef {
  id: string;
  name: string;
  gain: string;
  curse: string; // for the rack about to start
}

export const DEALS: DealDef[] = [
  { id: 'blood_money', name: 'Blood money', gain: '$16, cash in hand.', curse: 'You get one shot fewer this rack.' },
  { id: 'loan', name: 'A small loan', gain: 'A relic off his own shelf.', curse: 'He starts this rack with points on the board.' },
  { id: 'marked_card', name: 'Marked card', gain: 'A Foil card for your deck.', curse: 'You get 1 less Chalk on every shot this rack.' },
  { id: 'gold_teeth', name: 'Gold teeth', gain: 'Three of your balls turn gold.', curse: 'You only hold 3 cards this rack.' },
  { id: 'blind_faith', name: 'Blind faith', gain: '$20, no questions asked.', curse: 'This rack, your aim line stops at the first ball.' },
  { id: 'greased_palm', name: 'Greased palm', gain: '$12, slipped under the table.', curse: 'His shots score 30% more this rack.' },
];
export const DEAL_BY_ID: Record<string, DealDef> = Object.fromEntries(DEALS.map((d) => [d.id, d]));

/** What the Devil brings, by Stakes. */
export const STAKES = ['Just a cue', 'Loaded deck', 'Dirty deals'] as const;
export const LEVELS = ['Easy', 'Normal', 'Hard'] as const;

export const ARCHETYPE_STYLE: Record<Archetype, { label: string; color: string; strip: string }> = {
  physics: { label: 'Physics', color: '#4b8ec2', strip: '#24506f' },
  chaos: { label: 'Chaos', color: '#d0603a', strip: '#7c2f17' },
  scoring: { label: 'Scoring', color: '#d9a441', strip: '#6d4a10' },
  rule: { label: 'Rule', color: '#9aa39b', strip: '#454b46' },
  transform: { label: 'Transform', color: '#3fc1b0', strip: '#0f5a51' },
};
