import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { useShallow } from 'zustand/shallow';
import { sfx } from '../game/audio';
import { isCode, other, PVP, PVP_POOL, WAIT, type RoomView, type Seat } from '../game/pvp';
import type { MoveId, Side } from '../game/types';
import { MOVE_BY_ID } from '../game/wuxia';
import { isOnline, useGameStore } from '../store/gameStore';
import { roomLink, usePvpStore, type Problem } from '../store/pvpStore';
import { AIM } from './Help';
import { Slate } from './RackSummary';
import { MoveArt, Qi, MoveCard, WUXIA_TITLE, WuxiaTune } from './Wuxia';

/** Wuxia against a friend: the room up to the first shot, and what is around the table after it. Coin, clock and stamps are drawn in CSS for now. */
export function Friend({ onBack }: { onBack: () => void }) {
  const { code, room, link, problem, leave } = usePvpStore();
  const out = () => {
    sfx.click();
    leave();
    onBack();
  };
  const board = room?.phase === 'ban' || room?.phase === 'draft';
  return (
    <div className={`wall flex flex-col items-center ${board ? 'gap-5 phone:gap-2' : room?.phase === 'play' ? 'gap-7 phone:gap-3' : 'gap-7 phone:gap-5'}`}>
      <WuxiaTune />
      {board ? (
        <Board room={room} onLeave={out} />
      ) : (
        <>
          <h2 className={`chalked font-display text-[72px] leading-[0.8] ${room?.phase === 'play' ? 'phone:text-[44px]' : ''}`}>{room?.phase === 'play' ? 'Ready' : room?.phase === 'over' ? 'Match over' : code ? 'Your room' : WUXIA_TITLE.friend}</h2>
          {problem ? <Trouble what={problem} /> : !code ? <Door /> : !room ? <Dialling code={code} /> : room.phase === 'lobby' ? <Lobby code={code} /> : room.phase === 'play' ? <Drafted room={room} /> : <Over room={room} />}
          <button className={`plaque ${room?.phase === 'play' ? 'phone:h-11!' : 'phone:h-14! phone:px-10! phone:text-[28px]!'}`} onClick={out}>
            {room?.phase === 'lobby' ? 'Close the room' : room?.phase === 'play' ? 'Leave match' : 'Back'}
          </button>
        </>
      )}
      {room && link !== 'on' && <p role="alert" className="surface rounded-xl px-4 py-2 text-[15px] text-[#ff7a72]">Connection lost, trying again</p>}
    </div>
  );
}

const Panel = ({ className, children }: { className: string; children: ReactNode }) => <div className={`slate rise-in max-w-full px-10 py-7 ${className}`}>{children}</div>;

// ── Getting in ──────────────────────────────────────────────────────
function Door() {
  const { create, join, making } = usePvpStore();
  const [timer, setTimer] = useState(PVP.timer);
  const [typed, setTyped] = useState('');
  const go = () => isCode(typed) && (sfx.stamp(), join(typed));
  return (
    <Panel className="flex w-[720px] max-w-full text-left">
      <section className="flex flex-1 flex-col items-start gap-4 pr-9">
        <h3 className="font-display text-[34px] leading-none">Make a room</h3>
        <div role="group" aria-label="Seconds for each turn">
          <p className="mb-2 text-[15px] text-fg-2">Seconds for each turn</p>
          <div className="flex gap-2">
            {PVP.timers.map((t) => (
              <button key={t} aria-pressed={t === timer} className="plaque phone:h-12! phone:text-[24px]!" onClick={() => (sfx.click(), setTimer(t))}>
                {t}
              </button>
            ))}
          </div>
        </div>
        <button autoFocus className="btn btn-primary btn-lg mt-auto" disabled={making} onClick={() => (sfx.stamp(), void create(timer))}>
          {making ? 'Opening' : 'Get a code'}
        </button>
      </section>
      <form
        className="flex flex-1 flex-col items-start gap-4 border-l border-line pl-9"
        onSubmit={(e) => {
          e.preventDefault();
          go();
        }}
      >
        <h3 className="font-display text-[34px] leading-none">Join a friend</h3>
        <label className="text-[15px] text-fg-2">
          Their 4 letters
          <input
            className="code-input mt-2"
            value={typed}
            onChange={(e) => setTyped(e.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4))}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            placeholder="ABCD"
          />
        </label>
        <button className="btn btn-secondary btn-lg mt-auto" disabled={!isCode(typed)}>
          Join
        </button>
      </form>
    </Panel>
  );
}

