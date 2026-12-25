import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { useShallow } from 'zustand/shallow';
import { BASE_CHALK, SCORE } from '../game/config';
import { engine } from '../game/engine';
import { formatNumber } from '../game/scoring';
import { ident, identLabel, scoredValue } from '../game/transforms';
import { afterStep, effectiveOf, TOUR, tourBall, tourStep, useGameStore, type TourStep } from '../store/gameStore';
import { rectIn, TAP } from '../viewport';
import { BallSwatch } from './BallSwatch';
import { AIM, Help } from './Help';

type Spotlit = Exclude<TourStep, 'shoot' | 'recap'>;
const STEPS = TOUR.indexOf('shoot'); // the combos come later, once there is a pot to talk about

/** First game only: walks from one part of the screen to the next, then waits for a shot, and for the first pot to bring up combos. How to play closes it. */
export function Tour() {
  const { step, hint } = useGameStore(useShallow((s) => ({ step: tourStep(s), hint: s.hint })));
  if (!step) return null;
  if (step === 'recap') return <Help onClose={next} />;
  if (step !== 'shoot') return <Spotlight step={step} />;
  // no spotlight: you need the whole table to shoot, so the engine lights up the stick
  return (
    <div role="status" className="hint ball-tag rise-in pointer-events-none absolute inset-x-0 bottom-3 z-20 mx-auto flex w-max max-w-[min(520px,92%)] items-center gap-4 phone:bottom-1 phone:left-20 phone:max-w-[calc(100%-88px)] phone:py-1.5">
      <p className="text-[15px] font-medium leading-5 phone:text-[13px] phone:leading-4">{AIM}</p>
      <div className="flex shrink-0 items-center gap-3">
        <button onClick={next} className="plaque pointer-events-auto">
          Got it
        </button>
        {hint > 0 && <Count n={STEPS} />}
      </div>
    </div>
  );
}

const next = () => {
  const s = useGameStore.getState();
  s.setSettings({ hint: afterStep(s) });
};
const Count = ({ n }: { n: number }) => <span className="text-[13px] tabular-nums text-[#5f452c]">{`${n} of ${STEPS}`}</span>;

