import { PROTOCOL, type ClientMsg, type RoomMsg } from '../game/pvp';

/** The room server (server/). Without an address there is no online play, and nothing in the game offers it. */
export const PVP_URL: string = (import.meta.env.PVP_URL ?? (import.meta.env.DEV ? 'http://localhost:8787' : '')).replace(/\/$/, '');

/** Makes a room and gives its code. Throws when the server cannot be reached. */
export async function createRoom(timer: number): Promise<string> {
  const r = await fetch(`${PVP_URL}/rooms`, { method: 'POST', body: JSON.stringify({ timer }) });
  if (!r.ok) throw new Error(`${r.status}`);
  return (await r.json()).code;
}

export type Link = 'opening' | 'on' | 'lost';
export interface Connection {
  send(m: ClientMsg): void;
  close(): void;
}

/** What belongs to one moment of the match. After a break the table looks at what the room has, and says again only what is missing. */
const OF_THE_MOMENT: ClientMsg['t'][] = ['aim', 'shot', 'steer', 'table', 'ready'];

const BACKOFF = [300, 700, 1500, 3000, 5000]; // ms before each new try, the last one from then on
/** The room closes with these when there is no point in coming back. */
const FINAL: Record<number, 'elsewhere' | 'refused' | 'left'> = { 1000: 'left', 4000: 'elsewhere', 4001: 'refused' };

/** Sits down in a room and stays there: when the line drops it dials again with the same key, and what was said meanwhile goes out then. */
export function connect(code: string, key: string, on: { message(m: RoomMsg): void; link(l: Link): void; end(why: 'elsewhere' | 'refused' | 'left'): void }): Connection {
  let ws: WebSocket | null = null;
  let tries = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let seated = false; // the room has answered on this line
  let done = false;
  let queue: ClientMsg[] = [];

  function dial() {
    const line = (ws = new WebSocket(`${PVP_URL.replace(/^http/, 'ws')}/rooms/${code}/ws`));
    seated = false;
    line.onopen = () => line.send(JSON.stringify({ t: 'join', key, v: PROTOCOL }));
    line.onmessage = (e) => {
      if (done) return;
      const m: RoomMsg = JSON.parse(e.data);
      if (!seated && m.t === 'room') {
        seated = true;
        tries = 0;
        on.link('on');
        on.message(m);
        for (const q of queue) line.send(JSON.stringify(q));
        queue = [];
      } else on.message(m);
    };
    line.onclose = (e) => {
      if (done || ws !== line) return;
      seated = false;
      if (FINAL[e.code]) {
        done = true;
        return on.end(FINAL[e.code]);
      }
      on.link('lost');
      timer = setTimeout(dial, BACKOFF[Math.min(tries++, BACKOFF.length - 1)]);
    };
  }
  on.link('opening');
  dial();

  return {
    send(m) {
      if (seated && ws!.readyState === WebSocket.OPEN) ws!.send(JSON.stringify(m));
      else if (!OF_THE_MOMENT.includes(m.t)) queue.push(m);
    },
    close() {
      done = true;
      clearTimeout(timer);
      ws?.close();
    },
  };
}