function Lobby({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const copy = async () => {
    sfx.stamp();
    try {
      await navigator.clipboard.writeText(roomLink(code));
      setCopied(true);
    } catch {
      field.current!.select(); // not allowed: at least it can be copied by hand
    }
  };
  return (
    <Panel className="flex w-[560px] max-w-full flex-col items-center text-center">
      <p className="text-[16px] text-fg-2">Tell your friend this code</p>
      <p className="chalked mt-2 pl-[0.12em] font-display text-[132px] leading-[0.9] tracking-[0.12em] text-[#f3c64a]" aria-label={[...code].join(' ')}>
        {code}
      </p>
      <p className="mt-3 text-[16px] text-fg-2">or send them the link</p>
      <div className="mt-2 flex w-full gap-2">
        <input ref={field} readOnly value={roomLink(code)} aria-label="Link to this room" className="min-w-0 flex-1 rounded border border-line bg-black/30 px-3 text-[14px] text-fg select-text" onFocus={(e) => e.target.select()} />
        <button autoFocus className="btn btn-primary btn-lg" onClick={copy}>
          {copied ? 'Copied' : 'Copy link'}
        </button>
      </div>
      <p role="status" className="mt-5 text-[16px]">
        Waiting for your friend<span className="dots" aria-hidden />
      </p>
    </Panel>
  );
}

function Dialling({ code }: { code: string }) {
  const lost = usePvpStore((s) => s.link === 'lost');
  return (
    <Panel className="w-[420px] max-w-full text-center text-[17px]">
      <p role="status">
        {lost ? 'The room server does not answer, trying again' : `Going to room ${code}`}
        <span className="dots" aria-hidden />
      </p>
    </Panel>
  );
}

const TROUBLE: Record<Problem, [title: string, text: string]> = {
  missing: ['There is no such room', 'Check the 4 letters with your friend. A room closes 10 minutes after everyone has left it.'],
  full: ['That room is full', 'Two players are in it already. Make a new one, or ask for another code.'],
  version: ['The game was updated', 'Refresh the page, and ask your friend to do the same. Then try the code again.'],
  elsewhere: ['You opened this room in another tab', 'Your seat moved there.'],
  offline: ['The room server cannot be reached', 'Check your connection and try again.'],
};
function Trouble({ what }: { what: Problem }) {
  const [title, text] = TROUBLE[what];
  return (
    <Panel className="w-[480px] max-w-full text-center">
      <div role="alert">
        <h3 className="font-display text-[36px] leading-none">{title}</h3>
        <p className="mt-3 text-[16px] leading-6 text-fg-2">{text}</p>
      </div>
      <button autoFocus className="btn btn-primary btn-lg mt-6" onClick={() => (sfx.click(), what === 'version' ? location.reload() : usePvpStore.setState({ problem: null }))}>
        {what === 'version' ? 'Refresh' : 'OK'}
      </button>
    </Panel>
  );
}

const ending = ({ winner, seat, why }: RoomView) => {
  const won = winner === seat;
  if (why === 'health') return won ? 'Your friend has no health left.' : 'You have no health left.';
  if (why === 'left') return 'Your friend left the match.';
  return won ? 'Your friend was away for more than a minute.' : 'You were away for more than a minute.';
};

function Over({ room }: { room: RoomView }) {
  return (
    <Panel className="flex w-[460px] max-w-full flex-col items-center text-center">
      <p role="status" className="text-[18px] leading-6">
        {ending(room)}
      </p>
      <Rematch room={room} />
    </Panel>
  );
}

/** Both have to want it. */
function Rematch({ room }: { room: RoomView }) {
  const mine = room.again[room.seat];
  const theirs = room.again[other(room.seat)];
  if (room.rival === 'none') return room.why === 'health' ? <p role="status" className="mt-5 text-[15px] text-fg-2">Your friend has left the room</p> : null; // nobody left to play
  return (
    <div className="mt-6 flex flex-col items-center gap-3">
      <button autoFocus disabled={mine} className="btn btn-primary btn-lg" onClick={() => (sfx.stamp(), usePvpStore.getState().rematch())}>
        Rematch
      </button>
      <p role="status" className="min-h-5 text-[15px] leading-5 text-fg-2">
        {room.rival === 'away' ? 'Your friend lost the connection' : mine ? 'Waiting for your friend' : theirs ? 'Your friend wants a rematch' : ''}
      </p>
    </div>
  );
}

// ── Ban and draft ───────────────────────────────────────────────────
/** Milliseconds left on the room's clock, or null when it stands still. */
function useLeft(of: 'endsAt' | 'awayUntil' = 'endsAt') {
  const endsAt = usePvpStore((s) => s[of]);
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    if (endsAt === null) return;
    setNow(performance.now());
    const tick = setInterval(() => setNow(performance.now()), 100);
    return () => clearInterval(tick);
  }, [endsAt]);
  return endsAt === null ? null : Math.max(0, endsAt - now);
}

