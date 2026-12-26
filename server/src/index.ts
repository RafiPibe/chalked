import { isCode, makeCode } from '../../src/game/pvp';
import type { DuelRoom } from './room';

export { DuelRoom } from './room';

export interface Env {
  ROOMS: DurableObjectNamespace<DuelRoom>;
  GAME: string;
}

const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

/** POST /rooms makes a room and gives its code, GET /rooms/:code/ws sits down in it. */
export default {
  async fetch(req, env) {
    const origin = req.headers.get('Origin') ?? '';
    if (origin !== env.GAME && !LOCAL.test(origin)) return new Response('Only for the game', { status: 403 });
    const headers = { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Headers': 'Content-Type', Vary: 'Origin' };
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    const { pathname } = new URL(req.url);
    const room = (code: string) => env.ROOMS.get(env.ROOMS.idFromName(code));

    if (req.method === 'POST' && pathname === '/rooms') {
      const body = await req.json<{ timer?: unknown } | null>().catch(() => null);
      for (let i = 0; i < 10; i++) {
        const code = makeCode(Math.random);
        if (await room(code).open(code, Number(body?.timer))) return Response.json({ code }, { status: 201, headers });
      }
      return new Response('No free code', { status: 503, headers });
    }
    const code = /^\/rooms\/([A-Z]+)\/ws$/.exec(pathname)?.[1];
    if (code && isCode(code) && req.headers.get('Upgrade') === 'websocket') return room(code).fetch(req);
    return new Response('Not found', { status: 404, headers });
  },
} satisfies ExportedHandler<Env>;
