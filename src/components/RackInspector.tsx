import { useShallow } from 'zustand/shallow';
import { MODIFIER_BY_ID } from '../game/content';
import { identLabel, isMutated } from '../game/transforms';
import type { RunBall } from '../game/types';
import { useGameStore } from '../store/gameStore';
import { BallSwatch } from './BallSwatch';

/** 15-slot roster grid. Read-only, or selectable when `onSelect` is given (shop services). */
export function BallGrid({ balls, selected, onSelect, tableIds }: { balls: RunBall[]; selected?: number | null; onSelect?: (id: number) => void; tableIds?: number[] }) {
  return (
    <div className="grid grid-cols-5 gap-2">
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
            className={`flex h-12 items-center gap-2 rounded-lg border px-2 text-left transition-colors duration-150 ${
              sel ? 'border-chalk bg-raised' : 'border-line bg-card'
            } ${onSelect ? 'hover:bg-raised' : 'cursor-default'} ${b.shatteredInVenue ? 'opacity-40' : ''}`}
          >
            <BallSwatch ident={cur} modifier={b.modifier} size={26} />
            <div className="min-w-0 leading-tight">
              <div className="text-[13px] font-medium">{identLabel(cur)}</div>
              <div className="truncate text-[12px] text-fg-3">
                #{b.id}
                {mutated && <span> · was {b.originalSuit === 'eight' ? '8' : b.originalNumber}</span>}
                {b.modifier && <span className="text-fg-2"> · {MODIFIER_BY_ID[b.modifier].name}</span>}
                {b.shatteredInVenue && <span className="text-neg"> · shattered</span>}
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
    <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/60" onClick={() => toggle(false)}>
      <div className="surface rise-in w-[800px] max-w-[94vw] rounded-2xl p-6 shadow-[0_16px_48px_rgba(0,0,0,0.5)]" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-start justify-between">
          <div>
            <h2 className="text-[20px] font-medium leading-7">Rack inspector</h2>
            <p className="text-[13px] text-fg-2">
              {counts.solid} solids · {counts.stripe} stripes · {counts.eight} eight-ball{counts.eight === 1 ? '' : 's'} · {mutated} mutated
            </p>
          </div>
          <button onClick={() => toggle(false)} className="btn btn-secondary btn-sm">
            Close
          </button>
        </div>
        <BallGrid balls={balls} tableIds={phase === 'SHOP' ? undefined : tableIds} />
      </div>
    </div>
  );
}
