import { useEffect, useRef, type ReactNode } from 'react';
import cards from '../assets/help/cards.webp';
import score from '../assets/help/score.webp';
import scratch from '../assets/help/scratch.webp';
import shoot from '../assets/help/shoot.webp';
import shootTouch from '../assets/help/shoot-touch.webp';
import shop from '../assets/help/shop.webp';
import win from '../assets/help/win.webp';
import { unlockAudio } from '../game/audio';
import { BASE_CHALK } from '../game/config';
import { PVP } from '../game/pvp';
import { useGameStore } from '../store/gameStore';
import { TAP, touch } from '../viewport';

export const AIM = touch
  ? 'Drag on the table to aim. Then pull the bar on the left down, and let go to shoot.'
  : 'Point the mouse where you want to shoot. Then hold the button, pull the stick back, and let go.';

/** How to play, on one page. Opened from the title screen, the top bar and the pause menu, and at the end of the tour. */
export function Help({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  // the tour needs a table or a shop to point at
  const waits = useGameStore((s) => (s.hasRun ? !['AIMING', 'SHOP'].includes(s.saved ?? s.phase) || s.turn === 'bot' : s.phase === 'VICTORY'));
  useEffect(() => {
    if (!dialog.current!.open) dialog.current!.showModal();
  }, []);
  const tour = () => {
    unlockAudio();
    onClose();
    document.querySelectorAll('dialog[open]').forEach((d) => (d as HTMLDialogElement).close()); // the pause menu too
    const s = useGameStore.getState();
    s.setSettings({ hint: 0, shopHint: 0 });
    if (!s.hasRun && s.phase !== 'VICTORY') s.newRun(); // after a win, Endless is still on offer
    else if (s.phase === 'MENU') s.resumeRun();
  };
  return (
    <dialog
      ref={dialog}
      onClose={(e) => {
        e.stopPropagation(); // React would pass it on to the pause menu around this
        onClose();
      }}
      onClick={(e) => e.target === e.currentTarget && dialog.current!.close()}
      aria-label="How to play"
      className="cabinet m-auto max-h-[calc(var(--app-h)*0.94)] w-[1080px] max-w-[calc(var(--app-w)*0.94)] overflow-auto text-fg backdrop:bg-black/60"
    >
      <div className="px-6 pb-5 pt-5 phone:px-4 phone:py-3">
        <div className="mb-4 flex items-center gap-3 phone:mb-3">
          <h2 className="brass-plate mr-auto">How to play</h2>
          <button onClick={tour} className="plaque">
            {waits ? 'Tutorial on next shot' : 'Start tutorial'}
          </button>
          <button autoFocus onClick={() => dialog.current!.close()} className="plaque">
            Close
          </button>
        </div>
        <div className="grid grid-cols-3 gap-x-6 gap-y-5 max-[900px]:grid-cols-2">
          <Part title="Shoot" img={touch ? shootTouch : shoot}>
            {AIM} {TAP} the cue ball {touch ? 'on the right' : 'at the bottom right'} to add spin. {touch ? 'Let go near the top of the bar' : 'Right-click or press Esc'} to cancel.
          </Part>
          <Part title="Win the rack" img={win}>
            Reach the target score before you run out of shots. The break is free, and you can drag the cue ball along the line first. Against the Devil the higher score wins, and a tie goes to you.
          </Part>
          <Part title="Score" img={score}>
            Every shot scores base × mult. Higher numbers are worth more base. Solids, bank shots, runs and pairs add mult. The Combos board lists them all.
          </Part>
          <Part title="Play cards" img={cards}>
            {TAP} a card, then Play, before you shoot. Each costs Chalk, and you get {BASE_CHALK} for every shot. A card works on one shot, but changes to a ball&apos;s number or suit stay for the whole run.
          </Part>
          <Part title="Watch out" img={scratch}>
            Pot the cue ball and the shot scores nothing and pays nothing. Pot the 8 while other balls are up and you also lose a shot. A miss ends your Run.
          </Part>
          <Part title="Between racks" img={shop}>
            Winning pays chips, and more for shots left over. Spend them in the shop on cards, relics that always work, and better balls. Every third rack has a boss with a rule of his own.
          </Part>
        </div>
        <p className="mt-4 text-[13px] text-fg-2">In Classic there are no points: pot your solids or stripes, then the 8. A foul lets the other side place the cue ball anywhere: potting the cue ball, hitting nothing, hitting the wrong ball first, or reaching no rail. {TAP} the table to skip a score count.</p>
        <p className="mt-2 text-[13px] text-fg-2">In Wuxia, balls you pot without a move give you Qi, and Qi pays for moves. {TAP} a move under the table, do what the note says, and it goes off with your shot. Flash Step, Shake the Head, Bear Shakes its Fur and Coiling Dragon of the North use no shot. The solo trial is eight tables to clear in a few shots each. In a duel, first to 8 balls takes the round.</p>
        <p className="mt-2 text-[13px] text-fg-2">Play a friend in Wuxia with a room code or link. Ban a move each, then take turns picking three. You have {PVP.health} health each and one shot a turn: every ball you pot hurts your friend, at most {PVP.cap} a turn. Pot the cue ball and that shot hurts you instead. When the clock runs out, it shoots for you.</p>
      </div>
      {/* shows that there is more below */}
      <div className="pointer-events-none sticky bottom-0 hidden h-8 bg-linear-to-t from-black/60 phone:block" aria-hidden />
    </dialog>
  );
}

function Part({ title, img, children }: { title: string; img: string; children: ReactNode }) {
  return (
    <section>
      {/* a picture of what the text says, so nothing to read out */}
      <img src={img} alt="" className="mb-2 aspect-video w-full rounded-md border border-black/50 bg-black/30 object-cover" />
      <h3 className="mb-1 font-display text-[24px] leading-none">{title}</h3>
      <div className="text-[14px] leading-5">{children}</div>
    </section>
  );
}
