import { useState } from 'react';
import { useShallow } from 'zustand/shallow';
import { sfx } from '../game/audio';
import { MAX_RELICS, PRICES } from '../game/config';
import { CARD_BY_ID, MODIFIER_BY_ID, RELIC_BY_ID } from '../game/content';
import { shiftSkipEight } from '../game/transforms';
import { useGameStore, venueName } from '../store/gameStore';
import { CardView } from './CardView';
import { BallGrid } from './RackInspector';

type Service = 'modifier' | 'repaint' | 'remove' | null;

export function ShopModal() {
  const open = useGameStore((st) => st.phase === 'SHOP' && !!st.shop);
  // mounted per shop visit, so "Show table" and the workbench start fresh each time
  return open ? <ShopSheet /> : null;
}

function ShopSheet() {
  const s = useGameStore(
    useShallow((st) => ({
      phase: st.phase,
      shop: st.shop,
      chips: st.chips,
      relics: st.relics,
      payout: st.payout,
      runBalls: st.runBalls,
      deck: st.deck,
      hand: st.hand,
      discard: st.discard,
      venueIndex: st.venueIndex,
      rackIndex: st.rackIndex,
      buyCard: st.buyCard,
      buyRelic: st.buyRelic,
      buyModifier: st.buyModifier,
      repaint: st.repaint,
      removeCard: st.removeCard,
      reroll: st.reroll,
      leave: st.leaveShop,
      inspector: st.toggleInspector,
    })),
  );
  const [service, setService] = useState<Service>(null);
  const [ball, setBall] = useState<number | null>(null);
  const [peek, setPeek] = useState(false);
  if (s.phase !== 'SHOP' || !s.shop) return null;
  const shop = s.shop;
  const rerollCost = PRICES.reroll + shop.rerolls;
  const allCards = [...s.deck, ...s.hand, ...s.discard].sort((a, b) => a.cardId.localeCompare(b.cardId));
  const selBall = s.runBalls.find((b) => b.id === ball);
  const nextVenue = s.rackIndex === 2;
  const mod = MODIFIER_BY_ID[shop.modifier.modifier];

  const buy = (fn: () => void) => {
    const before = useGameStore.getState().chips;
    fn();
    if (useGameStore.getState().chips !== before) sfx.kaching();
  };

  return (
    <>
    <div className={`pointer-events-none absolute inset-0 z-30 bg-black/50 transition-opacity duration-300 ${peek ? 'opacity-0' : ''}`} />
    <div
      inert={peek}
      className={`sheet-in absolute inset-x-0 bottom-0 top-10 z-30 overflow-auto rounded-t-2xl border-t border-line bg-page shadow-[0_-16px_48px_rgba(0,0,0,0.5)] transition-transform duration-300 ease-[var(--ease-out)] ${peek ? 'translate-y-full' : ''}`}
    >
      <div className="awning" aria-hidden />
      <div className="mx-auto flex min-h-full max-w-[1200px] flex-col gap-6 px-8 pb-6 pt-2">
        <div className="flex items-end justify-between gap-6">
          <div className="flex items-center gap-6">
            <Marquee>Pro shop</Marquee>
            <div>
              <p className="font-display text-[28px] leading-none text-amber">Step right up</p>
              <p className="mt-2 max-w-md text-[13px] text-fg-2">
                Next up: {nextVenue ? venueName(s.venueIndex + 1) : venueName(s.venueIndex)}, rack {nextVenue ? 1 : s.rackIndex + 2}
                {s.payout && (
                  <span className="text-fg-3">
                    {' '}
                    · Rack paid <span className="tabular-nums text-fg">${s.payout.total}</span>: ${s.payout.base} base + ${s.payout.shots} for {s.payout.shotsLeft} shots left
                    {s.payout.eightBonus ? `, +$${s.payout.eightBonus} for the 8-ball` : ''}
                  </span>
                )}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <div className="mr-2 text-right">
              <div className="text-[12px] text-fg-3">Chips</div>
              <div className="font-display text-[32px] leading-none tabular-nums">${s.chips}</div>
            </div>
            <button className="btn btn-secondary" onClick={() => setPeek(true)}>
              Show table
            </button>
            <button className="btn btn-secondary" onClick={() => s.inspector(true)}>
              Rack inspector
            </button>
            <button disabled={s.chips < rerollCost} onClick={() => buy(s.reroll)} className="btn btn-secondary">
              Reroll <span className="tabular-nums text-fg-2">${rerollCost}</span>
            </button>
            <button onClick={s.leave} className="btn btn-primary">
              Next rack
            </button>
          </div>
        </div>

        <div className="grid flex-1 grid-cols-[1fr_360px] gap-6">
          <div className="flex flex-col gap-8">
            <Section title="Cards">
              <div className="flex gap-4">
                {shop.cards.map((o, i) => (
                  <div key={i} className="flex flex-col gap-2">
                    <CardView cardId={o.cardId} dim={o.sold} />
                    <button disabled={o.sold || s.chips < o.price} onClick={() => buy(() => s.buyCard(i))} className="btn btn-secondary btn-sm w-full tabular-nums">
                      {o.sold ? 'Sold' : `Buy $${o.price}`}
                    </button>
                  </div>
                ))}
              </div>
            </Section>

            <Section title={`Relics · ${s.relics.length} of ${MAX_RELICS} slots`} note={s.relics.length >= MAX_RELICS ? 'Slots full, sell one from the top bar or the rack inspector' : undefined}>
              <div className="flex gap-4">
                {shop.relics.length === 0 && <p className="text-[13px] text-fg-3">You own every relic</p>}
                {shop.relics.map((o, i) => {
                  const def = RELIC_BY_ID[o.relicId];
                  return (
                    <div key={i} className={`surface flex w-64 flex-col gap-2 rounded-xl p-4 ${o.sold ? 'opacity-40' : ''}`}>
                      <div className="flex items-center gap-3">
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-line bg-raised font-display text-lg leading-none text-fg-2">{def.glyph}</span>
                        <span className="text-[15px] font-medium">{def.name}</span>
                      </div>
                      <p className="flex-1 text-[13px] leading-5 text-fg-2">{def.text}</p>
                      <button disabled={o.sold || s.chips < o.price || s.relics.length >= MAX_RELICS} onClick={() => buy(() => s.buyRelic(i))} className="btn btn-secondary btn-sm tabular-nums">
                        {o.sold ? 'Sold' : `Buy $${o.price}`}
                      </button>
                    </div>
                  );
                })}
              </div>
            </Section>

            <Section title="Services">
              <div className="flex gap-4">
                <ServiceTile title={`${mod.name} ball`} text={mod.text} dot={mod.color} price={shop.modifier.price} used={shop.modifier.sold} active={service === 'modifier'} onClick={() => setService(service === 'modifier' ? null : 'modifier')} />
                <ServiceTile title="Ball repaint" text="Flip a ball's suit, or shift its number by 3 (skips 8)" price={PRICES.repaint} used={shop.repaintUsed} active={service === 'repaint'} onClick={() => setService(service === 'repaint' ? null : 'repaint')} />
                <ServiceTile title="Card removal" text="Remove one card from your deck for good" price={PRICES.removal} used={shop.removalUsed} active={service === 'remove'} onClick={() => setService(service === 'remove' ? null : 'remove')} />
              </div>
            </Section>
          </div>

          {/* Service workbench */}
          <aside className="surface flex max-h-[calc(100vh-180px)] flex-col rounded-2xl p-4">
            {service === null && (
              <div className="m-auto max-w-56 text-center text-[13px] leading-5 text-fg-3">Pick a service to work on your 15-ball roster or your deck. Both carry through the whole run.</div>
            )}
            {(service === 'modifier' || service === 'repaint') && (
              <>
                <h3 className="mb-3 text-[15px] font-medium">{service === 'modifier' ? `Choose a ball for ${mod.name}` : 'Choose a ball to repaint'}</h3>
                <div className="min-h-0 flex-1 overflow-auto [&_.grid]:grid-cols-2">
                  <BallGrid balls={s.runBalls} selected={ball} onSelect={setBall} />
                </div>
                {selBall && service === 'modifier' && (
                  <button disabled={shop.modifier.sold || s.chips < shop.modifier.price} onClick={() => buy(() => s.buyModifier(selBall.id))} className="btn btn-primary mt-3 tabular-nums">
                    {selBall.modifier ? `Replace ${MODIFIER_BY_ID[selBall.modifier].name}` : 'Apply'} · ${shop.modifier.price}
                  </button>
                )}
                {selBall && service === 'repaint' && (
                  <div className="mt-3 grid grid-cols-3 gap-2">
                    <button disabled={shop.repaintUsed || selBall.suit === 'eight' || s.chips < PRICES.repaint} onClick={() => buy(() => s.repaint(selBall.id, 'flip'))} className="btn btn-primary btn-sm">
                      Flip suit
                    </button>
                    <button disabled={shop.repaintUsed || shiftSkipEight(selBall.number, 3) === selBall.number || s.chips < PRICES.repaint} onClick={() => buy(() => s.repaint(selBall.id, 'up'))} className="btn btn-primary btn-sm tabular-nums">
                      +3 → {shiftSkipEight(selBall.number, 3)}
                    </button>
                    <button disabled={shop.repaintUsed || shiftSkipEight(selBall.number, -3) === selBall.number || s.chips < PRICES.repaint} onClick={() => buy(() => s.repaint(selBall.id, 'down'))} className="btn btn-primary btn-sm tabular-nums">
                      −3 → {shiftSkipEight(selBall.number, -3)}
                    </button>
                  </div>
                )}
              </>
            )}
            {service === 'remove' && (
              <>
                <h3 className="mb-3 text-[15px] font-medium">
                  Remove a card <span className="text-fg-3">· ${PRICES.removal}</span>
                </h3>
                <div className="min-h-0 flex-1 space-y-1 overflow-auto">
                  {allCards.map((c) => (
                    <button
                      key={c.uid}
                      disabled={shop.removalUsed || s.chips < PRICES.removal || allCards.length <= 5}
                      onClick={() => buy(() => s.removeCard(c.uid))}
                      className="flex h-9 w-full items-center justify-between rounded-lg px-3 text-left text-[13px] transition-colors duration-150 hover:bg-raised disabled:opacity-40"
                    >
                      <span>{CARD_BY_ID[c.cardId].name}</span>
                      <span className="tabular-nums text-fg-3">{CARD_BY_ID[c.cardId].cost} chalk</span>
                    </button>
                  ))}
                </div>
              </>
            )}
          </aside>
        </div>
      </div>
    </div>
    {peek && (
      <button onClick={() => setPeek(false)} className="btn btn-primary btn-lg rise-in absolute bottom-6 left-1/2 z-30 -translate-x-1/2">
        Back to shop
      </button>
    )}
    </>
  );
}

