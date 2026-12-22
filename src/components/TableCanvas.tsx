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
    <div ref={wrap} className="relative h-full w-full">
      <canvas ref={canvas} className="absolute inset-0 touch-none" />
      <PottedList />
      <BallTooltip width={size.w} height={size.h} />
      <ScoreToast />
      <TargetingBar />
    </div>
  );
}

/** The tray is drawn on the canvas, so screen readers get it as text. */
function PottedList() {
  const { ids, balls } = useGameStore(useShallow((s) => ({ ids: s.pottedIds, balls: s.runBalls })));
  return <p className="sr-only">{ids.length ? `Potted balls: ${ids.map((id) => balls.find((b) => b.id === id)?.number).join(', ')}` : 'No balls potted yet'}</p>;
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
      isBreak: st.isBreak,
      intro: st.intro,
    })),
  );
  if (s.phase !== 'AIMING' || !s.hasRun || s.intro) return null;
  const t = s.targeting;

  if (!t) {
    if (s.ballInHand)
      return (
        <div className="surface pointer-events-none absolute left-1/2 top-4 flex h-10 -translate-x-1/2 items-center rounded-xl px-4 text-[13px]">
          Ball in hand, click a clear spot to place the cue ball
        </div>
      );
    return (
      s.isBreak && (
        <div className="surface pointer-events-none absolute left-1/2 top-4 flex h-10 -translate-x-1/2 items-center rounded-xl px-4 text-[13px]">
          Break shot<span className="text-fg-3">&nbsp;· free, doesn't use one of your shots</span>
        </div>
      )
    );
  }

  const def = CARD_BY_ID[t.cardId];
  const hint =
    t.kind === 'choice'
      ? 'Wash every non-8 ball for this shot'
      : t.kind === 'pocket'
        ? 'Click a pocket to magnetise'
        : t.cardId === 'mirror_ball'
          ? t.picks.length === 0
            ? 'Pick the ball to change'
            : 'Pick the ball to copy'
          : t.max > 1
            ? `Pick up to ${t.max} balls (${t.picks.length}/${t.max})`
            : 'Pick a ball';

  return (
    <div className="surface rise-in absolute left-1/2 top-4 z-30 flex -translate-x-1/2 items-center gap-3 rounded-xl py-2 pl-4 pr-2 shadow-[0_8px_24px_rgba(0,0,0,0.45)]">
      <span className="text-[14px] font-medium text-teal">{def.name}</span>
      <span className="text-[13px] text-fg-2">{hint}</span>
      {t.kind === 'choice' && (
        <>
          <button className="btn btn-primary btn-sm" onClick={() => s.wash('solid') && sfx.chalkBrush()}>
            All solids
          </button>
          <button className="btn btn-primary btn-sm" onClick={() => s.wash('stripe') && sfx.chalkBrush()}>
            All stripes
          </button>
        </>
      )}
      {t.kind === 'pocket' && (
        <button className="btn btn-primary btn-sm" onClick={() => s.pocket(null) && sfx.chalkBrush()}>
          Use aimed pocket
        </button>
      )}
      {t.kind === 'balls' && t.max > 1 && t.cardId !== 'mirror_ball' && t.picks.length >= t.min && (
        <button className="btn btn-primary btn-sm" onClick={() => s.confirm() && sfx.chalkBrush()}>
          Apply ({t.picks.length})
        </button>
      )}
      <button className="btn btn-secondary btn-sm" onClick={s.cancel}>
        Cancel
      </button>
    </div>
  );
}
