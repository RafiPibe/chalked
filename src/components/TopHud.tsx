import { useEffect, useState } from 'react';
import { useShallow } from 'zustand/shallow';
import { setMuted, sfx } from '../game/audio';
import { MAX_RELICS } from '../game/config';
import { BOSS_BY_ID, RELIC_BY_ID } from '../game/content';
import { nextTargetNumbers, runStepBonus } from '../game/scoring';
import type { RunStreakState } from '../game/types';
import { bridgeActive, canSellRelic, globalRack, relicSellPrice, useGameStore, venueName } from '../store/gameStore';

type Pending = { kind: 'sell'; slot: number } | { kind: 'quit' } | null;

export function TopHud() {
  const s = useGameStore(
    useShallow((st) => ({
      phase: st.phase,
      venueIndex: st.venueIndex,
      rackIndex: st.rackIndex,
      target: st.targetScore,
      score: st.currentScore,
      shots: st.shotsLeft,
      chips: st.chips,
      relics: st.relics,
      boss: st.activeBoss,
      muted: st.muted,
      flash: st.flashRelic,
      streak: st.rackRunStreak,
      bridge: bridgeActive(st),
      sell: st.sellRelic,
      selling: canSellRelic(st),
      toggleMute: st.toggleMute,
      quit: st.quitToMenu,
    })),
  );
  const [pending, setPending] = useState<Pending>(null);

  useEffect(() => setMuted(s.muted), [s.muted]);
  useEffect(() => setPending(null), [s.phase]);
  if (s.phase === 'MENU') return null;

  const pct = Math.min(1, s.score / s.target);
  const boss = s.boss ? BOSS_BY_ID[s.boss] : null;
  const selling = s.selling;

  return (
    <header className="relative z-40 flex h-16 shrink-0 items-center gap-6 border-b border-line bg-base px-6">
      {/* Relic rack */}
      <div className="flex items-center gap-2">
        {Array.from({ length: MAX_RELICS }, (_, i) => {
          const id = s.relics[i];
          const def = id ? RELIC_BY_ID[id] : null;
          const lit = s.flash === i;
          return (
            <div key={i} className="group relative">
              <button
                disabled={!def || !selling}
                onClick={() => def && setPending({ kind: 'sell', slot: i })}
                aria-label={def ? def.name : 'Empty relic slot'}
                className={`flex h-10 w-10 items-center justify-center rounded-lg border font-display text-lg leading-none transition-colors duration-150 disabled:cursor-default ${
                  def ? (lit ? 'border-chalk bg-raised text-chalk' : 'border-line bg-card text-fg-2') : 'border-dashed border-line text-fg-3'
                } ${selling && def ? 'hover:border-neg hover:text-fg' : ''}`}
              >
                {def?.glyph}
              </button>
              {def && pending?.kind !== 'sell' && (
                <div className="pointer-events-none absolute left-0 top-12 z-50 w-60 rounded-xl border border-line bg-card p-3 opacity-0 shadow-[0_8px_24px_rgba(0,0,0,0.45)] transition-opacity duration-150 group-hover:opacity-100">
                  <div className="text-[14px] font-medium">{def.name}</div>
                  <p className="mt-1 text-[13px] leading-5 text-fg-2">{def.text}</p>
                  {selling && <p className="mt-2 text-[12px] text-fg-3">Click to sell for ${relicSellPrice(def.id)}</p>}
                </div>
              )}
              {pending?.kind === 'sell' && pending.slot === i && def && (
                <Confirm
                  text={`Sell ${def.name} for $${relicSellPrice(def.id)}`}
                  action="Sell"
                  onYes={() => {
                    s.sell(i);
                    sfx.kaching();
                    setPending(null);
                  }}
                  onNo={() => setPending(null)}
                />
              )}
            </div>
          );
        })}
      </div>

      {/* Scoreboard */}
      <div className="w-44">
        <div className="text-[13px] text-fg-2">
          {venueName(s.venueIndex)} · Rack {s.rackIndex + 1} of 3
        </div>
        <div className="flex items-baseline gap-2 tabular-nums">
          <span id="hud-score" className="font-display text-[32px] leading-none">{s.score.toLocaleString()}</span>
          <span className="text-[13px] text-fg-3">of {s.target.toLocaleString()}</span>
        </div>
        <div className="mt-1 h-0.5 w-full overflow-hidden rounded-full bg-raised">
          <div className="h-full bg-chalk transition-transform duration-300" style={{ transform: `scaleX(${pct})`, transformOrigin: 'left' }} />
        </div>
      </div>

      <Stat label="Shots" value={s.shots} warn={s.shots <= 2} />
      <Stat label="Chips" value={`$${s.chips}`} />
      <Stat label="Rack" value={`${globalRack(s)}/12`} />

      {boss && (
        <div title={boss.text} className="max-w-56">
          <div className="flex items-center gap-2 text-[12px] text-fg-3">
            <span className="h-1.5 w-1.5 rounded-full bg-neg" />
            Boss table
          </div>
          <div className="text-[14px] font-medium leading-5">{boss.name}</div>
          <div className="truncate text-[12px] text-fg-2">{boss.text}</div>
        </div>
      )}

      <div className="flex-1" />
      <StreakTracker streak={s.streak} bridge={s.bridge} />

      <div className="flex items-center gap-2">
        <button onClick={s.toggleMute} className="btn btn-secondary btn-sm w-8 px-0" aria-label={s.muted ? 'Unmute' : 'Mute'} title={s.muted ? 'Unmute' : 'Mute'}>
          <SpeakerIcon muted={s.muted} />
        </button>
        <div className="relative">
          <button onClick={() => setPending({ kind: 'quit' })} className="btn btn-secondary btn-sm">
            Menu
          </button>
          {pending?.kind === 'quit' && (
            <Confirm
              align="right"
              text="Abandon this run? Your best score is kept"
              action="Abandon"
              onYes={() => {
                setPending(null);
                s.quit();
              }}
              onNo={() => setPending(null)}
            />
          )}
        </div>
      </div>
    </header>
  );
}

