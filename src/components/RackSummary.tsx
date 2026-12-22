import { useEffect, useState, type ReactNode } from 'react';
import { useShallow } from 'zustand/shallow';
import { sfx } from '../game/audio';
import { RACK_CHIPS_PER_SHOT, RACKS_PER_VENUE } from '../game/config';
import { BOSS_BY_ID } from '../game/content';
import { scoreHeat } from '../game/scoring';
import { nextRackOf, useGameStore, venueName } from '../store/gameStore';
import { Flames } from './Flames';

const COUNT_MS = 900; // score counts up
const ROW_MS = 260; // gap between payout lines
const MARK_MS = 90; // each tally mark

/** Summary after every won rack, chalked up line by line, then on to the shop. */
export function RackSummary() {
  const open = useGameStore((s) => s.phase === 'VENUE_CLEAR');
  // mounted per rack, so the count starts fresh each time
  return open ? <Summary /> : null;
}

/** Milliseconds since mount, up to `end`. Reduced motion jumps straight to the end. */
function useElapsed(end: number) {
  const [ms, setMs] = useState(() => (window.matchMedia('(prefers-reduced-motion: reduce)').matches ? end : 0));
  const running = ms < end;
  useEffect(() => {
    if (!running) return;
    const start = performance.now();
    let raf = requestAnimationFrame(function tick(now) {
      setMs((prev) => (prev >= end ? prev : Math.min(end, Math.max(0, now - start))));
      raf = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(raf);
  }, [running, end]);
  return [ms, () => setMs(end)] as const;
}

function Summary() {
  const s = useGameStore(
    useShallow((st) => ({
      venueIndex: st.venueIndex,
      rackIndex: st.rackIndex,
      bossTwists: st.bossTwists,
      payout: st.payout,
      boss: st.activeBoss,
      score: st.currentScore,
      target: st.targetScore,
      runScore: st.runScore,
      glassBroke: st.runBalls.some((b) => b.shatteredInVenue),
      next: st.continueFromVenue,
    })),
  );
  const shots = s.payout?.shotsLeft ?? 0;
  const eight = s.payout?.eightBonus ?? 0;
  const baseAt = COUNT_MS + 200;
  const shotsAt = baseAt + ROW_MS;
  const eightAt = shotsAt + ROW_MS + shots * MARK_MS;
  const totalAt = eightAt + (eight ? ROW_MS : 0) + 100;
  const [ms, skip] = useElapsed(totalAt);

  const score = Math.round(s.score * (1 - (1 - Math.min(1, ms / COUNT_MS)) ** 3));
  const marks = Math.max(0, Math.min(shots, Math.floor((ms - shotsAt) / MARK_MS)));
  const beat = score >= s.target;
  const done = ms >= totalAt;
  const heat = scoreHeat(score, s.target);
  const times = Math.floor(s.score / s.target);
  // the bar runs past the target, so clearing it is something you watch happen
  const barMax = Math.max(s.score, s.target * 1.1);

  useEffect(() => {
    if (marks > 0) sfx.tally(marks);
  }, [marks]);
  useEffect(() => {
    if (done) sfx.kaching();
  }, [done]);

  const venueDone = s.rackIndex === RACKS_PER_VENUE - 1;
  const next = nextRackOf(s);

  return (
    <Slate onClick={skip} className="w-[560px]">
      <div className="flex items-start justify-between gap-6">
        <h2 className="chalked font-display text-[52px] leading-none">{venueDone ? `${venueName(s.venueIndex)} cleared` : `Rack ${s.rackIndex + 1} cleared`}</h2>
        <RackProgress venue={venueName(s.venueIndex)} cleared={s.rackIndex + 1} />
      </div>
      {s.boss && <p className="mt-1 text-[14px] text-fg-2">You beat the boss table, {BOSS_BY_ID[s.boss].name}</p>}

      <div className="mt-4 flex items-baseline gap-3 tabular-nums">
        <span className="relative isolate">
          {heat > 0 && <Flames heat={heat} width={String(score).length * 40} height={130} />}
          <span className="chalked block font-display text-[96px] leading-[0.85]">{score.toLocaleString()}</span>
        </span>
        <span className={`relative text-[15px] transition-opacity duration-300 ${beat ? 'opacity-100' : 'opacity-0'}`}>{times >= 2 ? `${times}× the target` : 'Target beaten'}</span>
      </div>
      <div className="relative mt-4 h-2 rounded-full bg-black/35">
        <div className="h-full rounded-full bg-chalk" style={{ width: `${(score / barMax) * 100}%` }} />
        <div className={`absolute -top-1 h-4 w-0.5 ${beat ? 'bg-fg' : 'bg-fg-3'}`} style={{ left: `${(s.target / barMax) * 100}%` }} />
      </div>
      <div className="mt-2 flex justify-between text-[13px] tabular-nums text-fg-2">
        <span>Target {s.target.toLocaleString()}</span>
        <span>Run score {s.runScore.toLocaleString()}</span>
      </div>

      {s.payout && (
        <dl className="mt-5 tabular-nums">
          <Line on={ms >= baseAt} label="Rack clear" amount={s.payout.base} />
          <Line
            on={ms >= shotsAt}
            label={shots === 0 ? 'No shots left' : shots === 1 ? '1 shot left' : `${shots} shots left, $${RACK_CHIPS_PER_SHOT} each`}
            amount={marks * RACK_CHIPS_PER_SHOT}
          >
            <Tally count={marks} />
          </Line>
          {eight > 0 && <Line on={ms >= eightAt} label={`8-ball on the last shot doubles the $${eight} this rack made`} amount={eight} />}
          <div className={`mt-2 flex items-baseline justify-between border-t-2 border-dashed border-fg/25 pt-3 transition-opacity duration-150 ${done ? 'opacity-100' : 'opacity-0'}`}>
            <dt className="text-[15px] font-medium">You earned</dt>
            <dd className={`chalked font-display text-[44px] leading-none ${done ? 'pop-in' : ''}`}>${s.payout.total}</dd>
          </div>
        </dl>
      )}

      <div className="mt-5 flex items-center justify-between gap-6">
        <p className="text-[13px] leading-5 text-fg-2">
          Next: {venueDone ? `${venueName(next.venue)}, rack 1` : `rack ${next.rack + 1}`}, beat <span className="font-medium tabular-nums text-fg">{next.target.toLocaleString()}</span>
          {next.boss && <span className="block text-[#ff7a76]">Boss table: {BOSS_BY_ID[next.boss].name}</span>}
          {venueDone && s.glassBroke && <span className="block">Your shattered glass balls are back for it</span>}
        </p>
        <button onClick={s.next} className="btn btn-primary btn-lg">
          Go to pro shop
        </button>
      </div>
    </Slate>
  );
}

function Line({ on, label, amount, children }: { on: boolean; label: string; amount: number; children?: ReactNode }) {
  return (
    <div className={`flex h-9 items-center gap-4 transition-opacity duration-150 ${on ? 'opacity-100' : 'opacity-0'}`}>
      <dt className="text-[15px]">{label}</dt>
      <dd className="contents">
        <span className="flex-1">{children}</span>
        <span className="font-display text-[26px] leading-none">${amount}</span>
      </dd>
    </div>
  );
}

/** Chalk tally: four strokes, then a slash through them. */
function Tally({ count }: { count: number }) {
  const strokes = Array.from({ length: count }, (_, i) => {
    const x = Math.floor(i / 5) * 46 + 4;
    const n = i % 5;
    const lean = [1, -1, 0.5, 1.5][n]; // hand-drawn, so no two strokes match
    return n === 4 ? `M${x - 3} 20 L${x + 31} 5` : `M${x + n * 8 + lean} 3 L${x + n * 8 - lean} 22`;
  });
  return (
    <svg height="25" width={Math.ceil(count / 5) * 46} className="chalked block" aria-hidden>
      {strokes.map((d, i) => (
        <path key={i} d={d} stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
      ))}
    </svg>
  );
}

/** One racked triangle per rack in the venue; cleared ones are filled in. */
function RackProgress({ venue, cleared }: { venue: string; cleared: number }) {
  return (
    <div className="flex shrink-0 gap-2 pt-2" role="img" aria-label={`${venue}: ${cleared} of ${RACKS_PER_VENUE} racks cleared`}>
      {Array.from({ length: RACKS_PER_VENUE }, (_, i) => (
        <svg key={i} width="26" height="24" viewBox="0 0 26 24" className="chalked" aria-hidden>
          <path d="M13 3 L23.5 21 L2.5 21 Z" fill={i < cleared ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinejoin="round" opacity={i < cleared ? 1 : 0.45} />
        </svg>
      ))}
    </div>
  );
}

/** Wood-framed scoreboard slate over the dimmed table. */
export function Slate({ children, className = '', onClick }: { children: ReactNode; className?: string; onClick?: () => void }) {
  return (
    <div className="absolute inset-0 z-30 flex items-center justify-center overflow-auto bg-black/60 p-4" onClick={onClick}>
      {/* grain that breaks up solid shapes like chalk on slate */}
      <svg width="0" height="0" className="absolute" aria-hidden>
        <filter id="chalk-grain" x="-2%" y="-2%" width="104%" height="104%">
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="7" />
          <feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -5 3.7" />
          <feComposite in="SourceGraphic" operator="in" />
        </filter>
      </svg>
      <div className={`slate scale-up rise-in m-auto max-w-full px-10 py-7 ${className}`}>{children}</div>
    </div>
  );
}