function Clock({ left }: { left: number }) {
  const secs = Math.ceil(left / 1000);
  return (
    <div role="timer" className={`turn-clock ${secs <= 5 ? 'turn-clock-late' : ''}`} aria-label={`${secs} seconds left`}>
      {secs}
    </div>
  );
}

const LAND = 1700; // ms a coin is in the air, of the WAIT.flip it is on screen for

function Board({ room, onLeave }: { room: RoomView; onLeave: () => void }) {
  const { ban, pick } = usePvpStore();
  const left = useLeft() ?? 0;
  const { seat, bans, banned, first, moves } = room;
  const them = other(seat);
  const count = moves[0].length + moves[1].length;
  const up = count % 2 ? other(first) : first;
  const banning = room.phase === 'ban';
  // the coins come out of the first pick's time, so a refresh drops you back in the middle of one
  const flips = banning || count ? 0 : bans[0] === bans[1] ? 1 : 2;
  const spare = left - room.timer * 1000;
  const coin = spare > 0 && flips ? (spare > WAIT.flip ? 'ban' : 'first') : null;
  const mine = !banning && !coin && up === seat;
  const chosen = bans[seat];
  const title = banning ? 'Ban a move' : coin ? 'Heads or tails' : mine ? 'Your pick' : "Your friend's pick";
  const text = banning
    ? chosen
      ? 'Your friend is still choosing'
      : bans[them]
        ? 'Your friend has chosen. If you ban different moves, a coin decides'
        : 'In secret. If you ban different moves, a coin decides'
    : coin
      ? flips === 1 && bans[0]
        ? `You both banned ${MOVE_BY_ID[bans[0] as MoveId].name}`
        : ' '
      : `Three each. ${moves[seat].length} of ${PVP.moves} yours, ${moves[them].length} of ${PVP.moves} your friend's`;

  // a pick lands with a stamp, on both screens
  const seen = useRef(count);
  useEffect(() => {
    if (count > seen.current) sfx.stamp();
    seen.current = count;
  }, [count]);

  return (
    <>
      <header className="flex w-full items-center justify-between gap-6">
        <button className="plaque phone:h-12! phone:text-[24px]!" onClick={onLeave}>
          Leave
        </button>
        <div className="text-center" role="status">
          <h2 className="chalked font-display text-[60px] leading-[0.85] phone:text-[44px]">{title}</h2>
          <p className="mt-2 min-h-5 text-[15px] font-medium leading-5 text-fg [text-shadow:0_1px_4px_#000] phone:mt-1 phone:text-[17px]">{room.rival === 'away' ? <Away /> : text}</p>
        </div>
        <Clock left={Math.min(left, room.timer * 1000)} />
      </header>
      <div className="relative">
        <div className="grid grid-cols-4 gap-3 phone:gap-2" inert={!!coin}>
          {PVP_POOL.map((id, i) => {
            const by = moves[seat].includes(id) ? 'you' : moves[them].includes(id) ? 'friend' : null;
            const gone = !banning && !coin && id === banned;
            const can = banning ? !chosen : mine && !by && !gone;
            const on = by === 'you' || (banning && chosen === id);
            return (
              <button
                key={id}
                disabled={!can}
                aria-pressed={on}
                className={`pick-tile relative stock-in ${on ? 'pick-tile-on' : ''} ${by === 'friend' ? 'pick-tile-theirs' : ''} ${by || on ? 'pick-tile-kept' : ''}`}
                style={{ animationDelay: `${i * 50}ms` }}
                onClick={() => (banning ? (sfx.stamp(), ban(id)) : pick(id))}
              >
                <MoveCard move={MOVE_BY_ID[id]} />
                {gone && <Mark kind="ban">Banned</Mark>}
                {banning && chosen === id && <Mark kind="ban">Your ban</Mark>}
                {by && <Mark kind={by}>{by === 'you' ? 'Yours' : "Friend's"}</Mark>}
              </button>
            );
          })}
        </div>
        {coin && <Toss key={coin} room={room} what={coin} since={WAIT.flip - (coin === 'ban' ? spare - WAIT.flip : spare)} />}
      </div>
    </>
  );
}

/** They are gone, and lose when they stay away. */
function Away() {
  const left = useLeft('awayUntil');
  return <>Your friend lost the connection{left !== null && ` and has ${Math.ceil(left / 1000)} s to come back`}</>;
}

