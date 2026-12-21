import { useShallow } from 'zustand/shallow';
import { sfx, unlockAudio } from '../game/audio';
import { BOSS_BY_ID } from '../game/content';
import { globalRack, useGameStore, venueName } from '../store/gameStore';

export function TitleScreen() {
  const { phase, best, newRun } = useGameStore(useShallow((s) => ({ phase: s.phase, best: s.bestRunScore, newRun: s.newRun })));
  if (phase !== 'MENU') return null;
  return (
    <div className="absolute inset-0 z-40 flex items-center justify-center bg-[radial-gradient(ellipse_at_center,rgba(0,0,0,0.15),rgba(0,0,0,0.7))]">
      <div className="rise-in flex flex-col items-center">
        <h1 className="chalk-stamp font-display text-[9.5rem] leading-[0.8] tracking-[0.02em] text-ivory" style={{ WebkitTextStroke: '1px rgba(0,0,0,0.4)' }}>
          CHALKED
        </h1>
        <p className="mt-2 text-xl tracking-[0.06em] text-ivory/75">Stack the deck. Bend the felt.</p>
        <button
          onClick={() => {
            unlockAudio();
            sfx.cueCrack(0.7);
            newRun();
          }}
          className="brass-btn mt-7 rounded-sm px-10 py-2 text-3xl"
        >
          Start Run
        </button>
        {best > 0 && <p className="mt-3 text-sm text-ivory/55">Best run: {best.toLocaleString()}</p>}
        <p className="mt-8 max-w-[520px] text-center text-[13px] leading-relaxed text-ivory/45">
          4 venues, 3 racks each, 7 shots a rack. Pot balls in number order for Run Streak mult, play cards onto your shot, and repaint your 15-ball roster as you go.
        </p>
      </div>
    </div>
  );
}

export function VenueClear() {
  const s = useGameStore(useShallow((st) => ({ phase: st.phase, venue: st.venueIndex, payout: st.payout, next: st.continueFromVenue, boss: st.activeBoss, score: st.runScore })));
  if (s.phase !== 'VENUE_CLEAR') return null;
  return (
    <Center>
      <div className="text-sm uppercase tracking-[0.2em] text-amber">Venue cleared</div>
      <h2 className="chalk-stamp font-display text-7xl leading-none">{venueName(s.venue)}</h2>
      {s.boss && <p className="mt-1 text-ivory/70">Beat the boss table: {BOSS_BY_ID[s.boss].name}</p>}
      {s.payout && <p className="mt-3 text-lg text-[#e8c35a]">+${s.payout.total} chips</p>}
      <p className="text-sm text-ivory/55">Run score {s.score.toLocaleString()} · Glass balls are restored for the next venue.</p>
      <button onClick={s.next} className="brass-btn mt-6 rounded-sm px-8 py-1.5 text-2xl">
        To the Pro Shop
      </button>
    </Center>
  );
}

export function EndScreen() {
  const s = useGameStore(
    useShallow((st) => ({ phase: st.phase, score: st.runScore, best: st.bestRunScore, venue: st.venueIndex, rack: st.rackIndex, current: st.currentScore, target: st.targetScore, newRun: st.newRun, quit: st.quitToMenu })),
  );
  if (s.phase !== 'GAME_OVER' && s.phase !== 'VICTORY') return null;
  const won = s.phase === 'VICTORY';
  return (
    <Center>
      <div className={`text-sm uppercase tracking-[0.2em] ${won ? 'text-amber' : 'text-ember'}`}>{won ? 'Grand Final cleared' : 'Out of shots'}</div>
      <h2 className="chalk-stamp font-display text-7xl leading-none">{won ? 'House Champion' : 'Last Call'}</h2>
      {!won && (
        <p className="mt-1 text-ivory/70">
          {venueName(s.venue)} rack {s.rack + 1} (#{globalRack({ venueIndex: s.venue, rackIndex: s.rack })}): {s.current.toLocaleString()} / {s.target.toLocaleString()}
        </p>
      )}
      <p className="mt-3 font-display text-3xl tracking-wide text-ivory">Run score {s.score.toLocaleString()}</p>
      <p className="text-sm text-ivory/55">{s.score >= s.best && s.score > 0 ? 'New best run!' : `Best ${s.best.toLocaleString()}`}</p>
      <div className="mt-6 flex gap-3">
        <button onClick={s.newRun} className="brass-btn rounded-sm px-8 py-1.5 text-2xl">
          New Run
        </button>
        <button onClick={s.quit} className="ghost-btn rounded-sm px-5 py-1.5 text-lg">
          Menu
        </button>
      </div>
    </Center>
  );
}

function Center({ children }: { children: React.ReactNode }) {
  return (
    <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/60">
      <div className="panel rise-in flex flex-col items-center rounded-[4px] px-12 py-8 text-center">{children}</div>
    </div>
  );
}
