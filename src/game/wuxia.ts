import { BALL_R, HEAD_SPOT, POCKETS, TABLE_H, TABLE_W } from './config';
import type { MoveId, Pt, Side } from './types';

/** Rules of the two Wuxia games against the house. A match against a friend has its own in pvp.ts. What the moves do to the balls is in physics.ts, what they look like in wuxiaShow.ts. */
export interface MoveDef {
  id: MoveId;
  zh: string;
  name: string;
  cost: number;
  /** A table move plays by itself and uses no shot. The others go with the next shot. */
  table?: boolean;
  text: string;
  /** What to do once it is chosen. */
  hint: string;
}

export const MOVES: MoveDef[] = [
  { id: 'flash', zh: '闪身步', name: 'Flash Step', cost: 1, table: true, text: 'The cue ball goes through a hole to any spot, sucking in every ball on the way. Uses no shot.', hint: 'Pick where it comes out, past as many balls as you can' },
  { id: 'scorpion', zh: '跟蝎子招手', name: 'Wave to the Scorpion', cost: 2, text: 'A scorpion behind one pocket drags in every ball near it, rolling or not.', hint: 'Pick a pocket for the scorpion' },
  { id: 'cow', zh: '隔山打牛', name: 'Hit the Cow Across the Mountain', cost: 1, text: 'The first ball you hit stays put. Everything behind it flies into the pockets.', hint: 'Aim through one ball at the ones behind it' },
  { id: 'sway', zh: '摇头晃脑', name: 'Shake the Head', cost: 3, table: true, text: 'The table tilts like a ship in a storm for 6 seconds and the pockets gape. You steer. Uses no shot.', hint: 'Hold the table where the balls should roll' },
  { id: 'monkey', zh: '猴子绕花线', name: 'Monkey Weaves the Thread', cost: 2, text: 'Draw a line and the cue ball follows it, smashing what it meets into the pockets.', hint: 'Draw a line from the cue ball' },
  { id: 'kick', zh: '浪子踢球', name: 'Prodigal Kick', cost: 3, text: 'One boot and the cue ball grows enormous. Whatever it touches flies into a pocket.', hint: 'Aim the kick' },
  { id: 'bear', zh: '狗熊哆嗦毛', name: 'Bear Shakes its Fur', cost: 3, table: true, text: 'Three shakes, the table cracks, and half the balls jump into the pockets. Uses no shot.', hint: 'Press the table to let the bear loose' },
  { id: 'dragon', zh: '北方盘龙', name: 'Coiling Dragon of the North', cost: 3, table: true, text: 'A dragon chases the pearl you hold for 8 seconds, eats every ball it meets, then blows the table apart. Uses no shot.', hint: 'Press the table to let the dragon loose' },
];
export const MOVE_BY_ID = Object.fromEntries(MOVES.map((m) => [m.id, m])) as Record<MoveId, MoveDef>;
/** What a duel is fought with. The dragon eats most of a rack, so it only comes to the last table of the trial. */
export const DUEL_POOL = MOVES.filter((m) => m.id !== 'dragon');
export const isTableMove = (id: MoveId | undefined | null) => !!id && !!MOVE_BY_ID[id].table;

export const QI_MAX = 3;
export const QI_EVERY = 2; // balls potted for 1 Qi in a trial; a duel pays 1 for each. Balls a move potted pay nothing in either, or every move would pay for the next
/** In a trial a full-power shot hits like a break and the pockets reach a little further, or so few shots could never clear so many balls. */
export const TRIAL = { power: 3, wide: 2.5 };
/** Soft shots keep their feel: the extra only comes in with the power. */
export const trialMods = (power: number) => ({ powerMultiplier: 1 + (TRIAL.power - 1) * power, wide: TRIAL.wide });
/** The power to shoot at for what would be `p` outside a trial. */
export const trialPower = (p: number) => (TRIAL.power === 1 ? p : (Math.sqrt(1 + 4 * (TRIAL.power - 1) * p) - 1) / (2 * (TRIAL.power - 1)));
export const DUEL_BALLS = 8; // of 15, so one side always gets there
export const DUEL_ROUNDS = 2; // the balance bot wins 90% of matches against Easy, 73% against Normal and 57% against Hard
export const DUEL_MOVES = 3;
export const STAR_AT = [0, 1, 3]; // shots left for 1, 2 and 3 stars

// ── The trial's tables ──────────────────────────────────────────────
export interface TableDef {
  zh: string;
  name: string;
  shots: number;
  strokes: [x: number, y: number][][]; // brush strokes in cm around the middle of the shape
}

const circle = (r: number) => Array.from({ length: 49 }, (_, i): [number, number] => [Math.cos((i / 48) * Math.PI * 2) * r, Math.sin((i / 48) * Math.PI * 2) * r]);

