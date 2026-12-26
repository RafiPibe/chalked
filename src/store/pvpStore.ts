import { create } from 'zustand';
import type { ClientMsg, RoomMsg, RoomView } from '../game/pvp';
import type { MoveId } from '../game/types';
import { connect, createRoom, PVP_URL, type Connection, type Link } from '../net/pvp';

export type Problem = 'missing' | 'full' | 'version' | 'elsewhere' | 'offline';

interface Pvp {
  code: string | null; // the room this page sits in, or is on its way to
  link: Link | null;
  room: RoomView | null;
  endsAt: number | null; // on performance.now(), when the clock runs out
  problem: Problem | null;
  making: boolean;
  create(timer: number): Promise<void>;
  join(code: string): void;
  ban(move: MoveId): void;
  pick(move: MoveId): void;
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
const nowhere = { code: null, link: null, room: null, endsAt: null, making: false };

/** The room as this page knows it. Nothing here is ever saved. */
export const usePvpStore = create<Pvp>()((set, get) => {
  const say = (m: ClientMsg) => line?.send(m);
  function hang(problem: Problem | null) {
    line?.close();
    line = null;
    keepSeat(null);
    set({ ...nowhere, problem });
  }
  function hear(m: RoomMsg) {
    const { room } = get();
    if (m.t === 'room') set({ room: m.room, endsAt: m.room.left === null ? null : performance.now() + m.room.left });
    else if (m.t === 'rival' && room) set({ room: { ...room, rival: m.here ? 'here' : 'away' } });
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
      line = connect(code, key, { message: hear, link: (link) => set({ link }), end: (why) => why !== 'refused' && hang(why === 'elsewhere' ? why : null) });
    },

    ban: (move) => say({ t: 'ban', move }),
    pick: (move) => say({ t: 'pick', move }),

    /** Out of the room for good. The other player is told at once. */
    leave() {
      say({ t: 'leave' });
      hang(null);
    },
  };
});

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
