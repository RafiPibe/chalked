import { useShallow } from 'zustand/shallow';
import { sfx } from '../game/audio';
import { FINISH_BY_ID, finishName, RELIC_BY_ID } from '../game/content';
import type { Finish } from '../game/types';
import { canSellRelic, mine, relicSellPrice, relicSlots, sellBlock, useGameStore } from '../store/gameStore';
import { RelicIcon } from './RelicIcon';

/** The rail beside the table. Its slot hides on the title screen. */
export function RelicRail() {
  const menu = useGameStore((s) => s.phase === 'MENU' || s.mode === 'classic' || s.mode === 'wuxia');
  if (menu) return null;
  return (
    <aside className="relative z-20 flex w-[84px] shrink-0 flex-col items-center gap-2 pt-3 phone:w-auto phone:flex-row phone:justify-center phone:pt-1" aria-label="Your relics">
      <h2 className="text-[12px] text-fg-2 phone:sr-only">Relics</h2>
      <RelicRack />
    </aside>
  );
}

/** Owned relics in slot order. Hover or focus one for what it does and a sell button. */
export function RelicRack({ inShop }: { inShop?: boolean }) {
  const { relics, finishes, slots, flash } = useGameStore(useShallow((s) => ({ relics: mine(s).relics, finishes: mine(s).relicFinishes, slots: relicSlots(mine(s)), flash: s.turn === 'you' ? s.flashRelic : null })));
  // Shadow relics add slots: on the rail they shrink to fit between the top bar and the hand
  const size = inShop ? 36 : `var(--relic, min(60px, calc((var(--app-h) - 332px) / ${slots} - 10px)))`;
  const box = { width: size, height: size };
  return (
    <div data-tour={inShop ? 'sell' : 'relics'} className={`flex ${inShop ? 'gap-2' : 'flex-col gap-2.5 phone:flex-row'}`}>
      {Array.from({ length: slots }, (_, i) => {
        const id = relics[i];
        if (!id) return <div key={i} style={box} className="rounded-full border border-dashed border-fg/20" role="img" aria-label="Empty relic slot" />;
        const def = RELIC_BY_ID[id];
        const finish = finishes[id];
        const name = finishName(def.name, finish);
        return (
          // keyed by relic, so a double-click on Sell cannot hit the relic that slides into this slot
          <div key={id} className="group relative">
            <button tabIndex={0} aria-label={`${name}: ${def.text}${finish ? ` ${FINISH_BY_ID[finish].relic}` : ''}`} style={box} className={`medallion cursor-default ${finish ? `finish-${finish}` : ''} ${flash === i ? 'medallion-lit' : ''}`}>
              <RelicIcon id={id} />
            </button>
            <div className={`invisible absolute z-50 opacity-0 transition-opacity duration-150 group-focus-within:visible group-focus-within:opacity-100 group-hover:visible group-hover:opacity-100 ${inShop ? 'right-0 top-full pt-2 phone:bottom-full phone:top-auto phone:pb-2 phone:pt-0' : 'left-full top-0 pl-2 phone:left-1/2 phone:top-full phone:-translate-x-1/2 phone:pl-0 phone:pt-2'}`}>
              <div className={`relic-tag ${inShop ? 'relic-tag-below' : ''}`}>
                <div className="relic-tag-text">
                  <div className="font-display text-[26px] leading-none">{def.name}</div>
                  <p className="mt-1 text-[14px] leading-5">{def.text}</p>
                  <FinishLine finish={finish} />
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

/** What a relic's finish adds, or nothing for a plain one. */
export function FinishLine({ finish }: { finish?: Finish }) {
  if (!finish) return null;
  const f = FINISH_BY_ID[finish];
  return (
    <span className="mt-1 flex items-center gap-1.5 text-[13px] leading-4">
      <span className={`finish-tape finish-${finish}`}>{f.name}</span>
      {f.relic}
    </span>
  );
}

export function SellButton({ slot }: { slot: number }) {
  const { id, finish, between, held, sell } = useGameStore(useShallow((s) => ({ id: mine(s).relics[slot], finish: mine(s).relicFinishes[mine(s).relics[slot]], between: canSellRelic(s), held: sellBlock(mine(s), slot), sell: s.sellRelic })));
  return (
    <button
      disabled={!between || !!held}
      title={between ? undefined : 'You can sell between shots'}
      onClick={() => {
        sell(slot);
        sfx.kaching();
      }}
      className="btn btn-sm shrink-0 bg-neg tabular-nums text-ink hover:brightness-110"
    >
      {held ?? `Sell $${relicSellPrice(id, finish)}`}
    </button>
  );
}
