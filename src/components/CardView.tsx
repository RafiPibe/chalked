import { ARCHETYPE_STYLE, CARD_BY_ID } from '../game/content';

export function CardView({
  cardId,
  dim,
  locked,
  compact,
  className = '',
}: {
  cardId: string;
  dim?: boolean;
  locked?: boolean;
  compact?: boolean;
  className?: string;
}) {
  const def = CARD_BY_ID[cardId];
  const arch = ARCHETYPE_STYLE[def.archetype];
  const transform = def.archetype === 'transform';
  return (
    <div
      className={`relative flex flex-col overflow-hidden rounded-[5px] text-left ${compact ? 'h-[118px] w-[96px] p-1.5' : 'h-[150px] w-[116px] p-2'} ${dim ? 'opacity-45 saturate-50' : ''} ${className}`}
      style={{
        background: 'linear-gradient(170deg, #f3ead6 0%, #e6dac0 60%, #d8c9a8 100%)',
        border: `2px solid ${arch.color}`,
        boxShadow: transform
          ? `0 0 0 1px #a78bfa, 0 0 14px rgba(63,193,176,0.45), 0 6px 14px rgba(0,0,0,0.5)`
          : '0 6px 14px rgba(0,0,0,0.5), inset 0 0 0 1px rgba(255,255,255,0.4)',
      }}
    >
      <div className="flex items-start justify-between gap-1">
        <span className={`font-display leading-[0.95] tracking-wide text-[#1e140b] ${compact ? 'text-[15px]' : 'text-[18px]'}`}>{def.name}</span>
        <span
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[3px] font-display text-base leading-none text-white"
          style={{ background: '#4b8ec2', boxShadow: 'inset 0 -2px 0 rgba(0,0,0,0.25), inset 0 1px 0 rgba(255,255,255,0.4)' }}
          title={`${def.cost} Chalk`}
        >
          {def.cost}
        </span>
      </div>
      <div className="mt-0.5 text-[10px] font-semibold uppercase tracking-[0.12em]" style={{ color: transform ? '#16897b' : arch.color === '#9aa39b' ? '#5d665e' : arch.color }}>
        {arch.label}
        {def.permanent ? ' · Permanent' : ''}
      </div>
      <div className={`mt-1 leading-[1.15] text-[#2c2015] ${compact ? 'text-[11px]' : 'text-[12.5px]'}`}>{def.text}</div>
      {locked && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/55">
          <span className="rotate-[-12deg] rounded-sm border-2 border-ember px-2 font-display text-xl tracking-widest text-ember">LOCKED</span>
        </div>
      )}
    </div>
  );
}
