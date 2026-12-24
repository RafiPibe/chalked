import { useRef } from 'react';
import { useShallow } from 'zustand/shallow';
import { CARD_BY_ID, MODIFIER_BY_ID, RELIC_BY_ID } from '../game/content';
import { identLabel, isMutated } from '../game/transforms';
import type { CardInstance, RunBall } from '../game/types';
import { canSellRelic, mine, relicSlots, useGameStore } from '../store/gameStore';
import { BallSwatch } from './BallSwatch';
import { CardView } from './CardView';
import { RelicIcon } from './RelicIcon';
import { FinishLine, SellButton } from './RelicRack';

/** The 15 balls on three wooden shelves. Potted ones are faded. */
function BallShelves({ balls, tableIds }: { balls: RunBall[]; tableIds?: number[] }) {
  return (
    <div className="grid grid-cols-5 gap-y-2">
      {balls.map((b) => {
        const gone = b.shatteredInVenue || (tableIds && !tableIds.includes(b.id));
        const notes = [isMutated(b) && `Was ${b.originalSuit === 'eight' ? '8' : b.originalNumber}`, b.modifier && MODIFIER_BY_ID[b.modifier].name, gone && (b.shatteredInVenue ? 'Shattered' : 'Potted')].filter(Boolean);
        return (
          <div key={b.id}>
            <div className="flex h-11 items-end justify-center gap-2">
              <span className={`relative top-px ${gone ? 'opacity-30' : ''}`}>
                <BallSwatch ident={b} modifier={b.modifier} size={42} />
              </span>
              {notes.length > 0 && (
                <span className="self-center text-[12px] leading-[14px] text-fg">
                  {notes.map((n) => (
                    <span key={n as string} className="block">
                      {n}
                    </span>
                  ))}
                </span>
              )}
            </div>
            <div className="shelf-lip">{identLabel(b)}</div>
          </div>
        );
      })}
    </div>
  );
}

export function RackInspector() {
  const { open, toggle, balls, tableIds, phase, deck, hand, discard, played, relics, finishes, slots, sellable } = useGameStore(
    useShallow((s) => ({ open: s.inspectorOpen, toggle: s.toggleInspector, balls: s.runBalls, tableIds: s.tableIds, phase: s.phase, deck: mine(s).deck, hand: mine(s).hand, discard: mine(s).discard, played: mine(s).played, relics: mine(s).relics, finishes: mine(s).relicFinishes, slots: relicSlots(mine(s)), sellable: canSellRelic(s) })),
  );
  const dialog = useRef<HTMLDialogElement>(null);
  if (!open) return null;
  const counts = { solid: 0, stripe: 0, eight: 0 };
  balls.forEach((b) => counts[b.suit]++);
  const mutated = balls.filter((b) => isMutated(b)).length;
  const owned = [...deck, ...hand, ...discard, ...played];
  const stacks = new Map<string, { card: CardInstance; n: number }>(); // same card, same finish
  owned.forEach((card) => {
    const key = `${CARD_BY_ID[card.cardId].name} ${card.finish ?? ''}`;
    stacks.set(key, { card, n: (stacks.get(key)?.n ?? 0) + 1 });
  });
  const cards = [...stacks].sort(([a], [b]) => a.localeCompare(b));
  return (
    <dialog
      ref={(d) => {
        dialog.current = d;
        if (d && !d.open) d.showModal();
      }}
      onClose={() => toggle(false)}
      onClick={(e) => e.target === e.currentTarget && dialog.current!.close()}
      aria-label="Rack inspector"
      className="cabinet m-auto max-h-[calc(var(--app-h)*0.94)] w-[800px] max-w-[calc(var(--app-w)*0.94)] overflow-auto text-fg backdrop:bg-black/60"
    >
      <div className="px-6 pb-6 pt-5">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <h2 className="brass-plate">Rack inspector</h2>
            <p className="text-[14px] text-fg">
              {counts.solid} solids, {counts.stripe} stripes, {counts.eight} eight-ball{counts.eight === 1 ? '' : 's'}. {mutated} changed
            </p>
          </div>
          <button onClick={() => dialog.current!.close()} className="plaque">
            Close
          </button>
        </div>
        <BallShelves balls={balls} tableIds={phase === 'SHOP' ? undefined : tableIds} />
        <h3 className="mb-3 mt-5 font-display text-[24px] leading-none">
          Your relics <span className="text-fg-2">{relics.length} of {slots}</span>
          {relics.length > 0 && <span className="ml-2 font-ui text-[13px] text-fg-2">{sellable ? 'Sell one back for half what it cost' : 'Sell between shots'}</span>}
        </h3>
        {relics.length === 0 && <p className="text-[13px] text-fg-2">No relics yet. The pro shop sells them.</p>}
        <div className="grid grid-cols-2 gap-3">
          {relics.map((id, slot) => {
            const def = RELIC_BY_ID[id];
            return (
              <div key={id} className="flex items-center gap-3 rounded-lg bg-black/30 p-3">
                <span className={`medallion h-12 w-12 ${finishes[id] ? `finish-${finishes[id]}` : ''}`}>
                  <RelicIcon id={id} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-[14px] font-medium">{def.name}</div>
                  <div className="text-[12px] leading-4 text-fg-2">{def.text}</div>
                  <FinishLine finish={finishes[id]} />
                </div>
                <SellButton slot={slot} />
              </div>
            );
          })}
        </div>
        <h3 className="mb-3 mt-5 font-display text-[24px] leading-none">
          Your cards <span className="text-fg-2">{owned.length}</span>
        </h3>
        <div className="flex flex-wrap gap-3">
          {cards.map(([key, { card, n }]) => (
            <div key={key} tabIndex={0} className="card-peek relative rounded">
              <CardView cardId={card.cardId} finish={card.finish} />
              {n > 1 && <span className="absolute -right-2 -top-2 rounded-full bg-fg px-2 py-0.5 text-[12px] font-semibold tabular-nums text-ink">×{n}</span>}
            </div>
          ))}
        </div>
      </div>
    </dialog>
  );
}