/** Carnival sign: bulbs chase around the border (all steady under reduced motion). */
function Marquee({ children }: { children: React.ReactNode }) {
  const across = 11;
  const down = 4;
  const bulbs: { x: number; y: number }[] = [];
  for (let i = 0; i < across; i++) bulbs.push({ x: (i / (across - 1)) * 100, y: 0 });
  for (let i = 1; i < down; i++) bulbs.push({ x: 100, y: (i / down) * 100 });
  for (let i = across - 1; i >= 0; i--) bulbs.push({ x: (i / (across - 1)) * 100, y: 100 });
  for (let i = down - 1; i >= 1; i--) bulbs.push({ x: 0, y: (i / down) * 100 });
  return (
    <div className="marquee relative shrink-0 rounded-xl px-10 py-5">
      {bulbs.map((b, i) => (
        <span key={i} className="bulb" style={{ left: `${b.x}%`, top: `${b.y}%`, animationDelay: `${-(i % 3) * 0.3}s` }} />
      ))}
      <h2 className="relative font-display text-[56px] leading-none text-[#fff3dc] [text-shadow:0_0_12px_rgb(255_190_90/0.55)]">{children}</h2>
    </div>
  );
}

function Section({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section>
      <h3 className="mb-3 text-[13px] font-medium text-fg-2">
        {title}
        {note && <span className="ml-2 font-normal text-neg">{note}</span>}
      </h3>
      {children}
    </section>
  );
}

function ServiceTile({ title, text, price, used, active, dot, onClick }: { title: string; text: string; price: number; used: boolean; active: boolean; dot?: string; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      disabled={used}
      className={`flex w-56 flex-col items-start gap-1 rounded-xl border p-4 text-left transition-colors duration-150 ${active ? 'border-chalk bg-raised' : 'border-line bg-card hover:bg-raised'} ${used ? 'opacity-40' : ''}`}
    >
      <div className="flex w-full items-center justify-between gap-2">
        <span className="flex items-center gap-2 text-[14px] font-medium">
          {dot && <span className="h-2 w-2 rounded-full" style={{ background: dot }} />}
          {title}
        </span>
        <span className="text-[13px] tabular-nums text-fg-2">{used ? 'Used' : `$${price}`}</span>
      </div>
      <span className="text-[13px] leading-5 text-fg-3">{text}</span>
    </button>
  );
}
