import type { ReactNode } from 'react';

/** Inks of one matchbook cover. `g` ground, `t` rule text, `k` dark, `w` light, `a`/`b` spot colours. */
type Inks = { g: string; t: string; k: string; w: string; a: string; b: string };
const inks = (g: string, t: string, k: string, w: string, a: string, b: string): Inks => ({ g, t, k, w, a, b });

/** A Shadow card is the same cover printed as a negative. */
const SHADOW = inks('#17141d', '#e6dcff', '#30264d', '#d9ccff', '#8f6fe0', '#574487');

const INKS: Record<string, Inks> = {
  chalk_up: inks('#e2a02f', '#2a1608', '#2a1608', '#fff1cf', '#3f86bd', '#b5432a'),
  little_extra: inks('#7a1f1d', '#fbe6bd', '#2b0d0c', '#fbe9c6', '#e9a92f', '#c4502f'),
  tip_jar: inks('#1f5a43', '#f6ecd0', '#0d2a1f', '#e4f2e2', '#e8b13a', '#7fb98d'),
  magnetic_pocket: inks('#1f3b66', '#f2e6c9', '#0b1628', '#f2e6c9', '#d8402f', '#6fa6d8'),
  heavy_cue: inks('#b3401d', '#ffeccb', '#260d05', '#ffeccb', '#f0b63a', '#7d2710'),
  ghost_ball: inks('#12464d', '#e9f5ee', '#072226', '#eef8f1', '#7fd0c0', '#1f6a70'),
  power_break: inks('#f0c52e', '#2a1608', '#2a1608', '#fff6d8', '#d8321f', '#ef8a24'),
  stripe_fever: inks('#ecdcb8', '#3a120d', '#3a120d', '#fff8e6', '#c8311f', '#e9bd86'),
  solid_surge: inks('#33307a', '#f3ead2', '#141236', '#f3ead2', '#f5c52d', '#5a56b8'),
  snowball: inks('#2c6f9c', '#f4f8fa', '#0c2536', '#f4f8fa', '#f0b63a', '#8fc3de'),
  solid_gold: inks('#4a1f3d', '#ffeccb', '#230c1c', '#fff1cf', '#f0b63a', '#8a4a2a'),
  rail_tax: inks('#5a3420', '#f6e3bf', '#24120a', '#f6e3bf', '#e8b13a', '#23684a'),
  clean_sweep: inks('#79b8d2', '#10252f', '#10252f', '#f4f6ea', '#e0a63a', '#4c8fae'),
  mulligan_chalk: inks('#cfe0c8', '#17352a', '#17352a', '#f7fbf0', '#3f86bd', '#cf4f28'),
  early_eight: inks('#ab2a31', '#ffeccb', '#1c0a0a', '#ffeccb', '#f0b63a', '#7a171d'),
  chalk_reserve: inks('#d6cfbc', '#2a2622', '#2a2622', '#f8f4e8', '#c22a22', '#3f86bd'),
  suit_flip: inks('#f0b5a4', '#3b1420', '#3b1420', '#fff3e6', '#c8311f', '#2457b8'),
  respray: inks('#cbbbe2', '#24123a', '#24123a', '#fbf6ff', '#a3242f', '#2f8c80'),
  racing_stripe: inks('#1d3f8f', '#f6ecd0', '#0a1838', '#fbf6e6', '#e2402c', '#f2c230'),
  bump_up: inks('#0d615a', '#f3ead2', '#04302c', '#f3ead2', '#f0b63a', '#2c8f83'),
  drop_and_cash: inks('#f3cf8a', '#3a240c', '#3a240c', '#fff6dc', '#3f8f5a', '#6c3a9e'),
  mirror_ball: inks('#5b1f55', '#fbe3f0', '#2a0c28', '#fbe9f6', '#f58fbf', '#b8a5e8'),
  table_wash: inks('#9fd6d2', '#0d3336', '#0d3336', '#f6fdfa', '#e2603a', '#5aa9b4'),
  wild_eight: inks('#1f1a16', '#f6e3bf', '#050403', '#f6e3bf', '#e03a2a', '#f0b63a'),
  bridge_shot: inks('#e58a3c', '#2c1206', '#2c1206', '#fbe3b4', '#8a2f1c', '#f6b765'),
  hold_my_beer: inks('#2f6a45', '#f8efcf', '#0c2517', '#f8efcf', '#c8742a', '#1f4d31'),
  last_call: inks('#18264d', '#f6e7c4', '#0a1126', '#f6e7c4', '#e8b13a', '#2c4180'),
  double_or_nothing: inks('#8c1c3c', '#ffeccb', '#2c0612', '#ffeccb', '#f0b63a', '#b23a58'),
  dial_in: inks('#565620', '#f8efcf', '#1f1f08', '#f2e3b8', '#e2603a', '#85853a'),
};

