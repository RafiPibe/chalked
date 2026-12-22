import { useShallow } from 'zustand/shallow';
import { globalRack, useGameStore, venueName } from '../store/gameStore';
import { Slate } from './RackSummary';

export function EndScreen() {
  const s = useGameStore(
    useShallow((st) => ({ phase: st.phase, score: st.runScore, best: st.bestRunScore, venue: st.venueIndex, rack: st.rackIndex, current: st.currentScore, target: st.targetScore, newRun: st.newRun, endless: st.goEndless, quit: st.quitToMenu })),
  );
  if (s.phase !== 'GAME_OVER' && s.phase !== 'VICTORY') return null;
  const won = s.phase === 'VICTORY';
  const best = s.score >= s.best && s.score > 0;
  return (
    <Slate className="flex min-w-[420px] flex-col items-center text-center">
      <div className={`text-[13px] ${won ? 'text-fg-2' : 'text-neg'}`}>{won ? 'Grand Final cleared' : 'Out of shots'}</div>
      <h2 className="mt-1 chalked font-display text-[64px] leading-none">{won ? 'House champion' : 'Last call'}</h2>
      {!won && (
        <p className="mt-2 text-[14px] tabular-nums text-fg-2">
          {venueName(s.venue)}, rack {s.rack + 1} (#{globalRack({ venueIndex: s.venue, rackIndex: s.rack })}) · {s.current.toLocaleString()} of {s.target.toLocaleString()}
        </p>
      )}
      <dl className="mt-6 flex gap-8 tabular-nums">
        <Figure label={best ? 'Run score, new best' : 'Run score'} value={s.score.toLocaleString()} />
        {!best && <Figure label="Best run" value={s.best.toLocaleString()} />}
      </dl>
      {won && <p className="mt-6 text-[14px] text-fg-2">Endless keeps your deck and relics. Each target is 1.5 times the last one.</p>}
      <div className={`flex gap-3 ${won ? 'mt-4' : 'mt-8'}`}>
        <button onClick={s.quit} className="btn btn-secondary btn-lg">
          Menu
        </button>
        <button onClick={s.newRun} className={`btn btn-lg ${won ? 'btn-secondary' : 'btn-primary'}`}>
          New run
        </button>
        {won && (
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
