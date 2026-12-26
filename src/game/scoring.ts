import { SCORE } from './config';
import { RELIC_BY_ID } from './content';
import { identLabel, scoredValue, suitFlip } from './transforms';
import type { Ident, LineItem, PottedBall, RunStreakState, ScoringInput, ScoringResult, StreakStep, Suit } from './types';

export const EMPTY_STREAK: RunStreakState = { rackRunSequence: [], lastPottedNumber: null };

/** Does `n` continue a streak whose last number is `last`? */
export function continuesStreak(last: number | null, n: number, bridge: boolean): boolean {
  if (last === null) return false;
  return bridge ? n > last && n <= last + 3 : n === last + 1;
}

/** Numbers that would extend the current streak (for halos / tooltips). */
export function nextTargetNumbers(streak: RunStreakState, bridge: boolean): number[] {
  const last = streak.lastPottedNumber;
  if (last === null) return [];
  const span = bridge ? 3 : 1;
  const out: number[] = [];
  for (let k = 1; k <= span; k++) if (last + k <= 15) out.push(last + k);
  return out;
}

export function runStepBonus(length: number): number {
  return SCORE.runStep * (length - 1);
}

/** How many solids or stripes in a row a ball of this suit makes, after the balls already potted this rack. An 8 is neither. */
export function flushWith(potted: Ident[], suit: Suit): number {
  if (suit === 'eight') return 0;
  let n = 1;
  for (let i = potted.length - 1; i >= 0 && potted[i].suit === suit; i--) n++;
  return n;
}

export const flushBonus = (length: number) => SCORE.flushStep * Math.max(0, length - 1);

/**
 * Advance the Run Streak through potted balls in chronological order.
 * Pure: returns the new state and one step per pot.
 */
export function advanceStreak(start: RunStreakState, pots: Pick<PottedBall, 'id' | 'number' | 'suit'>[], bridge: boolean) {
  let seq = start.rackRunSequence.slice();
  let last = start.lastPottedNumber;
  const steps: StreakStep[] = [];
  for (const p of pots) {
    if (continuesStreak(last, p.number, bridge)) {
      seq.push({ number: p.number, suit: p.suit });
      steps.push({ ballId: p.id, length: seq.length, bonus: runStepBonus(seq.length), extended: true });
    } else {
      seq = [{ number: p.number, suit: p.suit }];
      steps.push({ ballId: p.id, length: 1, bonus: 0, extended: false });
    }
    last = p.number;
  }
  return { streak: { rackRunSequence: seq, lastPottedNumber: last } as RunStreakState, steps };
}

/**
 * Shot Score = round((sumBallValues + flatBonuses) × totalMultiplier)
 * Order: ball values → trick modifiers → cards (play order) → relics (slot order) → every Foil +50 → every ×N.
 */
