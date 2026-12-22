import { useEffect, useRef, useState } from 'react';
import { useShallow } from 'zustand/shallow';
import { sfx } from '../game/audio';
import { useGameStore } from '../store/gameStore';
import { BallSwatch } from './BallSwatch';

const BALL = 26;
const STRIDE = BALL + 2;
const ROLL_MS = 1000;

/** Ball return under the table: potted balls roll in from the right and line up in the order they dropped. */
export function PottedRail() {
  const { menu, ids, balls } = useGameStore(useShallow((s) => ({ menu: s.phase === 'MENU', ids: s.pottedIds, balls: s.runBalls })));
  if (menu) return null;
  return (
    <div className="ball-return" role="img" aria-label={ids.length ? `Potted: ${ids.map((id) => balls.find((b) => b.id === id)?.number).join(', ')}` : 'No balls potted yet'}>
      <Track ids={ids} />
    </div>
  );
}

function Track({ ids }: { ids: number[] }) {
  const [resting] = useState(ids); // already there on load, so they don't roll in again
  const lastStart = useRef(0);
  return (
    <div className="relative h-full overflow-hidden">
      {ids.length === 0 && <span className="absolute inset-0 flex items-center pl-2 text-[12px] text-fg-3">Potted balls</span>}
      {ids.map((id, i) => (
        <PottedBall key={id} id={id} slot={i} roll={!resting.includes(id)} lastStart={lastStart} />
      ))}
    </div>
  );
}

function PottedBall({ id, slot, roll, lastStart }: { id: number; slot: number; roll: boolean; lastStart: { current: number } }) {
  const ball = useGameStore((s) => s.runBalls.find((b) => b.id === id));
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!roll || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    // a beat after dropping, and behind any ball that dropped just before
    const now = performance.now();
    const start = Math.max(now + 250, lastStart.current + 130);
    lastStart.current = start;
    const node = el.current!;
    const far = node.parentElement!.clientWidth - slot * STRIDE;
    const at = (x: number) => `translateX(${x}px) rotate(${(x / (BALL / 2)) * 57.3}deg)`; // turns exactly as far as it travels
    const anim = node.animate(
      [
        { transform: at(far), easing: 'cubic-bezier(0.3, 0.5, 0.6, 1)' },
        { transform: at(0), offset: 0.84, easing: 'ease-out' },
        { transform: at(6), offset: 0.92, easing: 'ease-in' },
        { transform: at(0) },
      ],
      { duration: ROLL_MS, delay: start - now, fill: 'backwards' },
    );
    const hit = setTimeout(() => sfx.clack(170), start - now + ROLL_MS * 0.84);
    return () => {
      anim.cancel();
      clearTimeout(hit);
    };
    // rolls in once, to the slot it had when it dropped
  }, []);
  if (!ball) return null;
  return (
    <div ref={el} className="absolute top-0.5 transition-[left] duration-300" style={{ left: slot * STRIDE + 2 }}>
      <BallSwatch ident={ball} modifier={ball.modifier} size={BALL} />
    </div>
  );
}
