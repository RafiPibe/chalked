/**
 * Two players over real sockets, against a server that is already running (npm run dev). No balls roll here: what drops is made up.
 *   npm test                         or another address, and only one scene: npm test -- http://localhost:8787 zero
 */
import assert from 'node:assert/strict';

const AT = process.argv[2] ?? 'http://localhost:8787';
const ORIGIN = 'http://localhost:5173';
const V = 1; // PROTOCOL
const say = (room, ...a) => console.log(`[${room}]`, ...a);

const post = (origin = ORIGIN, timer = 20) => fetch(`${AT}/rooms`, { method: 'POST', headers: { Origin: origin }, body: JSON.stringify({ timer }) });
const makeRoom = async (timer) => (await (await post(ORIGIN, timer)).json()).code;

/** A player who remembers everything heard and can wait for the next thing. */
async function sit(code, key, v = V) {
  const ws = new WebSocket(`${AT.replace('http', 'ws')}/rooms/${code}/ws`, { headers: { Origin: ORIGIN } });
  const heard = [];
  const waiting = [];
  const p = { room: null, closed: null, send: (m) => ws.send(JSON.stringify(m)), drop: () => ws.close() };
  ws.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    if (m.t === 'room') p.room = m.room;
    const at = waiting.findIndex((w) => w.t === m.t && w.ok(m));
    if (at >= 0) waiting.splice(at, 1)[0].done(m);
    else heard.push(m);
  };
  ws.onclose = (e) => (p.closed = e.code);
  p.next = (t, ok = () => true, ms = 5000) => {
    const at = heard.findIndex((m) => m.t === t && ok(m));
    if (at >= 0) return Promise.resolve(heard.splice(0, at + 1).at(-1));
    return new Promise((done, fail) => {
      waiting.push({ t, ok, done });
      setTimeout(() => fail(new Error(`${key} never heard ${t}`)), ms).unref();
    });
  };
  await new Promise((ok, no) => ((ws.onopen = ok), (ws.onerror = no)));
  p.send({ t: 'join', key, v });
  return p;
}
const phase = (name) => (m) => m.room.phase === name;

/** Through ban and draft. Gives the players in shooting order. */
async function draft(code, bans = ['cow', 'cow']) {
  const both = [await sit(code, 'player-a')];
  await both[0].next('room', phase('lobby'));
  both.push(await sit(code, 'player-b'));
  await Promise.all(both.map((p) => p.next('room', phase('ban'))));
  both.forEach((p, i) => p.send({ t: 'ban', move: bans[i] }));
  await Promise.all(both.map((p) => p.next('room', phase('draft'))));
  const { banned, first } = both[0].room;
  const pool = ['flash', 'scorpion', 'cow', 'sway', 'monkey', 'kick', 'bear', 'dragon'].filter((m) => m !== banned);
  for (let i = 0; i < 6; i++) {
    const seat = i % 2 ? 1 - first : first;
    both[seat].send({ t: 'pick', move: pool[i] });
    await Promise.all(both.map((p) => p.next('room', (m) => m.room.moves.flat().length === i + 1)));
  }
  assert.equal(both[0].room.phase, 'play');
  assert.equal(both[0].room.duel.up, 1 - first);
  return { both, banned, first };
}
const SHOT = { cue: { x: 63.5, y: 63.5 }, dx: 1, dy: 0, power: 0.5, spin: { x: 0, y: 0 } };
const rack = Array.from({ length: 15 }, (_, i) => ({ id: i + 1, x: 60 + i * 8, y: 40 }));

async function ready(both, n) {
  both.forEach((p) => p.send({ t: 'ready', n }));
  return (await Promise.all(both.map((p) => p.next('clock'))))[0].left;
}
/** The player who is up pots `count` balls. Both must be told the same. */
async function turn(both, at, count, over = {}) {
  await ready(both, at.n);
  const up = at.duel.up;
  const balls = at.table?.balls ?? rack;
  both[up].send({ t: 'shot', n: at.n, shot: { ...SHOT, cue: at.table?.cue ?? SHOT.cue, ...over } });
  const seen = await both[1 - up].next('shot');
  if (over.move === 'sway' || over.move === 'dragon') {
    both[up].send({ t: 'steer', tilt: [{ x: 1, y: 0 }] });
    await both[1 - up].next('steer');
  }
  const pots = balls.slice(0, count).map((b) => b.id);
  both[up].send({ t: 'table', n: at.n, table: { cue: { x: 50, y: 50 }, balls: balls.slice(count) }, pots, scratch: false });
  const [a, b] = await Promise.all(both.map((p) => p.next('settled')));
  assert.deepEqual(a, b);
  assert.equal(seen.shot.power, SHOT.power);
  return a;
}

