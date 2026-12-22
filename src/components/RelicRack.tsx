import { useShallow } from 'zustand/shallow';
import { sfx } from '../game/audio';
import { MAX_RELICS } from '../game/config';
import { RELIC_BY_ID } from '../game/content';
import { canSellRelic, relicSellPrice, useGameStore } from '../store/gameStore';
import { RelicIcon } from './RelicIcon';

/** The rail beside the table. Its slot hides on the title screen. */
export function RelicRail() {
  const menu = useGameStore((s) => s.phase === 'MENU');
  if (menu) return null;
  return (
    <aside className="relative z-20 flex w-[84px] shrink-0 flex-col items-center gap-2 pt-3" aria-label="Your relics">
      <h2 className="text-[12px] text-fg-2">Relics</h2>
      <RelicRack />
    </aside>
  );
}

/** Owned relics in slot order. Hover or focus one for what it does and a sell button. */
export function RelicRack({ inShop }: { inShop?: boolean }) {
  const { relics, flash } = useGameStore(useShallow((s) => ({ relics: s.relics, flash: s.flashRelic })));
  return (
    <div className={`flex ${inShop ? 'gap-2' : 'flex-col gap-2.5'}`}>
      {Array.from({ length: MAX_RELICS }, (_, i) => {
        const id = relics[i];
        const size = inShop ? 'h-9 w-9' : 'h-[60px] w-[60px]';
        if (!id) return <div key={i} className={`${size} rounded-full border border-dashed border-fg/20`} role="img" aria-label="Empty relic slot" />;
        const def = RELIC_BY_ID[id];
        return (
          // keyed by relic, so a double-click on Sell cannot hit the relic that slides into this slot
          <div key={id} className="group relative">
            <button aria-label={`${def.name}: ${def.text}`} className={`medallion ${size} cursor-default ${flash === i ? 'medallion-lit' : ''}`}>
              <RelicIcon id={id} />
            </button>
            <div className={`invisible absolute z-50 opacity-0 transition-opacity duration-150 group-focus-within:visible group-focus-within:opacity-100 group-hover:visible group-hover:opacity-100 ${inShop ? 'right-0 top-full pt-2' : 'left-full top-0 pl-2'}`}>
              <div className={`relic-tag ${inShop ? 'relic-tag-below' : ''}`}>
                <div className="relic-tag-text">
                  <div className="font-display text-[26px] leading-none">{def.name}</div>
                  <p className="mt-1 text-[14px] leading-5">{def.text}</p>
                </div>
                <SellButton slot={i} />
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function SellButton({ slot }: { slot: number }) {
  const { id, sellable, sell } = useGameStore(useShallow((s) => ({ id: s.relics[slot], sellable: canSellRelic(s), sell: s.sellRelic })));
  return (
    <button
      disabled={!sellable}
      title={sellable ? undefined : 'You can sell between shots'}
      onClick={() => {
        sell(slot);
        sfx.kaching();
      }}
      className="btn btn-sm shrink-0 bg-neg tabular-nums text-ink hover:brightness-110"
    >
      Sell ${relicSellPrice(id)}
    </button>
  );
}
