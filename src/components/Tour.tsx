import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { useShallow } from 'zustand/shallow';
import { BASE_CHALK, SCORE } from '../game/config';
import { FINISH_BY_ID, MODIFIER_BY_ID, MODIFIERS, RELIC_BY_ID, RELICS } from '../game/content';
import { engine } from '../game/engine';
import { formatNumber } from '../game/scoring';
import { ident, identLabel, respray, scoredValue, shiftSkipEight, suitFlip } from '../game/transforms';
import type { Finish, Ident, Modifier } from '../game/types';
import { afterStep, effectiveOf, relicSellPrice, relicSlots, SHOP_TOUR, TOUR, tourBall, tourStep, useGameStore, type TourStep } from '../store/gameStore';
import { rectIn, TAP } from '../viewport';
import { BallSwatch } from './BallSwatch';
import { CardView } from './CardView';
import { AIM, Help } from './Help';
import { RelicIcon } from './RelicIcon';
import { MIN_DECK } from './ShopModal';

type Spotlit = Exclude<TourStep, 'shoot' | 'recap'>;
const STEPS = TOUR.indexOf('shoot'); // the combos come later, once there is a pot to talk about

/** First game only: walks from one part of the screen to the next, then waits for a shot, and for the first pot to bring up combos. How to play closes it. The first shop has a tour of its own. */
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
        {hint > 0 && <Count n={STEPS} of={STEPS} />}
      </div>
    </div>
  );
}

const next = () => {
  const s = useGameStore.getState();
  s.setSettings(s.phase === 'SHOP' ? { shopHint: s.shopHint + 1 } : { hint: afterStep(s) });
};
const skip = () => {
  const s = useGameStore.getState();
  s.setSettings(s.phase === 'SHOP' ? { shopHint: SHOP_TOUR.length } : { hint: TOUR.length });
};
const Count = ({ n, of }: { n: number; of: number }) => <span className="text-[13px] tabular-nums text-[#5f452c]">{`${n} of ${of}`}</span>;

/** Dims all but the part this step is about, and pins a note beside it. */
function Spotlight({ step }: { step: Spotlit }) {
  const root = useRef<HTMLDivElement>(null);
  const dim = useRef<HTMLDivElement>(null);
  const ring = useRef<HTMLDivElement>(null);
  const note = useRef<HTMLDivElement>(null);
  const go = useRef<HTMLButtonElement>(null);
  const at = useRef<Record<string, number> | null>(null);
  const { shop, hint, shopHint } = useGameStore(useShallow((s) => ({ shop: s.phase === 'SHOP', hint: s.hint, shopHint: s.shopHint })));
  const last = step === 'combos';
  const done = shop && shopHint === SHOP_TOUR.length - 1;

  // every frame, as the camera, the cards and the window all move what is lit
  useLayoutEffect(() => {
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let before = performance.now();
    let raf = 0;
    if (shop) document.querySelector(`[data-tour=${step}]`)?.scrollIntoView({ block: 'center' }); // a small window can have it below the fold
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
  }, [step, shop]);

  return (
    <div ref={root} className="tour pointer-events-none fixed inset-0 z-50">
      <div ref={dim} className="tour-dim pointer-events-auto absolute inset-0" />
      {/* the lit part can be used, except the table (no shots yet) and the shop (no buying by accident) */}
      <div ref={ring} className={`tour-ring absolute left-0 top-0 ${step === 'ball' || shop ? 'pointer-events-auto' : ''}`} />
      <div ref={note} role="status" className={`ball-tag pointer-events-auto absolute left-0 top-0 p-4! phone:p-3! ${isFinish(step) ? 'w-[400px] phone:w-[380px]' : 'w-[300px] phone:w-[250px]'}`}>
        <Note step={step} />
        <div className="mt-3 flex items-center gap-3 phone:mt-2">
          <button ref={go} onClick={last ? () => document.querySelector<HTMLElement>('[data-tour=combos]')!.click() : next} className="plaque">
            {last ? 'Show combos' : done ? 'Got it' : 'Next'}
          </button>
          {!done && (
            <button onClick={last ? next : skip} className="h-9 px-1 text-[14px] font-medium text-[#5f452c] underline underline-offset-2 hover:text-[#2a1a0e]">
              {last ? 'Got it' : 'Skip'}
            </button>
          )}
          {!last && <span className="ml-auto">{shop ? <Count n={shopHint + 1} of={SHOP_TOUR.length} /> : <Count n={Math.max(1, hint)} of={STEPS} />}</span>}
        </div>
      </div>
    </div>
  );
}

const isFinish = (step: Spotlit): step is Finish => step in FINISH_BY_ID;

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
  if (isFinish(step)) return { x: root.offsetWidth / 2, y: root.offsetHeight / 2, w: 0, h: 0, r: 0 }; // nothing to light: the note shows it, in the middle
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
  if (!hole.w) return { left, top };
  const below = hole.y + hole.h + gap;
  const above = hole.y - gap - nh;
  const right = hole.x + hole.w + gap;
  if (below + nh + 8 <= h) return { left, top: below };
  if (above >= 8) return { left, top: above };
  if (right + nw + 8 <= w || hole.x < w - right) return { left: inX(right), top }; // a tight fit goes on the roomier side
  return { left: inX(hole.x - gap - nw), top };
}