const Mark = ({ kind, children }: { kind: 'ban' | 'you' | 'friend'; children: ReactNode }) => <span className={`move-mark move-mark-${kind}`}>{children}</span>;

/** The coin over the table. It lands on the player it favours. `since` is how long ago it was thrown. */
function Toss({ room, what, since }: { room: RoomView; what: 'ban' | 'first'; since: number }) {
  const { seat, bans, banned, first } = room;
  const ofSeat = (s: Seat) => bans[s] as MoveId;
  const winner = what === 'first' ? first : ofSeat(0) === banned ? 0 : 1;
  const you = winner === seat;
  const landed = since >= LAND;
  const [delay] = useState(-since); // the animation starts where the throw already is
  useEffect(() => sfx.coin(false), []);
  useEffect(() => {
    if (landed) sfx.coin(true);
  }, [landed]);
  const side = (s: Seat) => (
    <div className={`toss-side ${landed && winner !== s ? 'toss-side-off' : ''}`}>
      <p className="font-display text-[30px] leading-none">{s === seat ? 'You' : 'Your friend'}</p>
      {what === 'ban' && (
        <div className="pick-tile relative mt-2">
          <MoveArt move={MOVE_BY_ID[ofSeat(s)]} />
          <span className="px-2.5 pb-1.5 pt-2 font-display text-[21px] leading-[0.95]">{MOVE_BY_ID[ofSeat(s)].name}</span>
          {landed && winner === s && <Mark kind="ban">Banned</Mark>}
        </div>
      )}
    </div>
  );
  return (
    <div className="toss">
      <p className="mb-6 text-[18px] text-fg">{what === 'ban' ? 'Whose ban counts?' : 'Who picks first?'}</p>
      <div className="flex items-center justify-center gap-10">
        {side(seat)}
        <div className="coin" style={{ '--turns': `${you ? 5 : 5.5}turn`, animationDelay: `${delay}ms` } as CSSProperties} aria-hidden>
          <span className="coin-face">You</span>
          <span className="coin-face coin-back">Friend</span>
        </div>
        {side(other(seat))}
      </div>
      <p role="status" className="min-h-8 font-display text-[30px] leading-8 text-[#ffd34d]">
        {landed && (what === 'ban' ? `${MOVE_BY_ID[banned!].name} is out` : you ? 'You pick first, your friend shoots first' : 'Your friend picks first, you shoot first')}
      </p>
    </div>
  );
}

/** Both have their three. */
function Drafted({ room }: { room: RoomView }) {
  const [fresh] = useState(() => !useGameStore.getState().hint); // has never shot before, and there is no time to read once the clock runs
  const { seat, moves, first } = room;
  const hand = (s: Seat) => (
    <div className="flex-1">
      <h3 className="mb-3 font-display text-[30px] leading-none phone:mb-1.5 phone:text-[24px]">{s === seat ? 'You' : 'Your friend'}</h3>
      <div className="flex flex-col gap-2.5 phone:gap-1.5">
        {moves[s].map((id) => (
          <div key={id} className="flex items-center gap-3 text-left">
            <MoveArt move={MOVE_BY_ID[id]} className="w-[104px] shrink-0 rounded phone:w-[64px]" />
            <span className="font-display text-[22px] leading-6">{MOVE_BY_ID[id].name}</span>
          </div>
        ))}
      </div>
    </div>
  );
  return (
    <Panel className="w-[720px] max-w-full text-center phone:py-3">
      <div className="flex gap-9">
        {hand(seat)}
        {hand(other(seat))}
      </div>
      <p role="status" className="mt-6 text-[18px] phone:mt-2">
        {first === seat ? 'Your friend shoots first' : 'You shoot first'}.
      </p>
      {fresh && <p className="mt-3 text-[16px] font-medium leading-6 text-[#ffd34d] phone:mt-0.5">{AIM}</p>}
    </Panel>
  );
}

