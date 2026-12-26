import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { newRoom, PROTOCOL, viewOf, type RoomView } from '../src/game/pvp';
import { connect } from '../src/net/pvp';
import { usePvpStore } from '../src/store/pvpStore';

/** A line that only does what the test makes it do. */
class Line {
  static all: Line[] = [];
  static OPEN = 1;
  static get last() { return Line.all[Line.all.length - 1]; }
  readyState = 0;
  sent: any[] = [];
  onopen?: () => void;
  onmessage?: (e: { data: string }) => void;
  onclose?: (e: { code: number }) => void;
  constructor(readonly url: string) { Line.all.push(this); }
  send(s: string) { this.sent.push(JSON.parse(s)); }
  close() { this.readyState = 3; }
  open() { this.readyState = 1; this.onopen!(); }
  hear(m: object) { this.onmessage!({ data: JSON.stringify(m) }); }
  drop(code = 1006) { this.readyState = 3; this.onclose!({ code }); }
}
const room = (over: Partial<RoomView> = {}): RoomView => ({ ...viewOf(newRoom('ABCD', 20, 0), 0, 0), ...over });

beforeEach(() => {
  Line.all = [];
  vi.useFakeTimers();
  vi.stubGlobal('WebSocket', Line);
  const kept: Record<string, string> = {};
  vi.stubGlobal('sessionStorage', { getItem: (k: string) => kept[k] ?? null, setItem: (k: string, v: string) => void (kept[k] = v), removeItem: (k: string) => void delete kept[k] });
});
afterEach(() => {
  usePvpStore.getState().leave();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('the line to the room', () => {
  const on = () => ({ message: vi.fn(), link: vi.fn(), end: vi.fn() });

  it('dials again with the same key, waiting longer each time, and then says what it could not', () => {
    const o = on();
    const c = connect('ABCD', 'key', o);
    Line.last.open();
    expect(Line.last.sent).toEqual([{ t: 'join', key: 'key', v: PROTOCOL }]);
    Line.last.hear({ t: 'room', room: room() });
    Line.last.drop();
    expect(o.link).toHaveBeenLastCalledWith('lost');
    c.send({ t: 'pick', move: 'cow' });
    c.send({ t: 'aim', aim: { cue: null, dx: 1, dy: 0, power: 0, spin: { x: 0, y: 0 } } }); // old news by then
    vi.advanceTimersByTime(299);
    expect(Line.all).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(Line.all).toHaveLength(2);
    Line.last.drop();
    vi.advanceTimersByTime(699);
    expect(Line.all).toHaveLength(2);
    vi.advanceTimersByTime(1);
    Line.last.open();
    expect(Line.last.sent).toHaveLength(1); // not before the room has let us in
    Line.last.hear({ t: 'room', room: room() });
    expect(Line.last.sent).toEqual([{ t: 'join', key: 'key', v: PROTOCOL }, { t: 'pick', move: 'cow' }]);
    expect(o.link).toHaveBeenLastCalledWith('on');
  });

  it('stays away once it is closed or not wanted', () => {
    const o = on();
    connect('ABCD', 'key', o);
    Line.last.drop(4000);
    expect(o.end).toHaveBeenCalledWith('elsewhere');
    connect('ABCD', 'key', o).close();
    Line.last.drop();
    vi.advanceTimersByTime(60_000);
    expect(Line.all).toHaveLength(2);
  });
});

describe('the room as the page knows it', () => {
  const st = () => usePvpStore.getState();

  it('sits down in the same seat after a refresh, and in a new one elsewhere', () => {
    st().join('ABCD');
    Line.last.open();
    const { key } = Line.last.sent[0];
    st().join('ABCD'); // what a fresh page does with what the tab kept
    Line.last.open();
    expect(Line.last.sent[0].key).toBe(key);
    st().join('WXYZ');
    Line.last.open();
    expect(Line.last.sent[0].key).not.toBe(key);
    expect(key.length).toBeLessThanOrEqual(64);
  });

  it('follows the room, and forgets it when it is refused or left', () => {
    st().join('ABCD');
    Line.last.open();
    Line.last.hear({ t: 'room', room: room({ phase: 'ban', left: 9000, rival: 'here' }) });
    expect(st()).toMatchObject({ link: 'on', room: { phase: 'ban' }, endsAt: performance.now() + 9000 });
    Line.last.hear({ t: 'rival', here: false });
    expect(st().room!.rival).toBe('away');
    const line = Line.last;
    st().leave();
    expect(line.sent[line.sent.length - 1]).toEqual({ t: 'leave' });
    expect(st()).toMatchObject({ code: null, room: null, problem: null });
    expect(sessionStorage.getItem('chalked.room')).toBe(null);
    st().join('ABCD');
    Line.last.open();
    Line.last.hear({ t: 'refused', why: 'full' });
    expect(st()).toMatchObject({ code: null, problem: 'full' });
  });
});
