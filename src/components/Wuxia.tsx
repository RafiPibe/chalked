import { useEffect, useState, type ReactNode } from 'react';
import { useShallow } from 'zustand/shallow';
import { engine } from '../game/engine';
import { loadWuxia, playMusic, sfx, unlockAudio } from '../game/audio';
import { LEVELS } from '../game/content';
import { shuffle } from '../game/physics';
import type { Level, MoveId, Side } from '../game/types';
import { DUEL_BALLS, DUEL_MOVES, DUEL_POOL, DUEL_ROUNDS, MOVE_BY_ID, newMove, QI_EVERY, QI_MAX, shutOut, TABLES, type MoveDef, type WuxiaSetup } from '../game/wuxia';
import { isOnline, onlyMoves, useGameStore } from '../store/gameStore';
import { TAP } from '../viewport';
import { Slate } from './RackSummary';
import { SpinControl } from './SpinControl';

/** What the rival brings to a duel. */
export const anyThree = (): MoveId[] => shuffle(DUEL_POOL.map((m) => m.id)).slice(0, DUEL_MOVES);

/** A move's picture, with its name brushed over it. */
export function MoveArt({ move, className = '' }: { move: MoveDef; className?: string }) {
  return (
    <span className={`move-art ${className}`} aria-hidden>
      <img src={`${import.meta.env.BASE_URL}wuxia/${move.id}.svg`} alt="" draggable={false} />
    </span>
  );
}

export function Qi({ n, of = QI_MAX, small }: { n: number; of?: number; small?: boolean }) {
  return (
    <span className={`flex ${small ? 'gap-0.5' : 'gap-1.5'}`} aria-hidden>
      {Array.from({ length: of }, (_, i) => (
        <span key={i} className={`qi ${small ? 'qi-small' : ''} ${i < n ? 'qi-full' : ''}`} />
      ))}
    </span>
  );
}

const Stars = ({ n, className = '' }: { n: number; className?: string }) => (
  <span className={`inline-flex gap-0.5 ${className}`} role="img" aria-label={`${n} of 3 stars`}>
    {[1, 2, 3].map((i) => (
      <svg key={i} viewBox="0 0 24 24" className="size-[1em]" aria-hidden>
        <path d="M12 1.800l3.100 6.700 7.300.9-5.400 5 1.400 7.200L12 18l-6.400 3.600L7 14.400l-5.400-5 7.300-.9z" fill={i <= n ? '#e6a23c' : 'none'} stroke={i <= n ? '#7a4a0c' : 'currentColor'} strokeWidth="1.400" strokeLinejoin="round" opacity={i <= n ? 1 : 0.45} />
      </svg>
    ))}
  </span>
);

// ── Setting up ──────────────────────────────────────────────────────
export type WuxiaStep = 'game' | 'trial' | 'rival' | 'moves' | 'friend';
export const WUXIA_TITLE: Record<WuxiaStep, string> = { game: 'Which way?', trial: 'Pick a table', rival: 'How good is your rival?', moves: `Pick ${DUEL_MOVES} moves`, friend: 'Play a friend' };

/** Loads Wuxia's sounds and plays its tune for as long as it is on screen. */
export function WuxiaTune() {
  useEffect(() => {
    unlockAudio();
    loadWuxia();
    playMusic('wuxia-tune');
    return () => {
      if (useGameStore.getState().phase === 'MENU') playMusic(null);
    };
  }, []);
  return null;
}