// ── Around the table ────────────────────────────────────────────────
/** The slate in the top bar: both players' health and Qi, and the clock between them. */
export function PvpScore() {
  const s = useGameStore(useShallow((st) => ({ w: st.wuxia!, turn: st.turn, over: !st.hasRun })));
  const timer = usePvpStore((st) => st.room?.timer ?? PVP.timer);
  const left = useLeft();
  const secs = left === null ? null : Math.ceil(left / 1000);
  const sudden = s.w.turns >= PVP.sudden;
  return (
    <div className="flex items-center gap-5 max-[1100px]:gap-3 phone:flex-col phone:items-stretch phone:gap-1.5">
      <Health name="You" side="you" w={s.w} up={s.turn === 'you' && !s.over} />
      <div className="flex items-center gap-3 phone:justify-center phone:gap-1.5">
        <div role="timer" className={`turn-clock turn-clock-small ${secs === null ? 'turn-clock-still' : secs <= 5 ? 'turn-clock-late' : ''}`} aria-label={secs === null ? 'The clock stands still' : `${secs} seconds left`}>
          {secs ?? timer}
        </div>
        <div className="w-[88px] text-[12px] leading-4 text-[#c9cfc8] phone:w-auto phone:text-[11px] phone:leading-3">
          Turn {s.w.turns}
          <span className={`block ${sudden ? 'text-[#ff7a72]' : 'phone:hidden'}`}>{sudden ? `${PVP.suddenDamage} damage a ball` : `${PVP.damage} damage a ball`}</span>
        </div>
      </div>
      <Health name="Friend" side="bot" w={s.w} up={s.turn === 'bot' && !s.over} />
    </div>
  );
}

function Health({ name, side, w, up }: { name: string; side: Side; w: NonNullable<ReturnType<typeof useGameStore.getState>['wuxia']>; up: boolean }) {
  const n = w.health[side];
  return (
    <div className={`flex items-center gap-3 transition-opacity duration-150 phone:gap-1.5 ${up ? '' : 'opacity-60'}`} role="img" aria-label={`${name}: ${n} of ${PVP.health} health, ${w.qi[side]} Qi`}>
      <div>
        <div className="whitespace-nowrap text-[12px] leading-4 text-[#c9cfc8] phone:text-[11px] phone:leading-3">{name}</div>
        <div className={`chalked min-w-8 font-display text-[30px] leading-none tabular-nums phone:text-[24px] ${n <= 5 ? 'text-[#ff7a72]' : ''}`}>{n}</div>
      </div>
      <div className="space-y-2 phone:space-y-1">
        <div className="health">
          <span className="health-lost" style={{ width: `${(n / PVP.health) * 100}%` }} />
          <span className={`health-left ${side === 'bot' ? 'health-theirs' : ''}`} style={{ width: `${(n / PVP.health) * 100}%` }} />
        </div>
        <Qi n={w.qi[side]} small />
      </div>
    </div>
  );
}

/** Why nothing happens: a line that is down, or a screen that is still busy. */
export function PvpNotes() {
  const playing = useGameStore((s) => s.hasRun && s.phase !== 'MENU') && isOnline();
  const stuck = useGameStore((s) => s.phase === 'AIMING');
  const { link, away, idle } = usePvpStore(useShallow((s) => ({ link: s.link, away: s.room?.rival === 'away', idle: s.endsAt === null })));
  const [slow, setSlow] = useState(false);
  const waiting = playing && stuck && idle;
  useEffect(() => {
    setSlow(false);
    if (!waiting) return;
    const t = setTimeout(() => setSlow(true), 1200);
    return () => clearTimeout(t);
  }, [waiting]);
  if (!playing) return null;
  const text = link !== 'on' ? 'Connection lost, trying again' : away ? <Away /> : waiting && slow ? "Waiting for your friend's screen" : null;
  return (
    text && (
      <p role="alert" className="surface rise-in absolute bottom-3 left-1/2 z-30 w-max max-w-full -translate-x-1/2 rounded-xl px-4 py-2 text-[15px] text-fg phone:bottom-1 phone:py-1">
        {text}
        {(link !== 'on' || !away) && <span className="dots" aria-hidden />}
      </p>
    )
  );
}

/** The match is over. */
export function PvpResult() {
  const { room, leave } = usePvpStore();
  const won = useGameStore((s) => s.phase === 'VICTORY');
  const { you, bot } = useGameStore((s) => s.wuxia!.health);
  if (room?.phase !== 'over') return null;
  return (
    <Slate className="slate-short flex min-w-[420px] flex-col items-center text-center">
      <p className={`text-[15px] ${won ? 'text-fg-2' : 'text-neg'}`}>{ending(room)}</p>
      <h2 className="mt-1 chalked font-display text-[64px] leading-none">{won ? 'You win' : 'Your friend wins'}</h2>
      <p className="mt-2 text-[15px] tabular-nums text-fg-2">
        Health: you {you}, your friend {bot}
      </p>
      <Rematch room={room} />
      <button autoFocus={room.rival === 'none'} onClick={() => (sfx.click(), leave())} className={`btn btn-secondary btn-lg ${room.rival === 'none' ? 'mt-6' : 'mt-1'}`}>
        Leave
      </button>
    </Slate>
  );
}
