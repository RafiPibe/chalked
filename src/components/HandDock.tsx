import { useShallow } from 'zustand/shallow';
import { sfx } from '../game/audio';
import { CARD_BY_ID, cardCost, FINISH_BY_ID, finishName } from '../game/content';
import { engine } from '../game/engine';
import { useGameStore } from '../store/gameStore';
import { CardView } from './CardView';
import { SpinControl } from './SpinControl';

export function HandDock() {
  const s = useGameStore(
    useShallow((st) => ({
      phase: st.phase,
      hand: st.hand,
      deck: st.deck.length,
      discard: st.discard.length,
      played: st.played,
      chalk: st.chalk,
      locked: st.lockedCardUid,
      targeting: st.targeting,
      play: st.playCard,
      unplay: st.unplayCard,
      clear: st.clearPlayed,
      preview: st.setPreviewCard,
      inspector: st.toggleInspector,
    })),
  );
  if (s.phase === 'MENU') return null;
  const aiming = s.phase === 'AIMING';
  const pips = Math.max(3, s.chalk);

  return (
    <footer className="relative z-10 flex h-52 shrink-0 items-stretch gap-8 border-t border-line bg-base px-6 py-4 max-[1100px]:gap-4 max-[1100px]:px-4">
      {/* Left: piles and chalk */}
      <div className="flex w-48 shrink-0 flex-col justify-between max-[1100px]:w-36">
        <div className="space-y-2">
          <div className="flex gap-6 tabular-nums">
            <Count label="Deck" value={s.deck} />
            <Count label="Discard" value={s.discard} />
          </div>
          <button onClick={() => s.inspector(true)} className="btn btn-secondary btn-sm">
            <RackIcon />
            Rack inspector
          </button>
        </div>
        <div>
          <div className="mb-2 text-[12px] text-fg-3">
            Chalk <span className="tabular-nums text-fg-2">{s.chalk}</span>
          </div>
          <div className="flex flex-wrap gap-2" aria-label={`${s.chalk} chalk`}>
            {Array.from({ length: pips }, (_, i) => (
              <ChalkCube key={i} full={i < s.chalk} />
            ))}
          </div>
        </div>
      </div>

      {/* Centre: played cards and hand */}
      <div className="flex min-w-0 flex-1 flex-col items-center">
        <div className="flex h-6 items-center gap-2">
          {s.played.length > 0 ? (
            <>
              <span className="text-[12px] text-fg-3">On this shot</span>
              {s.played.map((p) => (
                <button
                  key={p.uid}
                  disabled={!aiming}
                  onClick={() => {
                    s.unplay(p.uid);
                    sfx.click();
                  }}
                  className="flex h-6 items-center gap-1 rounded border border-chalk/50 bg-raised px-2 text-[12px] font-medium transition-colors duration-150 hover:border-neg"
                  title="Unplay: refunds Chalk and reverts its changes"
                >
                  {finishName(CARD_BY_ID[p.cardId].name, p.finish)}
                  {p.choice ? ` (${p.choice === 'solid' ? 'solids' : 'stripes'})` : ''}
                  <span className="text-fg-3">×</span>
                </button>
              ))}
            </>
          ) : (
            <span className="text-[12px] text-fg-3">{aiming ? 'Play cards, then aim and pull back to shoot. Esc cancels' : ''}</span>
          )}
        </div>
        <div className="mt-2 flex w-full items-end justify-center" onMouseLeave={() => s.preview(null)}>
          {/* slots shrink when space is tight, so cards fan over each other instead of running off */}
          {s.hand.map((c, i) => {
            const def = CARD_BY_ID[c.cardId];
            const locked = c.uid === s.locked;
            const affordable = cardCost(c) <= s.chalk;
            const active = s.targeting?.uid === c.uid;
            const playable = aiming && !locked && affordable && !s.targeting;
            const mid = (s.hand.length - 1) / 2;
            return (
              <button
                key={c.uid}
                disabled={!playable}
                onMouseEnter={() => s.preview(c.cardId)}
                onFocus={() => s.preview(c.cardId)}
                onBlur={() => s.preview(null)}
                onClick={() => {
                  if (s.play(c.uid)) {
                    sfx.chalkBrush();
                    engine?.cardPuff();
                  }
                }}
                className={`relative w-[132px] min-w-0 rounded-xl transition-transform duration-150 ease-out last:min-w-32 hover:z-10 ${playable ? 'hover:-translate-y-2' : ''} ${active ? '-translate-y-2' : ''}`}
                style={{ rotate: active ? '0deg' : `${(i - mid) * 1.5}deg` }}
                title={locked ? 'Locked by the Tax Collector' : !affordable ? 'Not enough Chalk' : c.finish ? `${def.text} ${FINISH_BY_ID[c.finish].name}: ${FINISH_BY_ID[c.finish].card}` : def.text}
              >
                <CardView cardId={c.cardId} finish={c.finish} dim={aiming && !affordable && !locked} locked={locked} selected={active} />
              </button>
            );
          })}
          {s.hand.length === 0 && <div className="flex h-36 items-center text-[13px] text-fg-3">No cards in hand</div>}
        </div>
      </div>

      {/* Right: spin and clear */}
      <div className="flex w-48 shrink-0 flex-col justify-between max-[1100px]:w-44">
        <SpinControl />
        <button
          disabled={!aiming || s.played.length === 0}
          onClick={() => {
            s.clear();
            sfx.click();
          }}
          className="btn btn-secondary w-full"
        >
          Clear selected cards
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

function RackIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" aria-hidden>
      <path d="M12 3 21 19H3z" />
      <circle cx="12" cy="13" r="2" />
    </svg>
  );
}