export const cardInks = (id: string, shadow: boolean) => (shadow ? SHADOW : INKS[id]);

const K = 'var(--k)';
const W = 'var(--w)';
const A = 'var(--a)';
const B = 'var(--b)';

export function Ball({ x, y, r, n, c = A, stripe, tilt = 0 }: { x: number; y: number; r: number; n?: number; c?: string; stripe?: boolean; tilt?: number }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${tilt})`}>
      <circle r={r} fill={stripe ? W : c} />
      {stripe && <path d={`M${-r * 0.87} ${-r * 0.5}A${r} ${r} 0 0 0 ${-r * 0.87} ${r * 0.5}H${r * 0.87}A${r} ${r} 0 0 0 ${r * 0.87} ${-r * 0.5}Z`} fill={c} />}
      {n !== undefined && (
        <>
          <circle r={r * 0.46} fill={W} />
          <text y={r * 0.27} textAnchor="middle" fontSize={r * 0.78} fill={K} fontFamily="var(--font-display)">
            {n}
          </text>
        </>
      )}
      <path d={`M${-r * 0.72} ${-r * 0.2}A${r * 0.75} ${r * 0.75} 0 0 1 ${-r * 0.1} ${-r * 0.74}`} fill="none" stroke={W} strokeWidth={r * 0.13} strokeLinecap="round" />
    </g>
  );
}

/** Cube of cue chalk seen from above one corner, worn in the middle. */
export function Cube({ x, y, s, c = A }: { x: number; y: number; s: number; c?: string }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`} strokeLinejoin="round">
      <path d="M0 -10 L12 -4 L12 9 L0 16 L-12 9 L-12 -4Z" fill={c} />
      <path d="M-12 -4 L0 2 L0 16 L-12 9Z" fill={K} opacity="0.25" />
      <path d="M12 -4 L0 2 L0 16 L12 9Z" fill={K} opacity="0.5" />
      <ellipse cy="-4" rx="5.4" ry="2.7" fill={K} opacity="0.45" />
    </g>
  );
}

/** Sunburst behind the subject. */
export function Rays({ x, y, n, c, o = 1, r = 130 }: { x: number; y: number; n: number; c: string; o?: number; r?: number }) {
  const at = (a: number) => `${x + Math.cos(a) * r} ${y + Math.sin(a) * r}`;
  const step = (Math.PI * 2) / n;
  return <path fill={c} opacity={o} d={Array.from({ length: n }, (_, i) => `M${x} ${y}L${at(i * step)}L${at((i + 0.5) * step)}Z`).join('')} />;
}

const coin = (x: number, y: number, r = 6) => (
  <g key={`${x},${y}`}>
    <circle cx={x} cy={y} r={r} fill={A} stroke={K} strokeWidth="1.2" />
    <text x={x} y={y + r * 0.52} textAnchor="middle" fontSize={r * 1.45} fill={K} fontFamily="var(--font-display)">
      $
    </text>
  </g>
);

/** Where each picture sits on the cover: its own point (x, y) goes to the middle, drawn at this scale. Pictures without one are drawn to the cover's size. */
const FRAME: Record<string, [x: number, y: number, scale: number]> = {
  chalk_up: [72, 32, 1.5],
  little_extra: [72, 36, 1.5],
  tip_jar: [72, 31, 1.45],
  heavy_cue: [72, 39, 1.35],
  ghost_ball: [72, 38, 1.5],
  power_break: [74, 37, 1.5],
  stripe_fever: [68, 32, 1.5],
  solid_surge: [75, 34, 1.35],
  clean_sweep: [68, 30, 1.4],
  mulligan_chalk: [72, 35, 1.45],
  early_eight: [72, 38, 1.35],
  chalk_reserve: [76, 33, 1.45],
  suit_flip: [73, 35, 1.5],
  respray: [74, 36, 1.35],
  racing_stripe: [66, 38, 1.3],
  bump_up: [78, 32, 1.25],
  drop_and_cash: [74, 32, 1.4],
  mirror_ball: [74, 34, 1.6],
  table_wash: [74, 35, 1.45],
  wild_eight: [73, 31, 1.25],
  bridge_shot: [72, 34, 1.3],
  dial_in: [74, 34, 1.5],
};

