import { suitForNumber } from './config';
import type { ShotTelemetry, Suit } from './types';

export type Group = 'solid' | 'stripe';

export const otherGroup = (g: Group | null): Group | null => g && (g === 'solid' ? 'stripe' : 'solid');

export interface Ruling {
  foul: 'scratch' | 'miss' | 'wrong' | 'rail' | null;
  group: Group | null; // the shooter's group after this shot
  again: boolean; // the shooter keeps the table
  respotEight: boolean; // the 8 fell on the break
  over: 'win' | 'loss' | null; // for the shooter
}

/** Which balls may be hit first: any but the 8 while the table is open, then your own, then the 8. */
export function legalBalls(group: Group | null, tableIds: number[]): number[] {
  const own = tableIds.filter((id) => (group ? suitForNumber(id) === group : id !== 8));
  return own.length ? own : tableIds.filter((id) => id === 8);
}

/** Judge one shot of 8-ball. `before` is what lay on the table when it was taken. Pockets are not called. */
export function judge(isBreak: boolean, group: Group | null, before: number[], t: Pick<ShotTelemetry, 'pots' | 'scratch' | 'firstContactId' | 'totalCushionHits'>): Ruling {
  const legal = legalBalls(group, before);
  const potted = t.pots.map((p) => p.id);
  const first = t.firstContactId;
  // shortcut: a rail touched before the first ball counts too, split the telemetry if that ever matters
  const foul = t.scratch ? 'scratch' : first === null ? 'miss' : !isBreak && !legal.includes(first) ? 'wrong' : !isBreak && !potted.length && !t.totalCushionHits ? 'rail' : null;

  const eight = potted.includes(8);
  if (eight && !isBreak) return { foul, group, again: false, respotEight: false, over: !foul && legal.includes(8) ? 'win' : 'loss' };

  const suits = potted.map(suitForNumber).filter((s): s is Exclude<Suit, 'eight'> => s !== 'eight');
  // balls made on the break leave the table open
  const next = group ?? (foul || isBreak ? null : (suits[0] ?? null));
  const again = !foul && (isBreak ? potted.length > 0 : suits.some((s) => s === next));
  return { foul, group: next, again, respotEight: eight, over: null };
}

/** May a ball of this suit score for someone with this group? `gone`: none of their own are left, so they may take any. The 8 has its own rule. */
export const pays = (suit: Suit, group: Group | null, gone: boolean) => !group || gone || suit === 'eight' || suit === group;

/** Devil's Dealing by Classic rules: whose balls are whose after a shot, and does the shooter go again? `potted` is in the order they dropped. */
export function judgeDuel(isBreak: boolean, group: Group | null, gone: boolean, potted: Suit[], foul: boolean): Pick<Ruling, 'group' | 'again'> {
  const next = group ?? (foul || isBreak ? null : (potted.find((s) => s !== 'eight') as Group | undefined) ?? null);
  return { group: next, again: !foul && (isBreak ? potted.length > 0 : !gone && !!next && potted.includes(next)) };
}