const scenes = {
  async door() {
    assert.equal((await post('https://example.com')).status, 403);
    assert.equal((await fetch(`${AT}/rooms/ABCD/ws`, { headers: { Origin: ORIGIN } })).status, 404);
    const lost = await sit('ZZZZ', 'player-z');
    assert.equal((await lost.next('refused')).why, 'missing');
    const code = await makeRoom();
    assert.match(code, /^[A-HJ-NP-Z]{4}$/);
    const old = await sit(code, 'player-o', V - 1);
    assert.equal((await old.next('refused')).why, 'version');
    say('door', 'other sites 403, no such room, old page: all turned away');
  },

  async match() {
    const code = await makeRoom();
    const { both, banned, first } = await draft(code, ['cow', 'kick']);
    say('match', `room ${code}, bans cow and kick, the coin took ${banned}. Player ${'AB'[first]} picks first, ${'AB'[1 - first]} shoots first`);
    say('match', `A has ${both[0].room.moves[0].join(', ')}; B has ${both[0].room.moves[1].join(', ')}`);
    const third = await sit(code, 'player-c');
    assert.equal((await third.next('refused')).why, 'full');
    let at = both[0].room;
    for (let i = 0; i < 40 && (at.winner ?? null) === null; i++) {
      const { up, qi, moves } = at.duel;
      const table = moves[up].find((m) => ['bear', 'sway', 'dragon'].includes(m) && !at.duel.carried && qi[up] >= (m === 'sway' ? 2 : 3));
      const balls = (at.table?.balls ?? rack).length;
      const r = await turn(both, at, Math.min(balls, table ? 6 : 3), table && { move: table, seed: 5 });
      say('match', `turn ${at.duel.turn}: ${'AB'[up]} ${table ?? 'shot'}, ${r.damage} damage, health ${r.duel.health.join(' to ')}, Qi ${r.duel.qi.join(' to ')}${r.again ? ', still to shoot' : ''}${r.rerack ? ', new rack' : ''}`);
      at = r;
    }
    await Promise.all(both.map((p) => p.next('room', phase('over'))));
    say('match', `${'AB'[at.winner]} wins`);
    both.forEach((p) => p.send({ t: 'rematch' }));
    await Promise.all(both.map((p) => p.next('room', phase('ban'))));
    both[0].send({ t: 'leave' });
    await both[1].next('room', (m) => m.room.why === 'left');
    say('match', 'rematch starts a new ban, and leaving it ends it at once');
  },

  async rejoin() {
    const code = await makeRoom();
    const { both } = await draft(code);
    const at = await turn(both, both[0].room, 2);
    const { up } = at.duel;
    await ready(both, at.n);
    both[up].drop();
    assert.equal((await both[1 - up].next('rival')).here, false);
    const back = await sit(code, up ? 'player-b' : 'player-a');
    const { room } = await back.next('room');
    assert.equal((await both[1 - up].next('rival', (m) => m.here)).here, true);
    assert.deepEqual(room.table, at.table);
    assert.deepEqual(room.duel, at.duel);
    assert.ok(room.left > 15_000 && room.left <= 20_000);
    const tab = await sit(code, up ? 'player-b' : 'player-a'); // the same player in a second tab
    await tab.next('room');
    await new Promise((ok) => setTimeout(ok, 200));
    assert.equal(back.closed, 4000);
    say('rejoin', `same seat, table and Qi after a drop, ${(room.left / 1000).toFixed(1)} s left on the clock; a second tab takes over`);
  },

  async zero() {
    const { both } = await draft(await makeRoom(10));
    const at = both[0].room;
    const { up } = at.duel;
    assert.equal(await ready(both, 0), 10_000);
    const from = performance.now(); // not the wall clock, which jumps in WSL
    both[1 - up].send({ t: 'shot', n: 0, shot: SHOT }); // not up: ignored, and put right
    assert.equal((await both[1 - up].next('room', phase('play'))).room.duel.up, up);
    const r = await both[0].next('settled', () => true, 15_000);
    const took = performance.now() - from;
    assert.ok(r.skipped && r.duel.up === 1 - up && took > 11_300 && took < 13_000, `${took}`);
    say('zero', `nobody shot: the turn was skipped after ${(took / 1000).toFixed(1)} s (10 on the clock, 1.5 grace)`);
  },
};

const only = process.argv[3];
const results = await Promise.allSettled(Object.entries(scenes).filter(([name]) => !only || name === only).map(async ([name, f]) => (await f(), name)));
for (const [i, r] of results.entries()) if (r.status === 'rejected') console.error(`FAILED ${Object.keys(scenes)[i]}:`, r.reason);
const bad = results.filter((r) => r.status === 'rejected').length;
console.log(bad ? `${bad} of ${results.length} failed` : `all ${results.length} pass`);
process.exit(bad ? 1 : 0);
