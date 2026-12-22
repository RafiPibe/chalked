import { useEffect } from 'react';
import { sfx } from '../game/audio';
import { ARCHETYPE_STYLE, CARD_BY_ID } from '../game/content';
import { BossIcon } from './RelicIcon';

/** Ink shades of each archetype, dark enough to read on cardstock. */
const INK: Record<string, string> = {
  physics: '#2f6a98',
  chaos: '#a8462a',
  scoring: '#8f6516',
  rule: '#555d56',
  transform: '#13776b',
};

/** A printed playing card: cardstock, archetype edge, chalk-cube cost. */
export function CardView({ cardId, dim, locked, compact, selected }: { cardId: string; dim?: boolean; locked?: boolean; compact?: boolean; selected?: boolean }) {
  const def = CARD_BY_ID[cardId];
  const arch = ARCHETYPE_STYLE[def.archetype];
  const transform = def.archetype === 'transform';
  return (
    <div
      className={`relative flex flex-col overflow-hidden rounded-xl text-left transition-opacity duration-150 ${compact ? 'h-28 w-24 p-2' : 'h-36 w-32 p-3'} ${dim ? 'opacity-45' : ''} ${locked ? 'card-locked' : ''}`}
      style={{
        background: 'linear-gradient(172deg, #f4ecdb 0%, #e9dec6 100%)',
        border: `1.5px solid ${selected ? '#4b8ec2' : arch.color}`,
        boxShadow: `${transform ? 'inset 0 0 0 2px #f4ecdb, inset 0 0 0 3px #a78bfa, ' : ''}0 8px 16px rgba(0,0,0,0.45)`,
      }}
    >
      <div className="flex items-start justify-between gap-1">
        <span className={`font-display leading-[0.95] text-[#1f1b16] ${compact ? 'text-base' : 'text-lg'}`}>{def.name}</span>
        <ChalkCost cost={def.cost} />
      </div>
      <div className="mt-1 text-[11px] font-medium leading-4" style={{ color: INK[def.archetype] }}>
        {arch.label}
        {def.permanent ? ' · permanent' : ''}
      </div>
      <div className={`mt-1 leading-[14px] text-[#3a332b] text-[11px]`}>{def.text}</div>
      {locked && <Chained />}
    </div>
  );
}

/** Chains and a padlock over a full-size card, animated on as it gets locked (timings in index.css). */
function Chained() {
  useEffect(() => {
    const cues = [setTimeout(sfx.chain, 250), setTimeout(sfx.chain, 400), setTimeout(sfx.lock, 1040)];
    return () => cues.forEach(clearTimeout);
  }, []);
  return (
    <div className="lock-veil absolute inset-0">
      <span className="sr-only">Locked</span>
      <svg viewBox="0 0 128 144" className="absolute inset-0 h-full w-full" aria-hidden>
        <Chain angle={42} delay={250} />
        <Chain angle={-42} delay={400} />
        <g className="lock-body">
          <path className="lock-shackle" d="M52 72V60a12 12 0 0 1 24 0v12" fill="none" stroke="#d6d1c4" strokeWidth="6" />
          <rect x="43" y="68" width="42" height="34" rx="6" fill="#d0a24a" stroke="#5c4219" strokeWidth="2" />
          <rect x="46" y="71" width="36" height="5" rx="2.5" fill="#f3dc9c" />
          <svg x="53" y="77" width="22" height="22" color="#3a2a10">
            <BossIcon />
          </svg>
        </g>
      </svg>
    </div>
  );
}

function Chain({ angle, delay }: { angle: number; delay: number }) {
  return (
    <g transform={`translate(64 80) rotate(${angle})`}>
      <g className="lock-chain" style={{ animationDelay: `${delay}ms` }} stroke="#2b2822" strokeWidth="1">
        {/* links alternate between face-on and edge-on */}
        {Array.from({ length: 19 }, (_, i) => {
          const x = (i - 9) * 11;
          return i % 2 ? (
            <rect key={i} x={x - 8} y={-2} width="16" height="4" rx="2" fill="#a9a497" />
          ) : (
            <path key={i} fillRule="evenodd" fill="#d6d1c4" d={`M${x - 4} -6h8a6 6 0 0 1 0 12h-8a6 6 0 0 1 0 -12zM${x - 3} -2.5a2.5 2.5 0 0 0 0 5h6a2.5 2.5 0 0 0 0 -5z`} />
          );
        })}
      </g>
    </g>
  );
}

/** The signature: a cube of cue chalk with the cost pressed into it. */
export function ChalkCost({ cost }: { cost: number }) {
  return (
    <span
      className="flex h-6 w-6 shrink-0 items-center justify-center rounded font-display text-base leading-none text-white"
      style={{ background: '#4b8ec2', boxShadow: 'inset 0 -2px 0 rgba(0,0,0,0.22), inset 0 1px 0 rgba(255,255,255,0.3)' }}
      title={`${cost} Chalk`}
    >
      {cost}
    </span>
  );
}
