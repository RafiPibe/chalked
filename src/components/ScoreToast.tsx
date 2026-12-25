import { useMemo } from 'react';
import { useShallow } from 'zustand/shallow';
import { formatChips, formatNumber, scoreHeat } from '../game/scoring';
import type { LineItem } from '../game/types';
import { TOUR, useGameStore } from '../store/gameStore';
import { pageStep, TAP } from '../viewport';
import { LaughingSkull } from './DoomIntro';
import { Flames } from './Flames';
import { SadSkull } from './Duel';

const KIND_COLOR: Record<string, string> = {
  base: 'text-fg',
  flat: 'text-fg-2',
  mult: 'text-fg',
  times: 'text-amber',
  chips: 'text-fg-2',
  info: 'text-fg-3',
  bust: 'text-neg',
};

/** Shown big and red when a shot pots nothing. */
const TAUNTS = ['skill issue?', 'ahh almost', 'wtf was that?', 'ballright', 'the pockets are over there', 'did you mean to do that?', 'my grandma breaks harder', 'nice try i guess'];

/** Under the red 0 when you pot the cue ball. */
const SCRATCHED = ['wrong ball, genius', 'the white one stays on the table', 'you had one job', 'that one is not worth any points', 'did the cue ball owe you money?', 'bold strategy, zero points', 'maybe try bowling', 'even the cue ball wanted out'];

/** Shown big and blue when the Devil's shot scores nothing. */
const RELIEF = ['phew', 'that was close', 'dodged that one', 'not today, devil', 'he choked', 'and breathe', 'even the devil misses', 'lucky you'];

/** What a step adds. Shown big in the centre: base (+) in blue, mult (×) in red. */
const step = (it: LineItem) =>
  it.kind === 'mult' ? `${it.value >= 0 ? '+' : ''}${formatNumber(it.value)}×` : it.kind === 'times' ? `×${it.value}` : it.kind === 'base' || it.kind === 'flat' ? `+${it.value}` : it.kind === 'chips' ? formatChips(it.value) : '';