export function scoreShot(input: ScoringInput): ScoringResult {
  const { pots, played, relics } = input;
  const has = (id: string) => played.includes(id);
  const relic = (id: string) => relics.includes(id);
  const bridge = has('bridge_shot');
  const earlyEightCard = has('early_eight');
  const mulligan = has('mulligan_chalk');

  const items: LineItem[] = [];
  let base = 0;
  let mult = 1;
  let chips = 0;
  const addBase = (it: Omit<LineItem, 'kind'>, kind: 'base' | 'flat' = 'flat') => {
    base += it.value;
    items.push({ ...it, kind });
  };
  const addMult = (it: Omit<LineItem, 'kind'>) => {
    mult += it.value;
    items.push({ ...it, kind: 'mult' });
  };
  const addChips = (it: Omit<LineItem, 'kind'>) => {
    chips += it.value;
    items.push({ ...it, kind: 'chips' });
  };

  // 1. Ball values
  const ballVals = new Map<number, number>();
  for (const p of pots) {
    const v = scoredValue(p, p.modifier);
    ballVals.set(p.id, v);
    addBase({ label: `${identLabel(p)}${p.modifier === 'glass' ? ' ×2.5 glass' : ''}`, value: v, source: 'ball', ballId: p.id, x: p.x, y: p.y }, 'base');
    if (p.suit === 'solid') addMult({ label: 'Solid', value: SCORE.solid, source: 'ball', ballId: p.id, x: p.x, y: p.y });
  }

  // 2. Trick modifiers
  const perBallTrickMult = new Map<number, number>();
  const bumpTrick = (id: number, v: number) => perBallTrickMult.set(id, (perBallTrickMult.get(id) ?? 0) + v);
  let cleanCount = 0;
  let cleanFlat = 0;
  let bankCount = 0;
  for (const p of pots) {
    if (p.bankShot) {
      bankCount++;
      bumpTrick(p.id, SCORE.bank);
      addMult({ label: 'Bank Shot', value: SCORE.bank, source: 'trick', ballId: p.id, x: p.x, y: p.y });
    } else {
      cleanCount++;
      cleanFlat += SCORE.clean;
      addBase({ label: 'Clean Pocket', value: SCORE.clean, source: 'trick', ballId: p.id, x: p.x, y: p.y });
    }
    if (p.comboLinks > 0) {
      const v = SCORE.combo * p.comboLinks;
      bumpTrick(p.id, v);
      addMult({ label: `Combination ×${p.comboLinks}`, value: v, source: 'trick', ballId: p.id, x: p.x, y: p.y });
    }
  }
  if (pots.length > 1) addMult({ label: `Multi-Pot ×${pots.length}`, value: SCORE.multiPot * (pots.length - 1), source: 'trick' });

  const { streak: advanced, steps } = advanceStreak(input.streak, pots, bridge);
  for (const s of steps) {
    if (!s.extended || s.bonus === 0) continue;
    const p = pots.find((q) => q.id === s.ballId)!;
    bumpTrick(p.id, s.bonus);
    addMult({ label: `RUN ×${s.length}`, value: s.bonus, source: 'trick', ballId: p.id, x: p.x, y: p.y });
  }

  const potted = input.potted.slice();
  const flushMult = new Map<number, number>();
  for (const p of pots) {
    const flush = flushWith(potted, p.suit);
    if (flush > 1) {
      flushMult.set(p.id, flushBonus(flush));
      bumpTrick(p.id, flushBonus(flush));
      addMult({ label: `Flush ×${flush}`, value: flushBonus(flush), source: 'trick', ballId: p.id, x: p.x, y: p.y });
    }
    const same = potted.filter((q) => q.number === p.number).length;
    potted.push({ number: p.number, suit: p.suit });
    if (!same) continue;
    const v = SCORE.pair * same;
    bumpTrick(p.id, v);
    addMult({ label: same === 1 ? `Pair of ${p.number}s` : `${same + 1} of a kind`, value: v, source: 'trick', ballId: p.id, x: p.x, y: p.y });
  }

  // 3. Cards, in play order (each card counted once)
  const seen = new Set<string>();
  for (const id of played) {
    if (seen.has(id)) continue;
    seen.add(id);
    if (id === 'stripe_fever') {
      for (const p of pots.filter((q) => q.suit === 'stripe')) {
        addBase({ label: 'Stripe Fever: scores twice', value: ballVals.get(p.id)!, source: 'card', ballId: p.id, x: p.x, y: p.y });
        addMult({ label: 'Stripe Fever', value: 0.5, source: 'card', ballId: p.id, x: p.x, y: p.y });
      }
    } else if (id === 'racing_stripe') {
      for (const p of pots.filter((q) => q.suit === 'stripe' && input.racedIds.includes(q.id))) addMult({ label: 'Racing Stripe', value: 3, source: 'card', ballId: p.id, x: p.x, y: p.y });
    } else if (id === 'power_break') {
      if (pots.length && input.totalCollisions) addBase({ label: `Power Break ×${input.totalCollisions}`, value: 5 * input.totalCollisions, source: 'card' });
    } else if (id === 'solid_surge') {
      for (const p of pots.filter((q) => q.suit === 'solid')) {
        addBase({ label: 'Solid Surge', value: 60, source: 'card', ballId: p.id, x: p.x, y: p.y });
        addMult({ label: 'Solid Surge', value: 0.8, source: 'card', ballId: p.id, x: p.x, y: p.y });
      }
    } else if (id === 'snowball') {
      let solids = input.potted.filter((q) => q.suit === 'solid').length;
      for (const p of pots.filter((q) => q.suit === 'solid')) addMult({ label: `Snowball ×${++solids}`, value: 0.5 * solids, source: 'card', ballId: p.id, x: p.x, y: p.y });
    } else if (id === 'solid_gold') {
      for (const p of pots.filter((q) => q.suit === 'solid')) addChips({ label: 'Solid Gold', value: 3, source: 'card', ballId: p.id, x: p.x, y: p.y });
    } else if (id === 'chalk_up') {
      if (pots.length > 0) addBase({ label: 'Chalk Up', value: 10, source: 'card' });
    } else if (id === 'little_extra') {
      if (pots.length > 0) addMult({ label: 'Little Extra', value: 0.2, source: 'card' });
    } else if (id === 'tip_jar') {
      if (pots.length > 0) addChips({ label: 'Tip Jar', value: 1, source: 'card' });
    } else if (id === 'rail_tax') {
      if (input.totalCushionHits > 0) addBase({ label: `Rail Tax ×${input.totalCushionHits}`, value: 20 * input.totalCushionHits, source: 'card' });
    } else if (id === 'clean_sweep') {
      if (cleanCount > 0) {
        addBase({ label: 'Clean Sweep: double clean', value: cleanFlat, source: 'card' });
        addMult({ label: `Clean Sweep ×${cleanCount}`, value: 0.5 * cleanCount, source: 'card' });
      }
    } else if (id === 'hold_my_beer') {
      if (pots.length === 0) addChips({ label: 'Hold My Beer', value: -3, source: 'card' });
    } else if (id === 'early_eight') {
      for (const p of pots.filter((q) => q.suit === 'eight')) addMult({ label: 'Early Eight', value: 3, source: 'card', ballId: p.id, x: p.x, y: p.y });
    }
  }

  // 4. Relics, left to right
  let glassPolishUsed = input.glassPolishUsed;
  let bonusChalkNext = 0;
  // Corner Lover takes the trick mult off side pots, and what other relics add on top of it
  const trickless = (p: PottedBall) => relic('corner_lover') && p.pocketType !== 'corner';
  relics.forEach((rid, slot) => {
    const name = RELIC_BY_ID[rid]?.name ?? rid;
    const r = { source: 'relic' as const, relicSlot: slot };
    switch (rid) {
      case 'bankers_glove':
        if (bankCount) addChips({ label: name, value: 3 * bankCount, ...r });
        break;
      case 'corner_lover':
        for (const p of pots) {
          if (p.pocketType === 'corner') addMult({ label: `${name}: corner`, value: 1, ...r, ballId: p.id, x: p.x, y: p.y });
          else {
            const lost = perBallTrickMult.get(p.id) ?? 0;
            if (lost > 0) addMult({ label: `${name}: side pocket`, value: -lost, ...r, ballId: p.id, x: p.x, y: p.y });
          }
        }
        break;
      case 'heavy_felt':
        if (pots.length) addBase({ label: `${name} ×${pots.length}`, value: 50 * pots.length, ...r });
        break;
      case 'chain_reaction':
        if (input.totalCollisions >= 2) {
          bonusChalkNext += 1;
          items.push({ label: `${name}: +1 Chalk next shot`, kind: 'info', value: 1, ...r });
        }
        break;
      case 'glass_polish': {
        const first = glassPolishUsed ? undefined : pots.find((p) => p.suit === 'solid');
        if (first) {
          glassPolishUsed = true;
          addBase({ label: name, value: ballVals.get(first.id)!, ...r, ballId: first.id, x: first.x, y: first.y });
        }
        break;
      }
      case 'velvet_cue':
        if (cleanCount) addBase({ label: `${name} ×${cleanCount}`, value: 40 * cleanCount, ...r });
        break;
      case 'pocket_change':
        if (pots.length) addChips({ label: name, value: pots.length, ...r });
        break;
      case 'chameleon_chalk': {
        const hits = pots.filter((p) => input.transformedIds.includes(p.id));
        if (hits.length) addMult({ label: `${name} ×${hits.length}`, value: 0.5 * hits.length, ...r });
        break;
      }
      case 'lucky_seven':
        for (const p of pots) if (p.number === 7) addChips({ label: name, value: 7, ...r, ballId: p.id, x: p.x, y: p.y });
        break;
      case 'small_fry':
        for (const p of pots) if (p.number <= 3) addBase({ label: name, value: 100, ...r, ballId: p.id, x: p.x, y: p.y });
        break;
      case 'elevator_shoes':
        for (const p of pots) {
          const more = scoredValue(suitFlip(p), p.modifier) - ballVals.get(p.id)!;
          if (p.suit === 'solid' && more > 0) addBase({ label: name, value: more, ...r, ballId: p.id, x: p.x, y: p.y }); // a resprayed 9 to 15 has a lower twin
        }
        break;
      case 'solid_ground':
        for (const p of pots) if (p.suit === 'solid' && flushMult.has(p.id) && !trickless(p)) addMult({ label: `${name}: flush`, value: 2 * flushMult.get(p.id)!, ...r, ballId: p.id, x: p.x, y: p.y });
        break;
      case 'house_painter': {
        const m = pots.filter((p) => p.isMutated).length;
        if (m) addBase({ label: `${name} ×${m}`, value: 70 * m, ...r });
        break;
      }
      case 'straight_flush': {
        let seq = input.streak.rackRunSequence.slice();
        for (const p of pots) {
          const s = steps.find((q) => q.ballId === p.id)!;
          seq = s.extended ? [...seq, { number: p.number, suit: p.suit }] : [{ number: p.number, suit: p.suit }];
          if (!s.extended) continue;
          addChips({ label: `${name}: run ×${s.length}`, value: 2, ...r });
          const suit = seq[0].suit;
          if (suit !== 'eight' && seq.every((q) => q.suit === suit) && !trickless(p)) {
            addMult({ label: `${name}: same-suit run`, value: s.bonus, ...r, ballId: p.id, x: p.x, y: p.y });
          }
        }
        break;
      }
      case 'full_house':
        if (pots.length) addMult({ label: `${name} ×${relics.length}`, value: 0.3 * relics.length, ...r });
        break;
      case 'high_stakes': {
        const v = Math.min(3, 0.1 * input.chipsHeld);
        if (pots.length && v) addMult({ label: `${name}: $${input.chipsHeld} held`, value: v, ...r });
        break;
      }
    }
  });

  // Gold chips (ball modifier)
  for (const p of pots.filter((q) => q.modifier === 'gold')) addChips({ label: 'Gold ball', value: 4, source: 'ball', ballId: p.id, x: p.x, y: p.y });

  // 5. Foils, then everything that multiplies. ×N comes last, so where its relic sits does not matter
  mult = Math.max(1, mult);
  for (const f of input.finishes) if (f.finish === 'foil' && pots.length) addBase({ label: `Foil ${f.name}`, value: 50, source: f.relicSlot === undefined ? 'card' : 'relic', relicSlot: f.relicSlot });
  if (base > 0) {
    const times = (it: Omit<LineItem, 'kind'>) => {
      mult *= it.value;
      items.push({ ...it, kind: 'times' });
    };
    if (has('hold_my_beer') && pots.length > 1) times({ label: 'Hold My Beer', value: 2, source: 'card' });
    if (has('last_call') && input.lastShot) times({ label: 'Last Call', value: 3, source: 'card' });
    if (has('double_or_nothing')) {
      if (input.coinHeads) times({ label: 'Double or Nothing: heads', value: 2, source: 'card', coin: 'heads' });
      else items.push({ label: 'Double or Nothing: tails', kind: 'info', value: 0, source: 'card', coin: 'tails' });
    }
    const high = pots.find((p) => p.number > 9);
    if (high && relic('cloud_nine')) times({ label: RELIC_BY_ID.cloud_nine.name, value: 2, source: 'relic', relicSlot: relics.indexOf('cloud_nine'), ballId: high.id, x: high.x, y: high.y });
    if (relic('underdog') && pots.length && pots.every((p) => p.number <= 7)) times({ label: RELIC_BY_ID.underdog.name, value: 2, source: 'relic', relicSlot: relics.indexOf('underdog') });
    if (input.cut) times({ label: input.cut < 1 ? 'Going easy on you' : "Devil's cut", value: input.cut, source: 'rule' });
    for (const f of input.finishes) if (f.finish === 'shiny') times({ label: `Shiny ${f.name}`, value: 2, source: f.relicSlot === undefined ? 'card' : 'relic', relicSlot: f.relicSlot });
  }

  // 6. Rules: scratch / early-8 / streak resets
  const early8Bust = input.earlyEightPotted && !earlyEightCard;
  const mulliganed = input.scratch && mulligan;
  if (mulliganed) items.push({ label: 'Mulligan Chalk: scratch refunded', kind: 'info', value: 0, source: 'rule' });
  const busted: ScoringResult['busted'] = early8Bust ? 'early8' : input.scratch && !mulligan ? 'scratch' : null;

  let nextStreak = advanced;
  if (busted) nextStreak = EMPTY_STREAK;
  else if (pots.length === 0 && !mulliganed && !bridge && !relic('scorekeepers_tab')) nextStreak = EMPTY_STREAK;

  const lockNextCard = pots.length === 0; // only consumed when Tax Collector is the boss

  let total = Math.round(base * mult);
  if (busted) {
    items.push({ label: busted === 'scratch' ? 'SCRATCH — shot voided' : 'EARLY 8 — shot voided, −1 shot', kind: 'bust', value: 0, source: 'rule' });
    total = 0;
  }
  // a voided shot pays no chips either, but what a card costs still goes
  const voided = (it: LineItem) => busted && it.kind === 'chips' && it.value > 0;
  chips -= items.filter(voided).reduce((sum, it) => sum + it.value, 0);

  return { total, base, mult, items: items.filter((it) => !voided(it)), chips, nextStreak, steps, glassPolishUsed: busted ? input.glassPolishUsed : glassPolishUsed, busted, early8Bust, mulliganed, bonusChalkNext, lockNextCard };
}

export const formatChips = (n: number) => (n < 0 ? `−$${-n}` : `+$${n}`);
export const formatNumber = (n: number) => (Number.isInteger(n) ? `${n}` : n.toFixed(1));

/** Fire on the score: 0 until it is double the target, then 0.3 up to 1 at 6x. A narrow win stays plain. */
export const scoreHeat = (score: number, target: number) => (score < target * 2 ? 0 : Math.min(1, 0.3 + (score / target - 2) * 0.175));
