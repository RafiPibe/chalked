import { useEffect, useRef, useState } from 'react';
import { useShallow } from 'zustand/shallow';
import { sfx } from '../game/audio';
import { CARD_BY_ID } from '../game/content';
import { GameEngine } from '../game/engine';
import { identLabel } from '../game/transforms';
import { groupDuel, tourStep, useGameStore } from '../store/gameStore';
import { TAP, touch } from '../viewport';
import { BallTooltip } from './BallTooltip';
import { DevilCards, TurnSpiral } from './Duel';
import { PvpNotes } from './Pvp';
import { ScoreToast } from './ScoreToast';
import { Tour } from './Tour';
import { MoveShow, WuxiaBar } from './Wuxia';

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
      <DevilCards />
      <TurnSpiral />
      <TargetingBar />
      <MoveShow />
      <PvpNotes />
      <Tour />
    </div>
  );
}

/** The tray is drawn on the canvas, so screen readers get it as text. */
function PottedList() {
  const { ids, balls } = useGameStore(useShallow((s) => ({ ids: s.pottedIds, balls: s.runBalls })));
  return <p className="sr-only">{ids.length ? `Potted balls: ${ids.map((id) => identLabel(balls.find((b) => b.id === id)!)).join(', ')}` : 'No balls potted yet'}</p>;
}

function TargetingBar() {
  const s = useGameStore(
    useShallow((st) => ({
      phase: st.phase,
      targeting: st.targeting,
      ballInHand: st.ballInHand,
      mode: st.mode,
      turn: st.turn,
      call: st.classic.call,
      open: !st.classic.group && (st.mode === 'classic' || groupDuel(st)),
      confirm: st.confirmTargeting,
      cancel: st.cancelTargeting,
      wash: st.chooseWash,
      pocket: st.choosePocket,
      hasRun: st.hasRun,
      isBreak: st.isBreak,
      intro: st.intro,
      told: tourStep(st) === 'shoot',
    })),
  );
  if (s.mode === 'wuxia' && s.hasRun) return <WuxiaBar />;
  if (s.phase !== 'AIMING' || !s.hasRun || s.intro) return null;
  // on the other side's turn the note says whose shot it is; in Classic it opens with what the referee called
  const call = s.call && `${s.call}. `;
  if (s.turn === 'bot') return <div className="tape">{s.mode === 'classic' ? `${call}The bot ${s.isBreak ? 'breaks' : 'is up'}` : `${call}The Devil is lining up`}</div>;
  const t = s.targeting;

  if (!t) {
    if (s.ballInHand)
      return <div className="tape">{call}Ball in hand, {touch ? 'drag it to a clear spot and let go' : 'click a clear spot to place the cue ball'}</div>;
    return s.isBreak ? <div className="tape">{s.mode === 'chalked' ? 'Break shot' : 'You break'}{touch && !s.told && '. Drag to aim, pull the bar to shoot'}</div> : s.mode !== 'chalked' && <div className="tape">{call}Your shot{s.open && ', the first ball you pot picks your suit'}</div>;
  }

  const def = CARD_BY_ID[t.cardId];
  const hint =
    t.kind === 'choice'
      ? 'Wash every non-8 ball for this shot'
      : t.kind === 'pocket'
        ? `${TAP} a pocket to magnetise`
        : t.cardId === 'mirror_ball'
          ? t.picks.length === 0
            ? 'Pick the ball to change'
            : 'Pick the ball to copy'
          : t.max > 1
            ? `Pick up to ${t.max} balls (${t.picks.length}/${t.max})`
            : 'Pick a ball';

  return (
    <div className={`surface rise-in absolute left-1/2 z-30 flex w-max -translate-x-1/2 items-center gap-3 rounded-xl py-2 pl-4 pr-2 shadow-[0_8px_24px_rgba(0,0,0,0.45)] phone:gap-2 phone:py-1 ${t.kind === 'pocket' ? 'top-1/2 -translate-y-1/2' : 'top-4 phone:top-1'}`}>
      <span className={`text-[14px] font-medium text-teal ${t.kind === 'pocket' ? 'phone:hidden' : ''}`}>{def.name}</span>
      <span className={`text-[13px] text-fg-2 ${t.kind === 'choice' ? 'phone:hidden' : ''}`}>
        {hint}
        {touch && t.kind === 'balls' && !s.isBreak && '. Drag to look around'}
      </span>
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
