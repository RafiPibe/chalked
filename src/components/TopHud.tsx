import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useShallow } from 'zustand/shallow';
import { playMusic, setLevels } from '../game/audio';
import { RACKS_PER_VENUE, VENUES } from '../game/config';
import { BOSS_BY_ID, DEAL_BY_ID, LEVELS } from '../game/content';
import { nextTargetNumbers, runStepBonus } from '../game/scoring';
import type { Phase, RunStreakState, ScoringResult, Side } from '../game/types';
import { bridgeActive, devils, globalRack, groupDuel, groupOf, isOnline, mine, ranOut, tourStep, useGameStore, venueName } from '../store/gameStore';
import { Help } from './Help';
import { PauseMenu } from './Menu';
import { BallSwatch } from './BallSwatch';
import { BossIcon } from './RelicIcon';
import { PvpScore } from './Pvp';
import { WuxiaScore } from './Wuxia';

const counting = (s: { phase: Phase; breakdown: ScoringResult | null }) => (s.phase === 'SCORING' ? (s.breakdown?.total ?? 0) : 0);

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
      // points of a shot still being counted stay off the board until its total lands here
      devil: (devils(st)?.currentScore ?? 0) - (st.turn === 'bot' ? counting(st) : 0),
      devilShots: devils(st)?.shotsLeft ?? 0,
      score: mine(st).currentScore - (st.turn === 'you' ? counting(st) : 0),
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
  const [help, setHelp] = useState(false);

  useEffect(() => setLevels(s.muted ? 0 : s.sound, s.muted ? 0 : s.music), [s.muted, s.sound, s.music]);
  const tune = s.phase === 'SHOP' ? 'shop' : s.phase === 'MENU' || s.phase === 'GAME_OVER' || s.phase === 'VICTORY' ? null : 'table';
  useEffect(() => playMusic(tune), [tune]);
  if (s.phase === 'MENU') return null;

  const duel = s.mode === 'devil';
  const classic = s.mode === 'classic';
  const wuxia = s.mode === 'wuxia';
  // against the Devil the bar is a tug of war
  const pct = duel ? (s.score + s.devil ? s.score / (s.score + s.devil) : 0.5) : Math.min(1, s.score / s.target);
  const curse = s.curse ? DEAL_BY_ID[s.curse] : null;
  const boss = s.boss ? BOSS_BY_ID[s.boss] : null;

  return (
    <header className="wood-rail relative z-40 flex h-[76px] shrink-0 items-center gap-4 px-4 max-[1100px]:gap-3 max-[1100px]:px-3 phone:h-full phone:w-[108px] phone:flex-col phone:items-stretch phone:gap-1.5 phone:p-1.5">
      {/* Scoreboard: a slate let into the wood */}
      <div className="score-slate flex shrink-0 items-center gap-6 max-[1100px]:gap-4 phone:flex-col phone:items-stretch phone:gap-1.5">
      {wuxia ? isOnline() ? <PvpScore /> : <WuxiaScore /> : <>
      <div data-tour="shots" className="min-w-48 whitespace-nowrap max-[1100px]:min-w-40 phone:min-w-0">
        <div className="text-[12px] leading-4 text-[#c9cfc8] phone:whitespace-normal phone:text-[11px] phone:leading-[13px]">
          {classic ? `Classic, ${LEVELS[s.level].toLowerCase()} bot` : (
            <>
              {venueName(s.venueIndex)}
              {/* one line less on a phone */}
              <span className="phone:hidden">, rack {s.rackIndex + 1} of 3</span>
              <span className="hidden phone:inline"> {s.rackIndex + 1}/3</span>
            </>
          )}
        </div>
        {classic ? (
          <div className="chalked font-display text-[30px] leading-none phone:text-[22px]">{s.turn === 'you' ? 'Your table' : "The bot's table"}</div>
        ) : duel ? (
          <div className="flex items-baseline justify-between gap-6 tabular-nums phone:mt-1 phone:flex-col phone:gap-0.5">
            {/* the total of a shot flies to whoever took it */}
            <DuelScore name="You" score={s.score} up={s.turn === 'you'} />
            <DuelScore name="Devil" score={s.devil} up={s.turn === 'bot'} devil />
          </div>
        ) : (
          <div className="flex items-baseline gap-2 tabular-nums phone:mt-1 phone:flex-col phone:gap-0">
            <span id="hud-score" className="font-display text-[30px] leading-none"><CountUp value={s.score} /></span>
            <span className="text-[13px] leading-none text-[#c9cfc8]">of {s.target.toLocaleString()}</span>
          </div>
        )}
        {!classic && <Beads pct={pct} duel={duel} />}
      </div>

      <div className="contents phone:grid phone:grid-cols-[1fr_auto] phone:gap-x-1 phone:gap-y-1">
      {!classic && <Stat label="Shots" value={s.shots} warn={s.shots <= 2} tour="shots" />}
      {duel && <Stat label="His shots" value={s.devilShots} />}
      {!classic && <Stat label="Chips" value={`$${s.chips}`} />}
      <div className="contents phone:hidden">{!classic && <Stat label="Rack" value={s.venueIndex < VENUES.length ? `${globalRack(s)}/${VENUES.length * RACKS_PER_VENUE}` : globalRack(s)} />}</div>
      </div>
      </>}
      </div>

      {/* takes the slack, so the boss rule wraps instead of squeezing its neighbours */}
      <div className={`flex min-w-0 flex-1 items-center gap-3 self-stretch phone:min-h-0 phone:flex-col phone:items-stretch phone:justify-center-safe phone:gap-1 phone:overflow-y-auto phone:[scrollbar-width:none] ${curse || boss ? '' : 'diamonds'}`}>
        {curse && (
          <HouseNote name={curse.name} text={curse.curse}>
            <div className="truncate font-display text-[20px] leading-5 text-[#96201a] phone:whitespace-normal phone:text-[17px] phone:leading-4">{curse.name}</div>
            <div className="line-clamp-2 text-[12px] leading-[14px] phone:line-clamp-none phone:text-[11px] phone:leading-[13px]">{curse.curse}</div>
          </HouseNote>
        )}
        {boss && (
          <HouseNote name={boss.name} text={boss.text}>
            <div className="flex items-center gap-1.5 truncate font-display text-[20px] leading-5 phone:gap-1 phone:whitespace-normal phone:text-[17px] phone:leading-4">
              {/* the big skull lands here when the opening ends */}
              <span id="hud-boss" className={`size-5 shrink-0 text-[#96201a] ${s.intro ? 'opacity-0' : 'pop-in'}`}>
                <BossIcon />
              </span>
              <span className="sr-only">Impending doom:</span>
              {boss.name}
            </div>
            <div className="line-clamp-2 text-[12px] leading-[14px] phone:line-clamp-none phone:text-[11px] phone:leading-[13px]">{boss.text}</div>
          </HouseNote>
        )}
      </div>
      {!classic && !wuxia && <StreakTracker streak={s.streak} bridge={s.bridge} />}

      <div className="flex items-center gap-2 phone:justify-between phone:gap-1">
        <button onClick={s.toggleMute} className="plaque w-11 px-0! phone:h-9! phone:w-9" aria-label={s.muted ? 'Unmute' : 'Mute'} title={s.muted ? 'Unmute' : 'Mute'}>
          <SpeakerIcon muted={s.muted} />
        </button>
        <button onClick={() => setHelp(true)} className="plaque w-11 px-0! phone:hidden!" aria-label="How to play" title="How to play">
          ?
        </button>
        <button onClick={() => setMenuOpen(true)} className="plaque phone:h-9! phone:flex-1 phone:px-0! phone:text-[17px]!">
          Menu
        </button>
        {menuOpen && <PauseMenu onClose={() => setMenuOpen(false)} />}
        {help && <Help onClose={() => setHelp(false)} />}
      </div>
    </header>
  );
}