/** Dims all but the part this step is about, and pins a note beside it. */
function Spotlight({ step }: { step: Spotlit }) {
  const root = useRef<HTMLDivElement>(null);
  const dim = useRef<HTMLDivElement>(null);
  const ring = useRef<HTMLDivElement>(null);
  const note = useRef<HTMLDivElement>(null);
  const go = useRef<HTMLButtonElement>(null);
  const at = useRef<Record<string, number> | null>(null);
  const hint = useGameStore((s) => s.hint);
  const last = step === 'combos';

  // every frame, as the camera, the cards and the window all move what is lit
  useLayoutEffect(() => {
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let before = performance.now();
    let raf = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const el = root.current!;
      const hole = target(el, step);
      el.style.visibility = hole ? '' : 'hidden';
      if (!hole) return;
      if (!at.current) go.current!.focus(); // not autoFocus: after a reload the table is not there yet, and a hidden button cannot take it
      const { offsetWidth: w, offsetHeight: h } = el;
      const goal: Record<string, number> = { ...hole, ...beside(hole, note.current!.offsetWidth, note.current!.offsetHeight, w, h) };
      const now = performance.now();
      const k = still ? 1 : 1 - Math.exp((before - now) / 90);
      before = now;
      const from = at.current ?? goal;
      const p = (at.current = Object.fromEntries(Object.entries(goal).map(([key, to]) => [key, from[key] + (to - from[key]) * k])));
      const r = Math.min(p.r, p.w / 2, p.h / 2);
      const arc = (x: number, y: number) => `a${r} ${r} 0 0 1 ${x} ${y}`;
      dim.current!.style.clipPath = `path(evenodd, "M0 0H${w}V${h}H0Z M${p.x + r} ${p.y}h${p.w - 2 * r}${arc(r, r)}v${p.h - 2 * r}${arc(-r, r)}h${2 * r - p.w}${arc(-r, -r)}v${2 * r - p.h}${arc(r, -r)}Z")`;
      Object.assign(ring.current!.style, { translate: `${p.x}px ${p.y}px`, width: `${p.w}px`, height: `${p.h}px`, borderRadius: `${r}px` });
      note.current!.style.translate = `${p.left}px ${p.top}px`;
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [step]);

  return (
    <div ref={root} className="tour pointer-events-none fixed inset-0 z-50">
      <div ref={dim} className="tour-dim pointer-events-auto absolute inset-0" />
      {/* the lit part can be used, except the table: no shots yet */}
      <div ref={ring} className={`tour-ring absolute left-0 top-0 ${step === 'ball' ? 'pointer-events-auto' : ''}`} />
      <div ref={note} role="status" className="ball-tag pointer-events-auto absolute left-0 top-0 w-[300px] p-4! phone:w-[250px] phone:p-3!">
        <Note step={step} />
        <div className="mt-3 flex items-center gap-3 phone:mt-2">
          <button ref={go} onClick={last ? () => document.querySelector<HTMLElement>('[data-tour=combos]')!.click() : next} className="plaque">
            {last ? 'Show combos' : 'Next'}
          </button>
          <button onClick={last ? next : () => useGameStore.getState().setSettings({ hint: TOUR.length })} className="h-9 px-1 text-[14px] font-medium text-[#5f452c] underline underline-offset-2 hover:text-[#2a1a0e]">
            {last ? 'Got it' : 'Skip'}
          </button>
          {!last && <span className="ml-auto"><Count n={Math.max(1, hint)} /></span>}
        </div>
      </div>
    </div>
  );
}

interface Hole {
  x: number;
  y: number;
  w: number;
  h: number;
  r: number;
}

/** Where the lit part is on the page: a ball on the table, or everything marked data-tour for this step, taken together. */
function target(root: HTMLElement, step: Spotlit): Hole | null {
  if (step === 'ball') {
    const ball = engine?.ballOnScreen(tourBall(useGameStore.getState()));
    if (!ball) return null;
    const table = rectIn(root, root.parentElement!);
    const r = ball.r + 6;
    return { x: table.x + ball.x - r, y: table.y + ball.y - r, w: r * 2, h: r * 2, r };
  }
  const rects = [...document.querySelectorAll(`[data-tour=${step}]`)].map((el) => rectIn(root, el)).filter((q) => q.w);
  if (!rects.length) return null;
  const x = Math.min(...rects.map((q) => q.x)) - 8;
  const y = Math.min(...rects.map((q) => q.y)) - 8;
  return { x, y, w: Math.max(...rects.map((q) => q.x + q.w)) + 8 - x, h: Math.max(...rects.map((q) => q.y + q.h)) + 8 - y, r: 10 };
}

/** The first side of the hole with room for the note: below, above, right, left. */
function beside(hole: Hole, nw: number, nh: number, w: number, h: number) {
  const gap = 12;
  const inX = (x: number) => Math.max(8, Math.min(w - nw - 8, x));
  const inY = (y: number) => Math.max(8, Math.min(h - nh - 8, y));
  const left = inX(hole.x + hole.w / 2 - nw / 2);
  const top = inY(hole.y + hole.h / 2 - nh / 2);
  const below = hole.y + hole.h + gap;
  const above = hole.y - gap - nh;
  const right = hole.x + hole.w + gap;
  if (below + nh + 8 <= h) return { left, top: below };
  if (above >= 8) return { left, top: above };
  if (right + nw + 8 <= w) return { left: right, top };
  return { left: inX(hole.x - gap - nw), top };
}

const mult = (n: number) => `+${formatNumber(n)}×`;

function Note({ step }: { step: Spotlit }) {
  const s = useGameStore(useShallow((st) => ({ runBalls: st.runBalls, tempOverrides: st.tempOverrides, id: tourBall(st), devil: st.mode === 'devil', shots: st.shotsLeft, target: st.targetScore })));
  const ball = effectiveOf(s, s.id);
  const say = (title: string, text: ReactNode, sketch?: ReactNode) => (
    <>
      <p className="font-display text-[24px] leading-none">{title}</p>
      {sketch}
      <p className="mt-1.5 text-[15px] leading-5 phone:text-[13px] phone:leading-4">{text}</p>
    </>
  );
  switch (step) {
    case 'ball':
      return say(
        'Every ball has a value',
        `A shot scores base × mult. Higher numbers give more base, and solids add ${mult(SCORE.solid)} mult.`,
        ball && (
          <div className="mt-2 flex items-center gap-2">
            <BallSwatch ident={ball.eff} modifier={ball.ball.modifier} size={32} />
            <span className="text-[15px] font-semibold tabular-nums">
              {identLabel(ball.eff)}: {scoredValue(ball.eff, ball.ball.modifier)} base{ball.eff.suit === 'solid' && `, ${mult(SCORE.solid)} mult`}
            </span>
          </div>
        ),
      );
    case 'run':
      return say(
        'Runs',
        'Pot the next number up to keep a Run going. Every step adds more mult, and a miss ends it.',
        <div className="mt-2 flex items-end gap-3">
          {[3, 4, 5].map((n, i) => (
            <span key={n} className="flex flex-col items-center text-[13px] font-semibold tabular-nums">
              <BallSwatch ident={ident(n)} size={32} />
              {i ? mult(SCORE.runStep * i) : 'Start'}
            </span>
          ))}
        </div>,
      );
    case 'cards':
      return say('Cards', `${TAP} a card, then Play, to change your next shot. Play as many as you can pay for.`);
    case 'chalk':
      return say('Chalk', `Cards cost Chalk. The blue number on a card is its price, and you get ${BASE_CHALK} Chalk for every shot.`);
    case 'relics':
      return say('Relics', 'Relics go here and always work. Buy them in the shop after you win a rack.');
    case 'shots':
      return say('Shots', `You have ${s.shots} shots to ${s.devil ? 'outscore the Devil' : `reach ${s.target.toLocaleString()}`}. The break is free.`);
    case 'spin':
      return say('Spin', `${TAP} the ball to choose where the cue hits it. High rolls on after a hit, low rolls back, and the sides change how it leaves a cushion.`);
    case 'combos':
      return say('Combos', 'Trick shots add more mult: banks, combinations, pairs, Runs. They are all on the Combos board.');
  }
}
