import { useEffect, useRef } from 'react';
import { sfx } from '../game/audio';
import { BOSS_BY_ID } from '../game/content';
import { engine } from '../game/engine';
import { useGameStore } from '../store/gameStore';
import { BossIcon } from './RelicIcon';

/** Covers the game while a boss rack opens: clear while the engine blocks pockets, then the skull laughs. Click to skip. */
export function DoomIntro() {
  const intro = useGameStore((s) => s.intro);
  if (!intro) return null;
  return (
    <div className="absolute inset-0 z-30 cursor-pointer" onClick={() => engine?.endIntro()}>
      {intro === 'laugh' && <Laugh />}
      <p className="absolute inset-x-0 top-3 text-center text-[13px] text-fg-2">Click to skip</p>
    </div>
  );
}

function Laugh() {
  const boss = useGameStore((s) => BOSS_BY_ID[s.activeBoss!]);
  const head = useRef<HTMLDivElement>(null);
  const jaw = useRef<SVGPathElement>(null);

  useEffect(() => {
    const laugh = sfx.laugh();
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return laugh?.stop;
    let open = 0;
    let raf = requestAnimationFrame(function tick(now) {
      // the jaw follows the loudness of the laugh; with sound off it just chatters
      const target = laugh ? laugh.level() : Math.abs(Math.sin(now / 95));
      open += (target - open) * 0.45;
      jaw.current!.style.transform = `translateY(${open * 78}px)`;
      head.current!.style.transform = `translateY(${open * -14}px) rotate(${Math.sin(now / 260) * 3}deg) scale(${1 + open * 0.07})`;
      raf = requestAnimationFrame(tick);
    });
    return () => {
      cancelAnimationFrame(raf);
      laugh?.stop();
    };
  }, []);

  return (
    <div className="doom absolute inset-0 flex flex-col items-center justify-center text-center" role="status">
      <div ref={head} className="text-[#ff5a52]">
        <BossIcon className="block size-[min(300px,38vh)] overflow-visible" jawRef={jaw} />
      </div>
      <p className="mt-14 text-[15px] text-fg-2">Impending doom</p>
      <p className="font-display text-[64px] leading-none text-[#ff5a52]">{boss.name}</p>
      <p className="mt-2 text-[16px]">{boss.text}</p>
    </div>
  );
}
