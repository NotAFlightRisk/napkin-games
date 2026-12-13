import {
  CODE_ALPHABET,
  CODE_LENGTH,
  CODE_PATTERN,
  type NewRoom,
  type RoomTicket
} from '../lib/net/protocol.ts';
import { report } from './report.ts';
import type { Room } from './room.ts';
import { between, count, fits, type Check } from './shape.ts';

export { Room } from './room.ts';

export interface Env {
  ROOM: DurableObjectNamespace<Room>;
  CREATE: RateLimit;
  CONNECT: RateLimit;
  SENTRY_DSN: string;
  SENTRY_RELEASE: string;
}

const TRIES = 5;
const CORS = { 'Access-Control-Allow-Origin': '*' };
const PREFLIGHT = {
  ...CORS,
  'Access-Control-Allow-Methods': 'POST',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400'
};

const NEW_ROOM: Record<keyof NewRoom, Check> = {
  game: (value) => typeof value === 'string' && /^[a-z0-9-]{1,32}$/.test(value),
  seats: between(2, 8),
  protocol: count,
  rules: count
};

const reply = (status: number, body: string) => new Response(body, { status, headers: CORS });

// a 32-bit roll per letter keeps the modulo bias well out of sight
const roll = () =>
  Array.from(
    crypto.getRandomValues(new Uint32Array(CODE_LENGTH)),
    (n) => CODE_ALPHABET[n % CODE_ALPHABET.length]
  ).join('');

async function open(request: Request, env: Env, ip: string) {
  if (!(await env.CREATE.limit({ key: ip })).success) {
    return reply(429, 'Too many rooms, have a breather and try again in a minute');
  }
  const body = await request.json().catch(() => null);
  if (!fits<NewRoom>(body, NEW_ROOM)) return reply(400, 'That doesn’t look like a room');
  const { game, seats, protocol, rules } = body;
  for (let tries = 0; tries < TRIES; tries++) {
    const code = roll();
    const ticket = await env.ROOM.getByName(code).create({ game, seats, protocol, rules });
    if (!ticket) continue;
    return Response.json({ code, ...ticket } satisfies RoomTicket, { status: 201, headers: CORS });
  }
  throw new Error(`Every room code rolled was taken, ${TRIES} times running`);
}

async function route(request: Request, env: Env) {
  const { pathname } = new URL(request.url);
  const ip = request.headers.get('cf-connecting-ip') ?? 'nowhere';
  if (pathname === '/room' && request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: PREFLIGHT });
  }
  if (pathname === '/room' && request.method === 'POST') return open(request, env, ip);
  const [, code = ''] = /^\/room\/([^/]+)$/.exec(pathname) ?? [];
  if (request.method !== 'GET' || !CODE_PATTERN.test(code)) return reply(404, 'Nothing here');
  if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
    return reply(426, 'This one wants a WebSocket');
  }
  if (!(await env.CONNECT.limit({ key: ip })).success) return reply(429, 'Slow down a bit');
  return env.ROOM.getByName(code).fetch(request);
}

export default {
  async fetch(request, env, ctx) {
    try {
      return await route(request, env);
    } catch (error) {
      ctx.waitUntil(report(error, env.SENTRY_DSN, env.SENTRY_RELEASE));
      return reply(500, 'Something broke on our side');
    }
  }
} satisfies ExportedHandler<Env>;
