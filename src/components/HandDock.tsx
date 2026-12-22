import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { useShallow } from 'zustand/shallow';
import { sfx } from '../game/audio';
import { CARD_BY_ID, cardCost, finishName } from '../game/content';
import { engine } from '../game/engine';
import { mine, useGameStore } from '../store/gameStore';
import { TAP, touch } from '../viewport';
import { CardView } from './CardView';
import { ComboBoard } from './ComboBoard';
import { ClassicDock } from './Duel';
import { SpinControl } from './SpinControl';

const DEAL_MS = 110; // between two cards

/** Slide a card in from the left edge of the screen to its place in the hand. */
function deal(el: HTMLElement, i: number) {
  setTimeout(sfx.card, i * DEAL_MS);
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  el.animate([{ transform: `translate(${-el.getBoundingClientRect().right - 40}px, 40px) rotate(-40deg)` }, { transform: 'none' }], {
    delay: i * DEAL_MS,
    duration: 420,
    easing: 'cubic-bezier(0.22,1,0.36,1)',
    fill: 'backwards',
  });
}

export function HandDock() {
  const s = useGameStore(
    useShallow((st) => ({
      mode: st.mode,
      turn: st.turn,
      phase: st.phase,
      // your things stay in the dock on the Devil's turn
      hand: mine(st).hand,
      deck: mine(st).deck.length,
      discard: mine(st).discard.length,
      played: mine(st).played,
      heldSince: st.turnSnapshot?.hand,
      rack: st.tableNonce,
      newRack: st.tableLoadKind === 'rack',
      chalk: mine(st).chalk,
      locked: mine(st).lockedCardUid,
      targeting: st.targeting,
      play: st.playCard,
      throwAway: st.discardCard,
      unplay: st.unplayCard,
      clear: st.clearPlayed,
      preview: st.setPreviewCard,
      inspector: st.toggleInspector,
    })),
  );
  const [picked, setPicked] = useState<string | null>(null);
  const slots = useRef(new Map<string, HTMLElement>());
  const before = useRef({ rack: -1, uids: new Set<string>() });

  // Deal in whatever was not in the hand before. A card taken back from this shot never left, a new rack deals everything.
  useLayoutEffect(() => {
    const had = s.newRack && before.current.rack !== s.rack ? new Set() : before.current.uids;
    before.current = { rack: s.rack, uids: new Set([...s.hand, ...s.played].map((c) => c.uid)) };
    s.hand.filter((c) => !had.has(c.uid) && slots.current.has(c.uid)).forEach((c, i) => deal(slots.current.get(c.uid)!, i));
  }, [s.hand, s.played, s.rack, s.newRack]);

  useEffect(() => {
    if (!picked) return;
    const drop = (e: Event) => {
      const esc = e instanceof KeyboardEvent;
      if (esc ? e.key !== 'Escape' : (e.target as Element).closest('.picked')) return;
      setPicked(null);
      if (esc) (document.activeElement as HTMLElement | null)?.blur();
    };
    window.addEventListener('pointerdown', drop);
    window.addEventListener('keydown', drop);
    return () => {
      window.removeEventListener('pointerdown', drop);
      window.removeEventListener('keydown', drop);
    };
  }, [picked]);

  if (s.phase === 'MENU') return null;
  if (s.mode === 'classic') return <ClassicDock />;
  const play = (uid: string) => {
    if (!s.play(uid)) return;
    setPicked(null);
    sfx.chalkBrush();
    engine?.cardPuff();
  };
  const aiming = s.phase === 'AIMING' && s.turn === 'you';
  const pips = Math.max(3, s.chalk);

  return (
    <footer className="relative z-10 flex h-52 shrink-0 items-stretch gap-8 border-t border-line bg-base px-6 py-4 max-[1100px]:gap-4 max-[1100px]:px-4 phone:h-full phone:w-[108px] phone:flex-row phone:flex-wrap phone:content-start phone:justify-between phone:gap-x-1 phone:gap-y-2 phone:border-l phone:border-t-0 phone:p-2">
      {/* Left: piles and chalk */}
      <div className="flex w-48 shrink-0 flex-col justify-between max-[1100px]:w-36 phone:contents">
        <div className="space-y-2 phone:contents">
          <div className="flex gap-6 tabular-nums phone:hidden">
            <Count label="Deck" value={s.deck} />
            <Count label="Discard" value={s.discard} />
          </div>
          <button onClick={() => s.inspector(true)} className="plaque phone:order-4 phone:h-9! phone:w-[43px] phone:px-0!">
            <RackIcon />
            <span className="phone:sr-only">Rack inspector</span>
          </button>
        </div>
        <div className="phone:order-2 phone:flex phone:h-14 phone:items-center">
          <div className="mb-2 text-[12px] text-fg-3 phone:sr-only">
            Chalk <span className="tabular-nums text-fg-2">{s.chalk}</span>
          </div>
          <div className="flex flex-wrap gap-2 phone:flex-col phone:flex-nowrap phone:gap-0.5 phone:[zoom:0.72]" aria-label={`${s.chalk} chalk`}>
            {Array.from({ length: pips }, (_, i) => (
              <ChalkCube key={i} full={i < s.chalk} />
            ))}
          </div>
        </div>
      </div>

      {/* Centre: played cards and hand */}
      <div className="flex min-w-0 flex-1 flex-col items-center phone:order-3 phone:h-[calc(var(--app-h)-124px)] phone:flex-none phone:basis-full">
        <div className="flex h-6 items-center gap-2 phone:absolute phone:bottom-2 phone:right-full phone:mr-2 phone:h-auto phone:flex-col phone:items-end phone:gap-1">
          {s.played.length > 0 ? (
            <>
              <span className="text-[12px] text-fg-3 phone:hidden">On this shot</span>
              {s.played.map((p) => (
                <button
                  key={p.uid}
                  disabled={!aiming}
                  onClick={() => {
                    s.unplay(p.uid);
                    sfx.click();
                  }}
                  className="flex h-6 items-center gap-1 whitespace-nowrap rounded border border-chalk/50 bg-raised px-2 text-[12px] font-medium transition-colors duration-150 hover:border-neg"
                  title="Unplay: refunds Chalk and reverts its changes"
                >
                  {finishName(CARD_BY_ID[p.cardId].name, p.finish)}
                  {p.choice ? ` (${p.choice === 'solid' ? 'solids' : 'stripes'})` : ''}
                  <span className="text-fg-3">×</span>
                </button>
              ))}
            </>
          ) : (
            <span className="text-[12px] text-fg-3 phone:hidden">{aiming ? `${TAP} a card to play or discard it${touch ? '. Drag on the table to aim, then pull the bar to shoot' : ', double-click to play. Then pull back to shoot'}` : ''}</span>
          )}
        </div>
        <div className="mt-2 flex w-full items-end justify-center phone:mt-0 phone:min-h-0 phone:flex-1 phone:flex-col phone:items-center" onMouseLeave={() => s.preview(null)}>
          {/* slots shrink when space is tight, so cards fan over each other instead of running off */}
          {s.hand.map((c, i) => {
            const locked = c.uid === s.locked;
            const affordable = cardCost(c) <= s.chalk;
            const active = s.targeting?.uid === c.uid;
            const usable = aiming && !locked && !s.targeting;
            const open = usable && picked === c.uid;
            const held = s.heldSince?.some((h) => h.uid === c.uid);
            const mid = (s.hand.length - 1) / 2;
            return (
              <div
                key={c.uid}
                ref={(el) => {
                  if (el) slots.current.set(c.uid, el);
                  else slots.current.delete(c.uid);
                }}
                className={`card-peek hand-slot relative w-[132px] min-w-0 transition-[translate] duration-150 ease-out last:min-w-32 hover:z-10 focus-within:z-10 phone:h-[104px] phone:min-h-0 phone:w-[92px] phone:last:min-h-[104px] phone:last:min-w-0 ${usable ? 'hover:-translate-y-2' : ''} ${open || active ? 'picked z-20 -translate-y-2' : ''}`}
                // on a phone the hand is a column: the pile is turned over so names stay readable, and a picked card grows out over the table
                style={{ rotate: open || active ? '0deg' : `${(i - mid) * 1.5}deg`, '--under': s.hand.length - i, '--grow-from': `${mid ? (i / mid) * 50 : 50}%` } as CSSProperties}
              >
                <button
                  disabled={!usable}
                  aria-expanded={open}
                  onMouseEnter={() => s.preview(c.cardId)}
                  onFocus={() => s.preview(c.cardId)}
                  onBlur={() => s.preview(null)}
                  onClick={(e) => {
                    if (e.detail === 2) return play(c.uid);
                    setPicked(c.uid);
                    sfx.click();
                  }}
                  className="block w-full rounded"
                  title={locked ? 'Locked by the Tax Collector' : undefined}
                >
                  <CardView cardId={c.cardId} finish={c.finish} dim={aiming && !affordable && !locked} locked={locked} selected={open || active} />
                </button>
                {open && (
                  <div className="absolute bottom-full left-16 flex -translate-x-1/2 gap-1 pb-1.5 phone:bottom-auto phone:left-auto phone:right-full phone:top-1/2 phone:-translate-y-1/2 phone:translate-x-0 phone:flex-col phone:pb-0 phone:pr-1.5">
                    <button className="stub stub-play" disabled={!affordable} onClick={() => play(c.uid)}>
                      {affordable ? 'Play' : 'No chalk'}
                    </button>
                    <button
                      className="stub"
                      disabled={!held}
                      title={held ? 'The next shot draws a new card' : 'Drawn this shot. You can discard it on the next one'}
                      onClick={() => {
                        if (s.throwAway(c.uid)) sfx.card(0.75);
                      }}
                    >
                      Discard
                    </button>
                  </div>
                )}
              </div>
            );
          })}
          {s.hand.length === 0 && <div className="flex h-36 items-center text-[13px] text-fg-3">No cards in hand</div>}
        </div>
      </div>

      {/* Right: spin, combo list and clear */}
      <div className="flex w-48 shrink-0 flex-col justify-between max-[1100px]:w-44 phone:contents">
        <SpinControl />
        <ComboBoard />
        <button
          disabled={!aiming || s.played.length === 0}
          onClick={() => {
            s.clear();
            sfx.click();
          }}
          className="btn btn-secondary w-full phone:hidden"
        >
          Take cards back
        </button>
      </div>
    </footer>
  );
}

function Count({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <div className="text-[12px] text-fg-3">{label}</div>
      <div className="font-display text-[28px] leading-none">{value}</div>
    </div>
  );
}

/** A cube of cue chalk: one per point of Chalk this shot. */
function ChalkCube({ full }: { full: boolean }) {
  return (
    <span
      className="relative block h-6 w-6 rounded"
      style={
        full
          ? { background: '#4b8ec2', boxShadow: 'inset 0 -3px 0 rgba(0,0,0,0.22), inset 0 1px 0 rgba(255,255,255,0.3)' }
          : { border: '1px dashed rgba(75,142,194,0.45)' }
      }
    >
      {full && <span className="absolute inset-[6px] rounded-full bg-[#2f6a98]" />}
    </span>
  );
}

/** The wooden triangle with its balls. */
export function RackIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden>
      <path d="M12 2.5 22.5 21H1.5z" fill="none" stroke="#e0b871" strokeWidth="2.6" strokeLinejoin="round" />
      <g fill="#f6e3bf">
        <circle cx="12" cy="10.5" r="2" />
        <circle cx="9.5" cy="15" r="2" />
        <circle cx="14.5" cy="15" r="2" />
      </g>
    </svg>
  );
}
