import { useRef } from 'react';
import { useShallow } from 'zustand/shallow';
import { useGameStore } from '../store/gameStore';
import { pointIn, TAP } from '../viewport';

/** Circular cue-ball spin picker: x = left/right English, y = follow (+) / draw (−). */
export function SpinControl() {
  const { spin, setSpin, aiming } = useGameStore(useShallow((s) => ({ spin: s.spin, setSpin: s.setSpin, aiming: s.phase === 'AIMING' && s.turn === 'you' })));
  const ref = useRef<HTMLDivElement>(null);

  const fromEvent = (e: React.PointerEvent) => {
    const p = pointIn(ref.current!, e);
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

  const vert = spin.y > 0.15 ? 'Follow' : spin.y < -0.15 ? 'Draw' : '';
  const side = Math.abs(spin.x) > 0.15 ? (spin.x > 0 ? 'right' : 'left') : '';
  const label = !vert && !side ? 'Centre' : vert && side ? `${vert}, ${side}` : vert || (side === 'right' ? 'Right' : 'Left');
  const disabled = !aiming;

  return (
    <div className="flex items-center gap-3 phone:order-1">
      <div
        ref={ref}
        onPointerDown={(e) => {
          if (disabled) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          fromEvent(e);
        }}
        onPointerMove={(e) => {
          if (!disabled && e.buttons & 1) fromEvent(e);
        }}
        onDoubleClick={() => setSpin({ x: 0, y: 0 })}
        className={`relative h-20 w-20 shrink-0 touch-none rounded-full phone:h-14 phone:w-14 ${disabled ? 'opacity-60' : 'cursor-crosshair'}`}
        style={{
          background: 'radial-gradient(circle at 35% 30%, #fffaf0 0%, #efe5cf 45%, #b9ab8e 100%)',
          boxShadow: '0 6px 12px rgba(0,0,0,0.5), inset 0 -3px 6px rgba(0,0,0,0.18)',
        }}
        role="slider"
        aria-label="Cue ball spin"
        aria-valuetext={label}
        title={`${TAP} to set spin, double-${TAP.toLowerCase()} to centre`}
      >
        <div className="absolute left-1/2 top-[8%] h-[84%] w-px -translate-x-1/2 bg-black/10" />
        <div className="absolute left-[8%] top-1/2 h-px w-[84%] -translate-y-1/2 bg-black/10" />
        <div
          className="absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-chalk"
          style={{ left: `${50 + spin.x * 42.5}%`, top: `${50 - spin.y * 42.5}%`, boxShadow: '0 0 0 2px rgba(255,255,255,0.75)' }}
        />
      </div>
      <div className="phone:hidden">
        <div className="text-[12px] text-fg-3">Spin</div>
        <div className="text-[14px] font-medium">{label}</div>
      </div>
    </div>
  );
}
