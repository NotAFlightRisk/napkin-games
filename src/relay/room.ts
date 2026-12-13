import { DurableObject } from 'cloudflare:workers';
import {
  CLOSE,
  LIMITS,
  type ClientMessage,
  type NewRoom,
  type Presence,
  type Seat,
  type ServerMessage
} from '../lib/net/protocol.ts';
import { report } from './report.ts';
import { count, fits, maybe, text, type Check } from './shape.ts';
import type { Env } from './worker.ts';

const ONLINE_MS = 6_000;
// setAlarm is a write, so the expiry only moves once it's an hour out of date
const NUDGE_MS = 60 * 60 * 1000;

const TABLES = [
  'CREATE TABLE IF NOT EXISTS meta (game TEXT, seats INT, protocol INT, rules INT, secret TEXT)',
  'CREATE TABLE IF NOT EXISTS seats (seat INTEGER PRIMARY KEY, token TEXT UNIQUE, name TEXT, seen INT DEFAULT 0)',
  `CREATE TABLE IF NOT EXISTS log (
    seq INTEGER PRIMARY KEY, seat INT, cid TEXT, body TEXT, UNIQUE (seat, cid)
  )`
];

const MESSAGES: Record<ClientMessage['t'], Record<string, Check>> = {
  hello: {
    token: maybe(text),
    secret: maybe(text),
    since: count,
    protocol: count,
    game: text,
    rules: count,
    name: text
  },
  move: { cid: text, body: (value) => value !== undefined },
  admit: { knock: text },
  refuse: { knock: text },
  swap: {},
  who: {}
};
const HOST_ONLY = new Set<ClientMessage['t']>(['admit', 'refuse', 'swap']);
const VERSIONED = ['protocol', 'game', 'rules'] as const;
const BAD: ServerMessage = { t: 'error', why: 'bad' };

type Meta = NewRoom & { secret: string };
type SeatRow = { seat: Seat; token: string; name: string; seen: number };
type LogRow = { seq: number; seat: Seat; cid: string; body: string };
type Hello = Extract<ClientMessage, { t: 'hello' }>;
type Move = Extract<ClientMessage, { t: 'move' }>;
type Farewell = Extract<ServerMessage, { t: keyof typeof CLOSE }>;

interface Guest {
  name: string;
  since: number;
}

/** What a socket carries with it through hibernation */
interface Tag {
  heard: number;
  budget: number;
  seat?: Seat;
  knock?: Guest & { id: string };
}

const encoder = new TextEncoder();
const size = (raw: string | ArrayBuffer) =>
  typeof raw === 'string' ? encoder.encode(raw).length : raw.byteLength;

const read = (raw: string | ArrayBuffer): ClientMessage | undefined => {
  try {
    const message = JSON.parse(String(raw));
    const shape = Object.hasOwn(MESSAGES, message?.t) && MESSAGES[message.t as ClientMessage['t']];
    return shape && fits<ClientMessage>(message, shape) ? message : undefined;
  } catch {
    return undefined;
  }
};

const random = (bytes: number) =>
  btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(bytes))))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');

const tidy = (name: string) => [...name.trim()].slice(0, LIMITS.nameLength).join('');

