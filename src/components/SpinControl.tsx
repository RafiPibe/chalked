import { useLayoutEffect, useRef, useState } from 'react';
import { useShallow } from 'zustand/shallow';
import { sfx } from '../game/audio';
import type { Spin } from '../game/types';
import { useGameStore } from '../store/gameStore';
import { pageStep, pointIn, TAP, touch } from '../viewport';

const spinLabel = ({ x, y }: Spin) => {
  const vert = y > 0.15 ? 'Follow' : y < -0.15 ? 'Draw' : '';
  const side = x > 0.15 ? 'right' : x < -0.15 ? 'left' : '';
  if (!side) return vert || 'Centre';
  return vert ? `${vert}, ${side}` : side === 'right' ? 'Right' : 'Left';
};

/** Circular cue-ball spin picker: x = left/right English, y = follow (+) / draw (−). On touch the ball first comes up big. */
export function SpinControl() {
  const { spin, aiming } = useGameStore(useShallow((s) => ({ spin: s.spin, aiming: s.phase === 'AIMING' && s.turn === 'you' })));
  const small = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const label = spinLabel(spin);

  return (
    <div className="flex items-center gap-3 phone:order-1">
      {touch ? (
        <button
          ref={small}
          disabled={!aiming}
          aria-label={`Cue ball spin: ${label}`}
          onClick={() => {
            sfx.click();
            setOpen(true);
          }}
          className={`h-20 w-20 shrink-0 rounded-full phone:h-14 phone:w-14 ${open ? 'opacity-0' : aiming ? '' : 'opacity-60'}`}
        >
          <SpinBall />
        </button>
      ) : (
        <div className={`h-20 w-20 shrink-0 ${aiming ? '' : 'opacity-60'}`}>
          <SpinBall live={aiming} />
        </div>
      )}
      {open && <BigSpin from={small.current!} onClose={() => setOpen(false)} />}
      <div className="phone:hidden">
        <div className="text-[12px] text-fg-3">Spin</div>
        <div className="text-[14px] font-medium">{label}</div>
      </div>
    </div>
  );
}

/** The ball with its chalk mark. `live`: press or drag to move the mark. */
function SpinBall({ live }: { live?: boolean }) {
  const { spin, setSpin } = useGameStore(useShallow((s) => ({ spin: s.spin, setSpin: s.setSpin })));

  const fromEvent = (e: React.PointerEvent) => {
    const p = pointIn(e.currentTarget, e);
    let x = (p.x / p.w) * 2 - 1;
    let y = -((p.y / p.h) * 2 - 1);
    const l = Math.hypot(x, y);
    if (l > 0.85) {
      x = (x / l) * 0.85;
      y = (y / l) * 0.85;
    }
    if (Math.hypot(x, y) < 0.12) x = y = 0; // snap to centre
    setSpin({ x: +(x / 0.85).toFixed(2), y: +(y / 0.85).toFixed(2) });
  };

  return (
    <div
      {...(live && {
        onPointerDown: (e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          fromEvent(e);
        },
        onPointerMove: (e) => {
          if (e.buttons & 1) fromEvent(e);
        },
        onDoubleClick: () => setSpin({ x: 0, y: 0 }),
        role: 'slider',
        'aria-label': 'Cue ball spin',
        'aria-valuetext': spinLabel(spin),
        title: `${TAP} to set spin, double-${TAP.toLowerCase()} to centre`,
      })}
      className={`relative h-full w-full touch-none rounded-full ${live ? 'cursor-crosshair' : ''}`}
      style={{
        background: 'radial-gradient(circle at 35% 30%, #fffaf0 0%, #efe5cf 45%, #b9ab8e 100%)',
        boxShadow: '0 6px 12px rgba(0,0,0,0.5), inset 0 -3px 6px rgba(0,0,0,0.18)',
      }}
    >
      <div className="absolute left-1/2 top-[8%] h-[84%] w-px -translate-x-1/2 bg-black/10" />
      <div className="absolute left-[8%] top-1/2 h-px w-[84%] -translate-y-1/2 bg-black/10" />
      <div
        className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full bg-chalk ${live && touch ? 'size-[10%]' : 'size-[15%]'}`}
        style={{ left: `${50 + spin.x * 42.5}%`, top: `${50 - spin.y * 42.5}%`, boxShadow: '0 0 0 2px rgba(255,255,255,0.75)' }}
      />
    </div>
  );
}

/** The ball flies from the dock to the middle of the screen, big enough for a finger, and back again when you are done. */
function BigSpin({ from, onClose }: { from: HTMLElement; onClose: () => void }) {
  const label = useGameStore((s) => spinLabel(s.spin));
  const dialog = useRef<HTMLDialogElement>(null);
  const ball = useRef<HTMLDivElement>(null);
  const closing = useRef(false);

  const fly = (back?: boolean) => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const a = from.getBoundingClientRect();
    const b = ball.current!.getBoundingClientRect();
    const { x, y } = pageStep(a.left + a.width / 2 - (b.left + b.width / 2), a.top + a.height / 2 - (b.top + b.height / 2));
    const frames = [{ transform: `translate(${x}px, ${y}px) scale(${from.offsetWidth / ball.current!.offsetWidth})` }, { transform: 'none' }];
    return ball.current!.animate(back ? frames.reverse() : frames, { duration: reduced ? 0 : back ? 220 : 380, easing: 'cubic-bezier(0.22,1,0.36,1)', fill: 'forwards' });
  };

  useLayoutEffect(() => {
    if (dialog.current!.open) return;
    dialog.current!.showModal();
    fly();
  }, []);

  const close = () => {
    if (closing.current) return;
    closing.current = true;
    dialog.current!.classList.add('spin-out');
    fly(true).onfinish = onClose;
  };

  return (
    <dialog
      ref={dialog}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClose={onClose}
      onClick={(e) => e.target === e.currentTarget && close()}
      onKeyDown={(e) => e.stopPropagation()} // Escape here must not also cancel a card on the table
      aria-label="Cue ball spin"
      className="spin-big"
    >
      <div ref={ball} className="spin-big-ball">
        <SpinBall live />
      </div>
      <div className="spin-big-side">
        <p className="font-display text-[34px] leading-none" aria-live="polite">
          {label}
        </p>
        <button autoFocus className="plaque" onClick={close}>
          Done
        </button>
      </div>
    </dialog>
  );
}
