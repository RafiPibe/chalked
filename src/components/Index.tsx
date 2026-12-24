import { useEffect, useRef, useState } from 'react';
import { sfx } from '../game/audio';
import { ballValue, SCORE } from '../game/config';
import { CARDS, MODIFIERS, RELICS } from '../game/content';
import { ident, identLabel } from '../game/transforms';
import { BallSwatch } from './BallSwatch';
import { CardView } from './CardView';
import { RelicIcon } from './RelicIcon';

const TABS = ['Balls', 'Cards', 'Relics'] as const;

/** Everything in the game, laid out in the cabinet. Opened from the title screen. */
export function Index({ onClose }: { onClose: () => void }) {
  const [tab, setTab] = useState<(typeof TABS)[number]>('Balls');
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!dialog.current!.open) dialog.current!.showModal();
  }, []);
  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      onClick={(e) => e.target === e.currentTarget && onClose()}
      aria-label="Index"
      className="cabinet m-auto h-[calc(var(--app-h)*0.94)] max-h-[760px] w-[800px] max-w-[calc(var(--app-w)*0.94)] overflow-hidden text-fg backdrop:bg-black/60"
    >
      <div className="flex h-full flex-col">
        <div className="flex items-center gap-2 px-6 pb-4 pt-5 phone:px-4 phone:py-2">
          <h2 className="brass-plate mr-4">Index</h2>
          {TABS.map((t) => (
            <button
              key={t}
              aria-pressed={t === tab}
              onClick={() => {
                sfx.click();
                setTab(t);
              }}
              className="plaque"
            >
              {t}
            </button>
          ))}
          <button onClick={() => dialog.current!.close()} className="plaque ml-auto">
            Close
          </button>
        </div>
        {/* keyed, so each tab opens at its top */}
        <div key={tab} className="min-h-0 flex-1 overflow-y-auto px-6 pb-6 phone:px-4">
          {tab === 'Balls' ? <Balls /> : tab === 'Cards' ? <Cards /> : <Relics />}
        </div>
      </div>
    </dialog>
  );
}

function Balls() {
  return (
    <>
      <p className="mb-3 text-[14px]">
        Potting a ball adds its base. Solids add +{SCORE.solid}× mult too. An 8 potted before the rest voids the shot.
      </p>
      <div className="grid grid-cols-5 gap-y-3">
        {Array.from({ length: 15 }, (_, i) => ident(i + 1)).map((b) => (
          <div key={b.number}>
            <div className="flex h-12 items-end justify-center gap-2">
              <span className="relative top-px">
                <BallSwatch ident={b} size={46} />
              </span>
              <span className="self-center text-[12px] leading-[15px]">
                <span className="block font-display text-[20px] leading-5 tabular-nums">{ballValue(b.number)}</span>
                {b.suit === 'solid' && `+${SCORE.solid}×`}
              </span>
            </div>
            <div className="shelf-lip">{identLabel(b)}</div>
          </div>
        ))}
      </div>
      <h3 className="mb-3 mt-6 font-display text-[24px] leading-none">Ball upgrades</h3>
      <div className="grid grid-cols-2 gap-3">
        {MODIFIERS.map((m) => (
          <div key={m.id} className="flex items-center gap-3 rounded-lg bg-black/30 p-3">
            <BallSwatch ident={ident(3)} modifier={m.id} size={48} />
            <div className="min-w-0 flex-1">
              <div className="text-[14px] font-medium">{m.name}</div>
              <div className="text-[12px] leading-4 text-fg-2">{m.text}</div>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

function Cards() {
  return (
    <div className="grid grid-cols-[repeat(auto-fill,128px)] justify-between gap-x-3 gap-y-6">
      {CARDS.map((c) => (
        <div key={c.id} className="w-32">
          <CardView cardId={c.id} />
          <p className="mt-2 text-[12px] leading-4 text-fg">{c.text}</p>
          {c.basic && <p className="text-[12px] leading-4 text-fg-2">In your first deck, never sold</p>}
        </div>
      ))}
    </div>
  );
}

function Relics() {
  return (
    <div className="grid grid-cols-2 gap-3">
      {RELICS.map((r) => (
        <div key={r.id} className="flex items-center gap-3 rounded-lg bg-black/30 p-3">
          <span className="medallion h-12 w-12 shrink-0">
            <RelicIcon id={r.id} />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex justify-between gap-2 text-[14px] font-medium">
              {r.name}
              <span className="shrink-0 tabular-nums text-fg-2">
                {r.rare ? 'Rare, ' : r.late ? 'Late shops, ' : ''}${r.price}
              </span>
            </div>
            <div className="text-[12px] leading-4 text-fg-2">{r.text}</div>
          </div>
        </div>
      ))}
    </div>
  );
}
