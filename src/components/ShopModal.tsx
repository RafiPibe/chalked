import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useShallow } from 'zustand/shallow';
import { sfx } from '../game/audio';
import { PRICES } from '../game/config';
import { BOSS_BY_ID, CARD_BY_ID, FINISH_BY_ID, finishName, MODIFIER_BY_ID, RELIC_BY_ID, shopPrice } from '../game/content';
import { engine } from '../game/engine';
import { ident, identLabel, respray, sameIdent, shiftSkipEight, suitFlip } from '../game/transforms';
import type { CardInstance, Ident, RunBall } from '../game/types';
import { hasRelicRoom, nextRackOf, tourStep, useGameStore, venueName } from '../store/gameStore';
import { BallSwatch } from './BallSwatch';
import { CardView } from './CardView';
import { RackIcon } from './HandDock';
import { PauseMenu } from './Menu';
import { BossIcon, RelicIcon } from './RelicIcon';
import { FinishLine, RelicRack } from './RelicRack';

type Service = 'modifier' | 'repaint' | 'remove' | null;
/** Card removal is blocked at or below this deck size (see removeCard in the store). */
export const MIN_DECK = 5;

export function ShopModal() {
  const open = useGameStore((st) => st.phase === 'SHOP' && !!st.shop);
  // mounted per shop visit, so "Show table" and the workbench start fresh each time
  return open ? <ShopSheet /> : null;
}

