import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useShallow } from 'zustand/shallow';
import { playMusic, sfx, unlockAudio } from '../game/audio';
import { shakeScreen } from '../game/engine';
import { LEVELS } from '../game/content';
import type { Level, Mode, Rules, Stakes } from '../game/types';
import type { WuxiaSetup } from '../game/wuxia';
import { inShot, isOnline, useGameStore, venueName } from '../store/gameStore';
import { PVP_URL } from '../net/pvp';
import { usePvpStore } from '../store/pvpStore';
import { Help } from './Help';
import { Index } from './Index';
import { ModeWall } from './ModeWall';
import { wuxiaName } from './Wuxia';

type View = 'main' | 'settings' | 'credits' | 'abandon' | 'modes' | 'replace';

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
  return <div className="paper w-[440px] max-w-full px-12 pb-10 pt-9 phone:pb-6 phone:pt-5">{children}</div>;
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

/** Plain autofocus would scroll a long page down to its button. */
const focusInPlace = (el: HTMLButtonElement | null) => el?.focus({ preventScroll: true });

export function Item({ onClick, children, primary, danger, autoFocus, disabled }: { onClick: () => void; children: ReactNode; primary?: boolean; danger?: boolean; autoFocus?: boolean; disabled?: boolean }) {
  return (
    <button
      disabled={disabled}
      ref={autoFocus ? focusInPlace : undefined}
      onClick={() => {
        sfx.click();
        onClick();
      }}
      className={`paper-item ${primary ? 'paper-item-primary' : ''} ${danger ? 'text-[#6f1511]' : ''}`}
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
  const { phase, best, newRun, resume, saved } = useGameStore(
    useShallow((s) => ({
      phase: s.phase,
      best: s.bestRunScore,
      newRun: s.newRun,
      resume: s.resumeRun,
      saved: s.saved && (s.wuxia ? wuxiaName(s.wuxia, s.level) : s.mode === 'classic' ? `Classic, ${LEVELS[s.level].toLowerCase()} bot` : `${s.mode === 'devil' ? "Devil's Dealing, " : ''}${venueName(s.venueIndex)}, rack ${s.rackIndex + 1} of 3`),
    })),
  );
  const [view, setView] = useState<View>(() => (usePvpStore.getState().code || usePvpStore.getState().problem ? 'modes' : 'main'));
  const [open, setOpen] = useState<'index' | 'help' | null>(null);
  if (phase !== 'MENU') return null;
  const start = (mode: Mode, level?: Level, rules?: Rules, stakes?: Stakes, wuxia?: WuxiaSetup) => {
    unlockAudio();
    sfx.cueCrack(0.7);
    setView('main'); // for the next time the title comes up
    newRun(mode, level, rules, stakes, wuxia);
  };
  return (
    <div className="absolute inset-0 z-40 flex overflow-auto bg-[radial-gradient(ellipse_at_center,rgba(18,17,15,0.2),rgba(18,17,15,0.8))] p-6 phone:p-2">
      <div className="m-auto">
        {view === 'modes' ? <ModeWall onStart={start} onBack={() => setView('main')} /> : <Paper>
          {view === 'main' ? (
            <div className="text-center">
              <Ink>
                <h1 className="inked -mx-10 px-10 font-display text-[136px] leading-[0.84]">Chalked</h1>
              </Ink>
              <Ink order={1}>
                <p className="mt-2 text-[17px] font-medium">Stack the deck. Bend the felt.</p>
              </Ink>
              <Ink order={2} className="mt-8 phone:mt-4">
                <Item
                  primary
                  onClick={() => {
                    unlockAudio();
                    if (saved) resume();
                    else setView('modes');
                  }}
                >
                  {saved ? 'Continue' : 'Play'}
                  {saved && <span className="block pb-1 font-ui text-[14px] font-medium leading-5">{saved}</span>}
                </Item>
              </Ink>
              <div className="relative mt-3">
                {saved && (
                  <Ink order={3}>
                    <Item onClick={() => setView('replace')}>New game</Item>
                  </Ink>
                )}
                <Ink order={saved ? 4 : 3}>
                  <Item onClick={() => setOpen('help')}>How to play</Item>
                </Ink>
                <Ink order={saved ? 5 : 4}>
                  <Item onClick={() => setOpen('index')}>Index</Item>
                </Ink>
                {/* side by side, or a phone cannot fit them all */}
                <Ink order={saved ? 6 : 5} className="grid grid-cols-2">
                  <Item onClick={() => setView('settings')}>Settings</Item>
                  <Item onClick={() => setView('credits')}>Credits</Item>
                </Ink>
                {best > 0 && (
                  <Ink order={saved ? 7 : 6} className="pointer-events-none absolute -right-5 -top-1">
                    <div className="best-stamp inked">
                      <span className="text-[13px] font-semibold">Best run</span>
                      <span className="font-display text-[30px] leading-none tabular-nums">{best.toLocaleString()}</span>
                    </div>
                  </Ink>
                )}
              </div>
            </div>
          ) : view === 'replace' ? (
            <div key="replace" className="text-center">
              <Heading>Start over?</Heading>
              <Ink order={1}>
                <p className="mt-3 text-[15px] leading-6">There is room for one saved game. Yours ({saved}) is lost once a new one starts.{PVP_URL && ' Playing a friend online leaves it alone.'}</p>
              </Ink>
              <Ink order={2} className="mt-6">
                <Item primary autoFocus onClick={() => setView('main')}>
                  Keep it
                </Item>
              </Ink>
              <Ink order={3}>
                <Item danger onClick={() => setView('modes')}>
                  New game
                </Item>
              </Ink>
            </div>
          ) : (
            <SubView view={view} onBack={() => setView('main')} />
          )}
        </Paper>}
      </div>
      {open === 'index' && <Index onClose={() => setOpen(null)} />}
      {open === 'help' && <Help onClose={() => setOpen(null)} />}
    </div>
  );
}

/** Opened by the Menu button during a run. A native dialog, so focus stays inside and Escape closes it. */
export function PauseMenu({ onClose }: { onClose: () => void }) {
  const online = isOnline();
  const home = useGameStore((s) => s.quitToMenu);
  const quit = online ? usePvpStore.getState().leave : home;
  const save = useGameStore((s) => s.saveAndQuit);
  const busy = useGameStore((s) => inShot(s.phase));
  const over = useGameStore((s) => !s.hasRun);
  const [help, setHelp] = useState(false);
  const classic = useGameStore((s) => s.mode === 'classic' || s.mode === 'wuxia');
  const trial = useGameStore((s) => s.wuxia?.game === 'trial');
  const abandon = online ? 'Leave match' : classic ? 'Quit game' : 'Abandon run';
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
      aria-label="Menu"
      className="pause m-auto overflow-visible bg-transparent"
    >
      <Paper>
        {view === 'main' ? (
          <div className="text-center">
            <Heading>{online && !over ? 'No time out' : 'Time out'}</Heading>
            {online && !over && (
              <Ink order={1}>
                <p className="mt-3 text-[15px] leading-6">The match goes on, and so does the clock.</p>
              </Ink>
            )}
            <Ink order={1} className="mt-7">
              {/* closed as a dialog, so the focus goes back to the Menu button */}
              <Item primary autoFocus onClick={() => ref.current!.close()}>
                {over ? 'Back' : 'Resume game'}
              </Item>
            </Ink>
            <Ink order={2} className="mt-3">
              <Item onClick={() => setHelp(true)}>How to play</Item>
            </Ink>
            <Ink order={3} className="grid grid-cols-2">
              <Item onClick={() => setView('settings')}>Settings</Item>
              <Item onClick={() => setView('credits')}>Credits</Item>
            </Ink>
            {!over && !online && (
              <Ink order={4}>
                <Item disabled={busy} onClick={() => save() && onClose()}>
                  {busy ? 'Save after this shot' : 'Save and quit'}
                </Item>
              </Ink>
            )}
            <Ink order={5}>
              {over ? (
                <Item
                  onClick={() => {
                    onClose();
                    quit();
                  }}
                >
                  Main menu
                </Item>
              ) : (
                <Item danger onClick={() => setView('abandon')}>
                  {abandon}
                </Item>
              )}
            </Ink>
          </div>
        ) : view === 'abandon' ? (
          <div key="abandon" className="text-center">
            <Heading>{abandon}?</Heading>
            <Ink order={1}>
              <p className="mt-3 text-[15px] leading-6">{online ? 'Your friend wins the match.' : trial ? 'This table starts over next time. Your stars are kept.' : classic ? 'The game ends here, with no winner.' : 'Your deck, relics and chips are lost. Your best score is kept.'}</p>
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
      {help && <Help onClose={() => setHelp(false)} />}
    </dialog>
  );
}

function SubView({ view, onBack }: { view: View; onBack: () => void }) {
  return (
    <>
      <Heading>{view === 'settings' ? 'Settings' : 'Credits'}</Heading>
      <Ink order={1} className="mt-5 phone:max-h-[calc(var(--app-h)-190px)] phone:overflow-y-auto">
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
        <dt>Wuxia</dt>
        <dd>
          Names in <Link href="https://fonts.google.com/specimen/Ma+Shan+Zheng">Ma Shan Zheng</Link>, SIL Open Font License. Voices, chants and tune from Chinese pool game adverts. Monkey, whip, moo and bone snap from <Link href="https://www.myinstants.com">Myinstants</Link>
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
