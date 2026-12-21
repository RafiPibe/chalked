import { useShallow } from 'zustand/shallow';
import { formatNumber } from '../game/scoring';
import { useGameStore } from '../store/gameStore';

const KIND_COLOR: Record<string, string> = {
  base: 'text-ivory',
  flat: 'text-ivory/85',
  mult: 'text-[#ff8f6a]',
  chips: 'text-[#e8c35a]',
  info: 'text-chalk',
  bust: 'text-ember',
};

/** Step-by-step scoring breakdown shown while the SCORING phase plays out. */
export function ScoreToast() {
  const { breakdown, shown, phase } = useGameStore(useShallow((s) => ({ breakdown: s.breakdown, shown: s.breakdownShown, phase: s.phase })));
  if (phase !== 'SCORING' || !breakdown) return null;
  const items = breakdown.items.slice(0, shown);
  let base = 0;
  let mult = 1;
  for (const it of items) {
    if (it.kind === 'base' || it.kind === 'flat') base += it.value;
    if (it.kind === 'mult') mult += it.value;
  }
  const done = shown >= breakdown.items.length;
  const empty = breakdown.items.length === 0;

  return (
    <div className="panel pointer-events-none absolute right-3 top-3 z-20 w-[250px] rounded-[3px] p-2.5">
      <div className="font-display text-lg tracking-wide text-brass">Shot Breakdown</div>
      {empty && <div className="text-sm text-ivory/60">No pots. Streak {breakdown.nextStreak.lastPottedNumber === null ? 'reset' : 'kept'}.</div>}
      <ul className="mt-1 max-h-[38vh] space-y-px overflow-hidden text-[13px] leading-tight">
        {items.slice(-14).map((it, i) => (
          <li key={i} className={`rise-in flex justify-between gap-2 ${KIND_COLOR[it.kind]}`}>
            <span className="truncate">{it.label}</span>
            <span className="shrink-0 tabular-nums">
              {it.kind === 'mult' ? `${it.value >= 0 ? '+' : ''}${formatNumber(it.value)}×` : it.kind === 'chips' ? `+$${it.value}` : it.kind === 'base' || it.kind === 'flat' ? `+${it.value}` : ''}
            </span>
          </li>
        ))}
      </ul>
      {!empty && (
        <div className="mt-2 flex items-baseline justify-between border-t border-brass/30 pt-1.5 tabular-nums">
          <span className="text-sm text-ivory/70">
            {base} × {formatNumber(Math.max(1, mult))}
          </span>
          <span className={`font-display text-2xl tracking-wide ${breakdown.busted ? 'text-ember' : 'text-amber'}`}>{done ? breakdown.total.toLocaleString() : '…'}</span>
        </div>
      )}
    </div>
  );
}