/** The eight tables of the trial. One more is open than you have cleared. */
export function Ladder({ onStart }: { onStart: (setup: WuxiaSetup) => void }) {
  const stars = useGameStore((s) => s.trialStars);
  return (
    <div className="grid grid-cols-4 gap-4 phone:gap-3">
      {TABLES.map((t, i) => {
        const open = i <= stars.length;
        const move = newMove(i);
        return (
          <button key={t.zh} autoFocus={i === Math.min(stars.length, TABLES.length - 1)} disabled={!open} className="scroll-tile stock-in" style={{ animationDelay: `${i * 50}ms` }} onPointerEnter={() => open && sfx.card()} onClick={() => onStart({ game: 'trial', table: i })}>
            <span className="flex w-full items-center justify-between text-[13px] font-semibold phone:text-[16px]">
              <span>{i + 1}</span>
              {open ? <Stars n={stars[i] ?? 0} className="text-[15px]" /> : <span>Locked</span>}
            </span>
            <span className="brush text-[76px] leading-[84px]" aria-hidden>
              {t.zh}
            </span>
            <span className="font-display text-[26px] leading-none">{t.name}</span>
            <span className="mt-1 flex min-h-8 items-center text-balance text-center text-[12px] leading-4 phone:text-[15px]">{open ? move && `New: ${move.name}` : `Clear table ${i} first`}</span>
          </button>
        );
      })}
    </div>
  );
}

/** What is on a .pick-tile. */
export function MoveCard({ move: m }: { move: MoveDef }) {
  return (
    <>
      <MoveArt move={m} />
      <span className="flex flex-1 flex-col p-2.5">
        <span className="flex items-start justify-between gap-2">
          <span className="font-display text-[21px] leading-[0.95]">{m.name}</span>
          <span className="mt-1">
            <Qi n={m.cost} of={m.cost} small />
          </span>
        </span>
        <span className="mt-1 text-[12px] leading-4 phone:text-[14px]">{m.text}</span>
      </span>
      <span className="sr-only">{`Costs ${m.cost} Qi`}</span>
    </>
  );
}

