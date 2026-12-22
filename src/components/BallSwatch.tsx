import { useId } from 'react';
import { ballColor } from '../game/config';
import { modifierColor } from '../game/render';
import type { Ident, Modifier } from '../game/types';

/** Small SVG ball matching the canvas look: solid fill or ivory with a wide stripe band. */
export function BallSwatch({ ident, modifier = null, size = 22, cue = false }: { ident: Ident | null; modifier?: Modifier | null; size?: number; cue?: boolean }) {
  const clip = useId();
  const col = ident ? ballColor(ident.number) : '#f1e8d4';
  const stripe = ident?.suit === 'stripe';
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden className="shrink-0">
      <defs>
        <clipPath id={clip}>
          <circle cx="12" cy="12" r="10" />
        </clipPath>
        <radialGradient id={`${clip}-s`} cx="35%" cy="30%" r="75%">
          <stop offset="0" stopColor="#fff" stopOpacity="0.35" />
          <stop offset="0.5" stopColor="#000" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity="0.45" />
        </radialGradient>
      </defs>
      {modifier && <circle cx="12" cy="12" r="11.4" fill="none" stroke={modifierColor(modifier)} strokeWidth="1.4" />}
      <g clipPath={`url(#${clip})`}>
        <rect x="0" y="0" width="24" height="24" fill={cue || stripe ? '#f1e8d4' : col} />
        {stripe && <rect x="0" y="6.5" width="24" height="11" fill={col} />}
        {!cue && ident && (
          <>
            <circle cx="12" cy="12" r="5" fill="#f1e8d4" />
            <text x="12" y="15" textAnchor="middle" fontSize="8" fontWeight="600" fill="#111" fontFamily="Instrument Sans, sans-serif">
              {ident.number}
            </text>
          </>
        )}
        <rect x="0" y="0" width="24" height="24" fill={`url(#${clip}-s)`} />
      </g>
      {!!ident?.plus && (
        <text x="23.5" y="7.5" textAnchor="end" fontSize="8.5" fontWeight="700" fill="#fff" stroke="#111" strokeWidth="2.5" strokeLinejoin="round" paintOrder="stroke" fontFamily="Instrument Sans, sans-serif">
          +{ident.plus}
        </text>
      )}
    </svg>
  );
}
