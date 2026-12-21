import { useEffect, useState } from 'react';
import { useShallow } from 'zustand/shallow';
import { setMuted, sfx } from '../game/audio';
import { MAX_RELICS } from '../game/config';
import { BOSS_BY_ID, RELIC_BY_ID } from '../game/content';
import { nextTargetNumbers, runStepBonus } from '../game/scoring';
import type { RunStreakState } from '../game/types';
import { bridgeActive, globalRack, useGameStore, venueName } from '../store/gameStore';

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
      toggleMute: st.toggleMute,
      quit: st.quitToMenu,
    })),
  );

  useEffect(() => setMuted(s.muted), [s.muted]);
  if (s.phase === 'MENU') return null;

  const pct = Math.min(1, s.score / s.target);
  const boss = s.boss ? BOSS_BY_ID[s.boss] : null;
  const selling = s.phase === 'SHOP';

  return (
    <header className="panel relative z-40 flex h-[76px] shrink-0 items-center gap-4 border-x-0 border-t-0 px-4">
      {/* Relic rack */}
      <div className="flex items-center gap-1.5">
        {Array.from({ length: MAX_RELICS }, (_, i) => {
          const id = s.relics[i];
          const def = id ? RELIC_BY_ID[id] : null;
          return (
            <button
              key={`${i}-${s.flash === i ? 'f' : ''}`}
              disabled={!def || !selling}
              onClick={() => {
                if (!def) return;
                if (window.confirm(`Sell ${def.name} for $${Math.floor(def.price / 2)}?`)) {
                  s.sell(i);
                  sfx.click();
                }
              }}
              title={def ? `${def.name}: ${def.text}${selling ? ` (click to sell for $${Math.floor(def.price / 2)})` : ''}` : 'Empty relic slot'}
              className={`group relative flex h-12 w-12 flex-col items-center justify-center rounded-[3px] border text-center transition ${
                def ? 'border-brass/60 bg-gradient-to-b from-[#4a3018] to-[#24160b] disabled:cursor-default' : 'border-dashed border-ivory/15 bg-black/20'
              } ${s.flash === i ? 'relic-flash' : ''} ${selling && def ? 'hover:border-ember' : ''}`}
              style={{ cursor: selling && def ? 'pointer' : 'default' }}
            >
              {def && (
                <>
                  <span className="font-display text-lg leading-none text-brass">{def.glyph}</span>
                  <span className="mt-0.5 w-full truncate px-0.5 text-[9px] leading-none text-ivory/60">{def.name}</span>
                  {selling && <span className="absolute -bottom-1.5 rounded-sm bg-ember px-1 text-[9px] font-bold leading-tight text-ink opacity-0 group-hover:opacity-100">SELL ${Math.floor(def.price / 2)}</span>}
                </>
              )}
            </button>
          );
        })}
      </div>

      <div className="h-10 w-px bg-brass/20" />

      {/* Venue + target */}
      <div className="min-w-[150px]">
        <div className="text-[11px] uppercase tracking-[0.14em] text-ivory/50">
          {venueName(s.venueIndex)} · Rack {s.rackIndex + 1}/3
        </div>
        <div className="flex items-baseline gap-1.5 tabular-nums">
          <span className="font-display text-3xl leading-none tracking-wide text-ivory">{s.score.toLocaleString()}</span>
          <span className="text-sm text-ivory/50">/ {s.target.toLocaleString()}</span>
        </div>
        <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-black/40">
          <div className="h-full bg-amber transition-[width] duration-300" style={{ width: `${pct * 100}%` }} />
        </div>
      </div>

      <Stat label="Shots" value={s.shots} warn={s.shots <= 2} />
      <Stat label="Chips" value={`$${s.chips}`} gold />
      <Stat label="Rack" value={`${globalRack(s)}/12`} />

      {boss && (
        <div title={boss.text} className="rounded-sm border border-ember/60 bg-ember/10 px-2 py-1">
          <div className="text-[10px] uppercase tracking-[0.14em] text-ember">Boss Table</div>
          <div className="font-display text-lg leading-none tracking-wide text-ivory">{boss.name}</div>
          <div className="max-w-[170px] truncate text-[11px] text-ivory/60">{boss.text}</div>
        </div>
      )}

      <div className="flex-1" />
      <StreakPill streak={s.streak} bridge={s.bridge} />

      <button onClick={s.toggleMute} className="ghost-btn h-9 rounded-sm px-2 text-sm" title={s.muted ? 'Unmute' : 'Mute'} aria-label={s.muted ? 'Unmute' : 'Mute'}>
        <SpeakerIcon muted={s.muted} />
      </button>
      <button
        onClick={() => {
          if (window.confirm('Abandon this run? Your best score is kept.')) s.quit();
        }}
        className="ghost-btn h-9 rounded-sm px-2 text-sm"
      >
        Menu
      </button>
    </header>
  );
}

function Stat({ label, value, warn, gold }: { label: string; value: string | number; warn?: boolean; gold?: boolean }) {
  return (
    <div className="text-center">
      <div className="text-[11px] uppercase tracking-[0.14em] text-ivory/50">{label}</div>
      <div className={`font-display text-3xl leading-none tracking-wide tabular-nums ${warn ? 'text-ember' : gold ? 'text-[#e8c35a]' : 'text-ivory'}`}>{value}</div>
    </div>
  );
}

function StreakPill({ streak, bridge }: { streak: RunStreakState; bridge: boolean }) {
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
      className={`flex h-10 items-center gap-1.5 rounded-full border px-3 transition-opacity duration-500 ${idle ? 'border-ivory/10 opacity-35' : 'border-amber/60 bg-amber/10 opacity-100'}`}
      title="Run Streak: pot consecutive numbers (1 → 2 → 3) for escalating mult"
    >
      <span className="font-display text-lg tracking-wide text-amber">RUN</span>
      {idle ? (
        <span className="text-sm text-ivory/60">pot any ball to start</span>
      ) : (
        <>
          {shown.length > seq.length && <span className="text-ivory/50">…</span>}
          {seq.map((b, i) => (
            <span key={i} className="flex items-center gap-1">
              {i > 0 && <span className="text-ivory/40">→</span>}
              <span className="rounded-sm border border-amber/50 bg-black/30 px-1.5 text-sm font-semibold tabular-nums">{b.number}</span>
            </span>
          ))}
          {nexts.length > 0 && (
            <span className="ml-1 text-sm text-ivory/80">
              → Next: <span className="font-semibold text-amber">{nexts.length > 1 ? `${nexts[0]}–${nexts.at(-1)}` : nexts[0]}</span>{' '}
              <span className="text-ivory/60">(+{runStepBonus(nextLen).toFixed(1)}×)</span>
            </span>
          )}
        </>
      )}
    </div>
  );
}

function SpeakerIcon({ muted }: { muted: boolean }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M11 5 6 9H2v6h4l5 4V5z" />
      {muted ? <path d="m23 9-6 6M17 9l6 6" /> : <path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14" />}
    </svg>
  );
}