/** Three of the seven for a duel. */
export function PickMoves({ onStart }: { onStart: (moves: MoveId[]) => void }) {
  const [picks, setPicks] = useState<MoveId[]>([]);
  const full = picks.length === DUEL_MOVES;
  return (
    <div className="flex flex-col items-center gap-5 phone:gap-3">
      <div className="grid grid-cols-4 gap-3">
        {DUEL_POOL.map((m, i) => {
          const on = picks.includes(m.id);
          return (
            <button
              key={m.id}
              autoFocus={!i}
              aria-pressed={on}
              disabled={full && !on}
              className={`pick-tile stock-in ${on ? 'pick-tile-on' : ''}`}
              style={{ animationDelay: `${i * 50}ms` }}
              onClick={() => {
                sfx.stamp();
                setPicks(on ? picks.filter((id) => id !== m.id) : [...picks, m.id]);
              }}
            >
              <MoveCard move={m} />
            </button>
          );
        })}
        <div className="flex flex-col justify-center gap-3 p-2 text-center">
          <p className="text-[15px] leading-5 text-fg phone:text-[17px]">{full ? 'Your rival gets three at random.' : `${DUEL_MOVES - picks.length} more to pick`}</p>
          <button className="btn btn-primary btn-lg" disabled={!full} onClick={() => onStart(picks)}>
            Fight
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Playing ─────────────────────────────────────────────────────────
/** Qi, your moves and the spin, where the cards are in the other games. */
export function WuxiaDock() {
  const s = useGameStore(useShallow((st) => ({ w: st.wuxia!, aiming: st.phase === 'AIMING' && st.turn === 'you' && !st.show, placing: st.ballInHand, arm: st.armMove, over: !st.hasRun })));
  const { you: qi } = s.w.qi;
  return (
    <footer className="relative z-10 flex h-36 shrink-0 items-center gap-5 border-t border-line bg-base px-5 max-[1100px]:gap-3 max-[1100px]:px-3 phone:h-full phone:w-[108px] phone:flex-col phone:gap-2 phone:border-l phone:border-t-0 phone:p-2">
      <div className="w-[104px] shrink-0 phone:w-auto" role="status" aria-label={`${qi} of ${QI_MAX} Qi`}>
        <p className="flex items-baseline gap-2 phone:hidden">
          <span className="brush text-[30px] leading-none text-[#7fd8e8]" aria-hidden>
            气
          </span>
          <span className="font-display text-[26px] leading-none">Qi</span>
        </p>
        <span className="mt-2 block phone:mt-0">
          <Qi n={qi} />
        </span>
        <p className="mt-2 text-[12px] leading-[14px] text-fg-3 phone:hidden">{s.w.game !== 'trial' ? '1 for every ball you pot' : `1 for every ${QI_EVERY} balls, ${QI_EVERY - s.w.toward} to go`}</p>
      </div>
      <div className="flex min-w-0 flex-1 justify-center gap-2.5 max-[1100px]:gap-1.5 phone:grid phone:flex-none phone:grid-cols-2 phone:gap-1" role="group" aria-label="Your moves">
        {s.w.moves.you.map((id) => {
          const m = MOVE_BY_ID[id];
          const armed = s.w.armed === id;
          const poor = qi < m.cost;
          const spent = shutOut(s.w, id);
          return (
            <div key={id} className="move-slot group relative min-w-0 max-w-[172px] flex-1">
              <button
                aria-pressed={armed}
                aria-label={`${m.name}, ${m.cost} Qi. ${m.text}`}
                disabled={!s.aiming || poor || spent || s.placing || s.over}
                onClick={() => {
                  if (s.arm(id)) sfx.card(armed ? 0.75 : undefined);
                }}
                className={`move-tile ${armed ? 'move-tile-on' : ''} ${poor || spent ? 'move-tile-poor' : ''}`}
              >
                <MoveArt move={m} />
                <span className="move-cost">
                  <Qi n={m.cost} of={m.cost} small />
                </span>
                <span className="move-name">{m.name}</span>
              </button>
              <div className="move-tip" role="tooltip">
                <p className="flex items-center gap-2">
                  <span className="brush text-[26px] leading-none" aria-hidden>
                    {m.zh}
                  </span>
                </p>
                <p className="mt-1 font-display text-[21px] leading-none">{m.name}</p>
                <p className="mt-1 text-[13px] leading-[17px]">{m.text}</p>
                <p className="mt-1 text-[12px] font-semibold leading-4">{poor ? `Needs ${m.cost} Qi, you have ${qi}` : spent ? 'One move per shot' : s.placing ? 'Place the cue ball first' : `Costs ${m.cost} Qi`}</p>
              </div>
            </div>
          );
        })}
      </div>
      <SpinControl />
    </footer>
  );
}

/** The slate in the top bar. */
export function WuxiaScore() {
  const s = useGameStore(useShallow((st) => ({ w: st.wuxia!, left: st.tableIds.filter((id) => !st.pottedIds.includes(id)).length, shots: st.shotsLeft, level: st.level, turn: st.turn })));
  if (s.w.game === 'duel')
    return (
      <div className="flex items-center gap-7 max-[1100px]:gap-4 phone:flex-col phone:items-stretch phone:gap-2">
        <DuelSide name="You" side="you" w={s.w} up={s.turn === 'you'} />
        <div className="text-center text-[12px] leading-4 text-[#c9cfc8] phone:text-[11px] phone:leading-3">
          First to {DUEL_BALLS}
          <span className="block">{LEVELS[s.level]} rival</span>
        </div>
        <DuelSide name="Rival" side="bot" w={s.w} up={s.turn === 'bot'} />
      </div>
    );
  const t = TABLES[s.w.table];
  return (
    <div className="flex items-center gap-6 max-[1100px]:gap-4 phone:flex-col phone:items-stretch phone:gap-2">
      <div className="flex items-center gap-3 phone:gap-1.5">
        <span className="brush text-[44px] leading-none text-[#f3c64a] phone:text-[30px]" aria-hidden>
          {t.zh}
        </span>
        <span>
          <span className="block whitespace-nowrap text-[12px] leading-4 text-[#c9cfc8] phone:text-[11px] phone:leading-3">
            <span className="phone:hidden">Table </span>
            {s.w.table + 1} of {TABLES.length}
          </span>
          <span className="chalked block font-display text-[30px] leading-none phone:text-[20px]">{t.name}</span>
        </span>
      </div>
      <Chalk label="Balls left" value={s.left} />
      <Chalk label="Shots" value={s.shots} warn={s.shots <= 2} tour="shots" />
    </div>
  );
}

function Chalk({ label, value, warn, tour }: { label: string; value: ReactNode; warn?: boolean; tour?: string }) {
  return (
    <div data-tour={tour}>
      <div className="whitespace-nowrap text-[12px] leading-4 text-[#c9cfc8] phone:text-[11px] phone:leading-3">{label}</div>
      <div className={`chalked font-display text-[30px] leading-none tabular-nums phone:text-[24px] ${warn ? 'text-[#ff7a72]' : ''}`}>{value}</div>
    </div>
  );
}

function DuelSide({ name, side, w, up }: { name: string; side: Side; w: NonNullable<ReturnType<typeof useGameStore.getState>['wuxia']>; up: boolean }) {
  return (
    <div className={`flex items-center gap-3 transition-opacity duration-150 phone:gap-1.5 ${up ? '' : 'opacity-60'}`}>
      <Chalk label={name} value={w.balls[side]} />
      <span className="space-y-1.5" role="img" aria-label={`${w.rounds[side]} rounds won, ${w.qi[side]} Qi`}>
        <span className="flex gap-1">
          {Array.from({ length: DUEL_ROUNDS }, (_, i) => (
            <span key={i} className={`size-3 rotate-45 border border-[#f3c64a] ${i < w.rounds[side] ? 'bg-[#f3c64a]' : ''}`} />
          ))}
        </span>
        <Qi n={w.qi[side]} small />
      </span>
    </div>
  );
}

/** Gone once the dragon has landed, which is early when it has eaten every ball. */
function FlightTape() {
  const [landed, setLanded] = useState(false);
  useEffect(() => {
    const t = setInterval(() => setLanded(!!engine && engine.world.landed !== null), 100);
    return () => clearInterval(t);
  }, []);
  return landed ? null : <div className="tape">Lead the dragon to the balls with the pearl</div>;
}

/** What to do next, on the tape or in a bar with a way back. Null leaves it to the other games' texts. */
export function WuxiaBar() {
  const s = useGameStore(useShallow((st) => ({ w: st.wuxia!, phase: st.phase, turn: st.turn, show: !!st.show, steering: st.phase === 'SIMULATING' ? st.shot?.mods.wuxia?.move : null, call: st.classic.call, placing: st.ballInHand, isBreak: st.isBreak, stuck: onlyMoves(st), arm: st.armMove })));
  const call = s.call && `${s.call}. `;
  const him = isOnline() ? 'Your friend' : 'Your rival';
  if (s.show) return null;
  if (s.steering && s.turn === 'bot' && isOnline()) return null;
  if (s.steering === 'dragon') return <FlightTape />;
  if (s.steering === 'sway') return s.turn === 'you' ? <div className="tape">Hold the table where the balls should roll</div> : null;
  if (s.phase !== 'AIMING') return null;
  if (s.turn === 'bot') return <div className="tape">{call}{him} {s.isBreak ? 'breaks' : 'is up'}</div>;
  if (s.placing) return <div className="tape">{call}{TAP} a clear spot to place the cue ball</div>;
  if (!s.w.armed) return <div className="tape">{s.stuck ? 'No shots left. Use a move that needs none' : s.isBreak ? 'You break' : `${call}Your shot`}</div>;
  const m = MOVE_BY_ID[s.w.armed];
  return (
    <div className="surface rise-in absolute left-1/2 top-3 z-30 flex w-max -translate-x-1/2 items-center gap-3 rounded-xl py-1.5 pl-4 pr-2 shadow-[0_8px_24px_rgba(0,0,0,0.45)] phone:top-1 phone:gap-2 phone:py-1">
      <span className="text-[14px] font-medium text-[#ffd34d] phone:hidden">{m.name}</span>
      <span className="text-[13px] text-fg-2">{s.w.pocket !== null ? 'Now shoot. It takes every ball inside the line' : m.hint}</span>
      <button className="btn btn-secondary btn-sm" onClick={() => s.arm(null)}>
        Cancel
      </button>
    </div>
  );
}

/** The name slams in while the table holds its breath. As long as OPEN in wuxiaShow.ts. */
export function MoveShow() {
  const show = useGameStore((s) => s.show);
  if (!show || show.move === 'finish') return null;
  const m = MOVE_BY_ID[show.move];
  return (
    <div className="move-show" role="status">
      <div className="move-band">
        <MoveArt move={m} className="move-band-art" />
      </div>
      <div className="move-shout">
        <p className="brush" aria-hidden>
          {[...m.zh].map((c, i) => (
            <span key={i} style={{ animationDelay: `${120 + i * 70}ms` }}>
              {c}
            </span>
          ))}
        </p>
        <p className="font-display text-[34px] leading-none text-[#ffeed2] phone:text-[22px]">
          {show.by === 'bot' && <span className="text-[#ff7a72]">{isOnline() ? 'Friend' : 'Rival'}: </span>}
          {m.name}
        </p>
      </div>
    </div>
  );
}

/** A table of the trial or a duel is over. */
export function WuxiaResult() {
  const s = useGameStore(useShallow((st) => ({ won: st.phase === 'VICTORY', w: st.wuxia!, level: st.level, left: st.tableIds.length, newRun: st.newRun, quit: st.quitToMenu })));
  const { w } = s;
  const trial = w.game === 'trial';
  const next = trial && s.won && w.table < TABLES.length - 1 ? w.table + 1 : null;
  const taught = next === null ? undefined : newMove(next);
  const play = (table: number) => s.newRun('wuxia', s.level, undefined, undefined, trial ? { game: 'trial', table } : { game: 'duel', moves: w.moves.you, rival: anyThree() });
  return (
    <Slate className="slate-short flex min-w-[420px] flex-col items-center text-center">
      <p className={`text-[13px] ${s.won ? 'text-fg-2' : 'text-neg'}`}>
        {trial ? (s.won ? `Table ${w.table + 1} of ${TABLES.length}, ${TABLES[w.table].name}` : `Out of shots with ${s.left} ball${s.left === 1 ? '' : 's'} left`) : `Rounds ${w.rounds.you} to ${w.rounds.bot}`}
      </p>
      <h2 className="mt-1 chalked font-display text-[64px] leading-none">{trial ? (s.won ? (next === null ? 'Trial complete' : 'Table cleared') : 'Not yet, student') : s.won ? 'You win' : 'Your rival wins'}</h2>
      {trial && s.won && <Stars n={w.stars} className="mt-3 text-[44px]" />}
      {taught && (
        <div className="mt-4 flex items-center gap-4 text-left">
          <MoveArt move={taught} className="w-[168px] shrink-0 rounded" />
          <p className="max-w-[220px] text-[14px] leading-5 text-fg-2">
            <span className="brush block text-[26px] leading-8 text-[#ffd34d]" aria-hidden>
              {taught.zh}
            </span>
            <span className="block font-display text-[23px] leading-6 text-fg">{taught.name}</span>
            {taught.text}
          </p>
        </div>
      )}
      <div className="mt-6 flex gap-3">
        <button onClick={s.quit} className="btn btn-secondary btn-lg">
          Menu
        </button>
        <button autoFocus={next === null} onClick={() => play(w.table)} className={`btn btn-lg ${next === null ? 'btn-primary' : 'btn-secondary'}`}>
          {trial ? (s.won ? 'Play again' : 'Try again') : 'Rematch'}
        </button>
        {next !== null && (
          <button autoFocus onClick={() => play(next)} className="btn btn-primary btn-lg">
            Next table
          </button>
        )}
      </div>
    </Slate>
  );
}

export const wuxiaName = (w: NonNullable<ReturnType<typeof useGameStore.getState>['wuxia']>, level: Level) => (w.game === 'trial' ? `Wuxia trial, table ${w.table + 1}` : `Wuxia duel, ${LEVELS[level].toLowerCase()} rival`);
