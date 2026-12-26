import { create } from 'zustand';
import { other, WAIT, type ClientMsg, type RoomMsg, type RoomView, type Seat } from '../game/pvp';
import type { MoveId } from '../game/types';
import { connect, createRoom, PVP_URL, type Connection, type Link } from '../net/pvp';
import { isOnline, leaveOnline, startOnline, useGameStore } from './gameStore';

export type Problem = 'missing' | 'full' | 'version' | 'elsewhere' | 'offline';

interface Pvp {
  code: string | null; // the room this page sits in, or is on its way to
  link: Link | null;
  room: RoomView | null;
  endsAt: number | null; // on performance.now(), when the clock runs out
  awayUntil: number | null; // the same, for when an absent friend loses
  problem: Problem | null;
  making: boolean;
  create(timer: number): Promise<void>;
  join(code: string): void;
  ban(move: MoveId): void;
  pick(move: MoveId): void;
  rematch(): void;
  leave(): void;
}

/** Which seat is ours, for as long as the tab is open: a refresh sits down in it again. */
const SEAT = 'chalked.room';
function readSeat(): { code: string; key: string } | null {
  try {
    return JSON.parse(sessionStorage.getItem(SEAT) ?? 'null');
  } catch {
    return null;
  }
}
function keepSeat(seat: { code: string; key: string } | null) {
  try {
    if (seat) sessionStorage.setItem(SEAT, JSON.stringify(seat));
    else sessionStorage.removeItem(SEAT);
  } catch {
    /* then a refresh loses the seat */
  }
}

let line: Connection | null = null;
export const tell = (m: ClientMsg) => line?.send(m);

/** What the table has yet to show, in the order it came. The engine takes it from here when the balls on this screen are done. */
export type Heard = RoomMsg & { at: number; back: boolean }; // when it came, and whether it is the first word after the line was down
export const inbox: Heard[] = [];

const HANDS_FOR = 2600; // ms the two hands are up before the table is
const READ_FOR = 6500; // with how to shoot under them, for someone who never has. The room waits 8 s
let starting: ReturnType<typeof setTimeout> | undefined;

const nowhere = { code: null, link: null, room: null, endsAt: null, awayUntil: null, making: false };

/** The room as this page knows it. Nothing here is ever saved. */
export const usePvpStore = create<Pvp>()((set, get) => {
  function hang(problem: Problem | null) {
    line?.close();
    line = null;
    keepSeat(null);
    clearTimeout(starting);
    inbox.length = 0;
    set({ ...nowhere, problem });
    leaveOnline();
  }
  /** From the draft, or a fresh page, to the table. */
  function begin(first: Heard) {
    const { seat, moves, duel, n } = get().room!;
    startOnline(moves[seat], moves[other(seat)]);
    const { hint, setSettings } = useGameStore.getState();
    if (!n && !hint) setSettings({ hint: 1 }); // how to shoot has been read, and now the clock runs
    useGameStore.getState().followRoom(seat, duel!, useGameStore.getState().tableIds);
    inbox.unshift(first);
  }
  let wasLost = false;
  function hear(m: RoomMsg) {
    const { room } = get();
    const at = performance.now();
    const heard: Heard = { ...m, at, back: wasLost };
    if (m.t === 'room') {
      wasLost = false;
      const { rivalLeft } = m.room;
      set({ awayUntil: rivalLeft === null ? null : at + rivalLeft });
      const { phase, step, n, left } = m.room;
      if (isOnline() && (phase === 'play' || phase === 'over')) return void inbox.push(heard);
      clearTimeout(starting);
      inbox.length = 0;
      set({ room: m.room, endsAt: left === null || phase === 'play' ? null : at + left });
      leaveOnline(); // a rematch: back to the bans
      if (phase === 'play') starting = setTimeout(begin, n || step !== 'sync' ? 0 : useGameStore.getState().hint ? HANDS_FOR : READ_FOR, heard);
    } else if (m.t === 'aim' || m.t === 'shot' || m.t === 'steer' || m.t === 'settled' || m.t === 'clock') inbox.push(heard);
    else if (m.t === 'rival' && room) set({ room: { ...room, rival: m.here ? 'here' : 'away' }, awayUntil: m.here || room.phase === 'lobby' || room.phase === 'over' ? null : at + WAIT.rejoin });
    else if (m.t === 'refused') hang(m.why);
  }
  return {
    ...nowhere,
    problem: null,

    async create(timer) {
      if (get().making) return;
      set({ making: true, problem: null });
      try {
        const code = await createRoom(timer);
        if (get().making) get().join(code);
      } catch {
        set({ making: false, problem: 'offline' });
      }
    },

    join(code) {
      line?.close();
      const was = readSeat();
      const key = was?.code === code ? was.key : crypto.getRandomValues(new Uint32Array(4)).join('-');
      keepSeat({ code, key });
      set({ ...nowhere, code, problem: null });
      line = connect(code, key, { message: hear, link: (link) => (link === 'lost' && (wasLost = true), set({ link })), end: (why) => why !== 'refused' && hang(why === 'elsewhere' ? why : null) });
    },

    ban: (move) => tell({ t: 'ban', move }),
    pick: (move) => tell({ t: 'pick', move }),
    rematch: () => tell({ t: 'rematch' }),

    /** Out of the room for good. The other player is told at once. */
    leave() {
      tell({ t: 'leave' });
      hang(null);
    },
  };
});

/** What the last shot came to, in words. */
export function verdict(m: Extract<RoomMsg, { t: 'settled' }>, seat: Seat, shooter: Seat): string {
  const you = shooter === seat;
  const hit = m.damage && `${m.damage} damage to ${m.hurt === seat ? 'you' : 'your friend'}`;
  const said = m.skipped ? `${you ? 'Your' : "Your friend's"} turn was skipped` : m.hurt === shooter ? `${you ? 'You' : 'Your friend'} potted the cue ball${hit && `, ${hit}`}` : hit;
  return [said, m.rerack && 'Fresh rack'].filter(Boolean).join('. ');
}

export const roomLink = (code: string) => `${location.origin}${location.pathname}?room=${code}`;

/** On loading the page: the room in the address, or the one this tab sat in before a refresh. */
export function enterRoom(): boolean {
  if (!PVP_URL) return false;
  const url = new URL(location.href);
  const asked = url.searchParams.get('room')?.toUpperCase();
  if (asked) {
    url.searchParams.delete('room'); // or a later refresh would go back to a room that was left
    history.replaceState(null, '', url);
  }
  const code = asked || readSeat()?.code;
  if (code) usePvpStore.getState().join(code);
  return !!code;
}
