import { useShallow } from 'zustand/shallow';
import { sfx, unlockAudio } from '../game/audio';
import { globalRack, useGameStore, venueName } from '../store/gameStore';
import { Slate } from './RackSummary';

export function TitleScreen() {
  const { phase, best, newRun } = useGameStore(useShallow((s) => ({ phase: s.phase, best: s.bestRunScore, newRun: s.newRun })));
  if (phase !== 'MENU') return null;
  return (
    <div className="absolute inset-0 z-40 flex items-center justify-center bg-[radial-gradient(ellipse_at_center,rgba(18,17,15,0.35),rgba(18,17,15,0.85))]">
      <div className="rise-in flex flex-col items-center text-center">
        <h1 className="font-display text-[144px] leading-[0.82] tracking-[-0.01em]" style={{ textShadow: '0 4px 24px rgba(0,0,0,0.6)' }}>
          Chalked
        </h1>
        <p className="mt-3 text-[20px] leading-7 text-fg-2">Stack the deck. Bend the felt.</p>
        <button
          onClick={() => {
            unlockAudio();
            sfx.cueCrack(0.7);
            newRun();
          }}
          className="btn btn-primary btn-lg mt-8 w-48"
        >
          Start run
        </button>
        {best > 0 && <p className="mt-4 text-[13px] tabular-nums text-fg-3">Best run {best.toLocaleString()}</p>}
        <p className="mt-12 max-w-[480px] text-[13px] leading-5 text-fg-3">
          4 venues, 3 racks each, 7 shots a rack. Pot balls in number order for Run mult, play cards onto your shot, and repaint your 15-ball roster as you go.
        </p>
        <p className="mt-4 text-[12px] text-fg-3">Relic icons by Lorc, Delapouite and DarkZaitzev, game-icons.net (CC BY 3.0)</p>
      </div>
    </div>
  );
}

export function EndScreen() {
  const s = useGameStore(
    useShallow((st) => ({ phase: st.phase, score: st.runScore, best: st.bestRunScore, venue: st.venueIndex, rack: st.rackIndex, current: st.currentScore, target: st.targetScore, newRun: st.newRun, quit: st.quitToMenu })),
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
      <div className="mt-8 flex gap-3">
        <button onClick={s.quit} className="btn btn-secondary btn-lg">
          Menu
        </button>
        <button onClick={s.newRun} className="btn btn-primary btn-lg">
          New run
        </button>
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