/** Fly the final total up into the HUD score; 450+750ms matches the engine's 1.2s hold, so it lands as endScoring updates that number. */
function flyToHud(el: HTMLDivElement | null) {
  const target = document.getElementById('hud-score');
  if (!el || !target || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const a = el.getBoundingClientRect();
  const b = target.getBoundingClientRect();
  const { x: dx, y: dy } = pageStep(b.left + b.width / 2 - (a.left + a.width / 2), b.top + b.height / 2 - (a.top + a.height / 2));
  el.animate(
    [{ transform: 'none' }, { transform: `translate(${dx}px, ${dy}px) scale(${target.offsetHeight / el.offsetHeight})`, opacity: 0.6 }],
    { delay: 450, duration: 750, easing: 'cubic-bezier(0.55,0,0.45,1)', fill: 'forwards' },
  );
}

/** Step-by-step scoring breakdown shown while the SCORING phase plays out. */
export function ScoreToast() {
  const { bot, breakdown, shown, coinInAir, phase, isBreak, score, target, fresh } = useGameStore(useShallow((s) => ({ bot: s.turn === 'bot', score: s.currentScore, target: s.targetScore, breakdown: s.breakdown, shown: s.breakdownShown, coinInAir: s.coinInAir, phase: s.phase, isBreak: s.isBreak, fresh: s.hint < TOUR.length })));
  const luck = useMemo(Math.random, [breakdown]);
  if (phase !== 'SCORING' || !breakdown) return null;
  const items = breakdown.items.slice(0, shown);
  let base = 0;
  let mult = 1;
  for (const it of items) {
    if (it.kind === 'base' || it.kind === 'flat') base += it.value;
    if (it.kind === 'mult') mult += it.value;
    if (it.kind === 'times') mult = Math.max(1, mult) * it.value;
  }
  const done = shown > breakdown.items.length;
  const empty = breakdown.items.length === 0;
  const scratched = !bot && breakdown.busted === 'scratch'; // gets the red 0 even if nothing else dropped
  const whiff = !isBreak && !scratched && !breakdown.total && !breakdown.items.some((it) => it.source === 'ball'); // nothing potted, nothing earned
  const relief = bot && (whiff || !!breakdown.busted);
  const gloat = bot && !relief && breakdown.total > 0;
  const lines = relief ? RELIEF : TAUNTS;
  const last = items[items.length - 1];
  // currentScore already holds this shot's total, so swap it for what has been counted so far
  const counted = done ? breakdown.total : Math.round(base * Math.max(1, mult));
  const heat = breakdown.busted ? 0 : scoreHeat(score - breakdown.total + counted, target);

  return (
    <>
    {/* his face, above whatever is in the middle */}
    {(gloat || relief) && (
      <div className={`devil-face ${done && gloat ? 'devil-face-out' : ''}`} aria-hidden>
        {relief ? <SadSkull /> : <LaughingSkull size="size-(--face)" />}
      </div>
    )}
    {(whiff || relief) && (
      <div className="pointer-events-none absolute inset-0 z-50 flex items-center justify-center">
        <div className={`taunt max-w-[80%] text-center font-display text-[112px] phone:text-[72px] leading-[0.9] ${relief ? 'text-[#62b0ea]' : 'text-neg'} [text-shadow:0_4px_24px_rgba(0,0,0,0.75)]`}>{lines[Math.floor(luck * lines.length)]}</div>
      </div>
    )}
    {!whiff && !relief && !empty && !coinInAir && (
      <div className="pointer-events-none absolute inset-0 isolate z-50 flex items-center justify-center">
        {heat > 0 && (
          // outside the keyed step below, so the fire keeps burning between steps; it dies as the total flies off
          <div className={`absolute left-1/2 top-1/2 h-40 -translate-y-1/2 phone:[zoom:0.65] transition-opacity duration-300 ${done ? 'opacity-0 delay-[450ms]' : ''}`}>
            <Flames heat={heat} width={Math.min(640, 160 + String(counted).length * 70)} height={300} />
          </div>
        )}
        <div key={shown} className="rise-in flex flex-col items-center gap-2 leading-none tabular-nums [text-shadow:0_4px_24px_rgba(0,0,0,0.75)]">
          {done ? (
            <>
              <div ref={breakdown.busted ? undefined : flyToHud} className={`font-display text-[160px] phone:text-[104px] ${breakdown.busted ? 'text-neg' : 'text-fg'}`}>{breakdown.total.toLocaleString()}</div>
              {scratched && <div className="whitespace-nowrap font-display text-[48px] text-fg phone:text-[34px]">{SCRATCHED[Math.floor(luck * SCRATCHED.length)]}</div>}
            </>
          ) : (
            <>
              {last && <div className="text-[20px] font-medium text-fg">{last.label}</div>}
              {last && step(last) && <div className={`font-display text-[128px] phone:text-[84px] ${last.kind === 'mult' || last.kind === 'times' ? 'text-neg' : 'text-chalk'}`}>{step(last)}</div>}
              <div className="font-display text-[40px] text-fg-2 phone:text-[30px]">
                <span className="text-chalk">{base}</span> × <span className="text-neg">{formatNumber(Math.max(1, mult))}</span>
              </div>
            </>
          )}
        </div>
      </div>
    )}
    {fresh && !done && !coinInAir && <p className="surface pointer-events-none absolute left-1/2 top-4 z-50 -translate-x-1/2 rounded-xl px-4 py-2 text-[13px] text-fg-2 phone:top-1 phone:py-1">{TAP} the table to skip the count</p>}
    <div className="surface pointer-events-none absolute right-4 top-4 z-20 w-56 rounded-xl p-4 shadow-[0_8px_24px_rgba(0,0,0,0.45)] phone:hidden">
      <div className="text-[13px] text-fg-2">{isBreak ? 'Break shot' : 'Shot breakdown'}</div>
      {empty && <div className="mt-1 text-[13px] text-fg-3">No pots, streak {breakdown.nextStreak.lastPottedNumber === null ? 'reset' : 'kept'}</div>}
      <ul className="mt-2 max-h-[calc(var(--app-h)*0.38)] space-y-1 overflow-hidden text-[13px] leading-5">
        {items.slice(-14).map((it, i) => (
          <li key={i} className={`rise-in flex justify-between gap-2 ${it.label.startsWith('RUN') ? 'text-amber' : KIND_COLOR[it.kind]}`}>
            <span className="min-w-0">{it.label}</span>
            <span className="shrink-0 tabular-nums">{step(it)}</span>
          </li>
        ))}
      </ul>
      {!empty && (
        <div className="mt-3 flex items-baseline justify-between border-t border-line pt-3 tabular-nums">
          <span className="text-[13px] text-fg-2">
            {base} × {formatNumber(Math.max(1, mult))}
          </span>
          <span className={`font-display text-[32px] leading-none ${breakdown.busted ? 'text-neg' : 'text-fg'}`}>{done ? breakdown.total.toLocaleString() : '…'}</span>
        </div>
      )}
    </div>
    </>
  );
}
