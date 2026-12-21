import { useShallow } from 'zustand/shallow';
import { sfx } from '../game/audio';
import { CARD_BY_ID } from '../game/content';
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
    <footer className="panel relative z-10 flex h-[200px] shrink-0 items-stretch gap-4 border-x-0 border-b-0 px-4 pb-2 pt-2.5">
      {/* Left: piles + chalk */}
      <div className="flex w-[190px] shrink-0 flex-col justify-between">
        <div className="flex gap-2">
          <Pile label="Deck" count={s.deck} />
          <Pile label="Discard" count={s.discard} />
          <button onClick={() => s.inspector(true)} className="ghost-btn flex flex-1 flex-col items-center justify-center rounded-[3px] px-1 py-1" title="15-Ball Rack Inspector">
            <RackIcon />
            <span className="mt-0.5 text-[10px] uppercase tracking-[0.12em] text-ivory/60">Rack</span>
          </button>
        </div>
        <div>
          <div className="mb-1 text-[11px] uppercase tracking-[0.14em] text-ivory/50">Chalk</div>
          <div className="flex flex-wrap gap-1.5" aria-label={`${s.chalk} chalk`}>
            {Array.from({ length: pips }, (_, i) => (
              <ChalkCube key={i} full={i < s.chalk} />
            ))}
          </div>
        </div>
      </div>

      {/* Centre: played + hand */}
      <div className="flex min-w-0 flex-1 flex-col items-center">
        <div className="flex h-5 items-center gap-1.5">
          {s.played.length > 0 ? (
            <>
              <span className="text-[11px] uppercase tracking-[0.14em] text-ivory/50">On this shot:</span>
              {s.played.map((p) => (
                <button
                  key={p.uid}
                  disabled={!aiming}
                  onClick={() => {
                    s.unplay(p.uid);
                    sfx.click();
                  }}
                  className="rise-in flex items-center gap-1 rounded-sm border border-chalk/50 bg-chalk/15 px-1.5 text-[12px] font-semibold hover:border-ember hover:bg-ember/15"
                  title="Unplay (refunds Chalk and reverts its changes)"
                >
                  {CARD_BY_ID[p.cardId].name}
                  {p.choice ? ` (${p.choice === 'solid' ? 'Solids' : 'Stripes'})` : ''}
                  <span className="text-ivory/50">×</span>
                </button>
              ))}
            </>
          ) : (
            <span className="text-[12px] text-ivory/35">{aiming ? 'Play cards onto your shot, then aim.' : ''}</span>
          )}
        </div>
        <div className="mt-1 flex items-end justify-center" onMouseLeave={() => s.preview(null)}>
          {s.hand.map((c, i) => {
            const def = CARD_BY_ID[c.cardId];
            const locked = c.uid === s.locked;
            const affordable = def.cost <= s.chalk;
            const active = s.targeting?.uid === c.uid;
            const playable = aiming && !locked && affordable && !s.targeting;
            const mid = (s.hand.length - 1) / 2;
            const rot = (i - mid) * 2.2;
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
                className={`card-deal -mx-1 transition-transform duration-150 ${playable ? 'hover:z-10 hover:-translate-y-3' : ''} ${active ? 'z-10 -translate-y-4' : ''}`}
                style={{ transform: active ? undefined : `rotate(${rot}deg) translateY(${Math.abs(i - mid) * 1.5}px)`, ['--rot' as string]: `${rot}deg`, animationDelay: `${i * 40}ms` }}
                title={locked ? 'Locked by the Tax Collector' : !affordable ? 'Not enough Chalk' : def.text}
              >
                <CardView cardId={c.cardId} dim={aiming && !affordable && !locked} locked={locked} className={active ? 'ring-2 ring-teal' : ''} />
              </button>
            );
          })}
          {s.hand.length === 0 && <div className="flex h-[150px] items-center text-sm text-ivory/40">No cards in hand.</div>}
        </div>
      </div>

      {/* Right: spin + clear */}
      <div className="flex w-[190px] shrink-0 flex-col items-center justify-between">
        <SpinControl />
        <button
          disabled={!aiming || s.played.length === 0}
          onClick={() => {
            s.clear();
            sfx.click();
          }}
          className="ghost-btn w-full rounded-sm py-1.5 text-sm font-semibold"
        >
          Clear Selected Cards
        </button>
      </div>
    </footer>
  );
}

function Pile({ label, count }: { label: string; count: number }) {
  return (
    <div className="flex h-[58px] w-[52px] flex-col items-center justify-center rounded-[3px] border border-brass/40 bg-gradient-to-b from-[#3a2412] to-[#1d1209]">
      <span className="font-display text-2xl leading-none tabular-nums">{count}</span>
      <span className="text-[10px] uppercase tracking-[0.12em] text-ivory/60">{label}</span>
    </div>
  );
}

function ChalkCube({ full }: { full: boolean }) {
  return (
    <span
      className="block h-6 w-6 rounded-[3px]"
      style={
        full
          ? {
              background: 'linear-gradient(145deg, #7fb6e0 0%, #4b8ec2 45%, #2f6a98 100%)',
              boxShadow: 'inset 0 -3px 0 rgba(0,0,0,0.25), inset 0 2px 0 rgba(255,255,255,0.35), 0 2px 4px rgba(0,0,0,0.4)',
            }
          : { border: '1px dashed rgba(75,142,194,0.4)', background: 'rgba(0,0,0,0.2)' }
      }
    >
      {full && <span className="m-[5px] block h-3.5 w-3.5 rounded-full bg-[radial-gradient(circle,rgba(20,40,60,0.45),rgba(20,40,60,0)_70%)]" />}
    </span>
  );
}

function RackIcon() {
  return (
    <svg width="26" height="22" viewBox="0 0 26 22" aria-hidden>
      {[
        [13, 4],
        [9.5, 10],
        [16.5, 10],
        [6, 16],
        [13, 16],
        [20, 16],
      ].map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r="3.2" fill={['#f2c230', '#2457b8', '#d23a2c', '#6c3a9e', '#151515', '#ec7a22'][i]} stroke="#f1e8d4" strokeWidth="0.6" />
      ))}
    </svg>
  );
}