function Confirm({ text, action, onYes, onNo, align = 'left' }: { text: string; action: string; onYes: () => void; onNo: () => void; align?: 'left' | 'right' }) {
  return (
    <div className={`surface rise-in absolute top-12 z-50 w-60 rounded-xl p-3 shadow-[0_8px_24px_rgba(0,0,0,0.45)] ${align === 'right' ? 'right-0' : 'left-0'}`}>
      <p className="text-[13px] leading-5 text-fg">{text}</p>
      <div className="mt-3 flex justify-end gap-2">
        <button onClick={onNo} className="btn btn-secondary btn-sm">
          Keep
        </button>
        <button onClick={onYes} className="btn btn-sm bg-neg text-ink hover:brightness-110">
          {action}
        </button>
      </div>
    </div>
  );
}

function Stat({ label, value, warn }: { label: string; value: string | number; warn?: boolean }) {
  return (
    <div>
      <div className="text-[12px] text-fg-3">{label}</div>
      <div className={`font-display text-[28px] leading-none tabular-nums ${warn ? 'text-neg' : 'text-fg'}`}>{value}</div>
    </div>
  );
}

function StreakTracker({ streak, bridge }: { streak: RunStreakState; bridge: boolean }) {
  const [shown, setShown] = useState(streak.rackRunSequence);
  useEffect(() => {
    if (streak.rackRunSequence.length) setShown(streak.rackRunSequence);
  }, [streak.rackRunSequence]);
  const idle = streak.rackRunSequence.length === 0;
  const seq = shown.slice(-5);
  const nexts = nextTargetNumbers(streak, bridge);
  const nextLen = streak.rackRunSequence.length + 1;
  return (
    <div
      className={`flex h-10 items-center gap-2 rounded-lg border px-3 transition-[opacity,border-color] duration-300 ${idle ? 'border-line opacity-50' : 'border-amber/40 opacity-100'}`}
      title="Run streak: pot consecutive numbers (1 → 2 → 3) for escalating mult"
    >
      <span className="text-[13px] font-medium text-amber">Run</span>
      {idle ? (
        <span className="text-[13px] text-fg-3">Pot any ball to start</span>
      ) : (
        <>
          {shown.length > seq.length && <span className="text-fg-3">…</span>}
          {seq.map((b, i) => (
            <span key={i} className="flex items-center gap-1">
              {i > 0 && <span className="text-fg-3">→</span>}
              <span className="flex h-6 min-w-6 items-center justify-center rounded border border-line bg-raised px-1 text-[13px] font-medium tabular-nums">{b.number}</span>
            </span>
          ))}
          {nexts.length > 0 && (
            <span className="ml-1 text-[13px] text-fg-2">
              Next <span className="font-medium text-amber tabular-nums">{nexts.length > 1 ? `${nexts[0]}–${nexts.at(-1)}` : nexts[0]}</span>{' '}
              <span className="text-fg-3 tabular-nums">+{runStepBonus(nextLen).toFixed(1)}×</span>
            </span>
          )}
        </>
      )}
    </div>
  );
}

function SpeakerIcon({ muted }: { muted: boolean }) {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M11 5 6 9H2v6h4l5 4V5z" />
      {muted ? <path d="m23 9-6 6M17 9l6 6" /> : <path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14" />}
    </svg>
  );
}
