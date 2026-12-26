import { useEffect, useState } from 'react';
import { useShallow } from 'zustand/shallow';
import { sfx } from '../game/audio';
import { suitForNumber } from '../game/config';
import { otherGroup, type Group } from '../game/classic';
import { DEAL_BY_ID } from '../game/content';
import { groupDuel, isOnline, loanStart, ranOut, useGameStore } from '../store/gameStore';
import { BallSwatch } from './BallSwatch';
import { CardView } from './CardView';
import { Heading, Ink, Item, Paper } from './Menu';
import { BossIcon } from './RelicIcon';
import { SpinControl } from './SpinControl';

/** Dirty deals only: before every rack the Devil puts a contract on the table. */
export function DealScreen() {
  const s = useGameStore(useShallow((st) => ({ deal: st.phase === 'DEAL' ? st.deal : null, answer: st.answerDeal, start: loanStart(st) })));
  if (!s.deal) return null;
  const d = DEAL_BY_ID[s.deal];
  const curse = d.id === 'loan' ? `He starts this rack with ${s.start.toLocaleString()} points.` : d.curse;
  return (
    <div className="absolute inset-0 z-30 flex overflow-auto bg-black/60 p-6">
      <div className="m-auto">
        <Paper>
          <div className="text-center" role="dialog" aria-label={`The Devil offers a deal: ${d.name}`}>
            <Ink>
              <BossIcon className="mx-auto size-16 text-[#96201a]" />
            </Ink>
            <Heading>{d.name}</Heading>
            <Ink order={1}>
              <dl className="mt-5 space-y-3 text-left text-[16px] leading-6">
                <div>
                  <dt className="font-semibold">You get</dt>
                  <dd>{d.gain}</dd>
                </div>
                <div className="text-[#6f1511]">
                  <dt className="font-semibold">You owe</dt>
                  <dd>{curse}</dd>
                </div>
              </dl>
            </Ink>
            <Ink order={2} className="mt-7">
              <Item primary onClick={() => s.answer(true)}>
                Sign it
              </Item>
            </Ink>
            <Ink order={3} className="mt-2">
              <Item onClick={() => s.answer(false)}>No deal</Item>
            </Ink>
          </div>
        </Paper>
      </div>
    </div>
  );
}

/** The Devil's cards land beside the table as he plays them, and stay until his shot is over. */
export function DevilCards() {
  const played = useGameStore((s) => (s.turn === 'bot' && s.phase !== 'SCORING' ? s.played : null));
  if (!played?.length) return null;
  return (
    <div className="absolute right-4 top-4 z-20 flex flex-col phone:[zoom:0.65]" aria-live="polite">
      <p className="mb-3 flex items-center gap-2 text-[14px] text-[#ff5a52] phone:sr-only">
        <BossIcon className="size-6" />
        The Devil plays
      </p>
      {played.map((c, i) => (
        <div key={c.uid} tabIndex={0} className="card-peek pop-in relative rounded hover:z-10 focus-visible:z-10" style={{ marginTop: i ? -52 : 0, rotate: `${i % 2 ? 2.5 : -2.5}deg` }}>
          <CardView cardId={c.cardId} finish={c.finish} />
        </div>
      ))}
    </div>
  );
}

/** The Devil after a miss: head hanging, brows up, crying. */
export function SadSkull() {
  return (
    <div className="sad-skull relative text-[#8fb3cf]">
      <BossIcon className="block size-(--face)" />
      <svg viewBox="0 0 512 512" className="absolute inset-0 size-full overflow-visible" aria-hidden>
        {/* the angry eyes filled in, and droopy ones cut over them */}
        <path d="M112 236a68 52 0 0 1 126-20l-22 46-60 26zM400 236a68 52 0 0 0-126-20l22 46 60 26z" fill="currentColor" />
        <path d="M228 196C222 246 206 272 172 274C146 274 128 262 122 246C164 240 196 222 228 196ZM284 196C290 246 306 272 340 274C366 274 384 262 390 246C348 240 316 222 284 196Z" fill="#0c1a15" />
        <path className="tear" d="M160 280c-16 26-22 36-22 48a22 22 0 0 0 44 0c0-12-6-22-22-48Z" fill="#4aa3ea" />
        <path className="tear tear-late" d="M352 280c-16 26-22 36-22 48a22 22 0 0 0 44 0c0-12-6-22-22-48Z" fill="#4aa3ea" />
      </svg>
    </div>
  );
}

/** Two arms wound out from the middle. */
const ARMS = [0, Math.PI].map((from) =>
  Array.from({ length: 90 }, (_, i) => {
    const a = from + (i / 89) * Math.PI * 3.6;
    const r = 14 + (i / 89) ** 1.15 * 132;
    return `${i ? 'L' : 'M'}${(150 + Math.cos(a) * r).toFixed(1)} ${(150 + Math.sin(a) * r).toFixed(1)}`;
  }).join(''),
);

