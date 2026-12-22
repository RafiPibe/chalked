import { useEffect, useState } from 'react';
import { useShallow } from 'zustand/shallow';
import { playMusic, setLevels } from '../game/audio';
import { RACKS_PER_VENUE, VENUES } from '../game/config';
import { BOSS_BY_ID, DEAL_BY_ID, LEVELS } from '../game/content';
import { nextTargetNumbers, runStepBonus } from '../game/scoring';
import type { RunStreakState } from '../game/types';
import { bridgeActive, devils, globalRack, mine, useGameStore, venueName } from '../store/gameStore';
import { PauseMenu } from './Menu';
import { BossIcon } from './RelicIcon';

export function TopHud() {
  const s = useGameStore(
    useShallow((st) => ({
      phase: st.phase,
      venueIndex: st.venueIndex,
      rackIndex: st.rackIndex,
      target: st.targetScore,
      mode: st.mode,
      level: st.level,
      turn: st.turn,
      curse: st.curse,
      devil: devils(st)?.currentScore ?? 0,
      devilShots: devils(st)?.shotsLeft ?? 0,
      score: mine(st).currentScore,
      shots: mine(st).shotsLeft,
      chips: mine(st).chips,
      boss: st.activeBoss,
      intro: st.intro,
      muted: st.muted,
      sound: st.soundVolume,
      music: st.musicVolume,
      streak: mine(st).rackRunStreak,
      bridge: bridgeActive(mine(st)),
      toggleMute: st.toggleMute,
    })),
  );
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => setLevels(s.muted ? 0 : s.sound, s.muted ? 0 : s.music), [s.muted, s.sound, s.music]);
  const tune = s.phase === 'SHOP' ? 'shop' : s.phase === 'MENU' || s.phase === 'GAME_OVER' || s.phase === 'VICTORY' ? null : 'table';
  useEffect(() => playMusic(tune), [tune]);
  if (s.phase === 'MENU') return null;

  const duel = s.mode === 'devil';
  const classic = s.mode === 'classic';
  // against the Devil the bar is a tug of war
  const pct = duel ? (s.score + s.devil ? s.score / (s.score + s.devil) : 0.5) : Math.min(1, s.score / s.target);
  const curse = s.curse ? DEAL_BY_ID[s.curse] : null;
  const boss = s.boss ? BOSS_BY_ID[s.boss] : null;

  return (
    <header className="relative z-40 flex h-16 shrink-0 items-center gap-6 border-b border-line bg-base px-6 max-[1100px]:gap-4 max-[1100px]:px-4 phone:h-full phone:w-[104px] phone:flex-col phone:items-stretch phone:gap-2 phone:border-b-0 phone:border-r phone:p-2">
      {/* Scoreboard */}
      <div className="min-w-44 shrink-0 whitespace-nowrap phone:min-w-0">
        <div className="text-[13px] text-fg-2 phone:whitespace-normal phone:text-[11px] phone:leading-[13px]">
          {classic ? `Classic, ${LEVELS[s.level].toLowerCase()} bot` : `${venueName(s.venueIndex)} · Rack ${s.rackIndex + 1} of 3`}
        </div>
        {classic ? (
          <div className="font-display text-[32px] leading-none phone:text-[24px]">{s.turn === 'you' ? 'Your table' : "The bot's table"}</div>
        ) : duel ? (
          <div className="flex items-baseline justify-between gap-6 tabular-nums phone:mt-1 phone:flex-col phone:gap-0.5">
            {/* the total of a shot flies to whoever took it */}
            <DuelScore name="You" score={s.score} up={s.turn === 'you'} />
            <DuelScore name="Devil" score={s.devil} up={s.turn === 'bot'} devil />
          </div>
        ) : (
          <div className="flex items-baseline gap-2 tabular-nums phone:mt-1 phone:flex-col phone:gap-0">
            <span id="hud-score" className="font-display text-[32px] leading-none">{s.score.toLocaleString()}</span>
            <span className="text-[13px] text-fg-3">of {s.target.toLocaleString()}</span>
          </div>
        )}
        {!classic && (
          <div className={`mt-1 w-full overflow-hidden rounded-full ${duel ? 'h-1 bg-[#ff5a52]' : 'h-0.5 bg-raised'}`}>
            <div className="h-full bg-chalk transition-transform duration-300" style={{ transform: `scaleX(${pct})`, transformOrigin: 'left' }} />
          </div>
        )}
      </div>

      <div className="contents phone:grid phone:grid-cols-2 phone:gap-x-1 phone:gap-y-1">
      {!classic && <Stat label="Shots" value={s.shots} warn={s.shots <= 2} />}
      {duel && <Stat label="His shots" value={s.devilShots} />}
      {!classic && <Stat label="Chips" value={`$${s.chips}`} />}
      <div className="contents phone:hidden">{!classic && <Stat label="Rack" value={s.venueIndex < VENUES.length ? `${globalRack(s)}/${VENUES.length * RACKS_PER_VENUE}` : globalRack(s)} />}</div>
      </div>

      {/* takes the slack, so the boss rule wraps instead of squeezing its neighbours */}
      <div className="flex min-w-0 flex-1 items-center gap-6 phone:min-h-0 phone:flex-col phone:items-stretch phone:gap-1 phone:overflow-hidden">
        {curse && (
          <div title={curse.curse} className="min-w-0">
            <div className="truncate text-[14px] font-medium leading-5 text-[#ff5a52]">{curse.name}</div>
            <div className="line-clamp-2 text-[12px] leading-4 text-fg-2 phone:line-clamp-6 phone:text-[11px] phone:leading-[13px]">{curse.curse}</div>
          </div>
        )}
        {boss && (
          <div title={boss.text} className="min-w-0">
            <div className="flex items-center gap-2 truncate text-[14px] font-medium leading-5 phone:gap-1 phone:whitespace-normal phone:text-[13px] phone:leading-4">
              {/* the big skull lands here when the opening ends */}
              <span id="hud-boss" className={`size-5 shrink-0 text-[#ff5a52] ${s.intro ? 'opacity-0' : 'pop-in'}`}>
                <BossIcon />
              </span>
              <span className="sr-only">Impending doom:</span>
              {boss.name}
            </div>
            <div className="line-clamp-2 text-[12px] leading-4 text-fg-2 phone:line-clamp-6 phone:text-[11px] phone:leading-[13px]">{boss.text}</div>
          </div>
        )}
      </div>
      {!classic && <StreakTracker streak={s.streak} bridge={s.bridge} />}

      <div className="flex items-center gap-2 phone:justify-between phone:gap-1">
        <button onClick={s.toggleMute} className="btn btn-secondary btn-sm w-8 px-0" aria-label={s.muted ? 'Unmute' : 'Mute'} title={s.muted ? 'Unmute' : 'Mute'}>
          <SpeakerIcon muted={s.muted} />
        </button>
        <button onClick={() => setMenuOpen(true)} className="btn btn-secondary btn-sm phone:flex-1 phone:px-0">
          Menu
        </button>
        {menuOpen && <PauseMenu onClose={() => setMenuOpen(false)} />}
      </div>
    </header>
  );
}

