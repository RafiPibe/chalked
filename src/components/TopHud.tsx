import { useEffect, useState } from 'react';
import { useShallow } from 'zustand/shallow';
import { setMuted } from '../game/audio';
import { BOSS_BY_ID } from '../game/content';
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
      boss: st.activeBoss,
      muted: st.muted,
      streak: st.rackRunStreak,
      bridge: bridgeActive(st),
      toggleMute: st.toggleMute,
      quit: st.quitToMenu,
    })),
  );
  const [quitting, setQuitting] = useState(false);

  useEffect(() => setMuted(s.muted), [s.muted]);
  useEffect(() => setQuitting(false), [s.phase]);
  if (s.phase === 'MENU') return null;

  const pct = Math.min(1, s.score / s.target);
  const boss = s.boss ? BOSS_BY_ID[s.boss] : null;

  return (
    <header className="relative z-40 flex h-16 shrink-0 items-center gap-6 border-b border-line bg-base px-6 max-[1100px]:gap-4 max-[1100px]:px-4">
      {/* Scoreboard */}
      <div className="min-w-44 shrink-0 whitespace-nowrap">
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

      {/* takes the slack, so the boss rule wraps instead of squeezing its neighbours */}
      <div className="min-w-0 flex-1">
        {boss && (
          <div title={boss.text}>
            <div className="flex items-center gap-2 truncate text-[14px] font-medium leading-5">
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-neg" />
              {boss.name}
            </div>
            <div className="line-clamp-2 text-[12px] leading-4 text-fg-2">{boss.text}</div>
          </div>
        )}
      </div>
      <StreakTracker streak={s.streak} bridge={s.bridge} />

      <div className="flex items-center gap-2">
        <button onClick={s.toggleMute} className="btn btn-secondary btn-sm w-8 px-0" aria-label={s.muted ? 'Unmute' : 'Mute'} title={s.muted ? 'Unmute' : 'Mute'}>
          <SpeakerIcon muted={s.muted} />
        </button>
        <div className="relative">
          <button onClick={() => setQuitting(true)} className="btn btn-secondary btn-sm">
            Menu
          </button>
          {quitting && (
            <Confirm
              text="Abandon this run? Your best score is kept"
              action="Abandon"
              onYes={() => {
                setQuitting(false);
                s.quit();
              }}
              onNo={() => setQuitting(false)}
            />
          )}
        </div>
      </div>
    </header>
  );
}

function Confirm({ text, action, onYes, onNo }: { text: string; action: string; onYes: () => void; onNo: () => void }) {
  return (
    <div className={`surface rise-in absolute right-0 top-12 z-50 w-60 rounded-xl p-3 shadow-[0_8px_24px_rgba(0,0,0,0.45)]`}>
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
      className={`flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border px-3 transition-[opacity,border-color] duration-300 ${idle ? 'border-line opacity-50' : 'border-amber/40 opacity-100'}`}
      title="Run streak: pot consecutive numbers (1 → 2 → 3) for escalating mult"
    >
      <span className="text-[13px] font-medium text-amber">Run</span>
      {idle ? (
        <span className="text-[13px] text-fg-3">Pot any ball</span>
      ) : (
        <>
          {shown.length > 2 && <span className={`text-fg-3 ${shown.length > seq.length ? '' : 'min-[1101px]:hidden'}`}>…</span>}
          {seq.map((b, i) => (
            <span key={i} className={`flex items-center gap-1 ${i < seq.length - 2 ? 'max-[1100px]:hidden' : ''}`}>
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
