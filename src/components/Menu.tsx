import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useShallow } from 'zustand/shallow';
import { playMusic, sfx, unlockAudio } from '../game/audio';
import { shakeScreen } from '../game/engine';
import type { Level, Mode } from '../game/types';
import { useGameStore } from '../store/gameStore';
import { ModeWall } from './ModeWall';

type View = 'main' | 'settings' | 'credits' | 'abandon' | 'modes';

/** Butcher paper slapped onto the table, then each piece of ink stamped on. */
export function Paper({ children }: { children: ReactNode }) {
  useEffect(() => {
    // timed to the paper landing (see .paper in index.css)
    const hit = setTimeout(() => {
      sfx.stamp();
      shakeScreen(4);
    }, 170);
    return () => clearTimeout(hit);
  }, []);
  return <div className="paper w-[440px] max-w-full px-12 pb-10 pt-9">{children}</div>;
}

/** Stamped in `order` after the headline, each with its own gunshot. */
export function Ink({ order = 0, className = '', children }: { order?: number; className?: string; children: ReactNode }) {
  const delay = 360 + order * 180;
  useEffect(() => {
    // 110ms into .ink the text hits the paper
    const hit = setTimeout(() => {
      sfx.gunshot();
      if (!order) shakeScreen(8);
    }, delay + 110);
    return () => clearTimeout(hit);
  }, [delay, order]);
  return (
    <div className={`ink ${className}`} style={{ animationDelay: `${delay}ms` }}>
      {children}
    </div>
  );
}

export function Item({ onClick, children, primary, danger, autoFocus }: { onClick: () => void; children: ReactNode; primary?: boolean; danger?: boolean; autoFocus?: boolean }) {
  return (
    <button
      autoFocus={autoFocus}
      onClick={() => {
        sfx.click();
        onClick();
      }}
      className={`paper-item ${primary ? 'paper-item-primary' : ''} ${danger ? 'text-[#96201a]' : ''}`}
    >
      {children}
    </button>
  );
}

export function Heading({ children }: { children: ReactNode }) {
  return (
    <Ink>
      <h2 className="inked font-display text-[72px] leading-[0.9]">{children}</h2>
    </Ink>
  );
}

export function TitleScreen() {
  const { phase, best, newRun } = useGameStore(useShallow((s) => ({ phase: s.phase, best: s.bestRunScore, newRun: s.newRun })));
  const [view, setView] = useState<View>('main');
  if (phase !== 'MENU') return null;
  const start = (mode: Mode, level?: Level) => {
    unlockAudio();
    sfx.cueCrack(0.7);
    setView('main'); // for the next time the title comes up
    newRun(mode, level);
  };
  return (
    <div className="absolute inset-0 z-40 flex overflow-auto bg-[radial-gradient(ellipse_at_center,rgba(18,17,15,0.2),rgba(18,17,15,0.8))] p-6 phone:p-2">
      <div className="m-auto">
        {view === 'modes' ? <ModeWall onStart={start} onBack={() => setView('main')} /> : <Paper>
          {view === 'main' ? (
            <div className="text-center">
              <Ink>
                <h1 className="inked font-display text-[136px] leading-[0.84]">Chalked</h1>
              </Ink>
              <Ink order={1}>
                <p className="mt-2 text-[17px] font-medium">Stack the deck. Bend the felt.</p>
              </Ink>
              <Ink order={2} className="mt-8">
                <Item
                  primary
                  onClick={() => {
                    unlockAudio();
                    setView('modes');
                  }}
                >
                  Play
                </Item>
              </Ink>
              <div className="relative mt-3">
                <Ink order={3}>
                  <Item onClick={() => setView('settings')}>Settings</Item>
                </Ink>
                <Ink order={4}>
                  <Item onClick={() => setView('credits')}>Credits</Item>
                </Ink>
                {best > 0 && (
                  <Ink order={5} className="pointer-events-none absolute -right-5 -top-1">
                    <div className="best-stamp inked">
                      <span className="text-[13px] font-semibold">Best run</span>
                      <span className="font-display text-[30px] leading-none tabular-nums">{best.toLocaleString()}</span>
                    </div>
                  </Ink>
                )}
              </div>
            </div>
          ) : (
            <SubView view={view} onBack={() => setView('main')} />
          )}
        </Paper>}
      </div>
    </div>
  );
}

/** Opened by the Menu button during a run. A native dialog, so focus stays inside and Escape closes it. */
export function PauseMenu({ onClose }: { onClose: () => void }) {
  const quit = useGameStore((s) => s.quitToMenu);
  const classic = useGameStore((s) => s.mode === 'classic');
  const abandon = classic ? 'Quit game' : 'Abandon run';
  const [view, setView] = useState<View>('main');
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!ref.current!.open) ref.current!.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === e.currentTarget && onClose()}
      onKeyDown={(e) => e.stopPropagation()} // Escape here must not also cancel a card on the table
      aria-label="Menu"
      className="pause m-auto overflow-visible bg-transparent"
    >
      <Paper>
        {view === 'main' ? (
          <div className="text-center">
            <Heading>Time out</Heading>
            <Ink order={1} className="mt-7">
              <Item primary autoFocus onClick={onClose}>
                Resume game
              </Item>
            </Ink>
            <Ink order={2} className="mt-3">
              <Item onClick={() => setView('settings')}>Settings</Item>
            </Ink>
            <Ink order={3}>
              <Item onClick={() => setView('credits')}>Credits</Item>
            </Ink>
            <Ink order={4}>
              <Item danger onClick={() => setView('abandon')}>
                {abandon}
              </Item>
            </Ink>
          </div>
        ) : view === 'abandon' ? (
          <div key="abandon" className="text-center">
            <Heading>{abandon}?</Heading>
            <Ink order={1}>
              <p className="mt-3 text-[15px] leading-6">{classic ? 'The game ends here, with no winner.' : 'Your deck, relics and chips are lost. Your best score is kept.'}</p>
            </Ink>
            <Ink order={2} className="mt-6">
              <Item primary autoFocus onClick={() => setView('main')}>
                Keep playing
              </Item>
            </Ink>
            <Ink order={3}>
              <Item
                danger
                onClick={() => {
                  onClose();
                  quit();
                }}
              >
                {abandon}
              </Item>
            </Ink>
          </div>
        ) : (
          <SubView view={view} onBack={() => setView('main')} />
        )}
      </Paper>
    </dialog>
  );
}

