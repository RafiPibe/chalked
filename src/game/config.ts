import type { PocketType, Suit } from './types';

// ── Table (logical units: centimetres) ──────────────────────────────
export const TABLE_W = 254;
export const TABLE_H = 127;
export const BALL_R = 3.2;
export const RAIL = 15; // drawn cushion+rail width around the playing surface

export const HEAD_SPOT = { x: TABLE_W * 0.25, y: TABLE_H / 2 };
export const FOOT_SPOT = { x: TABLE_W * 0.75, y: TABLE_H / 2 };

export interface Pocket {
  id: number;
  x: number;
  y: number;
  type: PocketType;
  capture: number; // capture radius for the ball centre
}

/**
 * Side pockets sit back in the rail behind a gap in the cushion, this far to each side of the middle.
 * A ball has to be sent in through the gap: one rolling along the rail goes past.
 */
export const SIDE_MOUTH = 8.2;

export const POCKETS: Pocket[] = [
  { id: 0, x: 0, y: 0, type: 'corner', capture: 7.6 },
  { id: 1, x: TABLE_W / 2, y: -3.6, type: 'side', capture: 5.6 },
  { id: 2, x: TABLE_W, y: 0, type: 'corner', capture: 7.6 },
  { id: 3, x: 0, y: TABLE_H, type: 'corner', capture: 7.6 },
  { id: 4, x: TABLE_W / 2, y: TABLE_H + 3.6, type: 'side', capture: 5.6 },
  { id: 5, x: TABLE_W, y: TABLE_H, type: 'corner', capture: 7.6 },
];

// ── Physics ─────────────────────────────────────────────────────────
export const TICK_HZ = 60;
export const SUBSTEPS = 10;
export const DT = 1 / (TICK_HZ * SUBSTEPS);
export const MAX_SHOT_SPEED = 620; // cm/s at full power
export const ROLL_DECEL = 55; // cm/s² constant rolling resistance
export const LINEAR_DAMP = 0.42; // 1/s velocity-proportional damping
export const SLEEP_SPEED = 1.6; // cm/s
export const CUSHION_RESTITUTION = 0.82;
export const BOUNCY_RESTITUTION = 0.98;
export const BALL_RESTITUTION = 0.92;
export const BUMPER_RADIUS = 7;
export const MAGNET_RADIUS = 30;
export const MAGNET_PULL = 260; // cm/s² at the rim of the pull zone
export const MAGNET_CAPTURE_BONUS = 2.2;
export const VOLATILE_RADIUS = 36;
export const VOLATILE_IMPULSE = 260;
export const SPIN_FOLLOW = 0.62;
export const SPIN_SIDE = 0.38;

// ── Run structure ───────────────────────────────────────────────────
export const VENUES = ['Dive Bar', 'Neon Parlor', 'High-Roller Lounge', 'Grand Final'] as const;
export const RACKS_PER_VENUE = 3;
// Set with `npm run balance`: a decent bot (0.6° aim error) clears rack 1 ~99% of the time, boss racks 95 / 89 / 86 / 82%, and wins about 1 run in 3.
export const TARGET_SCORES: number[][] = [
  [300, 700, 1200],
  [1800, 2600, 3500],
  [3900, 5100, 6000],
  [6400, 7500, 8600],
];

/** Endless, past the Grand Final: every rack asks for half as much again as the one before. */
export const ENDLESS_GROWTH = 1.5;

export function targetFor(venue: number, rack: number): number {
  if (venue < VENUES.length) return TARGET_SCORES[venue][rack];
  const past = (venue - VENUES.length) * RACKS_PER_VENUE + rack + 1;
  return Math.round((TARGET_SCORES[VENUES.length - 1][RACKS_PER_VENUE - 1] * ENDLESS_GROWTH ** past) / 100) * 100;
}
export const SHOTS_PER_RACK = 7;
export const HAND_SIZE = 5;
export const BASE_CHALK = 3;
export const MAX_RELICS = 5;
export const TABLE_CLEAR_BONUS = 500; // × global rack number (1..12)

// ── Economy ─────────────────────────────────────────────────────────
export const RACK_CHIPS_BASE = 6;
export const RACK_CHIPS_PER_SHOT = 2;
export const PRICES = {
  cardMin: 4,
  cardMax: 7,
  relicMin: 8,
  relicMax: 12,
  modifier: 6,
  repaint: 4,
  removal: 5,
  reroll: 3,
};

// ── Scoring ─────────────────────────────────────────────────────────
export const SCORE = {
  ballBase: 50,
  perNumber: 10,
  glassMult: 2.5,
  bank: 1.5,
  combo: 1.0,
  multiPot: 0.5,
  clean: 25,
  runStep: 1,
  pair: 1.5, // for each earlier pot of the same number this rack
};

// ── Ball colours (classic billiard pairs) ───────────────────────────
export const BALL_COLORS: Record<number, string> = {
  1: '#f2c230',
  2: '#2457b8',
  3: '#d23a2c',
  4: '#6c3a9e',
  5: '#ec7a22',
  6: '#21804a',
  7: '#7e2430',
  8: '#151515',
};

export function ballColor(n: number): string {
  if (n === 8) return BALL_COLORS[8];
  return BALL_COLORS[((n - 1) % 8) + 1] ?? '#888';
}

export function suitForNumber(n: number): Suit {
  return n === 8 ? 'eight' : n < 8 ? 'solid' : 'stripe';
}

export function ballValue(n: number, plus = 0): number {
  return SCORE.ballBase + (n + plus) * SCORE.perNumber;
}
