import { useLayoutEffect, useRef, useState } from 'react';
import { useShallow } from 'zustand/shallow';
import { MODIFIER_BY_ID } from '../game/content';
import { nextTargetNumbers, runStepBonus } from '../game/scoring';
import { applyBallTransform, effectiveIdent, formatBeforeAfter, identLabel, isMutated, previewLabel, scoredValue, suitName } from '../game/transforms';
import { bridgeActive, useGameStore } from '../store/gameStore';
import { BallSwatch } from './BallSwatch';

export function BallTooltip({ width, height }: { width: number; height: number }) {
  const s = useGameStore(
    useShallow((st) => ({
      hover: st.hover,
      phase: st.phase,
      runBalls: st.runBalls,
      temp: st.tempOverrides,
      streak: st.rackRunStreak,
      played: st.played,
      tableIds: st.tableIds,
      targeting: st.targeting,
    })),
  );
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 220, h: 120 });

  useLayoutEffect(() => {
    if (!ref.current) return;
    const r = ref.current.getBoundingClientRect();
    if (Math.abs(r.width - size.w) > 1 || Math.abs(r.height - size.h) > 1) setSize({ w: r.width, h: r.height });
  });

  const { hover } = s;
  if (!hover || s.phase !== 'AIMING') return null;

  // position: above the ball, flipping below/left/right near edges
  const gap = hover.r + 10;
  let top = hover.y - gap - size.h;
  if (top < 6) top = Math.min(height - size.h - 6, hover.y + gap);
  let left = hover.x - size.w / 2;
  left = Math.max(6, Math.min(width - size.w - 6, left));

  const body = (() => {
    if (hover.ballId === 0) {
      return (
        <div className="flex items-center gap-2">
          <BallSwatch ident={null} cue size={26} />
          <div>
            <div className="text-[15px] font-medium leading-5">Cue ball</div>
            <div className="text-[12px] text-fg-2">Set spin bottom right, pull back to shoot</div>
          </div>
        </div>
      );
    }
    const ball = s.runBalls.find((b) => b.id === hover.ballId);
    if (!ball) return null;
    const eff = effectiveIdent(ball, s.temp);
    const mutated = isMutated(ball, eff);
    const value = scoredValue(eff.number, ball.modifier);
    const earlyEightCard = s.played.some((p) => p.cardId === 'early_eight');
    const otherNonEight = s.tableIds.some((id) => {
      if (id === ball.id) return false;
      const rb = s.runBalls.find((b) => b.id === id);
      return rb ? effectiveIdent(rb, s.temp).suit !== 'eight' : false;
    });
    const nexts = nextTargetNumbers(s.streak, bridgeActive(s));
    const inRun = nexts.includes(eff.number);
    const runLen = s.streak.rackRunSequence.length + 1;

    let preview: { text: string; warn?: string } | null = null;
    const tg = s.targeting;
    if (tg?.kind === 'balls') {
      if (tg.cardId === 'mirror_ball') {
        if (tg.picks.length === 0) preview = { text: `Pick as TARGET: ${previewLabel(eff, ball.modifier)}` };
        else {
          const target = s.runBalls.find((b) => b.id === tg.picks[0]);
          if (target) {
            const tEff = { number: target.number, suit: target.suit };
            preview = {
              text: `#${target.id} ${formatBeforeAfter(tEff, { number: ball.number, suit: ball.suit }, target.modifier, ball.modifier)}`,
              warn: ball.suit === 'eight' ? 'Clones an 8-ball' : undefined,
            };
          }
        }
      } else {
        const r = applyBallTransform(tg.cardId, ball, s.streak);
        if (!r) preview = { text: 'Not eligible' };
        else
          preview = {
            text: formatBeforeAfter({ number: ball.number, suit: ball.suit }, r.next, ball.modifier),
            warn: r.next.suit === 'eight' ? 'Becomes an 8-ball: Early-8 risk' : r.chips ? `+$${r.chips}` : undefined,
          };
      }
    }

    return (
      <>
        <div className="flex items-center gap-2">
          <BallSwatch ident={eff} modifier={ball.modifier} size={28} />
          <div className="min-w-0">
            <div className="text-[15px] font-medium leading-5">{identLabel(eff)}</div>
            <div className="text-[12px] text-fg-2">
              Base <span className="font-medium tabular-nums text-fg">{value}</span>
              {ball.modifier === 'glass' && <span> (×2.5 glass)</span>}
              {s.temp[ball.id] && <span className="text-teal"> · washed this shot</span>}
            </div>
          </div>
        </div>
        {(ball.modifier || (eff.suit === 'eight' && otherNonEight && !earlyEightCard)) && (
          <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[12px]">
            {ball.modifier && (
              <span className="flex items-center gap-1.5 text-fg">
                <span className="h-1.5 w-1.5 rounded-full" style={{ background: MODIFIER_BY_ID[ball.modifier].color }} />
                {ball.modifier === 'gold' ? 'Gold +$4' : MODIFIER_BY_ID[ball.modifier].name}
                {ball.modifier === 'glass' && ball.glassHits > 0 ? ', cracked' : ''}
              </span>
            )}
            {eff.suit === 'eight' && otherNonEight && !earlyEightCard && (
              <span className="flex items-center gap-1.5 text-neg">
                <span className="h-1.5 w-1.5 rounded-full bg-neg" />
                Early-8 bust
              </span>
            )}
          </div>
        )}
        {mutated && (
          <div className="mt-1 text-[12px] text-fg-3">
            Was {suitName(ball.originalSuit) === 'Eight' ? '8-Ball' : `${suitName(ball.originalSuit)} ${ball.originalNumber}`} · Slot #{ball.id}
          </div>
        )}
        {inRun && (
          <div className="mt-2 text-[12px] font-medium text-amber">
            Next in run → +{runStepBonus(runLen).toFixed(1)}× mult
          </div>
        )}
        {preview && (
          <div className="mt-2 border-t border-line pt-2 text-[12px] text-teal">
            {preview.text}
            {preview.warn && <div className="text-neg">{preview.warn}</div>}
          </div>
        )}
      </>
    );
  })();

  if (!body) return null;
  return (
    <div
      ref={ref}
      className="surface pointer-events-none absolute z-20 max-w-64 rounded-xl p-3 shadow-[0_8px_24px_rgba(0,0,0,0.5)]"
      style={{ left, top }}
    >
      {body}
    </div>
  );
}
