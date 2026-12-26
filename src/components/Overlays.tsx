import { useEffect, useState } from 'react';
import { useShallow } from 'zustand/shallow';
import { devils, globalRack, isOnline, useGameStore, venueName } from '../store/gameStore';
import { TAP } from '../viewport';
import { LaughingSkull } from './DoomIntro';
import { Slate } from './RackSummary';
import { BossIcon } from './RelicIcon';
import { PvpResult } from './Pvp';
import { WuxiaResult } from './Wuxia';

const LAUGH_MS = 4300; // as long as the recording

/** The Devil enjoys it first, then the score comes up. Click to cut him off. */
export function EndScreen() {
  const lost = useGameStore((s) => s.mode === 'devil' && s.phase === 'GAME_OVER');
  const [heard, setHeard] = useState(false);
  useEffect(() => {
    setHeard(false);
    if (!lost) return;
    const end = setTimeout(() => setHeard(true), LAUGH_MS);
    return () => clearTimeout(end);
  }, [lost]);
  if (!lost || heard) return <Result />;
  return (
    <div className="doom absolute inset-0 z-30 flex cursor-pointer flex-col items-center justify-center text-center" role="status" onClick={() => setHeard(true)}>
      <div className="doom-dark absolute inset-0" />
      <LaughingSkull />
      <p className="relative mt-14 font-display text-[84px] phone:mt-6 phone:text-[56px] leading-none text-[#ff5a52]">The Devil wins</p>
      <p className="surface absolute left-1/2 top-4 flex h-10 phone:top-1 phone:h-7 -translate-x-1/2 items-center rounded-xl px-4 text-[13px] text-fg-2">{TAP} to skip</p>
    </div>
  );
}

function Result() {
  const s = useGameStore(
    useShallow((st) => ({ phase: st.phase, score: st.runScore, best: st.bestRunScore, venue: st.venueIndex, rack: st.rackIndex, mode: st.mode, show: !!st.show, level: st.level, rules: st.rules, stakes: st.stakes, call: st.classic.call, devil: devils(st)?.currentScore ?? 0, current: st.currentScore, target: st.targetScore, newRun: st.newRun, endless: st.goEndless, quit: st.quitToMenu })),
  );
  if (s.phase !== 'GAME_OVER' && s.phase !== 'VICTORY') return null;
  if (s.mode === 'wuxia') return s.show ? null : isOnline() ? <PvpResult /> : <WuxiaResult />; // the dragon first
  const won = s.phase === 'VICTORY';
  const classic = s.mode === 'classic';
  const duel = s.mode === 'devil';
  const best = !duel && s.score >= s.best && s.score > 0;
  return (
    <Slate className="slate-short flex min-w-[420px] flex-col items-center text-center">
      {duel && <BossIcon className={`mb-2 size-20 text-[#ff5a52] ${won ? 'rotate-180 opacity-60' : ''}`} />}
      <div className={`text-[13px] ${won ? 'text-fg-2' : 'text-neg'}`}>{classic ? s.call : won ? 'Grand Final cleared' : 'Out of shots'}</div>
      <h2 className="mt-1 chalked font-display text-[64px] leading-none">{classic ? (won ? 'You win' : 'The bot wins') : duel ? (won ? 'You beat the Devil' : 'The Devil wins') : won ? 'House champion' : 'Last call'}</h2>
      {!won && !classic && (
        <p className="mt-2 text-[14px] tabular-nums text-fg-2">
          {venueName(s.venue)}, rack {s.rack + 1} (#{globalRack({ venueIndex: s.venue, rackIndex: s.rack })}) · {duel ? `You ${s.current.toLocaleString()}, the Devil ${s.devil.toLocaleString()}` : `${s.current.toLocaleString()} of ${s.target.toLocaleString()}`}
        </p>
      )}
      {!classic && <dl className="mt-6 flex gap-8 tabular-nums">
        <Figure label={best ? 'Run score, new best' : 'Run score'} value={s.score.toLocaleString()} />
        {!best && !duel && <Figure label="Best run" value={s.best.toLocaleString()} />}
      </dl>}
      {won && !classic && <p className="mt-6 text-[14px] text-fg-2">Dopamine rush? Let's cue with the devil.</p>}
      <div className={`flex gap-3 ${won && !classic ? 'mt-4' : 'mt-8'}`}>
        <button onClick={s.quit} className="btn btn-secondary btn-lg">
          Menu
        </button>
        <button onClick={() => s.newRun(s.mode, s.level, s.rules, s.stakes)} className={`btn btn-lg ${won && !classic ? 'btn-secondary' : 'btn-primary'}`}>
          {classic ? 'Play again' : 'New run'}
        </button>
        {won && !classic && (
          <button onClick={s.endless} className="btn btn-primary btn-lg">
            Go endless
          </button>
        )}
      </div>
    </Slate>
  );
}

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-[12px] text-fg-3">{label}</dt>
      <dd className="font-display text-[32px] leading-none">{value}</dd>
    </div>
  );
}