/** Chalk spiral in the middle of the table as the turn passes, saying whose it is now. */
export function TurnSpiral() {
  const [note, setNote] = useState<{ id: number; you: boolean; title: string; sub: string; big: boolean } | null>(null);
  useEffect(() => {
    let shooter = useGameStore.getState().turn;
    let gone = ranOut(useGameStore.getState(), 'you');
    let timer = 0;
    const stop = useGameStore.subscribe((s, prev) => {
      if (s.phase === prev.phase && !(isOnline() && s.turn !== prev.turn && prev.turn)) return; // a skipped turn has no shot in between
      if (s.phase !== 'AIMING') {
        setNote(null);
        if (s.phase === 'SIMULATING') shooter = s.turn;
        return;
      }
      if (s.mode === 'chalked' || s.wuxia?.game === 'trial' || !s.hasRun || (prev.phase !== 'SCORING' && prev.phase !== 'SIMULATING' && !(isOnline() && prev.phase === 'AIMING'))) return;
      const you = s.turn === 'you';
      const him = s.mode === 'devil' ? 'The Devil' : isOnline() ? 'Your friend' : s.mode === 'wuxia' ? 'Your rival' : 'The bot';
      const cleared = you && groupDuel(s) && !gone && ranOut(s, 'you');
      if (you) gone = ranOut(s, 'you'); // on his turn it waits: the note then is about him
      const stays = s.turn === shooter;
      const title = cleared ? `Your ${s.classic.group}s are gone!` : !stays ? (you ? 'Your turn' : `${him}'s turn`) : s.classic.again ? (you ? 'Go again' : `${him} goes again`) : you ? 'Your turn' : `${him}'s turn`;
      const placed = s.mode !== 'devil' && s.ballInHand ? `. ${you ? 'Place the cue ball anywhere' : `${him} places the cue ball`}` : '';
      const sub = cleared ? 'Now you can pot any ball you like' : s.classic.call ? s.classic.call + placed : (stays && !s.classic.again && !isOnline() ? (you ? 'He is out of shots' : 'You are out of shots') : '');
      sfx.chalkBrush();
      setNote({ id: performance.now(), you, title, sub, big: cleared });
      clearTimeout(timer);
      timer = window.setTimeout(() => setNote(null), cleared ? 2800 : 1500);
    });
    return () => {
      stop();
      clearTimeout(timer);
    };
  }, []);
  if (!note) return null;
  return (
    <div key={note.id} className={`turn-note ${note.big ? 'turn-note-long' : ''} ${note.you ? 'text-[#62b0ea]' : 'text-[#ff5a52]'}`} role="status">
      <svg viewBox="0 0 300 300" className={`turn-spiral ${note.you ? '' : 'turn-spiral-his'}`} aria-hidden>
        {ARMS.map((d) => (
          <path key={d} d={d} pathLength={1} />
        ))}
      </svg>
      <div className="relative text-center [text-shadow:0_3px_18px_rgba(0,0,0,0.9)]">
        <p className={`font-display text-[88px] leading-[0.9] ${note.big ? 'phone:text-[50px]' : 'phone:text-[60px]'}`}>{note.title}</p>
        {note.sub && <p className="mt-2 text-[20px] font-medium text-fg phone:mt-1 phone:text-[16px]">{note.sub}</p>}
      </div>
    </div>
  );
}

/** Classic has no cards, so the dock is just who has which balls left, and the spin. */
export function ClassicDock() {
  const s = useGameStore(useShallow((st) => ({ group: st.classic.group, turn: st.turn, table: st.tableIds, over: !st.hasRun })));
  // the last word of a finished game stays with the end screen
  useEffect(() => {
    if (!s.over && s.group) sfx.chalkBrush();
  }, [s.group, s.over]);
  return (
    <footer className="relative z-10 flex h-28 shrink-0 items-center justify-between gap-6 border-t border-line bg-base px-6 phone:h-full phone:w-[108px] phone:flex-col phone:items-center phone:gap-2 phone:border-l phone:border-t-0 phone:p-2">
      <Balls name="You" group={s.group} table={s.table} up={s.turn === 'you' && !s.over} />
      <SpinControl />
      <Balls name="The bot" group={otherGroup(s.group)} table={s.table} up={s.turn === 'bot' && !s.over} right />
    </footer>
  );
}

function Balls({ name, group, table, up, right }: { name: string; group: Group | null; table: number[]; up: boolean; right?: boolean }) {
  const own = group && Array.from({ length: 15 }, (_, i) => i + 1).filter((id) => suitForNumber(id) === group);
  const cleared = !!own && !own.some((id) => table.includes(id));
  return (
    <div className={`w-[340px] min-w-0 phone:w-full phone:text-left ${right ? 'text-right phone:order-2' : ''}`}>
      <p className="text-[14px]">
        <span className={`font-display text-[26px] leading-none ${up ? 'text-chalk' : ''}`}>{name}</span>
        <span className="ml-2 text-fg-2 phone:ml-0 phone:block phone:text-[12px]">{group ? (cleared ? 'on the 8' : `${group}s`) : 'no suit yet'}</span>
      </p>
      <div className={`mt-2 flex h-8 gap-1.5 phone:grid phone:h-auto phone:grid-cols-4 phone:gap-1 phone:[&_svg]:size-5 ${right ? 'justify-end' : ''}`}>
        {own &&
          [...own, 8].map((id) => (
            <span key={id} className={`transition-opacity duration-300 ${table.includes(id) && (id !== 8 || cleared) ? '' : 'opacity-20'}`}>
              <BallSwatch ident={{ number: id, suit: suitForNumber(id) }} size={32} />
            </span>
          ))}
      </div>
    </div>
  );
}
