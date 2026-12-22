import { useState } from 'react';
import { useShallow } from 'zustand/shallow';
import { sfx } from '../game/audio';
import { MAX_RELICS } from '../game/config';
import { CARD_BY_ID, MODIFIER_BY_ID, RELIC_BY_ID } from '../game/content';
import { identLabel, isMutated } from '../game/transforms';
import type { RunBall } from '../game/types';
import { canSellRelic, relicSellPrice, useGameStore } from '../store/gameStore';
import { BallSwatch } from './BallSwatch';
import { CardView } from './CardView';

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
  const { open, toggle, balls, tableIds, phase, deck, hand, discard, played, relics, sellable, sell } = useGameStore(
    useShallow((s) => ({ open: s.inspectorOpen, toggle: s.toggleInspector, balls: s.runBalls, tableIds: s.tableIds, phase: s.phase, deck: s.deck, hand: s.hand, discard: s.discard, played: s.played, relics: s.relics, sellable: canSellRelic(s), sell: s.sellRelic })),
  );
  const [confirm, setConfirm] = useState<string | null>(null);
  if (!open) return null;
  const counts = { solid: 0, stripe: 0, eight: 0 };
  balls.forEach((b) => counts[b.suit]++);
  const mutated = balls.filter((b) => isMutated(b)).length;
  const owned = [...deck, ...hand, ...discard, ...played];
  const copies = new Map<string, number>();
  owned.forEach((c) => copies.set(c.cardId, (copies.get(c.cardId) ?? 0) + 1));
  const cardIds = [...copies.keys()].sort((a, b) => CARD_BY_ID[a].name.localeCompare(CARD_BY_ID[b].name));
  return (
    <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/60" onClick={() => toggle(false)}>
      <div className="surface rise-in w-[800px] max-w-[94vw] max-h-[92vh] overflow-auto rounded-2xl p-6 shadow-[0_16px_48px_rgba(0,0,0,0.5)]" onClick={(e) => e.stopPropagation()}>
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
        <h3 className="mb-3 mt-6 text-[15px] font-medium">
          Your relics <span className="text-fg-3">· {relics.length} of {MAX_RELICS}</span>
          {relics.length > 0 && <span className="ml-2 text-[13px] font-normal text-fg-3">{sellable ? 'Sell one back for half what it cost' : 'Sell between shots'}</span>}
        </h3>
        {relics.length === 0 && <p className="text-[13px] text-fg-3">No relics yet. The pro shop sells them.</p>}
        <div className="grid grid-cols-2 gap-3">
          {relics.map((id, slot) => {
            const def = RELIC_BY_ID[id];
            const asking = confirm === id;
            return (
              <div key={id} className="flex items-center gap-3 rounded-xl border border-line bg-card p-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-line bg-raised font-display text-lg leading-none text-fg-2">{def.glyph}</span>
                <div className="min-w-0 flex-1">
                  <div className="text-[14px] font-medium">{def.name}</div>
                  <div className="text-[12px] leading-4 text-fg-2">{def.text}</div>
                </div>
                <button
                  disabled={!sellable}
                  onClick={() => {
                    if (!asking) return setConfirm(id);
                    sell(slot);
                    sfx.kaching();
                    setConfirm(null);
                  }}
                  onBlur={() => asking && setConfirm(null)}
                  className={`btn btn-sm shrink-0 tabular-nums ${asking ? 'bg-neg text-ink hover:brightness-110' : 'btn-secondary'}`}
                >
                  {asking ? 'Confirm' : `Sell $${relicSellPrice(id)}`}
                </button>
              </div>
            );
          })}
        </div>
        <h3 className="mb-3 mt-6 text-[15px] font-medium">
          Your cards <span className="text-fg-3">· {owned.length}</span>
        </h3>
        <div className="flex flex-wrap gap-3">
          {cardIds.map((id) => (
            <div key={id} className="relative">
              <CardView cardId={id} />
              {copies.get(id)! > 1 && <span className="absolute -right-2 -top-2 rounded-full bg-fg px-2 py-0.5 text-[12px] font-semibold tabular-nums text-ink">×{copies.get(id)}</span>}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
