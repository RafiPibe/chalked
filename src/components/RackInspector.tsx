import { useShallow } from 'zustand/shallow';
import { MODIFIER_BY_ID } from '../game/content';
import { identLabel, isMutated } from '../game/transforms';
import type { RunBall } from '../game/types';
import { useGameStore } from '../store/gameStore';
import { BallSwatch } from './BallSwatch';

/** 15-slot roster grid. Read-only, or selectable when `onSelect` is given (shop services). */
export function BallGrid({ balls, selected, onSelect, tableIds }: { balls: RunBall[]; selected?: number | null; onSelect?: (id: number) => void; tableIds?: number[] }) {
  return (
    <div className="grid grid-cols-5 gap-1.5">
      {balls.map((b) => {
        const cur = { number: b.number, suit: b.suit };
        const mutated = isMutated(b);
        const sel = selected === b.id;
        const offTable = tableIds && !tableIds.includes(b.id);
        return (
          <button
            key={b.id}
            disabled={!onSelect}
            onClick={() => onSelect?.(b.id)}
            className={`flex items-center gap-1.5 rounded-[3px] border px-1.5 py-1 text-left transition ${
              sel ? 'border-teal bg-teal/15' : 'border-ivory/10 bg-black/25'
            } ${onSelect ? 'hover:border-brass/70' : 'cursor-default'} ${b.shatteredInVenue ? 'opacity-40' : ''}`}
          >
            <BallSwatch ident={cur} modifier={b.modifier} size={26} />
            <div className="min-w-0 leading-tight">
              <div className="text-[13px] font-semibold">{identLabel(cur)}</div>
              <div className="truncate text-[10.5px] text-ivory/55">
                #{b.id}
                {mutated && <span className="text-brass"> · was {b.originalSuit === 'eight' ? '8' : b.originalNumber}</span>}
                {b.modifier && <span style={{ color: MODIFIER_BY_ID[b.modifier].color }}> · {MODIFIER_BY_ID[b.modifier].name}</span>}
                {b.shatteredInVenue && <span className="text-ember"> · shattered</span>}
                {!b.shatteredInVenue && offTable && <span> · potted</span>}
              </div>
            </div>
          </button>
        );
      })}
    </div>
  );
}

export function RackInspector() {
  const { open, toggle, balls, tableIds, phase } = useGameStore(useShallow((s) => ({ open: s.inspectorOpen, toggle: s.toggleInspector, balls: s.runBalls, tableIds: s.tableIds, phase: s.phase })));
  if (!open) return null;
  const counts = { solid: 0, stripe: 0, eight: 0 };
  balls.forEach((b) => counts[b.suit]++);
  const mutated = balls.filter((b) => isMutated(b)).length;
  return (
    <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/55" onClick={() => toggle(false)}>
      <div className="panel rise-in w-[760px] max-w-[94vw] rounded-[4px] p-4" onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-baseline justify-between">
          <div>
            <h2 className="font-display text-3xl tracking-wide text-brass">Rack Inspector</h2>
            <p className="text-sm text-ivory/60">
              {counts.solid} Solids · {counts.stripe} Stripes · {counts.eight} Eight{counts.eight === 1 ? '' : 's'} · {mutated} mutated
            </p>
          </div>
          <button onClick={() => toggle(false)} className="ghost-btn rounded-sm px-3 py-1 text-sm">
            Close
          </button>
        </div>
        <BallGrid balls={balls} tableIds={phase === 'SHOP' ? undefined : tableIds} />
      </div>
    </div>
  );
}