/** Cleared by the balance bot at 0.6 degrees, 60 tries each: 73, 88, 48, 82, 85, 95, 83 and 58%. */
export const TABLES: TableDef[] = [
  { zh: '环', name: 'Ring', shots: 10, strokes: [circle(36)] },
  { zh: '人', name: 'Person', shots: 8, strokes: [[[2, -46], [-4, -8], [-20, 24], [-44, 46]], [[2, -6], [18, 24], [44, 46]]] },
  { zh: '山', name: 'Mountain', shots: 9, strokes: [[[0, -46], [0, 33]], [[-38, -12], [-38, 40], [38, 40]], [[38, -12], [38, 33]]] },
  { zh: '中', name: 'Middle', shots: 8, strokes: [[[-31, -20], [-31, 14]], [[-24, -20], [31, -20], [31, 14], [-24, 14]], [[0, -46], [0, 46]]] },
  { zh: '川', name: 'River', shots: 8, strokes: [[[-36, -42], [-37, 8], [-46, 44]], [[0, -36], [0, 34]], [[38, -46], [38, 46]]] },
  { zh: '力', name: 'Strength', shots: 5, strokes: [[[-38, -18], [36, -18], [32, 34], [20, 44], [8, 36]], [[0, -46], [-3, -10], [-14, 20], [-38, 44]]] },
  { zh: '王', name: 'King', shots: 7, strokes: [[[-32, -40], [32, -40]], [[-26, 0], [26, 0]], [[-39, 40], [39, 40]], [[0, -33], [0, 33]]] },
  { zh: '龙', name: 'Dragon', shots: 7, strokes: [[[-42, -18], [42, -24]], [[-8, -46], [-12, -12], [-24, 16], [-42, 42]], [[8, -14], [9, 28], [18, 40], [38, 38], [43, 24]], [[32, -4], [22, 10]], [[22, -46], [31, -39]]] },
];
const COLORS = [3, 1, 2, 5, 6]; // one per stroke
const PITCH = BALL_R * 2 + 0.3;
const SHAPE_AT = { x: 164, y: TABLE_H / 2 };

/** Balls laid along the strokes of a table's shape, one colour per stroke so the character reads. */
export function layoutShape(table: number): { x: number; y: number; number: number }[] {
  const out: { x: number; y: number; number: number }[] = [];
  const { strokes } = TABLES[table];
  strokes.forEach((points, k) => {
    for (const p of alongLine(points.map(([x, y]) => ({ x: SHAPE_AT.x + x, y: SHAPE_AT.y + y })), 0.25))
      if (out.every((q) => Math.hypot(q.x - p.x, q.y - p.y) >= PITCH)) out.push({ ...p, number: COLORS[k] });
  });
  return out;
}

/** Table 1 opens with the first move and each one after it adds another. */
export const movesFor = (table: number): MoveId[] => MOVES.slice(0, table + 1).map((m) => m.id);
/** The move a table brings with it. */
export const newMove = (table: number): MoveDef | undefined => MOVES[table];

// ── Monkey's thread ─────────────────────────────────────────────────
const THREAD = { max: 260, points: 48, min: 20 }; // cm it may be long, points kept, cm below which it is not a line yet

/** Points every `step` cm along a line. */
function alongLine(points: Pt[], step: number): Pt[] {
  const out = [points[0]];
  let due = step;
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]];
    const l = Math.hypot(b.x - a.x, b.y - a.y);
    for (; due <= l; due += step) out.push({ x: a.x + ((b.x - a.x) * due) / l, y: a.y + ((b.y - a.y) * due) / l });
    due -= l;
  }
  return out;
}

/** What was drawn, made into a line the cue ball can follow: even steps, on the cloth, around the pockets, and only so long. Null when it is too short to be one. */
export function smoothPath(drawn: Pt[]): Pt[] | null {
  if (drawn.length < 2) return null;
  const cm = 1;
  const kept = alongLine(drawn, cm).slice(0, THREAD.max / cm + 1);
  if ((kept.length - 1) * cm < THREAD.min) return null;
  const step = Math.max(1, Math.ceil((kept.length - 1) / (THREAD.points - 1)));
  const inset = (v: number, max: number) => Math.min(max - BALL_R - 0.1, Math.max(BALL_R + 0.1, v));
  return kept
    .filter((_, i) => i % step === 0 || i === kept.length - 1)
    .slice(0, THREAD.points)
    .map((p, i) => {
      if (!i) return p; // the cue ball is already there
      const q = { x: inset(p.x, TABLE_W), y: inset(p.y, TABLE_H) };
      for (const k of POCKETS) {
        const d = Math.hypot(q.x - k.x, q.y - k.y) || 1;
        const min = k.capture + TRIAL.wide + 1;
        if (d < min) Object.assign(q, { x: inset(k.x + ((q.x - k.x) / d) * min, TABLE_W), y: inset(k.y + ((q.y - k.y) / d) * min, TABLE_H) });
      }
      return { x: Math.round(q.x * 100) / 100, y: Math.round(q.y * 100) / 100 };
    });
}

// ── State ───────────────────────────────────────────────────────────
export type WuxiaSetup = { game: 'trial'; table: number } | { game: 'duel' | 'pvp'; moves: MoveId[]; rival: MoveId[] };

