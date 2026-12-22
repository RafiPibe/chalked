import { useEffect, useRef } from 'react';
import { sfx } from '../game/audio';

const PX = 3; // screen pixels per fire pixel; fire is soft, so low resolution is free softness
const MAX_WIDTH = 640;

/** Flame colour by intensity: ember red, orange, amber, pale yellow. */
const RAMP = [
  [120, 18, 8],
  [214, 58, 14],
  [250, 134, 28],
  [255, 206, 96],
];

const hash = (x: number, y: number) => {
  const h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return h - Math.floor(h);
};
const LATTICE = Float32Array.from({ length: 65536 }, (_, i) => hash(i & 255, i >> 8));
/** Smooth value noise, 0..1. */
function noise2(x: number, y: number) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const at = (a: number, b: number) => LATTICE[((b & 255) << 8) | (a & 255)];
  const top = at(xi, yi) + (at(xi + 1, yi) - at(xi, yi)) * u;
  const bot = at(xi, yi + 1) + (at(xi + 1, yi + 1) - at(xi, yi + 1)) * u;
  return top + (bot - top) * v;
}

/**
 * Fire behind a number that is far past the target. Sits in a `relative isolate` parent, burning up from its bottom edge.
 * `heat` (0..1, see scoreHeat) sets how tall the fire is; `height` is the tallest it gets.
 */
export function Flames({ heat, width, height }: { heat: number; width: number; height: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const live = useRef({ heat, width });
  live.current = { heat, width }; // read per frame, so a hotter score feeds the same fire
  const W = Math.round((MAX_WIDTH + height * 0.4) / PX);
  const H = Math.round(height / PX);

  useEffect(() => {
    sfx.ignite();
    const g = ref.current!.getContext('2d')!;
    const img = g.createImageData(W, H);
    const scale = 9 / H; // tongues sized to the fire, not the canvas

    const draw = (t: number, grow: number) => {
      const half = (live.current.width + height * 0.3) / 2 / PX;
      const reach = (0.62 + 0.38 * live.current.heat) * grow;
      for (let y = 0; y < H; y++) {
        const v = 1 - y / H; // 0 at the base, 1 at the top
        for (let x = 0; x < W; x++) {
          const o = (y * W + x) * 4;
          const u = Math.abs(x - W / 2) / half;
          img.data[o + 3] = 0;
          if (u >= 1) continue;
          const sway = noise2(y * scale * 0.5 + t * 1.5, 40) - 0.5;
          const nx = x * scale + sway * 1.4;
          const ny = y * scale * 0.55 + t * 3.4;
          const n = noise2(nx, ny) * 0.65 + noise2(nx * 2.3 + 17, ny * 2 + t * 2) * 0.35;
          const rise = v - 0.16 * u * u; // rounded base instead of a box
          const edge = Math.min(1, (1 - u) * 3.5, (1 - v) * 5, Math.max(0, rise) * 8); // never cut off by the canvas
          const i = ((1 - u ** 3) * (1 - v / reach) + (n - 0.62) * (0.5 + v * 1.1)) * edge;
          if (i <= 0) continue;
          // dark embers where the digits sit, so the number stays readable
          const lit = Math.min(1, Math.max(0, (v - 0.25) / 0.35));
          const c = Math.min(2.999, i * 4.6 * lit);
          const k = Math.floor(c);
          for (let ch = 0; ch < 3; ch++) img.data[o + ch] = (RAMP[k][ch] + (RAMP[k + 1][ch] - RAMP[k][ch]) * (c - k)) * (0.6 + 0.4 * lit);
          img.data[o + 3] = 255 * Math.min(1, i * 7) * Math.min(1, rise * 3.2);
        }
      }
      g.putImageData(img, 0, 0);
    };

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return draw(0, 1); // one still frame
    const start = performance.now();
    let raf = requestAnimationFrame(function tick(now) {
      const t = Math.max(0, (now - start) / 1000);
      draw(t, 1 - 0.95 * (1 - Math.min(1, t / 0.35)) ** 3); // flares up; never 0, draw divides by it
      raf = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(raf);
  }, [W, H]);

  return (
    <canvas
      ref={ref}
      width={W}
      height={H}
      aria-hidden
      className="pointer-events-none absolute left-1/2 -z-10 max-w-none -translate-x-1/2"
      style={{ bottom: -height * 0.06, width: W * PX, height: H * PX }}
    />
  );
}
