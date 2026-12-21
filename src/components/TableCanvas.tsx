import { useEffect, useRef, useState } from 'react';
import { useShallow } from 'zustand/shallow';
import { sfx } from '../game/audio';
import { CARD_BY_ID } from '../game/content';
import { GameEngine } from '../game/engine';
import { useGameStore } from '../store/gameStore';
import { BallTooltip } from './BallTooltip';
import { ScoreToast } from './ScoreToast';

export function TableCanvas() {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });

  useEffect(() => {
    const eng = new GameEngine(canvas.current!);
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(wrap.current!);
    return () => {
      ro.disconnect();
      eng.destroy();
    };
  }, []);

  return (
    <div ref={wrap} className="relative h-full w-full overflow-hidden">
      <canvas ref={canvas} className="absolute inset-0 touch-none" />
      <BallTooltip width={size.w} height={size.h} />
      <ScoreToast />
      <TargetingBar />
    </div>
  );
}

function TargetingBar() {
  const s = useGameStore(
    useShallow((st) => ({
      phase: st.phase,
      targeting: st.targeting,
      ballInHand: st.ballInHand,
      confirm: st.confirmTargeting,
      cancel: st.cancelTargeting,
      wash: st.chooseWash,
      pocket: st.choosePocket,
      hasRun: st.hasRun,
    })),
  );
  if (s.phase !== 'AIMING' || !s.hasRun) return null;
  const t = s.targeting;
  const pill = 'rounded-sm px-3 py-1 text-sm font-semibold';

  if (!t) {
    if (s.ballInHand)
      return (
        <div className="pointer-events-none absolute left-1/2 top-3 -translate-x-1/2 rounded-sm border border-chalk/50 bg-ink/80 px-3 py-1 text-sm text-ivory">
          Ball in hand: click anywhere clear to place the cue ball
        </div>
      );
    return (
      <div className="pointer-events-none absolute bottom-2 left-3 text-[12px] tracking-wide text-ivory/45">
        Aim with the mouse · press and pull back to shoot · slide sideways to fine-tune · right-click or Esc cancels
      </div>
    );
  }

  const def = CARD_BY_ID[t.cardId];
  const hint =
    t.kind === 'choice'
      ? 'Wash every non-8 ball on the table, this shot only:'
      : t.kind === 'pocket'
        ? 'Click a pocket to magnetise, or let it follow your aim:'
        : t.cardId === 'mirror_ball'
          ? t.picks.length === 0
            ? 'Pick the TARGET ball'
            : 'Pick the SOURCE ball to copy'
          : t.max > 1
            ? `Pick up to ${t.max} balls (${t.picks.length}/${t.max})`
            : 'Pick a ball';

  return (
    <div className="rise-in absolute left-1/2 top-3 z-30 flex -translate-x-1/2 items-center gap-2 rounded-sm border border-teal/60 bg-ink/90 px-3 py-1.5 shadow-lg">
      <span className="font-display text-lg tracking-wide text-teal">{def.name}</span>
      <span className="text-sm text-ivory/80">{hint}</span>
      {t.kind === 'choice' && (
        <>
          <button className={`${pill} brass-btn`} onClick={() => s.wash('solid') && sfx.chalkBrush()}>
            All Solids
          </button>
          <button className={`${pill} brass-btn`} onClick={() => s.wash('stripe') && sfx.chalkBrush()}>
            All Stripes
          </button>
        </>
      )}
      {t.kind === 'pocket' && (
        <button className={`${pill} brass-btn`} onClick={() => s.pocket(null) && sfx.chalkBrush()}>
          Auto: aimed pocket
        </button>
      )}
      {t.kind === 'balls' && t.max > 1 && t.cardId !== 'mirror_ball' && t.picks.length >= t.min && (
        <button className={`${pill} brass-btn`} onClick={() => s.confirm() && sfx.chalkBrush()}>
          Apply ({t.picks.length})
        </button>
      )}
      <button className={`${pill} ghost-btn`} onClick={s.cancel}>
        Cancel
      </button>
    </div>
  );
}