/** A rule for this rack, pinned to the rail. There it may be cut short, so a press shows all of it. */
function HouseNote({ name, text, children }: { name: string; text: string; children: ReactNode }) {
  const id = useId();
  return (
    <>
      <button popoverTarget={id} title={text} className="house-note block min-w-0 text-left phone:w-full">
        {children}
      </button>
      <div id={id} popover="auto" className="house-note house-note-full">
        <p className="font-display text-[26px] leading-none text-[#6f1511]">{name}</p>
        <p className="mt-1 text-[15px] leading-5">{text}</p>
      </div>
    </>
  );
}

/** Classic rules in a duel: the balls this side may pot, drawn one by one. One of each while nobody has a group. */
function OwnBalls({ side }: { side: Side }) {
  const balls = useGameStore(
    useShallow((s) => {
      if (!groupDuel(s)) return [];
      const group = groupOf(s, side);
      const up = s.runBalls.filter((b) => s.tableIds.includes(b.id));
      if (!group) return ['solid', 'stripe'].flatMap((suit) => up.find((b) => b.suit === suit) ?? []);
      return ranOut(s, side) ? up : up.filter((b) => b.suit === group);
    }),
  );
  if (!balls.length) return null;
  return (
    <span className="flex self-center phone:mb-1 phone:w-full">
      <span className="sr-only">{`can pot ${balls.map((b) => `${b.suit} ${b.number}`).join(', ')}`}</span>
      {balls.map((b) => (
        <span key={b.id} className="-mr-1">
          <BallSwatch ident={b} size={15} />
        </span>
      ))}
    </span>
  );
}

