import { useLayoutEffect, useRef, useState } from 'react';
import { useShallow } from 'zustand/shallow';
import { SCORE } from '../game/config';
import { MODIFIER_BY_ID } from '../game/content';
import { flushBonus, flushWith, formatNumber, nextTargetNumbers, runStepBonus } from '../game/scoring';
import { applyBallTransform, effectiveIdent, formatBeforeAfter, identLabel, isMutated, mirrorBall, previewLabel, scoredValue, suitName } from '../game/transforms';
import { bridgeActive, useGameStore, washed } from '../store/gameStore';
import { touch } from '../viewport';
import { BallSwatch } from './BallSwatch';

export function BallTooltip({ width, height }: { width: number; height: number }) {
  const s = useGameStore(
    useShallow((st) => ({
      hover: st.hover,
      phase: st.phase,
      runBalls: st.runBalls,
      temp: st.tempOverrides,
      streak: st.rackRunStreak,
      potted: st.potted,
      played: st.played,
      tableIds: st.tableIds,
      targeting: st.targeting,
    })),
  );
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 220, h: 120 });

  useLayoutEffect(() => {
    if (!ref.current) return;
    const { offsetWidth: w, offsetHeight: h } = ref.current;
    if (w !== size.w || h !== size.h) setSize({ w, h });
  });

  const { hover } = s;
  const inShop = s.phase === 'SHOP'; // the rack is over, so nothing about the next shot applies
  if (!hover || (s.phase !== 'AIMING' && !inShop)) return null;

  // position: above the ball, flipping below/left/right near edges
  const gap = hover.r + (touch ? 26 : 10); // clear of the finger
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
            <div className="font-display text-[24px] leading-none">Cue ball</div>
            <div className="text-[13px] leading-4">{touch ? 'Drag to aim, pull the bar to shoot' : 'Set spin bottom right, pull back to shoot'}</div>
          </div>
        </div>
      );
    }
    const ball = s.runBalls.find((b) => b.id === hover.ballId);
    if (!ball) return null;
    const eff = effectiveIdent(ball, s.temp);
    const mutated = isMutated(ball, eff);
    const value = scoredValue(eff, ball.modifier);
    const earlyEightCard = s.played.some((p) => p.cardId === 'early_eight');
    const otherNonEight = !inShop && s.tableIds.some((id) => {
      if (id === ball.id) return false;
      const rb = s.runBalls.find((b) => b.id === id);
      return rb ? effectiveIdent(rb, s.temp).suit !== 'eight' : false;
    });
    const nexts = nextTargetNumbers(s.streak, bridgeActive(s));
    const inRun = !inShop && nexts.includes(eff.number);
    const same = inShop ? 0 : s.potted.filter((p) => p.number === eff.number).length;
    const flush = inShop ? 0 : flushWith(s.potted, eff.suit);
    const runLen = s.streak.rackRunSequence.length + 1;

    let preview: { text: string; warn?: string } | null = null;
    const tg = s.targeting;
    if (tg?.kind === 'balls') {
      const seen = washed(s.runBalls, s.temp);
      const now = seen.find((b) => b.id === ball.id)!;
      if (tg.cardId === 'mirror_ball') {
        if (tg.picks.length === 0) preview = { text: `Pick as TARGET: ${previewLabel(eff, ball.modifier)}` };
        else {
          const target = seen.find((b) => b.id === tg.picks[0]);
          if (target) {
            preview = {
              text: `#${target.id} ${formatBeforeAfter(target, mirrorBall(target, now), target.modifier, ball.modifier)}`,
              warn: now.suit === 'eight' ? 'Clones an 8-ball' : undefined,
            };
          }
        }
      } else {
        const r = applyBallTransform(tg.cardId, now, s.streak);
        if (!r) preview = { text: 'Not eligible' };
        else
          preview = {
            text: formatBeforeAfter(now, r.next, ball.modifier),
            warn: r.next.suit === 'eight' ? 'Becomes an 8-ball: Early-8 risk' : r.chips ? `+$${r.chips}` : undefined,
          };
      }
    }

    return (
      <>
        <div className="flex items-center gap-2">
          <BallSwatch ident={eff} modifier={ball.modifier} size={28} />
          <div className="min-w-0">
            <div className="font-display text-[24px] leading-none">{identLabel(eff)}</div>
            <div className="text-[13px] leading-4">
              Base <span className="font-semibold tabular-nums">{value}</span>
              {ball.modifier === 'glass' && <span> (×2.5 glass)</span>}
              {eff.suit === 'solid' && <span>, +{formatNumber(SCORE.solid)}× mult</span>}
              {s.temp[ball.id] && <span className="text-[#0f5a51]">, washed this shot</span>}
            </div>
          </div>
        </div>
        {(ball.modifier || (eff.suit === 'eight' && otherNonEight && !earlyEightCard)) && (
          <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[12px]">
            {ball.modifier && (
              <span className="flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full" style={{ background: MODIFIER_BY_ID[ball.modifier].color }} />
                {ball.modifier === 'gold' ? 'Gold +$4' : MODIFIER_BY_ID[ball.modifier].name}
                {ball.modifier === 'glass' && ball.glassHits > 0 ? ', cracked' : ''}
              </span>
            )}
            {eff.suit === 'eight' && otherNonEight && !earlyEightCard && (
              <span className="flex items-center gap-1.5 text-[#a3211c]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#a3211c]" />
                Early-8 bust
              </span>
            )}
          </div>
        )}
        {mutated && (
          <div className="mt-1 text-[12px] text-[#5f452c]">
            Was {suitName(ball.originalSuit) === 'Eight' ? '8-Ball' : `${suitName(ball.originalSuit)} ${ball.originalNumber}`}
          </div>
        )}
        {inRun && (
          <div className="mt-2 text-[12px] font-semibold text-[#8a4b08]">
            Next in run, +{runStepBonus(runLen).toFixed(1)}× mult
          </div>
        )}
        {flush > 1 && (
          <div className="mt-2 text-[12px] font-semibold text-[#0f5a51]">
            Flush of {flush}, +{flushBonus(flush).toFixed(1)}× mult
          </div>
        )}
        {same > 0 && (
          <div className="mt-2 text-[12px] font-semibold text-[#0f5a51]">
            {same === 1 ? 'Makes a pair' : `Makes ${same + 1} of a kind`}, +{(SCORE.pair * same).toFixed(1)}× mult
          </div>
        )}
        {preview && (
          <div className="mt-2 border-t border-[#2a1a0e]/25 pt-2 text-[12px] font-medium text-[#0f5a51]">
            {preview.text}
            {preview.warn && <div className="text-[#a3211c]">{preview.warn}</div>}
          </div>
        )}
      </>
    );
  })();

  if (!body) return null;
  return (
    <div
      ref={ref}
      className="ball-tag pointer-events-none absolute z-20 max-w-64"
      style={{ left, top }}
    >
      {body}
    </div>
  );
}
