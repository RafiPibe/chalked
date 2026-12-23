import { useEffect, useRef } from 'react';
import { sfx } from '../game/audio';
import { BOSS_BY_ID } from '../game/content';
import { engine } from '../game/engine';
import { useGameStore } from '../store/gameStore';
import { pageStep, TAP } from '../viewport';
import { BossIcon } from './RelicIcon';

/** Covers the game while a boss rack opens: clear while the engine blocks pockets, then the skull laughs and flies up to the top bar. Click to skip. */
export function DoomIntro() {
  const intro = useGameStore((s) => s.intro);
  if (!intro) return null;
  return (
    // over the top bar while leaving, so the skull can fly into it
    <div className={`absolute inset-0 ${intro === 'leave' ? 'pointer-events-none z-50' : 'z-30 cursor-pointer'}`} onClick={() => engine?.skipIntro()}>
      {intro !== 'block' && <Laugh leaving={intro === 'leave'} />}
      {intro !== 'leave' && <p className="surface absolute left-1/2 top-4 flex h-10 phone:top-1 phone:h-7 -translate-x-1/2 items-center rounded-xl px-4 text-[13px] text-fg-2">{TAP} to skip</p>}
    </div>
  );
}

/** The skull, laughing out loud for as long as it is up. `leaving` makes it leap into the top bar. */
export function LaughingSkull({ leaving = false, size = 'size-[min(300px,calc(var(--app-h)*0.38))]' }: { leaving?: boolean; size?: string }) {
  const head = useRef<HTMLDivElement>(null);
  const jaw = useRef<SVGPathElement>(null);

  useEffect(() => {
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (leaving) {
      const el = head.current!;
      const pose = el.style.transform;
      jaw.current!.style.transform = '';
      el.style.transform = '';
      const from = el.getBoundingClientRect();
      const to = document.getElementById('hud-boss')?.getBoundingClientRect();
      if (still || !to) return;
      const { x: dx, y: dy } = pageStep(to.x + to.width / 2 - from.x - from.width / 2, to.y + to.height / 2 - from.y - from.height / 2);
      // crouch, then leap
      el.animate([{ transform: pose || 'none', easing: 'ease-out' }, { transform: 'translateY(24px) scale(1.1, 0.94)', offset: 0.3, easing: 'cubic-bezier(0.6, 0, 0.5, 1)' }, { transform: `translate(${dx}px, ${dy}px) scale(${to.width / from.width})` }], { duration: 680, fill: 'forwards' });
      return;
    }
    const laugh = sfx.laugh();
    if (still) return laugh?.stop;
    let open = 0;
    let raf = requestAnimationFrame(function tick(now) {
      if (!head.current || !jaw.current) return; // a last frame can come after the skull is gone
      // the jaw follows the loudness of the laugh; with sound off it just chatters
      const target = laugh ? laugh.level() : Math.abs(Math.sin(now / 95));
      open += (target - open) * 0.45;
      jaw.current.style.transform = `translateY(${open * 78}px)`;
      head.current.style.transform = `translateY(${open * -14}px) rotate(${Math.sin(now / 260) * 3}deg) scale(${1 + open * 0.07})`;
      raf = requestAnimationFrame(tick);
    });
    return () => {
      cancelAnimationFrame(raf);
      laugh?.stop();
    };
  }, [leaving]);
  return (
    <div ref={head} className="relative text-[#ff5a52]">
      <BossIcon className={`block ${size} overflow-visible`} jawRef={jaw} />
    </div>
  );
}

function Laugh({ leaving }: { leaving: boolean }) {
  const boss = useGameStore((s) => BOSS_BY_ID[s.activeBoss!]);
  const fade = `transition-opacity duration-300 ${leaving ? 'opacity-0' : ''}`;

  return (
    <div className="doom absolute inset-0 flex flex-col items-center justify-center text-center" role="status">
      <div className={`doom-dark absolute inset-0 ${fade}`} />
      <LaughingSkull leaving={leaving} />
      <div className={`relative mt-14 phone:mt-6 ${fade}`}>
        <p className="text-[15px] text-fg-2">Impending doom</p>
        <p className="font-display text-[64px] leading-none text-[#ff5a52] phone:text-[44px]">{boss.name}</p>
        <p className="mt-2 text-[16px] phone:mt-0 phone:text-[13px]">{boss.text}</p>
      </div>
    </div>
  );
}
