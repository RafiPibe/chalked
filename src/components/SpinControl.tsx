import { useRef } from 'react';
import { useShallow } from 'zustand/shallow';
import { useGameStore } from '../store/gameStore';

/** Circular cue-ball spin picker: x = left/right English, y = follow (+) / draw (−). */
export function SpinControl() {
  const { spin, setSpin, phase } = useGameStore(useShallow((s) => ({ spin: s.spin, setSpin: s.setSpin, phase: s.phase })));
  const ref = useRef<HTMLDivElement>(null);
  const size = 84;

  const fromEvent = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    let x = ((e.clientX - r.left) / r.width) * 2 - 1;
    let y = -(((e.clientY - r.top) / r.height) * 2 - 1);
    const l = Math.hypot(x, y);
    if (l > 0.85) {
      x = (x / l) * 0.85;
      y = (y / l) * 0.85;
    }
    // snap near the centre
    if (Math.hypot(x, y) < 0.12) x = y = 0;
    setSpin({ x: +(x / 0.85).toFixed(2), y: +(y / 0.85).toFixed(2) });
  };

  const label = spin.x === 0 && spin.y === 0 ? 'Centre' : `${spin.y > 0.15 ? 'Follow' : spin.y < -0.15 ? 'Draw' : ''}${Math.abs(spin.x) > 0.15 ? `${spin.y > 0.15 || spin.y < -0.15 ? ' · ' : ''}${spin.x > 0 ? 'Right' : 'Left'}` : ''}`;
  const disabled = phase !== 'AIMING';

  return (
    <div className="flex flex-col items-center gap-1">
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
        className={`relative rounded-full ${disabled ? 'opacity-60' : 'cursor-crosshair'}`}
        style={{
          width: size,
          height: size,
          background: 'radial-gradient(circle at 35% 30%, #fffaf0 0%, #efe5cf 45%, #b9ab8e 100%)',
          boxShadow: '0 4px 10px rgba(0,0,0,0.5), inset 0 -3px 6px rgba(0,0,0,0.2)',
        }}
        role="slider"
        aria-label="Cue ball spin"
        aria-valuetext={label}
        title="Click to set spin · double-click to centre"
      >
        <div className="absolute left-1/2 top-[8%] h-[84%] w-px -translate-x-1/2 bg-black/10" />
        <div className="absolute left-[8%] top-1/2 h-px w-[84%] -translate-y-1/2 bg-black/10" />
        <div
          className="absolute h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full"
          style={{
            left: `${50 + spin.x * 42.5}%`,
            top: `${50 - spin.y * 42.5}%`,
            background: '#4b8ec2',
            boxShadow: '0 0 0 2px rgba(255,255,255,0.7), 0 0 8px rgba(75,142,194,0.8)',
          }}
        />
      </div>
      <div className="text-[11px] uppercase tracking-[0.14em] text-ivory/60">Spin: {label}</div>
    </div>
  );
}