function ShopSheet() {
  const s = useGameStore(
    useShallow((st) => ({
      shop: st.shop,
      chips: st.chips,
      relics: st.relics,
      relicFinishes: st.relicFinishes,
      venueIndex: st.venueIndex,
      rackIndex: st.rackIndex,
      bossTwists: st.bossTwists,
      duel: st.mode === 'devil',
      buyCard: st.buyCard,
      buyRelic: st.buyRelic,
      reroll: st.reroll,
      leave: st.leaveShop,
      inspector: st.toggleInspector,
      touring: !!tourStep(st),
    })),
  );
  const [peek, setPeek] = useState(false);
  const [tidied, setTidied] = useState(false);
  const [tidying, setTidying] = useState(false);
  const [preview, setPreview] = useState<number | null>(null);
  const [spent, setSpent] = useState({ amount: 0, id: 0 });
  const [line, setLine] = useState('Step right up');
  const [closeUp, setCloseUp] = useState<Pick<CardInstance, 'cardId' | 'finish'> | null>(null);
  const [menu, setMenu] = useState(false);
  // the tour may only point, not buy. The lock outlasts it a little, so a double click on its last button buys nothing
  const [locked, setLocked] = useState(s.touring);
  useEffect(() => {
    if (s.touring) {
      setLocked(true);
      return setPeek(false); // started again from How to play, with the shop put away
    }
    const off = setTimeout(() => setLocked(false), 400);
    return () => clearTimeout(off);
  }, [s.touring]);
  if (!s.shop) return null;
  const shop = s.shop;
  const rerollList = PRICES.reroll + shop.rerolls;
  const rerollCost = shopPrice(rerollList, s.relics);
  const next = nextRackOf(s);
  const relicsFull = !hasRelicRoom(s);

  /** Runs a purchase; true when chips actually left the purse. */
  const buy = (fn: () => void, thanks = 'Sold! Good eye') => {
    const before = useGameStore.getState().chips;
    fn();
    const paid = before - useGameStore.getState().chips;
    if (paid <= 0) return false;
    sfx.kaching();
    setPreview(null);
    setSpent((p) => ({ amount: paid, id: p.id + 1 }));
    setLine(thanks);
    return true;
  };

  return (
    <>
      <div className={`pointer-events-none absolute inset-0 z-30 bg-black/50 transition-opacity duration-300 ${peek ? 'opacity-0' : ''}`} />
      <div
        inert={peek || locked}
        className={`sheet-in absolute inset-x-0 bottom-0 top-6 z-30 overflow-auto rounded-t-2xl bg-page phone:fixed phone:top-0 phone:z-40 phone:rounded-none shadow-[0_-16px_48px_rgba(0,0,0,0.5)] transition-transform duration-300 ease-[var(--ease-out)] ${peek ? 'translate-y-full' : ''}`}
      >
        <div className="awning" aria-hidden />
        <div className="scale-up shop-floor mx-auto flex min-h-[calc(100%-34px)] max-w-[1240px] flex-col gap-4 px-8 pb-5 pt-2 phone:gap-2 phone:px-3 phone:py-2">
          <div className="flex items-center gap-6">
            <Marquee>Pro shop</Marquee>
            <p className="flex-1 font-display text-[28px] leading-none text-fg" aria-live="polite">
              {line}
            </p>
            <Purse chips={s.chips} preview={preview} spent={spent} />
            <button data-tour="table" className="plaque" onClick={() => setPeek(true)}>
              <TableIcon />
              Show table
            </button>
            <button className="plaque" onClick={() => s.inspector(true)}>
              <RackIcon />
              Rack inspector
            </button>
            {/* on a phone the shop covers the bar with the real one */}
            <button className="plaque hidden! phone:flex!" onClick={() => setMenu(true)}>
              Menu
            </button>
          </div>

          <div className="grid flex-1 grid-cols-[minmax(0,1fr)_340px] gap-5 phone:grid-cols-[minmax(0,1fr)_330px] phone:gap-3">
            <div className="stall flex flex-col justify-around gap-3 px-6 pb-4 pt-4 phone:justify-between phone:gap-1 phone:px-4 phone:py-2">
              <Shelf
                title="Cards"
                tour="buyCards"
                action={
                  <button
                    disabled={s.chips < rerollCost}
                    onClick={() => buy(s.reroll, 'Fresh stock, just for you')}
                    onPointerEnter={() => setPreview(rerollCost)}
                    onPointerLeave={() => setPreview(null)}
                    className="reroll phone:h-7! phone:self-start"
                  >
                    <Dice key={shop.rerolls} thrown={shop.rerolls > 0} />
                    Reroll all stock
                    <span className="reroll-price">
                      <Price price={rerollCost} was={rerollList} />
                    </span>
                  </button>
                }
              >
                {shop.cards.map((o, i) => (
                  <Offer key={`${shop.rerolls}-${i}`} i={i} name={finishName(CARD_BY_ID[o.cardId].name, o.finish)} price={shopPrice(o.price, s.relics)} was={o.price} sold={o.sold} chips={s.chips} onPreview={setPreview} onBuy={() => buy(() => s.buyCard(i))}>
                    <button aria-label={`Look closer at ${finishName(CARD_BY_ID[o.cardId].name, o.finish)}`} onClick={() => setCloseUp(o)} className="block cursor-zoom-in rounded text-left">
                      <CardView cardId={o.cardId} finish={o.finish} />
                    </button>
                  </Offer>
                ))}
              </Shelf>

              <Shelf title="Relics" tour="buyRelics" note={relicsFull ? 'Slots full, sell one' : undefined} action={<RelicRack inShop />}>
                {shop.relics.length === 0 && <p className="py-8 text-[14px] text-fg-2">You own every relic we stock</p>}
                {shop.relics.map((o, i) => {
                  const def = RELIC_BY_ID[o.relicId];
                  return (
                    <Offer
                      key={`${shop.rerolls}-${i}`}
                      i={i + shop.cards.length}
                      name={finishName(def.name, o.finish)}
                      price={shopPrice(o.price, s.relics)}
                      was={o.price}
                      sold={o.sold}
                      chips={s.chips}
                      blocked={hasRelicRoom(s, o.finish, o.relicId) ? undefined : 'Slots full'}
                      onPreview={setPreview}
                      onBuy={() => buy(() => s.buyRelic(i))}
                    >
                      <div className="flex max-w-[260px] items-end gap-3 pb-0.5 phone:max-w-[300px]">
                        <span className={`medallion h-[60px] w-[60px] ${o.finish ? `finish-${o.finish}` : ''}`}>
                          <RelicIcon id={o.relicId} />
                        </span>
                        <span>
                          <span className="block text-[15px] font-medium">{def.name}</span>
                          <span className="block text-[13px] leading-[18px] text-fg-2">{def.text}</span>
                          <FinishLine finish={o.finish} />
                        </span>
                      </div>
                    </Offer>
                  );
                })}
              </Shelf>
            </div>

            <div className="flex min-h-0 flex-col gap-4 phone:gap-2">
              <Workbench key={`${s.touring}`} buy={buy} onPreview={setPreview} />
              <div className="flex items-center gap-3">
                <div className="score-slate next-slate min-w-0 flex-1 text-[13px] leading-4 text-[#c9cfc8]">
                  {venueName(next.venue)}, rack {next.rack + 1}
                  <span className="chalked mt-0.5 block font-display text-[26px] leading-none text-[#eef1ea]">Beat {s.duel ? 'the Devil' : next.target.toLocaleString()}</span>
                  {next.boss && (
                    <span className="mt-1 flex items-center gap-1.5 font-display text-[18px] leading-none text-[#ff7a72]">
                      <BossIcon className="size-5 shrink-0" />
                      <span className="sr-only">Impending doom:</span>
                      {BOSS_BY_ID[next.boss].name}
                    </span>
                  )}
                </div>
                <ArrowSign width={184} onClick={s.leave}>
                  Next rack
                </ArrowSign>
              </div>
            </div>
          </div>
        </div>
      </div>
      {closeUp && <CloseUp {...closeUp} onClose={() => setCloseUp(null)} />}
      {menu && <PauseMenu onClose={() => setMenu(false)} />}
      {peek && (
        <div className="absolute inset-x-0 bottom-5 z-30 flex justify-center phone:bottom-2">
          <div className="rise-in flex items-end gap-6 phone:[zoom:0.8]">
            <ArrowSign width={214} back onClick={() => setPeek(false)}>
              Back to shop
            </ArrowSign>
            <div className={`tidy ${tidying ? 'tidy-out' : ''}`}>
              <TidyRack full={tidied} onBack={() => setTidying(false)} />
              <button
                disabled={tidied}
                onClick={() => {
                  engine?.tidyTable();
                  setTidied(true);
                  setTidying(true);
                }}
                className="plaque"
              >
                {tidied ? 'Table is racked' : 'Tidy up table'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

/** A card off the shelf, big enough to read on a phone. A press anywhere puts it back. */
function CloseUp({ cardId, finish, onClose }: Pick<CardInstance, 'cardId' | 'finish'> & { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!dialog.current!.open) dialog.current!.showModal();
  }, []);
  const def = CARD_BY_ID[cardId];
  return (
    <dialog ref={dialog} onClose={onClose} onClick={() => dialog.current!.close()} aria-label={finishName(def.name, finish)} className="m-auto w-max max-w-none overflow-visible bg-transparent text-fg backdrop:bg-black/85">
      <div className="flex items-center gap-8">
        <div className="[zoom:2.1]">
          <CardView cardId={cardId} finish={finish} />
        </div>
        <div className="w-72">
          <h3 className="font-display text-[44px] leading-none">{def.name}</h3>
          <p className="mt-2 text-[18px] leading-6">{def.text}</p>
          {finish && (
            <p className="mt-3 text-[16px] leading-5 text-amber">
              {FINISH_BY_ID[finish].name}: {FINISH_BY_ID[finish].card.join(' ')}
            </p>
          )}
          <button autoFocus className="plaque mt-5">
            Put it back
          </button>
        </div>
      </div>
    </dialog>
  );
}

/** Chips in hand. Hovering a price shows what would be left; paying floats the amount off. */
function Purse({ chips, preview, spent }: { chips: number; preview: number | null; spent: { amount: number; id: number } }) {
  const left = preview === null ? null : chips - preview;
  return (
    <div className="relative w-28 text-right tabular-nums">
      <div className="font-display text-[44px] leading-none">${chips}</div>
      <div className={`text-[12px] ${left !== null && left < 0 ? 'text-neg' : 'text-fg-2'}`}>{left === null ? 'Your chips' : left < 0 ? `$${-left} short` : `Leaves $${left}`}</div>
      {spent.id > 0 && (
        <span key={spent.id} className="spend absolute right-0 top-0 font-display text-[32px] leading-none text-neg" aria-hidden>
          −${spent.amount}
        </span>
      )}
    </div>
  );
}

/** A price. When Lowballing cuts it, the new one is written on tape stuck over the old. */
function Price({ price, was }: { price: number; was: number }) {
  if (price === was) return <span className="tabular-nums">${price}</span>;
  return (
    <span className="relative mx-1.5 inline-block tabular-nums">
      <span aria-hidden>${was}</span>
      <span className="tape tape-price">${price}</span>
    </span>
  );
}

function Shelf({ title, tour, note, action, children }: { title: string; tour: string; note?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section>
      <div className="relative z-10 mb-3 flex h-9 items-center justify-between gap-4 whitespace-nowrap phone:mb-1">
        <h3 className="text-[15px] font-medium">
          {title}
          {note && <span className="ml-3 text-[13px] font-normal text-fg-2">{note}</span>}
        </h3>
        {action}
      </div>
      <div data-tour={tour} className="shelf flex items-end justify-evenly gap-4">{children}</div>
    </section>
  );
}

/** Something standing on a shelf with its price tag hanging off the front edge. The tag is the buy button. Too dear, it hangs crooked and shakes its head. */
function Offer(p: { i: number; name: string; price: number; was: number; sold: boolean; chips: number; blocked?: string; onPreview: (n: number | null) => void; onBuy: () => void; children: ReactNode }) {
  const broke = !p.sold && p.price > p.chips;
  return (
    <div className="card-peek flex min-w-0 flex-col items-center">
      <div className="stock-in" style={{ animationDelay: `${p.i * 50}ms` }}>
        <div className={`transition-[opacity,transform] duration-300 ease-[var(--ease-out)] ${p.sold ? '-translate-y-6 scale-95 opacity-0' : ''}`} inert={p.sold}>
          {p.children}
        </div>
      </div>
      <div className="tag-string relative pt-2">
        <button
          className={`tag ${broke ? 'tag-broke' : ''}`}
          disabled={p.sold || !!p.blocked}
          aria-disabled={broke || undefined} // not disabled, so it still answers a tap
          onClick={broke ? () => sfx.feltThud() : p.onBuy}
          onPointerEnter={() => !p.sold && p.onPreview(p.price)}
          onPointerLeave={() => p.onPreview(null)}
          aria-label={p.sold ? `${p.name}, sold` : `Buy ${p.name} for $${p.price}${p.blocked ? `, ${p.blocked}` : ''}${broke ? ', not enough chips' : ''}`}
        >
          {p.sold ? (
            <span className="text-[13px] font-medium">Sold</span>
          ) : (
            <>
              <span className="font-display text-[22px] leading-none">
                <Price price={p.price} was={p.was} />
              </span>
              {(p.blocked || !broke) && <span className="text-[13px] font-medium">{p.blocked ?? 'Buy'}</span>}
            </>
          )}
        </button>
      </div>
    </div>
  );
}

/** Felt-topped bench: pick a service, then the ball or card to use it on. */
function Workbench({ buy, onPreview }: { buy: (fn: () => void, thanks?: string) => boolean; onPreview: (n: number | null) => void }) {
  const s = useGameStore(
    useShallow((st) => ({
      shop: st.shop!,
      chips: st.chips,
      runBalls: st.runBalls,
      deck: st.deck,
      hand: st.hand,
      discard: st.discard,
      relics: st.relics,
      buyModifier: st.buyModifier,
      repaint: st.repaint,
      removeCard: st.removeCard,
    })),
  );
  const [service, setService] = useState<Service>(null);
  const [ballId, setBallId] = useState<number | null>(null);
  const [done, setDone] = useState<ReactNode>(null);
  const { shop, chips } = s;
  const price = { modifier: shopPrice(shop.modifier.price, s.relics), repaint: shopPrice(PRICES.repaint, s.relics), removal: shopPrice(PRICES.removal, s.relics) };
  const mod = MODIFIER_BY_ID[shop.modifier.modifier];
  const cards = [...s.deck, ...s.hand, ...s.discard].sort((a, b) => a.cardId.localeCompare(b.cardId) || (a.finish ?? '').localeCompare(b.finish ?? ''));
  const ball = s.runBalls.find((b) => b.id === ballId);

  const open = (to: Service) => {
    setService(to);
    setBallId(null);
    setDone(null);
    onPreview(null); // the hovered row unmounts without a pointerleave
  };
  // back to the bench by itself, once the rip has played out or the result has been read
  useEffect(() => {
    if (!done) return;
    const back = setTimeout(() => open(null), 2300);
    return () => clearTimeout(back);
  }, [done]);
  const work = (fn: () => void, result: ReactNode, thanks = 'All done, good as new') => {
    if (buy(fn, thanks)) setDone(result);
  };

  if (service === null || (service === 'remove' && !done)) {
    const smallDeck = cards.length <= MIN_DECK;
    return (
      <section className="bench flex flex-1 flex-col p-4 phone:p-3">
        <h3 className="mb-2 flex h-6 items-center text-[15px] font-medium">Workbench</h3>
        <div className="flex flex-1 flex-col gap-2">
          <ServiceRow
            tour="modify"
            icon={<BallSwatch ident={ident(3)} modifier={mod.id} size={36} />}
            title={`${mod.name} ball`}
            text={mod.text}
            price={price.modifier}
            was={shop.modifier.price}
            used={shop.modifier.sold}
            chips={chips}
            onClick={() => open('modifier')}
            onPreview={onPreview}
          />
          <ServiceRow
            tour="repaint"
            icon={<BallSwatch ident={ident(11)} size={36} />}
            title="Repaint a ball"
            text="Change suit, or shift number by 3"
            price={price.repaint}
            was={PRICES.repaint}
            used={shop.repaintUsed}
            chips={chips}
            onClick={() => open('repaint')}
            onPreview={onPreview}
          />
          <ServiceRow
            tour="remove"
            icon={<TornCard />}
            title="Remove a card"
            text={smallDeck ? `Needs a deck of more than ${MIN_DECK} cards, you have ${cards.length}` : 'Take one card out of your deck for good'}
            price={price.removal}
            was={PRICES.removal}
            used={shop.removalUsed}
            blocked={smallDeck}
            chips={chips}
            onClick={() => open('remove')}
            onPreview={onPreview}
          />
        </div>
        {service === 'remove' && (
          <CardRemover
            cards={cards}
            price={price.removal}
            was={PRICES.removal}
            chips={chips}
            onClose={() => open(null)}
            onRemove={(c) => work(() => s.removeCard(c.uid), <TornApart card={c} />, 'Rip! No refunds')}
          />
        )}
      </section>
    );
  }

  const title = service === 'modifier' ? `Which ball turns ${mod.name.toLowerCase()}?` : 'Which ball gets repainted?';
  return (
    <section className="bench flex min-h-0 flex-1 flex-col p-4 phone:p-3">
      <div className="mb-3 flex h-6 items-center justify-between">
        <h3 className="text-[15px] font-medium">{done ? 'Finished' : title}</h3>
        <button onClick={() => open(null)} className="plaque h-8!">
          Back
        </button>
      </div>

      {service !== 'remove' && <BallPicker balls={s.runBalls} selected={ballId} disabled={!!done} onSelect={setBallId} />}

      {done ? (
        <div className="mt-4 flex-1 text-[14px] leading-5" aria-live="polite">
          {done}
        </div>
      ) : !ball ? (
        <p className="mt-4 text-[13px] text-fg-2">Pick a ball. The change lasts the whole run.</p>
      ) : service === 'modifier' ? (
        <div className="mt-4 flex flex-col gap-3">
          <p className="text-[13px] leading-5 text-fg-2">
            {identLabel(ball)}
            {ball.modifier ? ` loses ${MODIFIER_BY_ID[ball.modifier].name}. ` : '. '}
            {mod.text}
          </p>
          <button
            disabled={shop.modifier.sold || chips < price.modifier}
            onClick={() => work(() => s.buyModifier(ball.id), `${identLabel(ball)} is now ${mod.name.toLowerCase()}.`)}
            className="btn btn-primary tabular-nums"
          >
            Make it {mod.name.toLowerCase()} for ${price.modifier}
          </button>
        </div>
      ) : (
        <div className="mt-4">
          <p className="mb-2 text-[13px] text-fg-2">
            Turn {identLabel(ball)} into, for ${price.repaint}
          </p>
          <div className="grid grid-cols-4 gap-2">
            <PaintJob from={ball} to={{ ...ball, ...suitFlip(ball) }} broke={chips < price.repaint} onClick={(label) => work(() => s.repaint(ball.id, 'flip'), label)} />
            <PaintJob from={ball} to={{ ...ball, ...respray(ball) }} broke={chips < price.repaint} onClick={(label) => work(() => s.repaint(ball.id, 'respray'), label)} />
            <PaintJob from={ball} to={{ ...ball, ...ident(shiftSkipEight(ball.number, 3)) }} broke={chips < price.repaint} onClick={(label) => work(() => s.repaint(ball.id, 'up'), label)} />
            <PaintJob from={ball} to={{ ...ball, ...ident(shiftSkipEight(ball.number, -3)) }} broke={chips < price.repaint} onClick={(label) => work(() => s.repaint(ball.id, 'down'), label)} />
          </div>
        </div>
      )}
    </section>
  );
}

/** The whole deck laid out in the cabinet. Pick a card and its Remove stub pops up, like Play does in the hand. */
function CardRemover(p: { cards: CardInstance[]; price: number; was: number; chips: number; onClose: () => void; onRemove: (c: CardInstance) => void }) {
  const [picked, setPicked] = useState<string | null>(null);
  return (
    <dialog
      ref={(d) => {
        if (d && !d.open) d.showModal();
      }}
      onClose={p.onClose}
      onClick={(e) => e.target === e.currentTarget && p.onClose()}
      aria-label="Remove a card"
      className="cabinet remover m-auto max-h-[calc(var(--app-h)*0.94)] w-[800px] max-w-[calc(var(--app-w)*0.94)] overflow-auto text-fg backdrop:bg-black/60"
    >
      <div className="px-6 pb-6 pt-5">
        <div className="mb-9 flex items-center gap-4">
          <h2 className="brass-plate">Which card goes?</h2>
          <p className="flex-1 text-[14px]">Pick one of your {p.cards.length} cards. It leaves your deck for good</p>
          <button onClick={p.onClose} className="plaque">
            Back
          </button>
        </div>
        <div className="flex flex-wrap gap-x-3 gap-y-5">
          {p.cards.map((c) => {
            const open = picked === c.uid;
            return (
              <div key={c.uid} className={`card-peek relative hover:z-10 focus-within:z-10 ${open ? 'picked z-20' : ''}`}>
                <button
                  aria-expanded={open}
                  onClick={() => {
                    setPicked(open ? null : c.uid);
                    sfx.click();
                  }}
                  className="block rounded text-left"
                >
                  <CardView cardId={c.cardId} finish={c.finish} selected={open} />
                </button>
                {open && (
                  <button className="stub stub-play absolute bottom-full left-1/2 mb-1.5 -translate-x-1/2" disabled={p.price > p.chips} onClick={() => p.onRemove(c)}>
                    Remove&nbsp; <Price price={p.price} was={p.was} />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </dialog>
  );
}

/** One repaint result, shown as the finished ball. Disabled when it would change nothing. */
function PaintJob({ from, to, broke, onClick }: { from: Ident; to: Ident; broke: boolean; onClick: (result: string) => void }) {
  const same = sameIdent(from, to);
  return (
    <button
      disabled={same || broke}
      onClick={() => onClick(`${identLabel(from)} is now ${identLabel(to)}.`)}
      className="flex flex-col items-center gap-1 rounded-lg bg-black/25 py-2 text-[13px] transition-colors duration-150 hover:bg-black/40 disabled:opacity-40 disabled:hover:bg-black/25"
    >
      <BallSwatch ident={to} size={32} />
      {same ? 'No change' : identLabel(to)}
    </button>
  );
}

function BallPicker({ balls, selected, disabled, onSelect }: { balls: RunBall[]; selected: number | null; disabled: boolean; onSelect: (id: number) => void }) {
  return (
    <div className="grid grid-cols-5 gap-1">
      {balls.map((b) => {
        const label = `${identLabel(b)}${b.modifier ? `, ${MODIFIER_BY_ID[b.modifier].name}` : ''}`;
        return (
          <button
            key={b.id}
            disabled={disabled}
            onClick={() => onSelect(b.id)}
            title={label}
            aria-label={label}
            aria-pressed={selected === b.id}
            className={`flex h-[52px] items-center justify-center rounded-lg transition-colors duration-150 ${selected === b.id ? 'bg-black/45 ring-2 ring-fg' : disabled ? '' : 'hover:bg-black/25'}`}
          >
            <BallSwatch ident={b} modifier={b.modifier} size={40} />
          </button>
        );
      })}
    </div>
  );
}

function ServiceRow(p: { tour: string; icon: ReactNode; title: string; text: string; price: number; was: number; used: boolean; blocked?: boolean; chips: number; onClick: () => void; onPreview: (n: number | null) => void }) {
  const off = p.used || p.blocked;
  return (
    <button
      data-tour={p.tour}
      disabled={off}
      onClick={p.onClick}
      onPointerEnter={() => !off && p.onPreview(p.price)}
      onPointerLeave={() => p.onPreview(null)}
      className={`flex flex-1 items-center gap-3 rounded-lg bg-black/25 px-3 py-2 text-left transition-colors duration-150 ${off ? '' : 'hover:bg-black/40'}`}
    >
      <span className={`flex w-9 shrink-0 justify-center ${off ? 'opacity-45' : ''}`}>{p.icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-[14px] font-medium">{p.title}</span>
        <span className="block text-[13px] leading-[17px] text-fg-2">{p.text}</span>
      </span>
      <span className={`font-display text-[22px] leading-none tabular-nums ${off ? 'text-fg-2' : p.chips < p.price ? 'text-[#ff7a76]' : ''}`}>{p.used ? 'Used' : <Price price={p.price} was={p.was} />}</span>
    </button>
  );
}

/** Where the rip runs, in % of the card's width, from above the top edge to below the bottom one. */
const RIP = [53, 47, 55, 49, 57, 51, 54, 45, 50, 46, 52];
/** One side of the rip. `out` pushes the edge past it, for the bare paper that shows there. */
const ripClip = (left: boolean, out = 0) =>
  `polygon(${left ? '-10% -10%' : '110% -10%'}, ${RIP.map((x, i) => `${x + out * (1 + (i % 3) / 2)}% ${i * 12 - 10}%`).join(', ')}, ${left ? '-10% 110%' : '110% 110%'})`;

/** The card that just left the deck, ripped in two on the bench. */
function TornApart({ card }: { card: CardInstance }) {
  useEffect(() => {
    const cue = setTimeout(sfx.rip, 380); // as the rip starts in index.css
    return () => clearTimeout(cue);
  }, []);
  return (
    <div className="flex h-full flex-col items-center justify-center gap-12 text-center">
      <div className="relative h-36 w-32" aria-hidden>
        {[true, false].map((left) => (
          <div key={left ? 'left' : 'right'} className={`torn ${left ? 'torn-left' : 'torn-right'}`}>
            {left && <div className="absolute inset-0 rounded-md bg-[#f3ead6]" style={{ clipPath: ripClip(true, 2.4) }} />}
            <div style={{ clipPath: ripClip(left) }}>
              <CardView cardId={card.cardId} finish={card.finish} />
            </div>
          </div>
        ))}
      </div>
      <p>{finishName(CARD_BY_ID[card.cardId].name, card.finish)} is out of your deck.</p>
    </div>
  );
}

function TornCard() {
  return (
    <svg width="28" height="36" viewBox="0 0 28 36" aria-hidden>
      <path d="M3 1h22a2 2 0 0 1 2 2v11l-5 3-4-3-5 4-4-3-8 4V3a2 2 0 0 1 2-2Z" fill="#efe6d2" />
      <path d="m1 23 8-4 4 3 5-4 4 3 5-3v15a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2Z" fill="#c9bda2" />
    </svg>
  );
}

/** Lit arrow, for the ways in and out of the shop. The bulbs follow its edge. */
function ArrowSign({ width: w, back, onClick, children }: { width: number; back?: boolean; onClick: () => void; children: ReactNode }) {
  const right = [[4, 13], [w - 36, 13], [w - 36, 3], [w - 4, 32], [w - 36, 61], [w - 36, 51], [4, 51]];
  const edge = back ? right.map(([x, y]) => [w - x, y]) : right;
  const bulbs = edge.flatMap(([x, y], i) => {
    const [x2, y2] = edge[(i + 1) % edge.length];
    const n = Math.max(1, Math.round(Math.hypot(x2 - x, y2 - y) / 21));
    return Array.from({ length: n }, (_, k) => [x + ((x2 - x) * k) / n, y + ((y2 - y) * k) / n]);
  });
  return (
    <button onClick={onClick} className={`arrow-sign ${back ? 'pl-7' : 'pr-7'}`} style={{ width: w }}>
      <svg viewBox={`0 0 ${w} 64`} className="absolute inset-0" aria-hidden>
        <polygon points={edge.join(' ')} fill="#5c1618" stroke="#b8862f" strokeWidth="2.500" strokeLinejoin="round" />
      </svg>
      {bulbs.map(([x, y], i) => (
        <span key={i} className="bulb" style={{ left: x, top: y, animationDelay: `${-(i % 3) * 0.3}s` }} />
      ))}
      <span className="relative">{children}</span>
    </button>
  );
}

/** The triangle leaning behind its button. It goes off to rack the table (see tidyTable) and comes back; `full` once the balls are in. */
function TidyRack({ full, onBack }: { full: boolean; onBack: () => void }) {
  return (
    <svg viewBox="0 0 100 90" className="tidy-rack" onAnimationEnd={(e) => e.target === e.currentTarget && onBack()} aria-hidden>
      <g>
        {full &&
          [0, 1, 2, 3, 4].flatMap((row) =>
            Array.from({ length: row + 1 }, (_, j) => <circle key={`${row}${j}`} cx={50 + (j - row / 2) * 14} cy={22 + row * 12.2} r="6.800" fill={['#e0b02c', '#2b5fb0', '#c0392f', '#5b3a8c', '#d9762b', '#2c7a4b', '#7a2424'][(row * 3 + j) % 7]} />),
          )}
      </g>
      <path d="M50 7 93 82H7z" fill="none" stroke="#3a2110" strokeWidth="10" strokeLinejoin="round" />
      <path d="M50 7 93 82H7z" fill="none" stroke="#8a5830" strokeWidth="7.500" strokeLinejoin="round" />
      <path d="M50 7 93 82H7z" fill="none" stroke="#b98a55" strokeWidth="1.800" strokeLinejoin="round" />
    </svg>
  );
}

function TableIcon() {
  return (
    <svg width="24" height="16" viewBox="0 0 24 16" aria-hidden>
      <rect x="1" y="1" width="22" height="14" rx="2.500" fill="#2a7a54" stroke="#e0b871" strokeWidth="2" />
      <path d="M2.500 2.500h.01M12 2h.01M21.500 2.500h.01M2.500 13.500h.01M12 14h.01M21.500 13.500h.01" stroke="#120d09" strokeWidth="3.200" strokeLinecap="round" />
    </svg>
  );
}

/** Two dice, thrown when the stock changes. */
function Dice({ thrown }: { thrown: boolean }) {
  return (
    <svg width="32" height="20" viewBox="0 0 32 20" className={thrown ? 'dice-thrown' : ''} aria-hidden>
      {[
        [8.5, -9, 'M5 6.500h.01M12 6.500h.01M8.500 10h.01M5 13.500h.01M12 13.500h.01'],
        [23.5, 11, 'M20 6.500h.01M23.500 10h.01M27 13.500h.01'],
      ].map(([x, turn, pips]) => (
        <g key={x} style={{ transformOrigin: `${x}px 10px` }}>
          <g transform={`rotate(${turn} ${x} 10)`}>
            <rect x={+x - 7} y="3" width="14" height="14" rx="3" fill="#a3211c" />
            <path d={`${pips}`} stroke="#fff3dc" strokeWidth="2.600" strokeLinecap="round" />
          </g>
        </g>
      ))}
    </svg>
  );
}

/** Carnival sign: bulbs chase around the border (all steady under reduced motion). */
function Marquee({ children }: { children: ReactNode }) {
  const across = 11;
  const down = 4;
  const bulbs: { x: number; y: number }[] = [];
  for (let i = 0; i < across; i++) bulbs.push({ x: (i / (across - 1)) * 100, y: 0 });
  for (let i = 1; i < down; i++) bulbs.push({ x: 100, y: (i / down) * 100 });
  for (let i = across - 1; i >= 0; i--) bulbs.push({ x: (i / (across - 1)) * 100, y: 100 });
  for (let i = down - 1; i >= 1; i--) bulbs.push({ x: 0, y: (i / down) * 100 });
  return (
    <div className="marquee relative shrink-0 rounded-xl px-9 py-4 phone:px-6 phone:py-1">
      {bulbs.map((b, i) => (
        <span key={i} className="bulb" style={{ left: `${b.x}%`, top: `${b.y}%`, animationDelay: `${-(i % 3) * 0.3}s` }} />
      ))}
      <h2 className="relative font-display text-[52px] leading-none text-[#fff3dc] phone:text-[34px] [text-shadow:0_0_12px_rgb(255_190_90/0.55)]">{children}</h2>
    </div>
  );
}