export interface WuxiaState {
  game: 'trial' | 'duel' | 'pvp';
  table: number; // trial
  moves: Record<Side, MoveId[]>;
  qi: Record<Side, number>;
  toward: number; // trial: balls potted since the last Qi
  balls: Record<Side, number>; // potted this round
  rounds: Record<Side, number>; // won
  opener: Side; // who broke this round
  armed: MoveId | null;
  pocket: number | null; // where the scorpion sits, once chosen
  carried: MoveId | null; // Flash Step was used: the shot after it cannot have a second one, or carry another move
  stars: number; // for the table just won
  // against a friend, as the room has it
  health: Record<Side, number>;
  turns: number; // from 1, both players' together
}

export function startWuxia(setup: WuxiaSetup): WuxiaState {
  const trial = setup.game === 'trial';
  const table = trial ? setup.table : 0;
  const known = movesFor(table);
  return {
    game: setup.game,
    table,
    moves: trial ? { you: known, bot: [] } : { you: setup.moves, bot: setup.rival },
    qi: { you: trial ? (newMove(table)?.cost ?? QI_MAX) : 0, bot: 0 },
    toward: 0,
    balls: { you: 0, bot: 0 },
    rounds: { you: 0, bot: 0 },
    opener: 'you',
    armed: null,
    pocket: null,
    carried: null,
    stars: 0,
    health: { you: 0, bot: 0 },
    turns: 0,
  };
}

export const canPay = (w: WuxiaState, side: Side, id: MoveId) => w.moves[side].includes(id) && w.qi[side] >= MOVE_BY_ID[id].cost;
/** One shot carries one move, and Flash Step is good for one a shot too. The other table moves are not part of a shot. */
export const shutOut = (w: Pick<WuxiaState, 'carried'>, id: MoveId) => !!w.carried && (id === 'flash' || !isTableMove(id));
export const canArm = (w: WuxiaState, side: Side, id: MoveId) => canPay(w, side, id) && !shutOut(w, id);
/** With no shots left the trial goes on while a table move can still be paid for. */
export const lastHope = (w: WuxiaState) => w.moves.you.some((id) => isTableMove(id) && canPay(w, 'you', id));

/** The move leaves the hand: its Qi is gone, and against someone the other side gets 1 for having to watch. */
export function payFor(w: WuxiaState, side: Side): WuxiaState {
  if (!w.armed) return w;
  const other = side === 'you' ? 'bot' : 'you';
  const qi = { ...w.qi, [side]: w.qi[side] - MOVE_BY_ID[w.armed].cost };
  if (w.game !== 'trial') qi[other] = Math.min(QI_MAX, qi[other] + 1);
  return { ...w, qi, armed: null, pocket: null };
}

export function settleTrial(w: WuxiaState, r: { potted: number; scratch: boolean; move?: MoveId | null; left: number; shotsLeft: number }): { w: WuxiaState; over: 'win' | 'loss' | null } {
  const count = w.toward + (r.scratch || r.move ? 0 : r.potted);
  const next = { ...w, qi: { ...w.qi, you: Math.min(QI_MAX, w.qi.you + Math.floor(count / QI_EVERY)) }, toward: count % QI_EVERY, balls: { ...w.balls, you: w.balls.you + r.potted } };
  if (!r.left) return { w: { ...next, stars: STAR_AT.filter((n) => r.shotsLeft >= n).length }, over: 'win' };
  return { w: next, over: r.shotsLeft <= 0 && !lastHope(next) ? 'loss' : null };
}

export interface DuelRuling {
  w: WuxiaState;
  again: boolean; // the shooter keeps the table
  round: Side | null; // who just won the round
  match: Side | null;
}

/** After a table move the shooter still has a shot to play. */
export function settleDuel(w: WuxiaState, side: Side, r: { potted: number; scratch: boolean; move: MoveId | null }): DuelRuling {
  const gets = r.scratch ? (side === 'you' ? 'bot' : 'you') : side;
  const balls = { ...w.balls, [gets]: w.balls[gets] + r.potted };
  const qi = r.scratch || r.move || w.carried ? w.qi : { ...w.qi, [side]: Math.min(QI_MAX, w.qi[side] + r.potted) };
  const round = balls[gets] >= DUEL_BALLS ? gets : null;
  const rounds = round ? { ...w.rounds, [round]: w.rounds[round] + 1 } : w.rounds;
  return { w: { ...w, balls, qi, rounds }, again: !r.scratch && (r.potted > 0 || isTableMove(r.move)), round, match: round && rounds[round] >= DUEL_ROUNDS ? round : null };
}

/** The next round of a match: whoever broke the last one now watches, and nobody has any Qi. */
export const nextRound = (w: WuxiaState): WuxiaState => ({ ...w, balls: { you: 0, bot: 0 }, qi: { you: 0, bot: 0 }, opener: w.opener === 'you' ? 'bot' : 'you', armed: null, pocket: null, carried: null });

/** Is this spot clear of where the cue ball starts? For the test that keeps the shapes honest. */
export const nearCueSpot = (p: Pt) => Math.hypot(p.x - HEAD_SPOT.x, p.y - HEAD_SPOT.y) < BALL_R * 4;
