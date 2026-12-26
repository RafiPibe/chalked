import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { useShallow } from 'zustand/shallow';
import { sfx } from '../game/audio';
import { CARD_BY_ID, cardCost, finishName } from '../game/content';
import { engine } from '../game/engine';
import { mine, playsBlank, useGameStore } from '../store/gameStore';
import { pageStep, TAP, touch } from '../viewport';
import { CardView } from './CardView';
import { ComboBoard } from './ComboBoard';
import { ClassicDock } from './Duel';
import { SpinControl } from './SpinControl';
import { WuxiaDock } from './Wuxia';

const DEAL_MS = 110; // between two cards
const SHOOT = touch ? 'Drag on the table to aim, then pull the bar to shoot' : 'Pull back to shoot';
/** Where a card was as it left the hand or came back to it. */
const leftFrom = new Map<string, DOMRect>();

/** Carry a card over from where it just was. `tuck` is how far (in px) it then slides back under the bar. */
function carry(uid: string, el: HTMLElement, tuck = { x: 0, y: 0 }) {
  const a = leftFrom.get(uid);
  leftFrom.delete(uid);
  if (!a || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const b = el.getBoundingClientRect();
  const { x, y } = pageStep(a.left + a.width / 2 - (b.left + b.width / 2), a.top + a.height / 2 - (b.top + b.height / 2));
  const k = a.width / b.width;
  el.animate(
    [
      { transform: `translate(${x}px, ${y}px) scale(${k})`, easing: 'cubic-bezier(0.3,0,0.2,1)' },
      { transform: `translate(${x * 0.45 + tuck.x}px, ${y * 0.45 + tuck.y}px) scale(${Math.max(1, k) * 1.18}) rotate(-9deg)`, offset: 0.4, easing: 'cubic-bezier(0.3,0,0.2,1)' },
      { transform: `translate(${tuck.x}px, ${tuck.y}px)`, offset: 0.75, easing: 'ease-in-out' },
      { transform: 'none' },
    ],
    CARRY_MS,
  );
}
const CARRY_MS = 560;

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
      runBalls: st.runBalls,
      tempOverrides: st.tempOverrides,
      tableIds: st.tableIds,
      play: st.playCard,
      throwAway: st.discardCard,
      clear: st.clearPlayed,
      preview: st.setPreviewCard,
      inspector: st.toggleInspector,
    })),
  );
  const [picked, setPicked] = useState<string | null>(null);
  const slots = useRef(new Map<string, HTMLElement>());
  const tapped = useRef({ uid: '', at: 0 });
  const before = useRef({ rack: -1, uids: new Set<string>() });

  // Deal in whatever was not in the hand before. A card taken back from this shot never left, a new rack deals everything.
  useLayoutEffect(() => {
    const had = s.newRack && before.current.rack !== s.rack ? new Set() : before.current.uids;
    before.current = { rack: s.rack, uids: new Set([...s.hand, ...s.played].map((c) => c.uid)) };
    s.hand.forEach((c) => leftFrom.has(c.uid) && slots.current.has(c.uid) && carry(c.uid, slots.current.get(c.uid)!));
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
  if (s.mode === 'wuxia') return <WuxiaDock />;
  const play = (uid: string) => {
    const from = slots.current.get(uid)!.getBoundingClientRect();
    if (!s.play(uid)) return;
    leftFrom.set(uid, from);
    setPicked(null);
    sfx.chalkBrush();
    engine?.cardPuff();
  };
  const aiming = s.phase === 'AIMING' && s.turn === 'you';
  const pips = Math.max(3, s.chalk);

  return (
    <footer className="relative z-10 flex h-52 shrink-0 items-stretch gap-8 border-t border-line bg-base px-6 py-4 max-[1100px]:gap-4 max-[1100px]:px-4 phone:h-full phone:w-[108px] phone:flex-row phone:flex-wrap phone:content-start phone:justify-between phone:gap-x-0 phone:gap-y-2 phone:border-l phone:border-t-0 phone:p-2">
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
        <div data-tour="chalk" className="w-fit phone:order-2 phone:flex phone:h-14 phone:items-center">
          <div className="mb-2 text-[12px] text-fg-3 phone:sr-only">
            Chalk <span className="tabular-nums text-fg-2">{s.chalk}</span>
          </div>
          <div className={`flex flex-wrap gap-2 phone:grid phone:grid-flow-col phone:gap-0.5 ${pips > 6 ? 'phone:grid-rows-4 phone:[zoom:0.5]' : 'phone:grid-rows-3 phone:[zoom:0.66]'}`} aria-label={`${s.chalk} chalk`}>
            {Array.from({ length: pips }, (_, i) => (
              <ChalkCube key={i} full={i < s.chalk} />
            ))}
          </div>
        </div>
      </div>

      {/* Centre: played cards and hand */}
      <div className="flex min-w-0 flex-1 flex-col items-center phone:order-3 phone:h-[calc(var(--app-h)-124px)] phone:flex-none phone:basis-full">
        <div className="flex h-6 items-center text-[12px] text-fg-3 phone:hidden">
          {aiming && (s.hand.length ? `${TAP} a card to play or discard it, double-${TAP.toLowerCase()} to play. ${SHOOT}` : SHOOT)}
        </div>
        <div className="mt-2 flex w-full items-end justify-center phone:mt-0 phone:min-h-0 phone:flex-1 phone:flex-col phone:items-center" onMouseLeave={() => s.preview(null)}>
          {/* slots shrink when space is tight, so cards fan over each other instead of running off */}
          {s.hand.map((c, i) => {
            const locked = c.uid === s.locked;
            const affordable = cardCost(c) <= s.chalk;
            const active = s.targeting?.uid === c.uid;
            const usable = aiming && !locked && !s.targeting;
            const open = usable && picked === c.uid;
            const blank = open && playsBlank(c.cardId, s, s.tableIds);
            const held = s.heldSince?.some((h) => h.uid === c.uid);
            const mid = (s.hand.length - 1) / 2;
            return (
              <div
                key={c.uid}
                data-tour="cards"
                ref={(el) => {
                  if (el) slots.current.set(c.uid, el);
                  else slots.current.delete(c.uid);
                }}
                className={`card-peek hand-slot relative w-[132px] min-w-0 transition-[translate] duration-150 ease-out last:min-w-32 hover:z-10 focus-within:z-10 phone:h-[104px] phone:min-h-0 phone:w-[92px] phone:last:min-h-[104px] phone:last:min-w-0 ${usable ? 'hover:-translate-y-2' : ''} ${open || active ? 'picked z-20 -translate-y-2' : ''} ${active ? 'waiting' : ''}`}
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
                    // phones do not count taps, so time them here
                    const twice = tapped.current.uid === c.uid && e.timeStamp - tapped.current.at < 450;
                    tapped.current = { uid: c.uid, at: e.timeStamp };
                    if (twice) return play(c.uid);
                    setPicked(c.uid);
                    sfx.click();
                  }}
                  className="block w-full rounded"
                  title={locked ? 'Locked by the Tax Collector' : undefined}
                >
                  <CardView cardId={c.cardId} finish={c.finish} dim={aiming && !affordable && !locked} locked={locked} selected={open || active} />
                </button>
                {open && (
                  <div data-tour="cards" className="absolute bottom-full left-16 flex -translate-x-1/2 gap-1 pb-1.5 phone:bottom-auto phone:left-auto phone:right-full phone:top-1/2 phone:-translate-y-1/2 phone:translate-x-0 phone:flex-col phone:pb-0 phone:pr-1.5">
                    <button className="stub stub-play" disabled={!affordable} title={blank ? `${s.played.some((p) => p.cardId === c.cardId) && CARD_BY_ID[c.cardId].archetype !== 'transform' ? 'One is on this shot already, a second adds nothing' : 'No ball left for it to change'}. A finish on it still counts` : undefined} onClick={() => play(c.uid)}>
                      {!affordable ? 'No chalk' : blank ? 'Play blank' : 'Play'}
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
          {s.hand.length === 0 && <EmptyBook />}
        </div>
      </div>

      {/* Right: spin, combo list and clear */}
      <div className="flex w-48 shrink-0 flex-col justify-between max-[1100px]:w-44 phone:contents">
        <SpinControl />
        <ComboBoard />
        <button
          disabled={!aiming || s.played.length === 0}
          onClick={() => {
            for (const el of document.querySelectorAll<HTMLElement>('[data-played]')) leftFrom.set(el.dataset.played!, el.getBoundingClientRect());
            s.clear();
            sfx.click();
          }}
          className="plaque w-full phone:hidden!"
        >
          Take cards back
        </button>
      </div>
    </footer>
  );
}

/**
 * The cards on this shot, in a pile sunk into the corner beside the table.
 * Hovering or tapping fans them out, and then a click on one takes it back.
 */
export function PlayedCards() {
  const s = useGameStore(useShallow((st) => ({ played: st.turn === 'you' && st.phase !== 'MENU' ? st.played : NONE, aiming: st.phase === 'AIMING', picking: !!st.targeting && st.targeting.kind !== 'choice', unplay: st.unplayCard })));
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    for (const el of box.current?.querySelectorAll<HTMLElement>('[data-played]') ?? []) {
      if (!leftFrom.has(el.dataset.played!)) continue;
      carry(el.dataset.played!, el, open ? undefined : { x: -30, y: -52 });
      // over the dock on the way, behind it at the end
      box.current!.animate([{ zIndex: 50 }, { zIndex: 50 }], CARRY_MS * 0.75);
    }
  }, [s.played, open]);
  useEffect(() => {
    if (!s.played.length) setOpen(false);
  }, [s.played]);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener('pointerdown', away);
    return () => window.removeEventListener('pointerdown', away);
  }, [open]);
  if (!s.played.length) return null;
  return (
    <div
      ref={box}
      className={`played ${open ? 'played-open' : ''} ${s.picking ? 'played-away' : ''}`}
      role="group"
      aria-label="Cards on this shot"
      style={{ '--n': s.played.length } as CSSProperties}
      onPointerEnter={(e) => e.pointerType === 'mouse' && setOpen(true)}
      onPointerLeave={(e) => e.pointerType === 'mouse' && setOpen(false)}
      onFocus={(e) => e.target.matches(':focus-visible') && setOpen(true)}
    >
      {open && s.aiming && <p className="played-note tape">{TAP} a card to take it back</p>}
      {s.played.map((p, i) => (
        <button
          key={p.uid}
          data-played={p.uid}
          disabled={!s.aiming}
          aria-label={`Take back ${finishName(CARD_BY_ID[p.cardId].name, p.finish)}`}
          style={{ '--k': s.played.length - 1 - i } as CSSProperties}
          onClick={(e) => {
            if (!open) return setOpen(true);
            leftFrom.set(p.uid, e.currentTarget.getBoundingClientRect());
            s.unplay(p.uid);
            sfx.card(0.8);
          }}
        >
          <CardView cardId={p.cardId} finish={p.finish} />
          {p.choice && <span className="played-choice tape">{p.choice === 'solid' ? 'Solids' : 'Stripes'}</span>}
        </button>
      ))}
    </div>
  );
}
const NONE: never[] = [];

function Count({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <div className="text-[12px] text-fg-3">{label}</div>
      <div className="font-display text-[28px] leading-none">{value}</div>
    </div>
  );
}

/** No cards left: they are matchbooks, so this one has every match torn out but the last, still smoking. */
function EmptyBook() {
  return (
    <div className="empty-book rise-in" role="img" aria-label="No cards in hand">
      <svg viewBox="0 0 128 144" className="absolute inset-0 h-full w-full" aria-hidden>
        <rect width="128" height="144" rx="4" fill="#cfb27a" />
        <path d="M0 50h128v3H0z" fill="#8a6a38" opacity="0.35" />
        {/* torn stubs, then the burnt one */}
        <path d="M10 116V97l4 3 5-6v22zM23 116V92l5 4 4-3v23zM36 116v-15l4-5 5 4v16zM49 116V94l4 5 5-3v20zM62 116V99l5-5 4 4v18zM75 116V95l4 2 5-4v23zM110 116V98l4-4 5 5v17z" fill="#efe0bf" stroke="#9c7c48" strokeWidth="0.8" />
        <path d="M92 116V74q0-7 4-12l7 4q-3 4-2 9v41z" fill="#efe0bf" stroke="#9c7c48" strokeWidth="0.8" />
        <path d="M92 84V74q0-7 4-12l7 4q-3 4-2 9v6l-4-2z" fill="#3b2a1c" />
        <ellipse cx="101" cy="61" rx="5.5" ry="7" transform="rotate(32 101 61)" fill="#17110d" />
        <circle cx="102" cy="59" r="2.2" fill="#ff7a2e" />
        <path d="M0 112h128v28q0 4-4 4H4q-4 0-4-4z" fill="#7a1f1d" />
        <path d="M0 127h128v9H0z" fill="#2b1512" />
        <path d="M52 119.500h24" stroke="#d9dde0" strokeWidth="2.400" strokeLinecap="round" />
      </svg>
      <p className="inked empty-book-text" aria-hidden>
        Fresh
        <br />
        out
      </p>
      <span className="smoke" aria-hidden />
      <span className="smoke smoke-late" aria-hidden />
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
