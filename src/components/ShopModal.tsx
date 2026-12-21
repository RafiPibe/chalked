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
  if (s.phase !== 'SHOP' || !s.shop) return null;
  const shop = s.shop;
  const rerollCost = PRICES.reroll + shop.rerolls;
  const allCards = [...s.deck, ...s.hand, ...s.discard].sort((a, b) => a.cardId.localeCompare(b.cardId));
  const selBall = s.runBalls.find((b) => b.id === ball);
  const nextVenue = s.rackIndex === 2;

  const buy = (fn: () => void) => {
    const before = useGameStore.getState().chips;
    fn();
    if (useGameStore.getState().chips !== before) sfx.chalkBrush();
  };

  return (
    <div className="absolute inset-0 z-30 flex items-center justify-center bg-[radial-gradient(circle_at_50%_30%,rgba(40,26,14,0.9),rgba(8,6,4,0.96))]">
      <div className="flex h-full w-full max-w-[1180px] flex-col gap-3 overflow-hidden px-6 py-4">
        <div className="flex items-end justify-between">
          <div>
            <h2 className="chalk-stamp font-display text-5xl leading-none tracking-wide text-ivory">Pro Shop</h2>
            <p className="text-sm text-ivory/60">
              Next: {nextVenue ? venueName(s.venueIndex + 1) : venueName(s.venueIndex)} · Rack {nextVenue ? 1 : s.rackIndex + 2}
              {s.payout && (
                <>
                  {' '}
                  · Rack payout <span className="text-[#e8c35a]">${s.payout.total}</span> (${s.payout.base} base + ${s.payout.shots} for {s.payout.shotsLeft} shots left
                  {s.payout.eightBonus ? `, doubled by the 8-ball +$${s.payout.eightBonus}` : ''})
                </>
              )}
            </p>
          </div>
          <div className="flex items-center gap-3">
            <span className="font-display text-4xl leading-none text-[#e8c35a]">${s.chips}</span>
            <button className="ghost-btn rounded-sm px-3 py-1.5 text-sm" onClick={() => s.inspector(true)}>
              Rack Inspector
            </button>
            <button disabled={s.chips < rerollCost} onClick={() => buy(s.reroll)} className="ghost-btn rounded-sm px-3 py-1.5 text-sm">
              Reroll ${rerollCost}
            </button>
            <button onClick={s.leave} className="brass-btn rounded-sm px-5 py-1.5 text-2xl">
              Next Rack
            </button>
          </div>
        </div>

        <div className="grid min-h-0 flex-1 grid-cols-[1fr_340px] gap-4">
          <div className="flex min-h-0 flex-col gap-4">
            <section>
              <h3 className="mb-2 text-[12px] uppercase tracking-[0.16em] text-brass">Cards</h3>
              <div className="flex gap-4">
                {shop.cards.map((o, i) => (
                  <div key={i} className="flex flex-col items-center gap-1.5">
                    <CardView cardId={o.cardId} dim={o.sold} />
                    <button disabled={o.sold || s.chips < o.price} onClick={() => buy(() => s.buyCard(i))} className="brass-btn w-full rounded-sm py-0.5 text-lg">
                      {o.sold ? 'Sold' : `$${o.price}`}
                    </button>
                  </div>
                ))}
              </div>
            </section>
            <section>
              <h3 className="mb-2 text-[12px] uppercase tracking-[0.16em] text-brass">
                Relics ({s.relics.length}/{MAX_RELICS}){s.relics.length >= MAX_RELICS && <span className="ml-2 normal-case tracking-normal text-ember">Slots full: sell one from the top rack</span>}
              </h3>
              <div className="flex gap-3">
                {shop.relics.length === 0 && <p className="text-sm text-ivory/50">You own every relic.</p>}
                {shop.relics.map((o, i) => {
                  const def = RELIC_BY_ID[o.relicId];
                  return (
                    <div key={i} className={`panel flex w-[250px] flex-col gap-1 rounded-[3px] p-2.5 ${o.sold ? 'opacity-40' : ''}`}>
                      <div className="flex items-center gap-2">
                        <span className="flex h-9 w-9 items-center justify-center rounded-[3px] border border-brass/60 font-display text-lg text-brass">{def.glyph}</span>
                        <span className="font-display text-xl tracking-wide">{def.name}</span>
                      </div>
                      <p className="flex-1 text-[13px] leading-snug text-ivory/75">{def.text}</p>
                      <button disabled={o.sold || s.chips < o.price || s.relics.length >= MAX_RELICS} onClick={() => buy(() => s.buyRelic(i))} className="brass-btn rounded-sm py-0.5 text-lg">
                        {o.sold ? 'Sold' : `$${o.price}`}
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>
            <section className="flex gap-3">
              <ServiceTile
                title={`${MODIFIER_BY_ID[shop.modifier.modifier].name} Ball`}
                text={`${MODIFIER_BY_ID[shop.modifier.modifier].text} Applied to a ball you pick.`}
                price={shop.modifier.price}
                used={shop.modifier.sold}
                active={service === 'modifier'}
                accent={MODIFIER_BY_ID[shop.modifier.modifier].color}
                onClick={() => setService(service === 'modifier' ? null : 'modifier')}
              />
              <ServiceTile title="Ball Repaint" text="Flip a ball's suit, or shift its number ±3 (skips 8)." price={PRICES.repaint} used={shop.repaintUsed} active={service === 'repaint'} accent="#3fc1b0" onClick={() => setService(service === 'repaint' ? null : 'repaint')} />
              <ServiceTile title="Card Removal" text="Remove one card from your deck for good." price={PRICES.removal} used={shop.removalUsed} active={service === 'remove'} accent="#ff6b57" onClick={() => setService(service === 'remove' ? null : 'remove')} />
            </section>
          </div>

          {/* Service workbench */}
          <aside className="panel flex min-h-0 flex-col rounded-[3px] p-3">
            {service === null && <p className="text-sm text-ivory/60">Pick a service on the left. Your 15-ball roster and deck carry through the whole run.</p>}
            {(service === 'modifier' || service === 'repaint') && (
              <>
                <h3 className="mb-2 font-display text-xl tracking-wide text-brass">{service === 'modifier' ? 'Choose a ball to upgrade' : 'Choose a ball to repaint'}</h3>
                <div className="min-h-0 flex-1 overflow-auto [&_.grid]:grid-cols-2">
                  <BallGrid balls={s.runBalls} selected={ball} onSelect={setBall} />
                </div>
                {selBall && service === 'modifier' && (
                  <button
                    disabled={shop.modifier.sold || s.chips < shop.modifier.price}
                    onClick={() => buy(() => s.buyModifier(selBall.id))}
                    className="brass-btn mt-2 rounded-sm py-1 text-lg"
                  >
                    {selBall.modifier ? `Replace ${MODIFIER_BY_ID[selBall.modifier].name} · ` : 'Apply · '}${shop.modifier.price}
                  </button>
                )}
                {selBall && service === 'repaint' && (
                  <div className="mt-2 grid grid-cols-3 gap-1.5">
                    <button disabled={shop.repaintUsed || selBall.suit === 'eight' || s.chips < PRICES.repaint} onClick={() => buy(() => s.repaint(selBall.id, 'flip'))} className="brass-btn rounded-sm py-1 text-base">
                      Flip Suit
                    </button>
                    <button disabled={shop.repaintUsed || shiftSkipEight(selBall.number, 3) === selBall.number || s.chips < PRICES.repaint} onClick={() => buy(() => s.repaint(selBall.id, 'up'))} className="brass-btn rounded-sm py-1 text-base">
                      +3 → {shiftSkipEight(selBall.number, 3)}
                    </button>
                    <button disabled={shop.repaintUsed || shiftSkipEight(selBall.number, -3) === selBall.number || s.chips < PRICES.repaint} onClick={() => buy(() => s.repaint(selBall.id, 'down'))} className="brass-btn rounded-sm py-1 text-base">
                      −3 → {shiftSkipEight(selBall.number, -3)}
                    </button>
                  </div>
                )}
              </>
            )}
            {service === 'remove' && (
              <>
                <h3 className="mb-2 font-display text-xl tracking-wide text-brass">Remove a card · ${PRICES.removal}</h3>
                <div className="min-h-0 flex-1 space-y-1 overflow-auto pr-1">
                  {allCards.map((c) => (
                    <button
                      key={c.uid}
                      disabled={shop.removalUsed || s.chips < PRICES.removal || allCards.length <= 5}
                      onClick={() => buy(() => s.removeCard(c.uid))}
                      className="ghost-btn flex w-full items-center justify-between rounded-sm px-2 py-1 text-left text-sm hover:border-ember"
                    >
                      <span>{CARD_BY_ID[c.cardId].name}</span>
                      <span className="text-ivory/50">{CARD_BY_ID[c.cardId].cost} chalk</span>
                    </button>
                  ))}
                </div>
              </>
            )}
          </aside>
        </div>
      </div>
    </div>
  );
}

function ServiceTile({ title, text, price, used, active, accent, onClick }: { title: string; text: string; price: number; used: boolean; active: boolean; accent: string; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      disabled={used}
      className={`panel flex w-[220px] flex-col items-start gap-1 rounded-[3px] p-2.5 text-left transition ${used ? 'opacity-40' : 'hover:brightness-110'}`}
      style={{ borderColor: active ? accent : undefined, boxShadow: active ? `0 0 0 1px ${accent}` : undefined }}
    >
      <div className="flex w-full items-baseline justify-between">
        <span className="font-display text-xl tracking-wide" style={{ color: accent }}>
          {title}
        </span>
        <span className="font-display text-lg text-[#e8c35a]">{used ? 'Used' : `$${price}`}</span>
      </div>
      <span className="text-[12.5px] leading-snug text-ivory/70">{text}</span>
    </button>
  );
}