/** A score that runs up to its new value. */
function CountUp({ value }: { value: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const shown = useRef(value);
  useLayoutEffect(() => {
    const el = ref.current!;
    const from = shown.current;
    if (value <= from || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      shown.current = value;
      el.textContent = value.toLocaleString();
      return;
    }
    const start = performance.now();
    let frame = 0;
    const tick = () => {
      const p = Math.min(1, (performance.now() - start) / 800);
      shown.current = Math.round(from + (value - from) * (1 - (1 - p) ** 3));
      el.textContent = shown.current.toLocaleString();
      if (p < 1) frame = requestAnimationFrame(tick);
    };
    tick();
    el.animate([{ transform: 'none' }, { transform: 'scale(1.3)', color: '#8fd0ff', offset: 0.2 }, { transform: 'none' }], { duration: 800, easing: 'ease-out' });
    return () => cancelAnimationFrame(frame);
  }, [value]);
  // the chalk mask is on the part that grows, or it would cut the last digit off
  return <span ref={ref} className="chalked inline-block origin-left" />;
}

function DuelScore({ name, score, up, devil }: { name: string; score: number; up: boolean; devil?: boolean }) {
  return (
    <span className={`flex items-baseline gap-1.5 phone:flex-wrap phone:gap-x-1 phone:gap-y-0 transition-opacity duration-150 ${up ? '' : 'opacity-60'}`}>
      {devil && <BossIcon className="size-6 self-center text-[#ff5a52] phone:size-5" />}
      <span className={devil ? 'sr-only' : 'text-[13px] leading-none text-[#c9cfc8]'}>{name}</span>
      <span id={up ? 'hud-score' : undefined} className={`font-display text-[30px] leading-none phone:text-[24px] ${devil ? 'text-[#ff5a52]' : ''}`}><CountUp value={score} /></span>
      <OwnBalls side={devil ? 'bot' : 'you'} />
    </span>
  );
}

/** Score beads on a wire. They slide to the left as you score; against the Devil the ones on the right are his. */
function Beads({ pct, duel }: { pct: number; duel: boolean }) {
  // the last bead waits for the full target
  const mine = duel ? Math.round(pct * 10) : Math.floor(pct * 10);
  return (
    <div className="beads" aria-hidden>
      {Array.from({ length: 10 }, (_, i) => (
        <span key={i} className={i < mine ? 'bead-mine' : duel ? 'bead-his' : ''} style={{ transitionDelay: `${i * 30}ms` }} />
      ))}
    </div>
  );
}

function Stat({ label, value, warn, tour }: { label: string; value: string | number; warn?: boolean; tour?: string }) {
  return (
    <div data-tour={tour}>
      <div className="text-[12px] leading-4 text-[#c9cfc8] phone:whitespace-nowrap phone:text-[11px] phone:leading-3">{label}</div>
      <div className={`chalked font-display text-[30px] leading-none tabular-nums phone:text-[24px] ${warn ? 'text-[#ff7a72]' : ''}`}>{value}</div>
    </div>
  );
}

function StreakTracker({ streak, bridge }: { streak: RunStreakState; bridge: boolean }) {
  const [shown, setShown] = useState(streak.rackRunSequence);
  useEffect(() => {
    if (streak.rackRunSequence.length) setShown(streak.rackRunSequence);
  }, [streak.rackRunSequence]);
  const idle = streak.rackRunSequence.length === 0;
  const touring = useGameStore((s) => tourStep(s) === 'run');
  const seq = shown.slice(-5);
  const nexts = nextTargetNumbers(streak, bridge);
  const nextLen = streak.rackRunSequence.length + 1;
  return (
    <div
      data-tour="run"
      className={`ball-trough flex h-11 shrink-0 items-center gap-2 whitespace-nowrap px-4 phone:h-auto phone:flex-wrap phone:justify-center phone:gap-1 phone:px-1.5 phone:py-1 ${idle && !touring ? 'phone:hidden' : ''}`}
      title="Run streak: pot consecutive numbers (1 → 2 → 3) for escalating mult"
    >
      <span className={`font-display text-[20px] leading-none text-amber phone:text-[17px] ${idle ? 'opacity-60' : ''}`}>Run</span>
      {idle ? (
        <span className="text-[13px] text-fg-3">Pot any ball</span>
      ) : (
        <>
          {shown.length > 2 && <span className={`text-fg-3 phone:hidden ${shown.length > seq.length ? '' : 'min-[1101px]:hidden'}`}>…</span>}
          {seq.map((b, i) => (
            <span key={i} className={`-mx-0.5 ${i < seq.length - 2 ? 'max-[1100px]:hidden' : ''}`}>
              <span className="block phone:[zoom:0.82]"><BallSwatch ident={b} size={28} /></span>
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
