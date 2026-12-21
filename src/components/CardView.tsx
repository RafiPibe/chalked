import { ARCHETYPE_STYLE, CARD_BY_ID } from '../game/content';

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
      className={`relative flex flex-col overflow-hidden rounded-xl text-left transition-opacity duration-150 ${compact ? 'h-28 w-24 p-2' : 'h-36 w-32 p-3'} ${dim ? 'opacity-45' : ''}`}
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
      {locked && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#12110f]/70">
          <span className="rounded border border-neg px-2 py-1 text-[12px] font-medium text-neg">Locked</span>
        </div>
      )}
    </div>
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