/** One picture per card, filling the 128 × 129 cover. The name is printed over the bottom 24. */
const ART: Record<string, ReactNode> = {
  chalk_up: (
    <>
      <Rays x={72} y={46} n={18} c={W} o={0.35} />
      <Cube x={72} y={42} s={1.45} />
      <g transform="rotate(24 72 36)">
        <path d="M68 -22h8l1.4 44h-10.8z" fill={W} />
        <path d="M66.6 22h10.8v5h-10.8z" fill={K} />
        <path d="M66.8 27h10.4q-.4 5-5.2 5t-5.2-5z" fill={A} />
      </g>
      <g fill={A}>
        <circle cx="48" cy="28" r="2.4" />
        <circle cx="41" cy="37" r="1.6" />
        <circle cx="97" cy="30" r="2.2" />
        <circle cx="104" cy="22" r="1.4" />
        <circle cx="101" cy="40" r="1.7" />
      </g>
    </>
  ),
  little_extra: (
    <>
      <circle cx="70" cy="36" r="30" fill={B} />
      <path d="M52 20h34l-3 44H55z" fill={A} />
      <path d="M60 28v30M69 28v30M78 28v30" stroke={K} strokeWidth="2.4" opacity="0.3" />
      <path d="M85 27h7q9 0 9 10t-10 12h-8" fill="none" stroke={W} strokeWidth="5" />
      <path d="M47 22q-4-9 6-10 3-8 11-5 7-6 13 1 11-2 12 8 3 8-6 8-2 4-1 9 0 5-4 5t-4-6q0-5-3-6-5 4-9 0-7 5-15-4z" fill={W} />
      <path d="M79 40q5 7 0 9t-3-3q0-3 3-6z" fill={W} />
    </>
  ),
  tip_jar: (
    <>
      <path d="M62 -2l22 5-4 24-22-5z" fill={B} stroke={K} strokeWidth="1.2" transform="rotate(8 70 10)" />
      <circle cx="71" cy="8" r="4.4" fill="none" stroke={K} strokeWidth="1.2" />
      <path d="M50 21h44v5q5 3 5 9v29H45V35q0-6 5-9z" fill={W} opacity="0.28" />
      {[[55, 60], [67, 61], [79, 60], [90, 61], [61, 52], [73, 52], [85, 53]].map(([x, y]) => coin(x, y))}
      <path d="M50 21h44v5q5 3 5 9v29H45V35q0-6 5-9z" fill="none" stroke={W} strokeWidth="2.4" />
      <path d="M47 18h50v5H47z" fill={W} />
      <path d="M53 32h38v13H53z" fill={W} />
      <text x="72" y="43" textAnchor="middle" fontSize="13" fill={K} fontFamily="var(--font-display)" letterSpacing="1">
        TIPS
      </text>
    </>
  ),
  magnetic_pocket: (
    <>
      <circle cx="64" cy="42" r="37" fill={K} />
      <g transform="translate(64 42) rotate(180) scale(1.5) translate(-98 -33)">
        <path d="M80 24v10a18 18 0 0 0 36 0V24h-11v10a7 7 0 0 1-14 0V24z" fill={A} />
        <path d="M80 14h11v11H80zM105 14h11v11h-11z" fill={W} />
      </g>
      <path d="M40 78q-9 12 2 24M88 78q9 12-2 24M27 74q-12 17 1 32M101 74q12 17-1 32M14 68q-13 22 0 42M114 68q13 22 0 42" fill="none" stroke={B} strokeWidth="2.4" strokeLinecap="round" strokeDasharray="7 5" />
      <Ball x={64} y={87} r={15} n={3} c={B} />
    </>
  ),
  heavy_cue: (
    <>
      <path d="M0 58h150v60H0z" fill={B} />
      <path d="M66 58l-4 6M72 58l3 6M58 58l-8 6" stroke={K} strokeWidth="1.6" />
      <path d="M22 41q46-15 92-2l-1 3.4q-45-12-90 2.4z" fill={W} />
      <path d="M22 41l22-6 1 4.4-22 5.4z" fill={K} />
      <g fill={K}>
        <rect x="42" y="16" width="9" height="42" rx="3" />
        <rect x="92" y="15" width="9" height="42" rx="3" />
      </g>
      <Ball x={36} y={39} r={16} n={8} c={K} />
      <Ball x={108} y={38} r={16} n={8} c={K} />
      <path d="M60 18l6-8 2 6 7-8-1 11z" fill={A} />
    </>
  ),
  ghost_ball: (
    <>
      <circle cx="98" cy="40" r="15" fill="none" stroke={A} strokeWidth="2" strokeDasharray="4 3.4" />
      <path d="M16 50h28M22 42h20M12 34h28" stroke={B} strokeWidth="3" strokeLinecap="round" />
      <path d="M46 64V34a23 23 0 0 1 46 0v30l-7.6-7-7.7 7-7.7-7-7.6 7-7.7-7z" fill={W} />
      <g fill={K}>
        <ellipse cx="66" cy="31" rx="3.4" ry="5" />
        <ellipse cx="80" cy="31" rx="3.4" ry="5" />
        <ellipse cx="73" cy="43" rx="4" ry="5.4" />
      </g>
    </>
  ),
  power_break: (
    <>
      <Rays x={74} y={36} n={16} c={B} o={0.55} />
      <path d="M74 2l6 14 13-10-1 16 18-4-11 13 17 6-17 6 9 14-17-5 1 14-12-9-7 13-7-13-13 9 2-15-18 5 11-14-18-6 18-6-11-13 17 3-1-15 13 10z" fill={A} />
      <Ball x={74} y={36} r={8} c={W} />
      <Ball x={98} y={14} r={6.5} n={1} c={B} />
      <Ball x={50} y={12} r={6.5} c={K} />
      <Ball x={104} y={52} r={6.5} n={5} c={B} stripe />
      <Ball x={46} y={55} r={6.5} n={9} c={K} stripe />
    </>
  ),
  stripe_fever: (
    <>
      <path d={Array.from({ length: 8 }, (_, i) => `M${i * 28 - 60} 100l76-130h13l-76 130z`).join('')} fill={B} />
      <g transform="rotate(38 70 34)">
        <rect x="62" y="-14" width="16" height="48" rx="8" fill={W} stroke={K} strokeWidth="2.4" />
        <rect x="67" y="-2" width="6" height="42" rx="3" fill={A} />
        <path d="M79 0h7M79 8h5M79 16h7M79 24h5" stroke={K} strokeWidth="2" />
      </g>
      <circle cx="59" cy="46" r="17.5" fill={K} />
      <Ball x={59} y={46} r={15.5} n={11} stripe tilt={-14} />
    </>
  ),
  solid_surge: (
    <>
      <circle cx="72" cy="36" r="27" fill={B} />
      <path d="M52 2L36 30h12l-9 26 26-32H53l10-22zM108 6L96 28h10l-8 24 24-30h-12l8-16z" fill={A} />
      <Ball x={75} y={38} r={17} n={6} c={K} />
      <path d="M75 12v6M57 60l4-4M93 60l-4-4" stroke={W} strokeWidth="2.6" strokeLinecap="round" />
    </>
  ),
  snowball: (
    <>
      <path d="M0 70L128 104V129H0z" fill={W} />
      <path d="M0 70L128 104v6L0 77z" fill={B} />
      <circle cx="74" cy="56" r="33" fill={W} />
      <path d="M99 34a33 33 0 0 1-50 43 40 40 0 0 0 50-43z" fill={B} />
      <Ball x={70} y={53} r={18} n={3} c={A} tilt={18} />
      <path d="M4 52l24 6M10 38l20 5M22 24l14 4" stroke={W} strokeWidth="3" strokeLinecap="round" />
      <g fill={W}>
        <circle cx="108" cy="18" r="2.6" />
        <circle cx="92" cy="9" r="1.8" />
        <circle cx="116" cy="44" r="2" />
        <circle cx="54" cy="10" r="2.4" />
        <circle cx="20" cy="10" r="1.8" />
      </g>
    </>
  ),
  solid_gold: (
    <>
      <Rays x={64} y={48} n={16} c={B} o={0.75} />
      <path d="M24 78h34l8 24H16zM70 78h34l8 24H62z" fill={A} stroke={K} strokeWidth="2" strokeLinejoin="round" />
      <path d="M29 83h24M75 83h24" stroke={W} strokeWidth="2.6" strokeLinecap="round" />
      <Ball x={64} y={48} r={27} n={7} c={A} />
      <path d="M104 14l2.400 7L113 23.500l-6.600 2.400L104 33l-2.400-7.100L95 23.500l6.600-2.500zM22 40l1.800 5.200L29 47l-5.200 1.800L22 54l-1.800-5.200L15 47l5.200-1.800z" fill={W} />
    </>
  ),
  rail_tax: (
    <>
      <path d="M18 0h92v129H18z" fill={B} />
      <path d="M18 0h5v129h-5zM105 0h5v129h-5z" fill={K} opacity="0.5" />
      <g fill={W}>
        {[52, 78, 104].map((y) => (
          <path key={y} d={`M9 ${y - 5}l4 5-4 5-4-5zM119 ${y - 5}l4 5-4 5-4-5z`} />
        ))}
      </g>
      <path d="M58 94L98 74 30 50 98 24 60 0" fill="none" stroke={W} strokeWidth="2.6" strokeDasharray="7 5" />
      {coin(96, 74, 12)}
      {coin(33, 50, 12)}
      {coin(96, 24, 12)}
      <Ball x={56} y={93} r={11} c={W} />
    </>
  ),
  clean_sweep: (
    <>
      <path d="M0 54h150v60H0z" fill={B} />
      <g transform="rotate(32 74 30)">
        <path d="M71 -30h6v50h-6z" fill={K} />
        <path d="M62 18h24v7H62z" fill={W} />
        <path d="M62 25h24l6 24-8-3-5 5-5-5-6 5-5-5-8 3z" fill={A} />
        <path d="M68 28l-2 16M74 28v16M80 28l2 16" stroke={K} strokeWidth="1.4" opacity="0.5" />
      </g>
      <Ball x={36} y={49} r={7} n={2} c={K} />
      <Ball x={21} y={42} r={5.5} c={W} />
      <path d="M52 34l1.6 4.4L58 40l-4.4 1.6L52 46l-1.6-4.4L46 40l4.4-1.6zM104 12l2 5.4 5.4 2-5.4 2-2 5.4-2-5.4-5.4-2 5.4-2z" fill={W} />
    </>
  ),
  mulligan_chalk: (
    <>
      <path d="M92 17a27 27 0 1 0 7 23" fill="none" stroke={B} strokeWidth="7" />
      <path d="M100 4l-1 21-19-7z" fill={B} />
      <Cube x={73} y={34} s={1.15} />
    </>
  ),
  early_eight: (
    <>
      <circle cx="72" cy="40" r="33" fill={B} />
      <path d="M54 59l-6 7M90 59l6 7" stroke={W} strokeWidth="5" strokeLinecap="round" />
      <path d="M46 21a11 11 0 0 1 17-10zM98 21a11 11 0 0 0-17-10z" fill={A} />
      <path d="M69 5h6v8h-6z" fill={W} />
      <circle cx="72" cy="38" r="24" fill={W} />
      <circle cx="72" cy="38" r="20" fill={K} />
      <circle cx="72" cy="38" r="9.4" fill={W} />
      <text x="72" y="44" textAnchor="middle" fontSize="17" fill={K} fontFamily="var(--font-display)">
        8
      </text>
      <path d="M72 26v-5M84 38h5M72 50v5M60 38h-5" stroke={W} strokeWidth="2" />
      <path d="M36 14q-5 7-3 14M108 14q5 7 3 14" fill="none" stroke={W} strokeWidth="2.6" strokeLinecap="round" />
    </>
  ),
  chalk_reserve: (
    <>
      <rect x="42" y="5" width="54" height="56" rx="3" fill={A} />
      <rect x="48" y="11" width="42" height="36" fill={W} />
      <Cube x={69} y={27} s={1.05} c={B} />
      <path d="M52 32l14-19M58 40l10-13M78 45l10-14" stroke={W} strokeWidth="3" opacity="0.6" />
      <path d="M48 11h42v36H48z" fill="none" stroke={K} strokeWidth="1.6" />
      <text x="69" y="57.5" textAnchor="middle" fontSize="9" fill={W} fontFamily="var(--font-display)" letterSpacing="0.6">
        BREAK GLASS
      </text>
      <g transform="rotate(20 110 34)">
        <path d="M108 26h4v32h-4z" fill={K} />
        <path d="M101 17h18v10h-18z" fill={A} />
      </g>
    </>
  ),
  suit_flip: (
    <>
      <g fill="none" stroke="var(--t)" strokeWidth="4">
        <path d="M40 30a33 27 0 0 1 58-12" />
        <path d="M106 38a33 27 0 0 1-58 14" />
      </g>
      <path d="M104 7v18l-16-6zM42 62V44l16 7z" fill="var(--t)" />
      <Ball x={73} y={35} r={19} n={3} c={A} />
      <path d="M59.6 48.4A19 19 0 0 0 86.4 21.6z" fill={W} />
      <path d="M64.5 52a19 19 0 0 0 25.500-25.500l-7 -1.500-20 20z" fill={B} />
      <circle cx="73" cy="35" r="8.6" fill={W} />
      <text x="73" y="40" textAnchor="middle" fontSize="14" fill={K} fontFamily="var(--font-display)">
        11
      </text>
    </>
  ),
  respray: (
    <>
      <Ball x={56} y={38} r={24} n={15} c={A} stripe />
      <path d="M61.500 14.700A24 24 0 0 1 61.500 61.300q-5-4-2-9t-2-9 3-9-3-9 1-10.300z" fill={A} />
      <circle cx="56" cy="38" r="11" fill={W} />
      <text x="56" y="44.500" textAnchor="middle" fontSize="18.700" fill={K} fontFamily="var(--font-display)">
        15
      </text>
      <path d="M94 34h22v36H94z" fill={B} stroke={K} strokeWidth="2" strokeLinejoin="round" />
      <path d="M94 34q2-9 11-9t11 9z" fill={W} stroke={K} strokeWidth="2" strokeLinejoin="round" />
      <path d="M100 16h10v9h-10z" fill={K} />
      <path d="M94 46h22v9H94z" fill={A} />
      <g fill={A}>
        <circle cx="95" cy="20" r="1.800" />
        <circle cx="89" cy="16" r="2.200" />
        <circle cx="89" cy="24" r="2.200" />
        <circle cx="82" cy="11" r="2.600" />
        <circle cx="82" cy="20" r="2.600" />
        <circle cx="83" cy="29" r="2.600" />
      </g>
    </>
  ),
  racing_stripe: (
    <>
      <path d="M0 14h46M-8 30h42M-4 46h40M4 62h48" stroke={B} strokeWidth="4" strokeLinecap="round" />
      <g transform="rotate(-14 78 38)">
        <circle cx="78" cy="38" r="27" fill={A} />
        <path d="M52.100 30.400a27 27 0 0 1 3.200-7.100h45.400a27 27 0 0 1 3.200 7.100zM52.100 45.600h51.800a27 27 0 0 1-3.200 7.100H55.300a27 27 0 0 1-3.200-7.100z" fill={W} />
        <circle cx="78" cy="38" r="12.500" fill={W} stroke={K} strokeWidth="1.600" />
        <text x="78" y="45.500" textAnchor="middle" fontSize="21" fill={K} fontFamily="var(--font-display)">
          5
        </text>
        <path d="M58.500 32a20.500 20.500 0 0 1 14-13.700" fill="none" stroke={W} strokeWidth="3" strokeLinecap="round" />
      </g>
    </>
  ),
  bump_up: (
    <>
      <path d="M20 120V54h28V44h22V34h22V24h50v96z" fill={B} />
      <path d="M20 54h28M48 44h22M70 34h22M92 24h50" stroke={W} strokeWidth="2.4" />
      <path d="M34 46q4-12 14-10M58 34q3-12 13-10" fill="none" stroke={W} strokeWidth="2" strokeDasharray="3.500 3" />
      <Ball x={83} y={22} r={11} n={7} c={A} />
      <path d="M112 20V9h-6l9-9 9 9h-6v11z" fill={W} />
    </>
  ),
  drop_and_cash: (
    <>
      <path d="M36 28Q40 2 74 2t38 26q-7-6-12.700 0-6.500-6-12.600 0-6.500-6-12.700 0-6.300-6-12.600 0-6.400-6-12.700 0-5.700-6-12.700 0z" fill={A} />
      <circle cx="74" cy="14" r="8" fill={W} />
      <text x="74" y="19" textAnchor="middle" fontSize="14" fill={K} fontFamily="var(--font-display)">
        $
      </text>
      <path d="M36 28l34 20M61 28l10 18M87 28l-10 18M112 28L78 48" stroke={K} strokeWidth="1.4" />
      <Ball x={74} y={52} r={10} n={4} c={B} />
      <path d="M46 46v9M39 40v7M102 46v9M109 40v7" stroke={K} strokeWidth="2" strokeLinecap="round" />
    </>
  ),
  mirror_ball: (
    <>
      <Rays x={74} y={34} n={14} c={A} o={0.28} />
      <path d="M73 -20h2v32h-2z" fill={W} />
      <circle cx="74" cy="35" r="24" fill={B} />
      <g fill={W}>
        <path d="M62 17h7v6h-9zM77 24h8l1 7h-9zM56 32h8v7h-9zM68 40h8v7h-8zM87 33h9l1 6h-9zM80 49h7l-3 6h-5z" />
      </g>
      <g fill={A}>
        <path d="M70 24h6v7h-7zM65 32h9v7h-9zM57 41h9l1 6h-8zM79 40h8l-1 7h-8zM88 24h5l2 7h-6z" />
      </g>
      <g fill="none" stroke={K} strokeWidth="1.300" opacity="0.7">
        <path d="M53 23h42M50 31h48M50 39h48M53 47h42M62 55h24M74 11v48M67 12q-9 23 0 46M81 12q9 23 0 46M60 15q-13 20 0 40M88 15q13 20 0 40" />
        <circle cx="74" cy="35" r="24" />
      </g>
      <path d="M106 8l1.600 5.400L113 15l-5.400 1.600L106 22l-1.600-5.400L99 15l5.400-1.600zM42 44l1.300 4.700L48 50l-4.700 1.300L42 56l-1.300-4.700L36 50l4.700-1.300z" fill={W} />
    </>
  ),
  table_wash: (
    <>
      <rect x="42" y="2" width="62" height="66" rx="5" fill={W} />
      <path d="M42 14h62" stroke={B} strokeWidth="2" />
      <circle cx="52" cy="8" r="2.600" fill={A} />
      <path d="M62 6h22v4H62z" fill={B} />
      <circle cx="73" cy="40" r="22" fill={K} />
      <circle cx="73" cy="40" r="17.500" fill={B} />
      <Ball x={70} y={37} r={10} n={9} stripe tilt={24} />
      <path d="M55.500 42q6-4 11 0t11 0 12.500 0a17.500 17.500 0 0 1-34.500 0z" fill={W} opacity="0.85" />
      <g fill={W} stroke={K} strokeWidth="1.300">
        <circle cx="98" cy="58" r="5" />
        <circle cx="108" cy="51" r="3.500" />
        <circle cx="112" cy="38" r="2.400" />
        <circle cx="46" cy="59" r="4" />
        <circle cx="36" cy="53" r="2.600" />
      </g>
    </>
  ),
  wild_eight: (
    <>
      <Rays x={73} y={42} n={12} c={A} o={0.3} />
      <path d="M54 34Q44 8 27 26q12-1 14 16l16 2zM92 34q10-26 27-8-12-1-14 16l-16 2z" fill={A} />
      <path d="M55 36Q58 8 73 1q15 7 18 35z" fill={B} />
      <circle cx="28" cy="28" r="4" fill={W} />
      <circle cx="118" cy="28" r="4" fill={W} />
      <circle cx="73" cy="3" r="4" fill={W} />
      <circle cx="73" cy="45" r="20.500" fill={W} />
      <Ball x={73} y={45} r={19} n={8} c={K} />
      <path d="M52 33q21-11 42 0l-1.500 5q-19-9-39 0z" fill={W} />
    </>
  ),
  bridge_shot: (
    <>
      <circle cx="74" cy="34" r="25" fill={B} />
      <path d="M0 58h150v60H0z" fill={K} opacity="0.35" />
      <path d="M10 34h130v10h-18v60h-10V64a16 16 0 0 0-32 0v40H68V64a16 16 0 0 0-32 0v40H24V44H10z" fill={A} />
      <path d="M10 34h130" stroke={K} strokeWidth="2.400" />
      <path d="M40 24q15-22 32-4" fill="none" stroke={K} strokeWidth="2" strokeDasharray="4 3" />
      <Ball x={40} y={25} r={8} n={7} c={K} />
      <Ball x={86} y={23} r={10} n={9} c={K} stripe />
    </>
  ),
  dial_in: (
    <>
      <circle cx="73" cy="34" r="30" fill={K} />
      <circle cx="73" cy="34" r="27" fill={W} />
      <g fill={K}>
        {Array.from({ length: 9 }, (_, i) => {
          const a = ((i * 32 - 100) * Math.PI) / 180;
          return <circle key={i} cx={73 + Math.cos(a) * 19.500} cy={34 + Math.sin(a) * 19.500} r="4.500" />;
        })}
      </g>
      <Ball x={73} y={34} r={11} n={5} c={A} />
      <path d="M104 30a32 32 0 0 1-8 26" fill="none" stroke={A} strokeWidth="3.600" />
      <path d="M90 60l3-11 8 7z" fill={A} />
    </>
  ),
  hold_my_beer: (
    <>
      <path d="M0 98h128v31H0z" fill={B} />
      <path d="M36 18q-7 9-5 20M44 26q-4 6-3 12M100 14q8 9 6 21M92 24q4 6 3 12" fill="none" stroke={W} strokeWidth="2.6" strokeLinecap="round" />
      <g transform="rotate(13 66 74)">
        <path d="M58 6h15v19q0 6 5 10 5 5 5 13v26H48V48q0-8 5-13 5-4 5-10z" fill={A} />
        <path d="M56 4h19v7H56z" fill={W} />
        <path d="M48 48h35v19H48z" fill={W} />
        <path d="M52 52h27M52 63h27" stroke={A} strokeWidth="1.6" />
        <text x="65.5" y="61.500" textAnchor="middle" fontSize="9" fill={K} fontFamily="var(--font-display)" letterSpacing="0.6">
          LAGER
        </text>
        <path d="M54 42q1-5 5-8" fill="none" stroke={W} strokeWidth="2.4" strokeLinecap="round" />
      </g>
      <Ball x={62} y={87} r={15} n={8} c={K} />
    </>
  ),
  last_call: (
    <>
      <Rays x={66} y={56} n={18} c={B} o={0.7} />
      <path d="M64 0h5v16h-5z" fill={W} />
      <path d="M66 14q-7 0-7 7 0 2 1 4-17 6-18 29-1 18-9 25h67q-8-7-9-25-1-23-18-29 1-2 1-4 0-7-8-7z" fill={A} />
      <path d="M30 78h73v8H30z" fill={W} />
      <circle cx="66.500" cy="92" r="7.500" fill={W} />
      <path d="M51 60q0-18 9-26" fill="none" stroke={W} strokeWidth="4" strokeLinecap="round" />
      <path d="M28 40q-10 14-6 30M18 38q-9 16-6 34M106 40q10 14 6 30M116 38q9 16 6 34" fill="none" stroke={W} strokeWidth="2.6" strokeLinecap="round" />
    </>
  ),
  double_or_nothing: (
    <>
      <path d="M128 0v129H0z" fill={B} />
      <path d="M22 100q-4-34 14-54M106 12q10 14 8 30" fill="none" stroke={W} strokeWidth="2.6" strokeLinecap="round" strokeDasharray="7 5" />
      <circle cx="68" cy="59" r="37" fill={K} />
      <circle cx="66" cy="56" r="37" fill={A} />
      <path d="M92.200 29.800A37 37 0 0 1 39.800 82.200z" fill={W} />
      <circle cx="66" cy="56" r="31" fill="none" stroke={K} strokeWidth="1.800" strokeDasharray="1.500 4" />
      <path d="M92.200 29.800L39.800 82.200" stroke={K} strokeWidth="2.400" />
      <g fill={K} fontFamily="var(--font-display)" textAnchor="middle">
        <text x="52" y="55" fontSize="27">
          ×2
        </text>
        <text x="80" y="78" fontSize="25" transform="rotate(90 80 70)">
          :(
        </text>
      </g>
    </>
  ),
};

export function CardArt({ id }: { id: string }) {
  const f = FRAME[id];
  return (
    <svg viewBox="0 0 128 129" className="absolute inset-x-0 top-0 block w-full" aria-hidden>
      <g transform={f && `translate(64 54) scale(${f[2]}) translate(${-f[0]} ${-f[1]})`}>{ART[id]}</g>
    </svg>
  );
}
