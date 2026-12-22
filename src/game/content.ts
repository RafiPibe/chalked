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
  { id: 'magnetic_pocket', name: 'Magnetic Pocket', cost: 2, archetype: 'physics', text: 'Pick a pocket (or auto: aimed pocket). It pulls nearby balls in this shot.', targeting: { kind: 'pocket', min: 0, max: 1 } },
  { id: 'heavy_cue', name: 'Heavy Cue', cost: 1, archetype: 'chaos', text: 'Cue ball has 2× mass this shot. Plow through clusters.' },
  { id: 'ghost_ball', name: 'Ghost Ball', cost: 2, archetype: 'chaos', text: 'Cue ball passes through the first object ball it touches.' },
  { id: 'power_break', name: 'Power Break', cost: 1, archetype: 'chaos', text: '+35% shot power. First hit knocks harder.' },
  { id: 'stripe_fever', name: 'Stripe Fever', cost: 1, archetype: 'scoring', text: 'Stripes potted score their value twice and add +1.0× mult.' },
  { id: 'solid_surge', name: 'Solid Surge', cost: 1, archetype: 'scoring', text: 'Solids potted gain +60 base and +0.5× mult.' },
  { id: 'rail_tax', name: 'Rail Tax', cost: 1, archetype: 'scoring', text: '+30 base for every cushion touched by any ball.' },
  { id: 'clean_sweep', name: 'Clean Sweep', cost: 1, archetype: 'scoring', text: 'Double Clean Pocket bonuses. +0.5× mult per clean pot.' },
  { id: 'mulligan_chalk', name: 'Mulligan Chalk', cost: 1, archetype: 'rule', text: 'If you scratch, the shot is refunded. No penalty, no streak reset.' },
  { id: 'early_eight', name: 'Early Eight', cost: 2, archetype: 'rule', text: 'Potting an 8-ball scores normally and adds +3.0× mult. No bust.' },
  { id: 'chalk_reserve', name: 'Chalk Reserve', cost: 0, archetype: 'rule', text: '+1 Chalk this shot. Draw 1 card.' },
  { id: 'suit_flip', name: 'Suit Flip', cost: 1, archetype: 'transform', permanent: true, text: 'Flip 1 ball to its color twin (3↔11). Keeps its modifier.', targeting: { kind: 'balls', min: 1, max: 1, eligible: nonEight } },
  { id: 'bump_up', name: 'Bump Up', cost: 1, archetype: 'transform', permanent: true, text: 'Up to 2 non-8 balls: number +2 (skips 8, max 15).', targeting: { kind: 'balls', min: 1, max: 2, eligible: nonEight } },
  { id: 'drop_and_cash', name: 'Drop & Cash', cost: 1, archetype: 'transform', permanent: true, text: 'Up to 2 non-8 balls: number −2 (skips 8). +$2 per ball lowered.', targeting: { kind: 'balls', min: 1, max: 2, eligible: nonEight } },
  { id: 'mirror_ball', name: 'Mirror Ball', cost: 2, archetype: 'transform', permanent: true, text: 'Pick a target, then a source. Target copies number, suit and modifier.', targeting: { kind: 'balls', min: 2, max: 2, eligible: anyBall } },
  { id: 'table_wash', name: 'Table Wash', cost: 2, archetype: 'transform', text: 'This shot: every non-8 ball on the table becomes All Solids or All Stripes.', targeting: { kind: 'choice', min: 0, max: 0 } },
  { id: 'wild_eight', name: 'Wild Eight', cost: 2, archetype: 'transform', permanent: true, text: 'Turn 1 ball into an 8-ball. An 8-ball becomes Stripe 15.', targeting: { kind: 'balls', min: 1, max: 1, eligible: anyBall } },
  { id: 'bridge_shot', name: 'Bridge Shot', cost: 1, archetype: 'rule', text: 'Run gaps of +1 to +3 keep your streak (7→9). Missing keeps it too.' },
  // Starter basics: deliberately weak, never sold in the shop.
  { id: 'chalk_up', name: 'Chalk Up', cost: 1, archetype: 'scoring', basic: true, text: '+10 base if you pot a ball.' },
  { id: 'little_extra', name: 'Little Extra', cost: 1, archetype: 'scoring', basic: true, text: '+0.2× mult if you pot a ball.' },
  { id: 'tip_jar', name: 'Tip Jar', cost: 1, archetype: 'rule', basic: true, text: '+$1 if you pot a ball.' },
  { id: 'dial_in', name: 'Dial In', cost: 1, archetype: 'transform', permanent: true, text: 'Set 1 ball to your next Run number. Keeps its modifier.', targeting: { kind: 'balls', min: 1, max: 1, eligible: anyBall } },
];

