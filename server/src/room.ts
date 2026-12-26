import { DurableObject } from 'cloudflare:workers';
import { newRoom, readHello, readMessage, stepRoom, WAIT, type Room, type RoomEvent, type RoomMsg, type RoomStep, type Seat } from '../../src/game/pvp';
import type { Env } from './index';

const MAX_TEXT = 8192;
const MAX_SOCKETS = 8;

/**
 * One room, for as long as its code is in use. What happens in it is decided by stepRoom in src/game/pvp.ts.
 * This only carries: messages in and out, the state to storage, and the next deadline to an alarm. It can be put to sleep or restarted between any two events.
 */
export class DuelRoom extends DurableObject<Env> {
  private room: Room | null = null;
  private stored = ''; // as last written, so what changes nothing is not written again
  private alarmAt: number | null = null;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    void ctx.blockConcurrencyWhile(async () => {
      this.room = (await ctx.storage.get<Room>('room')) ?? null;
      this.stored = JSON.stringify(this.room);
      this.alarmAt = await ctx.storage.getAlarm();
    });
  }

  /** False when the code is taken. */
  open(code: string, timer: number): boolean {
    if (this.room) return false;
    const now = Date.now();
    this.keep(newRoom(code, timer, now), now + WAIT.empty);
    return true;
  }

  override fetch(): Response {
    if (this.ctx.getWebSockets().length >= MAX_SOCKETS) return new Response('Too many', { status: 429 });
    const { 0: theirs, 1: ours } = new WebSocketPair();
    this.ctx.acceptWebSocket(ours);
    return new Response(null, { status: 101, webSocket: theirs });
  }

  override webSocketMessage(ws: WebSocket, data: string | ArrayBuffer) {
    if (typeof data !== 'string' || data.length > MAX_TEXT) return ws.close(1009, 'Too big');
    const seat = this.seatOf(ws);
    if (seat === null) return this.sit(ws, data);
    const msg = readMessage(data);
    if (!msg) return;
    this.tell(this.step({ t: 'msg', seat, msg }));
    if (msg.t === 'leave') this.dismiss(ws, 1000, 'Left');
  }

  override webSocketClose(ws: WebSocket) {
    const seat = this.seatOf(ws);
    if (seat === null) return;
    ws.serializeAttachment(null);
    this.tell(this.step({ t: 'gone', seat }));
  }

  override webSocketError(ws: WebSocket) {
    this.webSocketClose(ws);
  }

  override alarm() {
    this.alarmAt = null;
    this.tell(this.step({ t: 'wake' }));
  }

  /** Nothing is heard from a socket until it says who it is. */
  private sit(ws: WebSocket, data: string) {
    const hello = readHello(data);
    if (!hello) return ws.close(1008, 'Join first');
    const r = this.step({ t: 'join', key: hello.key, v: hello.v });
    if (!r || r.seat === undefined) {
      this.say(ws, { t: 'refused', why: r?.refused ?? 'missing' });
      ws.close(4001, 'Refused');
      return this.tell(r);
    }
    for (const old of this.ctx.getWebSockets()) if (old !== ws && this.seatOf(old) === r.seat) this.dismiss(old, 4000, 'Opened somewhere else');
    ws.serializeAttachment(r.seat);
    this.tell(r);
  }

  private seatOf = (ws: WebSocket) => ws.deserializeAttachment() as Seat | null;

  /** Closed by us, so its closing is not the player going away. */
  private dismiss(ws: WebSocket, code: number, why: string) {
    ws.serializeAttachment(null);
    ws.close(code, why);
  }

  private step(event: RoomEvent): RoomStep | null {
    if (!this.room) return null;
    const r = stepRoom(this.room, event, Date.now(), Math.random);
    if (!r.empty) this.keep(r.state, r.wakeAt);
    else {
      this.room = null;
      this.stored = '';
      this.alarmAt = null;
      void this.ctx.storage.deleteAlarm();
      void this.ctx.storage.deleteAll();
    }
    return r;
  }

  /** Nothing is sent before this is safely written: Cloudflare holds messages back until it is. */
  private keep(room: Room, wakeAt: number | null) {
    this.room = room;
    const json = JSON.stringify(room);
    if (json !== this.stored) void this.ctx.storage.put('room', room);
    this.stored = json;
    if (wakeAt === this.alarmAt) return;
    this.alarmAt = wakeAt;
    void (wakeAt === null ? this.ctx.storage.deleteAlarm() : this.ctx.storage.setAlarm(wakeAt));
  }

  private tell(r: RoomStep | null) {
    if (!r) return;
    const sockets = this.ctx.getWebSockets();
    for (const { to, msg } of r.send) for (const ws of sockets) if (this.seatOf(ws) === to) this.say(ws, msg);
  }

  private say(ws: WebSocket, msg: RoomMsg) {
    try {
      ws.send(JSON.stringify(msg));
    } catch {
      /* it is closing, and webSocketClose will hear of it */
    }
  }
}