const Balls = ({ of }: { of: { ball: Ident; modifier?: Modifier; label: string }[] }) => (
  <div className="mt-2 flex justify-between">
    {of.map((b) => (
      <span key={b.label} className="flex flex-col items-center text-[13px] font-semibold">
        <BallSwatch ident={b.ball} modifier={b.modifier} size={32} />
        {b.label}
      </span>
    ))}
  </div>
);

const mult = (n: number) => `+${formatNumber(n)}×`;

function Note({ step }: { step: Spotlit }) {
  const s = useGameStore(useShallow((st) => ({ runBalls: st.runBalls, tempOverrides: st.tempOverrides, id: tourBall(st), devil: st.mode === 'devil', shots: st.shotsLeft, target: st.targetScore, slots: relicSlots(st), relics: st.relics, finishes: st.relicFinishes, shop: st.shop })));
  const ball = effectiveOf(s, s.id);
  const say = (title: string, text: ReactNode, sketch?: ReactNode) => (
    <>
      <p className="font-display text-[24px] leading-none">{title}</p>
      {sketch}
      <p className="mt-1.5 text-[15px] leading-5 phone:text-[13px] phone:leading-4">{text}</p>
    </>
  );
  if (isFinish(step)) {
    const f = FINISH_BY_ID[step];
    return say(
      f.name,
      `Some cards and relics are ${f.name}. That adds to what they already do, and $${f.price} to the price.`,
      <div className="mt-3 grid grid-cols-2 gap-4">
        {[
          { on: 'On a card', does: `${f.card.join(' ')}.`, look: <CardView cardId="solid_surge" finish={step} /> },
          {
            on: 'On a relic',
            does: f.relic,
            look: (
              <span className={`medallion h-24 w-24 finish-${step}`}>
                <RelicIcon id="velvet_cue" />
              </span>
            ),
          },
        ].map((x) => (
          <div key={x.on} className="flex flex-col items-center text-center">
            <div className="flex h-36 items-center">{x.look}</div>
            <p className="mt-2 text-[13px] text-[#5f452c]">{x.on}</p>
            <p className="text-[15px] font-semibold leading-5 phone:text-[14px] phone:leading-4">{x.does}</p>
          </div>
        ))}
      </div>,
    );
  }
  switch (step) {
    case 'buyCards':
      return say('Cards for sale', `Cards you buy join your deck for the whole run. ${TAP} a card to read it, or its price tag to buy it.`);
    case 'buyRelics':
      return say('Relics for sale', `A relic works all the time once you own it, and needs no Chalk. You can hold ${s.slots}.`);
    case 'sell': {
      const own = s.relics[0];
      const it = own ? { relicId: own, finish: s.finishes[own] } : (s.shop!.relics[0] ?? { relicId: RELICS[0].id });
      return say(
        'Sell a relic',
        `${own ? 'Your relics are' : 'You have no relics yet. The ones you buy go'} here. ${TAP} one, then Sell, to get half its price back.`,
        <div className="mt-2 flex items-center gap-2">
          <span className={`medallion h-9 w-9 ${it.finish ? `finish-${it.finish}` : ''}`}>
            <RelicIcon id={it.relicId} />
          </span>
          <span className="text-[15px] font-semibold leading-5 tabular-nums">
            {RELIC_BY_ID[it.relicId].name}: sells for ${relicSellPrice(it.relicId, it.finish)}
          </span>
        </div>,
      );
    }
    case 'modify': {
      const mod = MODIFIER_BY_ID[s.shop!.modifier.modifier];
      return say(
        'Upgrade a ball',
        `Now on offer is ${mod.name}: ${mod.text} Pick a ball, and it stays that way for the whole run.`,
        <Balls of={MODIFIERS.map((m) => ({ ball: ident(3), modifier: m.id, label: m.name }))} />,
      );
    }
    case 'repaint':
      return say(
        'Change a ball',
        'A repaint turns a solid into its stripe twin or back, changes the suit and keeps the number, or moves the number by 3. It lasts the whole run, and you get one per shop.',
        <Balls
          of={[
            { ball: ident(12), label: 'Before' },
            { ball: suitFlip(ident(12)), label: 'Flip' },
            { ball: respray(ident(12)), label: 'Respray' },
            { ball: ident(shiftSkipEight(12, 3)), label: 'Up 3' },
            { ball: ident(shiftSkipEight(12, -3)), label: 'Down 3' },
          ]}
        />,
      );
    case 'remove':
      return say('Remove a card', `Take a weak card out of your deck for good, and you draw the good ones more often. Your deck needs more than ${MIN_DECK} cards first.`);
    case 'table':
      return say('Show table', 'This puts the shop away so you can look at the table. Back to shop brings it back.');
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