function SubView({ view, onBack }: { view: View; onBack: () => void }) {
  return (
    <>
      <Heading>{view === 'settings' ? 'Settings' : 'Credits'}</Heading>
      <Ink order={1} className="mt-5">
        {view === 'settings' ? <Settings /> : <Credits />}
      </Ink>
      <Ink order={2} className="mt-7">
        <Item primary autoFocus onClick={onBack}>
          Back
        </Item>
      </Ink>
    </>
  );
}

function Settings() {
  const s = useGameStore(useShallow((st) => ({ sound: st.soundVolume, music: st.musicVolume, shake: st.screenShake, muted: st.muted, set: st.setSettings })));
  // the title screen has no music, so the slider plays the table tune there until you leave the page
  useEffect(() => () => {
    if (useGameStore.getState().phase === 'MENU') playMusic(null);
  }, []);
  return (
    <div className="space-y-5">
      <Slider
        label="Sound effects"
        value={s.muted ? 0 : s.sound}
        onChange={(v) => s.set({ soundVolume: v, muted: false })}
        onDone={() => sfx.clack(300)}
      />
      <Slider
        label="Music"
        value={s.muted ? 0 : s.music}
        onChange={(v) => {
          unlockAudio();
          s.set({ musicVolume: v, muted: false });
          if (useGameStore.getState().phase === 'MENU') playMusic('table');
        }}
      />
      <label className="flex cursor-pointer items-center justify-between text-[16px] font-medium">
        Screen shake
        <input
          type="checkbox"
          className="paper-check"
          checked={s.shake}
          onChange={(e) => {
            s.set({ screenShake: e.target.checked });
            sfx.click();
            shakeScreen(10); // shows what was just switched on; does nothing when off
          }}
        />
      </label>
    </div>
  );
}

function Slider({ label, value, onChange, onDone }: { label: string; value: number; onChange: (v: number) => void; onDone?: () => void }) {
  const pct = Math.round(value * 100);
  return (
    <label className="block">
      <span className="flex justify-between text-[16px] font-medium">
        {label}
        <span className="tabular-nums">{pct}%</span>
      </span>
      <input type="range" min={0} max={100} step={5} value={pct} onChange={(e) => onChange(+e.target.value / 100)} onPointerUp={onDone} onKeyUp={onDone} className="paper-slider mt-1" />
    </label>
  );
}

function Credits() {
  return (
    <dl className="space-y-4 text-[15px] leading-6 [&_a:hover]:decoration-2 [&_a]:underline [&_a]:underline-offset-2 [&_dt]:font-semibold">
      <div>
        <dt>Icons</dt>
        <dd>
          Lorc, Delapouite and DarkZaitzev from <Link href="https://game-icons.net">game-icons.net</Link>, recoloured, <Link href="https://creativecommons.org/licenses/by/3.0/">CC BY 3.0</Link>. Cue from{' '}
          <Link href="https://github.com/mdrakibshekh/uix-icons">UIX Icons</Link>, MIT.
        </dd>
      </div>
      <div>
        <dt>Music</dt>
        <dd>
          Shop: “<Link href="https://opengameart.org/content/shop-theme">Buy something!</Link>” by CleytonKauffman. Table: “<Link href="https://opengameart.org/content/icy-cold-blues">Icy Cold Blues</Link>” by Julie Damsgaard (Spring Spring).
        </dd>
      </div>
      <div>
        <dt>Ka-ching, aww, boom, gunshot, beep, chime and demon laugh</dt>
        <dd>
          From <Link href="https://www.myinstants.com">Myinstants</Link>
        </dd>
      </div>
      <div>
        <dt>Cards</dt>
        <dd>
          <Link href="https://opengameart.org/content/54-casino-sound-effects-cards-dice-chips">Casino Audio</Link> by Kenney, CC0
        </dd>
      </div>
    </dl>
  );
}

function Link({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer">
      {children}
    </a>
  );
}

/** Shared SVG filters: chalk/ink grain, and torn paper edges. Mounted once in App. */
export function TextureDefs() {
  return (
    <svg width="0" height="0" className="absolute" aria-hidden>
      <filter id="chalk-grain" x="-2%" y="-2%" width="104%" height="104%">
        <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="7" />
        <feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -5 3.7" />
        <feComposite in="SourceGraphic" operator="in" />
      </filter>
      {/* worn rubber stamp: larger, sparser gaps than chalk */}
      <filter id="ink-wear" x="-2%" y="-2%" width="104%" height="104%">
        <feTurbulence type="fractalNoise" baseFrequency="0.35 0.5" numOctaves="3" seed="3" />
        <feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -9 6.4" />
        <feComposite in="SourceGraphic" operator="in" />
      </filter>
      <filter id="torn-edge" x="-5%" y="-5%" width="110%" height="110%">
        <feTurbulence type="fractalNoise" baseFrequency="0.045" numOctaves="4" seed="11" />
        <feDisplacementMap in="SourceGraphic" scale="13" xChannelSelector="R" yChannelSelector="G" />
      </filter>
    </svg>
  );
}
