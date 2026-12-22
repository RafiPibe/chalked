import { ballValue, SCORE, suitForNumber } from './config';
import type { Ident, Modifier, RunBall, RunStreakState, Suit, TempOverrides } from './types';

/** Shift a number by delta; landing on 8 continues one more step the same way. Clamped 1..15. */
export function shiftSkipEight(n: number, delta: number): number {
  let next = n + delta;
  if (next === 8) next += Math.sign(delta);
  return Math.max(1, Math.min(15, next));
}

/** Raise a ball by delta. Whatever goes past 15 is added to its plus. */
export function shiftUp(b: Ident, delta: number): Ident {
  const plus = (b.plus ?? 0) + Math.max(0, b.number + delta - 15);
  return { ...ident(shiftSkipEight(b.number, delta)), plus: plus || undefined };
}

export function ident(number: number): Ident {
  return { number, suit: suitForNumber(number) };
}

/** Colour twin: 1↔9 … 7↔15. 8 has no twin and is returned unchanged. */
export function twinNumber(n: number): number {
  if (n === 8) return 8;
  return n < 8 ? n + 8 : n - 8;
}

export function suitFlip(b: Ident): Ident {
  return ident(twinNumber(b.number));
}

export function bumpUp(b: Ident): Ident {
  return b.suit === 'eight' ? b : shiftUp(b, 2);
}

export function dropDown(b: Ident): Ident {
  return b.suit === 'eight' ? b : ident(shiftSkipEight(b.number, -2));
}

/** Drop & Cash: returns the new ident and chips gained (+$2 only if the number actually fell). */
export function dropAndCash(b: Ident): { next: Ident; chips: number } {
  const next = dropDown(b);
  return { next, chips: next.number < b.number ? 2 : 0 };
}

export function wildEight(b: Ident): Ident {
  return b.suit === 'eight' ? ident(15) : ident(8);
}

export function nextRunNumber(streak: RunStreakState): number {
  return streak.lastPottedNumber === null ? 1 : Math.max(1, Math.min(15, streak.lastPottedNumber + 1));
}

export function dialIn(streak: RunStreakState): Ident {
  return ident(nextRunNumber(streak));
}

/** Mirror Ball: target copies the source's number, suit and modifier. The higher plus of the two is kept. */
export function mirrorBall(target: RunBall, source: RunBall): RunBall {
  return { ...target, number: source.number, suit: source.suit, modifier: source.modifier, plus: Math.max(target.plus ?? 0, source.plus ?? 0) || undefined };
}

/** Table Wash: every non-8 ball becomes its twin in the chosen suit, for this shot only. */
export function tableWash(balls: Array<Ident & { id: number }>, suit: 'solid' | 'stripe'): TempOverrides {
  const out: TempOverrides = {};
  for (const b of balls) {
    if (b.suit === 'eight') continue;
    out[b.id] = b.suit === suit ? { number: b.number, suit: b.suit } : suitFlip(b);
  }
  return out;
}

export function isMutated(b: RunBall, eff: Ident = b): boolean {
  return eff.number !== b.originalNumber || eff.suit !== b.originalSuit || !!eff.plus;
}

export function effectiveIdent(b: RunBall, temp: TempOverrides): Ident {
  const { number, suit } = temp[b.id] ?? b;
  return { number, suit, plus: b.plus };
}

export function identLabel(b: Ident): string {
  const name = b.suit === 'eight' ? '8-Ball' : `${suitName(b.suit)} ${b.number}`;
  return b.plus ? `${name} +${b.plus}` : name;
}

export function scoredValue(b: Ident, modifier: Modifier | null): number {
  const v = ballValue(b.number, b.plus);
  return modifier === 'glass' ? Math.round(v * SCORE.glassMult) : v;
}

export function previewLabel(b: Ident, modifier: Modifier | null): string {
  return `${identLabel(b)} (${scoredValue(b, modifier)})`;
}

export function formatBeforeAfter(before: Ident, after: Ident, modBefore: Modifier | null, modAfter: Modifier | null = modBefore): string {
  return `${previewLabel(before, modBefore)} → ${previewLabel(after, modAfter)}`;
}

export function sameIdent(a: Ident, b: Ident): boolean {
  return a.number === b.number && a.suit === b.suit && (a.plus ?? 0) === (b.plus ?? 0);
}

export function suitName(s: Suit): string {
  return s === 'eight' ? 'Eight' : s === 'solid' ? 'Solid' : 'Stripe';
}

/** Apply a single-ball permanent transform card. Returns null when the ball is not eligible. */
export function applyBallTransform(cardId: string, ball: RunBall, streak: RunStreakState): { next: RunBall; chips: number } | null {
  const cur: Ident = ball;
  let next: Ident;
  let chips = 0;
  switch (cardId) {
    case 'suit_flip':
      if (cur.suit === 'eight') return null;
      next = suitFlip(cur);
      break;
    case 'bump_up':
      if (cur.suit === 'eight') return null;
      next = bumpUp(cur);
      break;
    case 'drop_and_cash': {
      if (cur.suit === 'eight') return null;
      const r = dropAndCash(cur);
      next = r.next;
      chips = r.chips;
      break;
    }
    case 'wild_eight':
      next = wildEight(cur);
      break;
    case 'dial_in':
      next = dialIn(streak);
      break;
    default:
      return null;
  }
  return { next: { ...ball, ...next }, chips };
}