/** One game's room: who's sat where, who's at the door, and every move in order */
export class Room extends DurableObject<Env> {
  #sql = this.ctx.storage.sql;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('{"t":"ping"}', '{"t":"pong"}'));
  }

  /** Sets the room up, or says no if the code's already in use */
  async create({ game, seats, protocol, rules }: NewRoom) {
    if (this.#exists()) return null;
    for (const table of TABLES) this.#sql.exec(table);
    const [secret, token] = [random(32), random(16)];
    this.#sql.exec('INSERT INTO meta VALUES (?, ?, ?, ?, ?)', game, seats, protocol, rules, secret);
    this.#sql.exec("INSERT INTO seats (seat, token, name) VALUES (0, ?, '')", token);
    await this.ctx.storage.setAlarm(Date.now() + LIMITS.roomTtlMs);
    return { secret, token };
  }

  fetch() {
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ heard: Date.now(), budget: LIMITS.perSecond } satisfies Tag);
    return new Response(null, { status: 101, webSocket: client });
  }

  webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    return this.#reporting(() => this.#hear(ws, raw));
  }

  webSocketClose(ws: WebSocket) {
    return this.#reporting(() => this.#left(ws));
  }

  webSocketError(ws: WebSocket) {
    return this.webSocketClose(ws);
  }

  alarm() {
    return this.#reporting(async () => {
      for (const ws of this.#sockets()) this.#hangUp(ws, { t: 'gone' });
      await this.ctx.storage.deleteAll();
    });
  }

  async #reporting(work: () => unknown) {
    try {
      await work();
    } catch (error) {
      this.ctx.waitUntil(report(error, this.env.SENTRY_DSN, this.env.SENTRY_RELEASE));
      throw error;
    }
  }

  #hear(ws: WebSocket, raw: string | ArrayBuffer) {
    if (ws.readyState !== WebSocket.OPEN) return;
    const was = this.#tag(ws);
    const now = Date.now();
    const refill = ((now - was.heard) * LIMITS.perSecond) / 1000;
    const budget = Math.min(LIMITS.perSecond, was.budget + refill);
    const tag = { ...was, heard: now, budget: budget < 1 ? budget : budget - 1 };
    ws.serializeAttachment(tag);
    if (size(raw) > LIMITS.messageBytes) return this.#send(ws, { t: 'error', why: 'too-big' });
    if (budget < 1) return this.#send(ws, { t: 'error', why: 'too-fast' });
    const message = read(raw);
    if (!message) return this.#send(ws, BAD);
    if (message.t === 'hello') return this.#hello(ws, tag, message);
    const { seat } = tag;
    if (seat === undefined || (seat > 0 && HOST_ONLY.has(message.t))) return this.#send(ws, BAD);
    switch (message.t) {
      case 'move':
        return this.#move(ws, seat, message);
      case 'admit':
        return this.#admit(message.knock);
      case 'refuse':
        return this.#refuse(message.knock);
      case 'swap':
        return this.#swap();
      case 'who':
        return this.#send(ws, { t: 'presence', presence: this.#presence() });
    }
  }

  #hello(ws: WebSocket, tag: Tag, hello: Hello) {
    if (!this.#exists()) return this.#hangUp(ws, { t: 'gone' });
    const room = this.#room();
    if (VERSIONED.some((key) => hello[key] !== room[key])) {
      const { protocol, rules, game } = room;
      return this.#hangUp(ws, { t: 'version', protocol, rules, game });
    }
    const guest = { name: tidy(hello.name), since: hello.since };
    const mine = this.#seats().find(({ token }) => token === hello.token);
    if (mine) return this.#seat(ws, mine.seat, mine.token, guest);
    const free = this.#free(room.seats);
    if (free === undefined) return this.#hangUp(ws, { t: 'full' });
    if (hello.secret === room.secret) return this.#seat(ws, free, random(16), guest);
    const knock = { ...guest, id: random(9) };
    ws.serializeAttachment({ ...tag, knock } satisfies Tag);
    this.#send(ws, { t: 'waiting' });
    for (const host of this.#on(0)) {
      this.#send(host, { t: 'knock', knock: knock.id, name: knock.name });
    }
  }

  #seat(ws: WebSocket, seat: Seat, token: string, { name, since }: Guest) {
    this.#sql.exec(
      `INSERT INTO seats (seat, token, name) VALUES (?, ?, ?)
        ON CONFLICT (seat) DO UPDATE SET name = excluded.name WHERE name IS NOT excluded.name`,
      seat,
      token,
      name
    );
    for (const old of this.#on(seat, ws)) old.close(CLOSE.replaced, 'replaced');
    const { heard, budget } = this.#tag(ws);
    ws.serializeAttachment({ heard, budget, seat } satisfies Tag);
    const missed = this.#sql
      .exec<LogRow>('SELECT * FROM log WHERE seq > ? ORDER BY seq', since)
      .toArray()
      .map(({ body, ...entry }) => ({ ...entry, body: JSON.parse(body) }));
    const presence = this.#presence();
    this.#send(ws, { t: 'welcome', seat, token, seats: this.#room().seats, missed, presence });
    this.#broadcast({ t: 'presence', presence }, ws);
    if (seat > 0) return;
    for (const { id, name } of this.#knocks()) this.#send(ws, { t: 'knock', knock: id, name });
  }

  async #move(ws: WebSocket, seat: Seat, { cid, body }: Move) {
    const [dup] = this.#sql
      .exec<{ seq: number }>('SELECT seq FROM log WHERE seat = ? AND cid = ?', seat, cid)
      .toArray();
    if (dup) return this.#send(ws, { t: 'ack', cid, seq: dup.seq, dup: true });
    const { moves } = this.#sql.exec<{ moves: number }>('SELECT COUNT(*) AS moves FROM log').one();
    if (moves >= LIMITS.moves) return this.#send(ws, { t: 'error', why: 'log-full' });
    const seq = moves + 1;
    this.#sql.exec('INSERT INTO log VALUES (?, ?, ?, ?)', seq, seat, cid, JSON.stringify(body));
    this.#send(ws, { t: 'ack', cid, seq });
    this.#broadcast({ t: 'entry', seq, seat, cid, body }, ws);
    const expiry = Date.now() + LIMITS.roomTtlMs;
    const alarm = (await this.ctx.storage.getAlarm()) ?? 0;
    if (expiry - alarm > NUDGE_MS) await this.ctx.storage.setAlarm(expiry);
  }

  #admit(id: string) {
    const door = this.#knocks().find((knock) => knock.id === id);
    if (!door) return;
    const free = this.#free(this.#room().seats);
    if (free === undefined) return this.#hangUp(door.ws, { t: 'full' });
    this.#seat(door.ws, free, random(16), door);
  }

  #refuse(id: string) {
    const door = this.#knocks().find((knock) => knock.id === id);
    if (door) this.#hangUp(door.ws, { t: 'refused' });
  }

  #swap() {
    const freed = this.#sql
      .exec<{ seat: Seat }>(
        'DELETE FROM seats WHERE seat > 0 AND seat NOT IN (SELECT seat FROM log) RETURNING seat'
      )
      .toArray();
    for (const { seat } of freed) {
      for (const ws of this.#on(seat)) this.#hangUp(ws, { t: 'swapped' });
    }
    this.#broadcast({ t: 'presence', presence: this.#presence() });
  }

  // one write per hang-up, so a seat with no socket left still knows when it was last heard
  #left(ws: WebSocket) {
    const { seat, knock } = this.#tag(ws);
    if (knock) for (const host of this.#on(0)) this.#send(host, { t: 'unknock', knock: knock.id });
    if (seat === undefined || !this.#exists()) return;
    this.#sql.exec('UPDATE seats SET seen = MAX(seen, ?) WHERE seat = ?', this.#heard(ws), seat);
    this.#broadcast({ t: 'presence', presence: this.#presence(ws) }, ws);
  }

  #presence(except?: WebSocket): Presence[] {
    const now = Date.now();
    return this.#seats().map(({ seat, name, seen }) => {
      const live = Math.max(0, ...this.#on(seat, except).map((ws) => this.#heard(ws)));
      return { seat, name, online: now - live <= ONLINE_MS, seen: Math.max(seen, live) };
    });
  }

  #heard(ws: WebSocket) {
    const pong = this.ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime() ?? 0;
    return Math.max(this.#tag(ws).heard, pong);
  }

  #exists() {
    return this.#sql.exec("SELECT 1 FROM sqlite_master WHERE name = 'meta'").toArray().length > 0;
  }

  #room() {
    return this.#sql.exec<Meta>('SELECT * FROM meta').one();
  }

  #seats() {
    return this.#sql.exec<SeatRow>('SELECT * FROM seats ORDER BY seat').toArray();
  }

  #free(seats: number) {
    const taken = new Set(this.#seats().map(({ seat }) => seat));
    return Array.from({ length: seats }, (_, seat) => seat).find((seat) => !taken.has(seat));
  }

  #tag(ws: WebSocket): Tag {
    return ws.deserializeAttachment();
  }

  #sockets(except?: WebSocket) {
    return this.ctx
      .getWebSockets()
      .filter((ws) => ws !== except && ws.readyState === WebSocket.OPEN);
  }

  #on(seat: Seat, except?: WebSocket) {
    return this.#sockets(except).filter((ws) => this.#tag(ws).seat === seat);
  }

  #knocks() {
    return this.#sockets().flatMap((ws) => {
      const { knock } = this.#tag(ws);
      return knock ? [{ ...knock, ws }] : [];
    });
  }

  #broadcast(message: ServerMessage, except?: WebSocket) {
    for (const ws of this.#sockets(except)) {
      if (this.#tag(ws).seat !== undefined) this.#send(ws, message);
    }
  }

  #hangUp(ws: WebSocket, message: Farewell) {
    this.#send(ws, message);
    ws.close(CLOSE[message.t], message.t);
  }

  #send(ws: WebSocket, message: ServerMessage) {
    try {
      ws.send(JSON.stringify(message));
    } catch {
      // it's already on its way out, and webSocketClose tidies up after it
    }
  }
}