export const CARD_BY_ID: Record<string, CardDef> = Object.fromEntries(CARDS.map((c) => [c.id, c]));

export const STARTER_DECK: string[] = ['chalk_up', 'little_extra', 'tip_jar'];

export interface RelicDef {
  id: string;
  name: string;
  text: string;
  price: number;
}

export const RELICS: RelicDef[] = [
  { id: 'bankers_glove', name: "Banker's Glove", text: 'Each bank shot grants +$3.', price: 9 },
  { id: 'corner_lover', name: 'Corner Lover', text: 'Corner pots +1.5× mult. Side pots give no trick mult.', price: 10 },
  { id: 'heavy_felt', name: 'Heavy Felt', text: '+20% felt friction. +20 base per potted ball.', price: 8 },
  { id: 'chain_reaction', name: 'Chain Reaction', text: '3+ ball collisions in a shot: +1 Chalk next shot.', price: 9 },
  { id: 'glass_polish', name: 'Glass Polish', text: 'First Solid potted each rack doubles its base value.', price: 8 },
  { id: 'high_roller', name: 'High Roller', text: 'Start each rack with +1 Chalk while holding $15+.', price: 10 },
  { id: 'velvet_cue', name: 'Velvet Cue', text: 'Clean Pocket bonuses +40.', price: 9 },
  { id: 'pocket_change', name: 'Pocket Change', text: 'Every object ball potted grants +$1.', price: 8 },
  { id: 'chameleon_chalk', name: 'Chameleon Chalk', text: 'Transform cards grant +$2. Balls transformed this shot add +0.5× when potted.', price: 10 },
  { id: 'house_painter', name: 'House Painter', text: 'Mutated balls add +35 base when potted.', price: 9 },
  { id: 'scorekeepers_tab', name: "Scorekeeper's Tab", text: 'Shots that pot nothing keep your Run Streak.', price: 11 },
  { id: 'straight_flush', name: 'Straight Flush', text: 'Run steps of 3+ grant +$2, and double that step if the whole run shares a suit.', price: 12 },
  { id: 'laser_sight', name: 'Laser Sight', text: 'Aim preview shows 2 rail bounces and object-ball paths.', price: 12 },
];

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
  card: string;
  relic: string;
  sticker: string; // short form printed on a card
  price: number; // added to the shop price
  chance: number; // per item on the shop shelves
}

export const FINISHES: FinishDef[] = [
  { id: 'foil', name: 'Foil', card: '+50 base if you pot a ball.', relic: '+50 base if you pot a ball.', sticker: '+50', price: 2, chance: 0.13 },
  { id: 'shadow', name: 'Shadow', card: 'Costs 1 less Chalk.', relic: '+1 relic slot.', sticker: '−1 chalk', price: 3, chance: 0.06 },
  { id: 'shiny', name: 'Shiny', card: '×2 mult.', relic: '×2 mult.', sticker: '×2', price: 5, chance: 0.06 },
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
  { id: 'bouncer', name: 'The Bouncer', text: 'Two pockets are sealed with brass bumpers.' },
  { id: 'slick_slate', name: 'Slick Slate', text: 'Felt friction −35%.' },
  { id: 'tax_collector', name: 'Tax Collector', text: 'Pot nothing and a card in your next hand is locked.' },
  { id: 'phantom_8', name: 'Phantom 8', text: 'On a scratch or a miss, an 8-ball swaps places with another ball.' },
];

export const BOSS_BY_ID: Record<string, BossDef> = Object.fromEntries(BOSSES.map((b) => [b.id, b]));

export const ARCHETYPE_STYLE: Record<Archetype, { label: string; color: string }> = {
  physics: { label: 'Physics', color: '#4b8ec2' },
  chaos: { label: 'Chaos', color: '#d0603a' },
  scoring: { label: 'Scoring', color: '#d9a441' },
  rule: { label: 'Rule', color: '#9aa39b' },
  transform: { label: 'Transform', color: '#3fc1b0' },
};