function DuelScore({ name, score, up, devil }: { name: string; score: number; up: boolean; devil?: boolean }) {
  return (
    <span className={`flex items-baseline gap-1.5 transition-opacity duration-150 ${up ? '' : 'opacity-60'}`}>
      {devil && <BossIcon className="size-6 self-center text-[#ff5a52]" />}
      <span className={devil ? 'sr-only' : 'text-[13px] text-fg-2'}>{name}</span>
      <span id={up ? 'hud-score' : undefined} className={`font-display text-[32px] leading-none phone:text-[24px] ${devil ? 'text-[#ff5a52]' : ''}`}>{score.toLocaleString()}</span>
    </span>
  );
}

function Stat({ label, value, warn }: { label: string; value: string | number; warn?: boolean }) {
  return (
    <div>
      <div className="text-[12px] text-fg-3 phone:whitespace-nowrap phone:text-[11px]">{label}</div>
      <div className={`font-display text-[28px] leading-none tabular-nums phone:text-[24px] ${warn ? 'text-neg' : 'text-fg'}`}>{value}</div>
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
      className={`flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border px-3 transition-[opacity,border-color] duration-300 phone:h-auto phone:flex-wrap phone:gap-1 phone:px-2 phone:py-1 ${idle ? 'border-line opacity-50 phone:hidden' : 'border-amber/40 opacity-100'}`}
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
            <span className="ml-1 text-[13px] text-fg-2 phone:ml-0 phone:text-[11px]">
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
