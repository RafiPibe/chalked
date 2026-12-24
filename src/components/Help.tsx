import { useEffect, useRef, type ReactNode } from 'react';
import { useShallow } from 'zustand/shallow';
import { ballValue, BASE_CHALK, SCORE } from '../game/config';
import { ident, identLabel } from '../game/transforms';
import { useGameStore } from '../store/gameStore';
import { TAP, touch } from '../viewport';
import { BallSwatch } from './BallSwatch';

const AIM = touch
  ? 'Drag on the table to aim. Then pull the bar on the left down, and let go to shoot.'
  : 'Point the mouse where you want to shoot. Then hold the button, pull back, and let go.';

/** First game only: one note at a time over the table, gone once you have done what it says. */
export function Hint() {
  const s = useGameStore(
    useShallow((st) => ({
      hint: st.hint,
      up: st.hasRun && st.phase === 'AIMING' && st.turn === 'you' && !st.intro && !st.targeting && !st.ballInHand && (st.hint === 0 || st.mode !== 'classic') && (st.hint !== 2 || st.hand.length > 0),
      goal: st.mode === 'devil' ? 'Outscore the Devil' : `Reach ${st.targetScore.toLocaleString()}`,
      set: st.setSettings,
    })),
  );
  if (!s.up || s.hint > 2) return null;
  const text = [
    AIM,
    `A shot scores base × mult. Balls give base, solids and trick shots give mult. ${s.goal} before you run out of shots.`,
    `${TAP} a card and play it before you shoot. Cards cost Chalk, and you get ${BASE_CHALK} for every shot.`,
  ][s.hint];
  return (
    <div key={s.hint} role="status" className="hint ball-tag rise-in pointer-events-none absolute inset-x-0 bottom-3 z-20 mx-auto flex w-max max-w-[min(520px,92%)] items-center gap-4 phone:bottom-1 phone:py-1.5">
      <p className="text-[15px] font-medium leading-5 phone:text-[13px] phone:leading-4">{text}</p>
      <button onClick={() => s.set({ hint: s.hint + 1 })} className="plaque pointer-events-auto shrink-0">
        Got it
      </button>
    </div>
  );
}

const EXAMPLE = ident(3);

/** How to play, on one page. Opened from the title screen, the top bar and the pause menu. */
export function Help({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!dialog.current!.open) dialog.current!.showModal();
  }, []);
  const base = ballValue(EXAMPLE.number) + SCORE.clean;
  const mult = 1 + SCORE.solid;
  return (
    <dialog
      ref={dialog}
      onClose={(e) => {
        e.stopPropagation(); // React would pass it on to the pause menu around this
        onClose();
      }}
      onClick={(e) => e.target === e.currentTarget && dialog.current!.close()}
      aria-label="How to play"
      className="cabinet m-auto max-h-[calc(var(--app-h)*0.94)] w-[800px] max-w-[calc(var(--app-w)*0.94)] overflow-auto text-fg backdrop:bg-black/60"
    >
      <div className="px-6 pb-6 pt-5 phone:px-4 phone:py-3">
        <div className="mb-5 flex items-center justify-between phone:mb-3">
          <h2 className="brass-plate">How to play</h2>
          <button onClick={() => dialog.current!.close()} className="plaque">
            Close
          </button>
        </div>
        <div className="grid grid-cols-2 gap-x-8 gap-y-5">
          <Part title="Shoot">
            {AIM} {TAP} the cue ball {touch ? 'on the right' : 'at the bottom right'} to add spin. {touch ? 'Let go near the top of the bar' : 'Right-click or press Esc'} to cancel.
          </Part>
          <Part title="Win the rack">
            Reach the target score before you run out of shots. The break is free. Against the Devil the higher score wins, and a tie goes to you.
          </Part>
          <Part title="Score">
            <span className="mb-2 flex items-center gap-3 rounded-lg bg-black/30 p-3">
              <BallSwatch ident={EXAMPLE} size={40} />
              <span>
                {identLabel(EXAMPLE)}, straight in:{' '}
                <span className="block whitespace-nowrap font-display text-[24px] leading-none">
                  {base} base × {mult} mult = {base * mult}
                </span>
              </span>
            </span>
            Higher numbers are worth more base. Solids, bank shots, runs and pairs add mult. The Combos board lists them all.
          </Part>
          <Part title="Play cards">
            {TAP} a card, then Play, before you shoot. Each costs Chalk, and you get {BASE_CHALK} for every shot. A card works on one shot, but changes to a ball&apos;s number or suit stay for the whole run.
          </Part>
          <Part title="Watch out">
            Pot the cue ball and the shot scores nothing and pays nothing. Pot the 8 while other balls are up and you also lose a shot. A miss ends your Run.
          </Part>
          <Part title="Between racks">
            Winning pays chips, and more for shots left over. Spend them in the shop on cards, relics that always work, and better balls. Every third rack has a boss with a rule of his own.
          </Part>
        </div>
        <p className="mt-5 text-[13px] text-fg-2">In Classic there are no points: pot your solids or stripes, then the 8. A foul lets the other side place the cue ball anywhere: potting the cue ball, hitting nothing, hitting the wrong ball first, or reaching no rail. {TAP} the table to skip a score count.</p>
      </div>
      {/* shows that there is more below */}
      <div className="pointer-events-none sticky bottom-0 hidden h-8 bg-linear-to-t from-black/60 phone:block" aria-hidden />
    </dialog>
  );
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="mb-1 font-display text-[24px] leading-none">{title}</h3>
      <div className="text-[14px] leading-5">{children}</div>
    </section>
  );
}
