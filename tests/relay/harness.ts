import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { setImmediate } from 'node:timers/promises';

const ORIGIN = 'https://napkin.peng.ly';
const WORKER = '../../src/relay/worker.ts';
const SOMEONE = '203.0.113.1';
// what wrangler.jsonc lets each address do in a minute
const PER_MINUTE = { CREATE: 10, CONNECT: 60 };
const [CONNECTING, OPEN, CLOSING, CLOSED] = [0, 1, 2, 3] as const;

type Handler<E> = ((event: E) => void) | null;
type State = WebSocket['readyState'];

interface Room {
  fetch(request: Request): Response | Promise<Response>;
  webSocketMessage(ws: Line, message: string): Promise<void>;
  webSocketClose(ws: Line, code: number, reason: string, wasClean: boolean): Promise<void>;
  alarm(): Promise<void>;
}

class Closed extends Event {
  constructor(
    readonly code: number,
    readonly reason: string,
    readonly wasClean: boolean
  ) {
    super('close');
  }
}

const lines = new WeakMap<Client, Line>();

const opened = (client: Client) =>
  queueMicrotask(() => {
    if (client.readyState !== CONNECTING) return;
    client.readyState = OPEN;
    client.onopen?.(new Event('open'));
  });

const deliver = (client: Client, data: string) =>
  queueMicrotask(() => {
    if (client.readyState === OPEN) client.onmessage?.(new MessageEvent('message', { data }));
  });

const ended = (client: Client, code: number, reason = '', wasClean = true) =>
  queueMicrotask(() => {
    if (client.readyState === CLOSED) return;
    client.readyState = CLOSED;
    if (!wasClean) client.onerror?.(new Event('error'));
    client.onclose?.(new Closed(code, reason, wasClean));
  });

/** The phone's end, with as much of a browser WebSocket as a client needs, a tick behind like one */
export class Client {
  static readonly CONNECTING = CONNECTING;
  static readonly OPEN = OPEN;
  static readonly CLOSING = CLOSING;
  static readonly CLOSED = CLOSED;
  readyState: State = CONNECTING;
  onopen: Handler<Event> = null;
  onmessage: Handler<MessageEvent<string>> = null;
  onclose: Handler<CloseEvent> = null;
  onerror: Handler<Event> = null;

  constructor(readonly url: string) {}

  send(data: string) {
    if (this.readyState === CONNECTING) {
      throw new DOMException('Still connecting', 'InvalidStateError');
    }
    const line = lines.get(this);
    if (this.readyState === OPEN && line?.readyState === OPEN && !line.frozen) {
      line.host?.hear(line, data);
    }
  }

  close(code = 1000, reason = '') {
    if (this.readyState >= CLOSING) return;
    this.readyState = CLOSING;
    const line = lines.get(this);
    if (!line) return;
    if (line.frozen) return ended(this, 1006, '', false);
    line.host?.leave(line, code, reason);
    ended(this, code, reason);
  }
}

/** The relay's end, the way the runtime hands it to the Durable Object */
class Line {
  readyState: State = OPEN;
  frozen = false;
  pong: Date | null = null;
  client?: Client;
  host?: Host;
  #attachment: unknown = null;

  send(data: string) {
    if (this.readyState !== OPEN) throw new TypeError("Can't call WebSocket send() after close()");
    if (this.client && !this.frozen) deliver(this.client, data);
  }

  close(code = 1000, reason = '') {
    if (this.readyState !== OPEN) return;
    this.readyState = CLOSED;
    this.host?.sockets.delete(this);
    if (this.client && !this.frozen) ended(this.client, code, reason);
  }

  serializeAttachment(value: unknown) {
    this.#attachment = structuredClone(value);
  }

  deserializeAttachment() {
    return structuredClone(this.#attachment);
  }
}

/** One Durable Object: its storage, its sockets and whichever instance of it is awake */
class Host {
  sockets = new Set<Line>();
  autoResponse?: { request: string; response: string };
  #room?: Room;
  #db = new DatabaseSync(':memory:');
  #alarm?: { at: number; timer: ReturnType<typeof setTimeout> };
  #queue: Promise<unknown> = Promise.resolve();

  ctx = {
    storage: {
      sql: {
        exec: (query: string, ...values: SQLInputValue[]) => {
          const rows = this.#db.prepare(query).all(...values);
          const one = () => {
            if (rows.length !== 1) throw new Error(`Expected one row, got ${rows.length}`);
            return rows[0];
          };
          return { toArray: () => rows, one };
        }
      },
      getAlarm: async () => this.#alarm?.at ?? null,
      setAlarm: async (at: number) => {
        clearTimeout(this.#alarm?.timer);
        const ring = () => {
          this.#alarm = undefined;
          void this.turn(() => this.room.alarm());
        };
        this.#alarm = { at, timer: setTimeout(ring, at - Date.now()) };
      },
      deleteAll: async () => {
        clearTimeout(this.#alarm?.timer);
        this.#alarm = undefined;
        this.#db.close();
        this.#db = new DatabaseSync(':memory:');
      }
    },
    acceptWebSocket: (ws: Line) => {
      ws.host = this;
      this.sockets.add(ws);
    },
    getWebSockets: () => [...this.sockets],
    setWebSocketAutoResponse: (pair: { request: string; response: string }) => {
      this.autoResponse = pair;
    },
    getWebSocketAutoResponseTimestamp: (ws: Line) => ws.pong,
    waitUntil: () => {}
  };

  constructor(readonly env: object) {}

  // like the runtime, it only builds an instance when an event turns up for one
  get room() {
    return (this.#room ??= new relay.Room(this.ctx, this.env));
  }

  sleep() {
    this.#room = undefined;
  }

  // the input gate lets one event in at a time, each once the last has finished
  turn<T>(work: () => T | Promise<T>) {
    const run = this.#queue.then(work);
    this.#queue = run.catch(() => {});
    return run;
  }

  hear(ws: Line, data: string) {
    if (data === this.autoResponse?.request) {
      ws.pong = new Date();
      return ws.send(this.autoResponse.response);
    }
    void this.turn(() => this.room.webSocketMessage(ws, data));
  }

  leave(ws: Line, code: number, reason: string) {
    if (ws.readyState !== OPEN) return;
    ws.readyState = CLOSED;
    this.sockets.delete(ws);
    void this.turn(() => this.room.webSocketClose(ws, code, reason, true));
  }
}

class WebSocketPair {
  1 = new Line();
  0 = { line: this[1] };
}

class WebSocketRequestResponsePair {
  constructor(
    readonly request: string,
    readonly response: string
  ) {}
}

// undici won't make a 101, so an upgrade borrows a 200 and keeps hold of its socket
class UpgradeResponse extends Response {
  readonly webSocket: { line: Line } | null;

  constructor(body?: BodyInit | null, init: ResponseInit & { webSocket?: { line: Line } } = {}) {
    super(body, init.status === 101 ? { ...init, status: 200 } : init);
    this.webSocket = init.webSocket ?? null;
    if (init.status === 101) Object.defineProperty(this, 'status', { value: 101 });
  }
}

Object.assign(globalThis, {
  Response: UpgradeResponse,
  WebSocketPair,
  WebSocketRequestResponsePair
});

// the relay's typed against the Workers runtime by its own tsconfig, so this end only knows its shape
const relay: {
  default: { fetch(request: Request, env: object, ctx: object): Promise<Response> };
  Room: new (ctx: object, env: object) => Room;
} = await import(/* @vite-ignore */ WORKER);

// a fixed one-minute window per key, near enough to the simple rate limiting binding
const limiter = (most: number) => {
  const counts = new Map<string, number>();
  return {
    limit: async ({ key }: { key: string }) => {
      const slot = `${key} ${Math.floor(Date.now() / 60_000)}`;
      const count = (counts.get(slot) ?? 0) + 1;
      counts.set(slot, count);
      return { success: count <= most };
    }
  };
};

// a stub, where every call is an event on whichever instance of the room is awake
const stub = (host: Host) =>
  new Proxy(
    {},
    {
      get:
        (_, method) =>
        (...args: unknown[]) =>
          host.turn(() => Reflect.get(host.room, method).apply(host.room, args))
    }
  );

/** The relay Worker and its rooms, in-process, on whatever clock the test is running */
export function createRelay() {
  const hosts = new Map<string, Host>();
  const host = (name: string): Host => {
    const found = hosts.get(name) ?? new Host(env);
    hosts.set(name, found);
    return found;
  };
  const env = {
    ROOM: { getByName: (name: string) => stub(host(name)) },
    CREATE: limiter(PER_MINUTE.CREATE),
    CONNECT: limiter(PER_MINUTE.CONNECT),
    SENTRY_DSN: '',
    SENTRY_RELEASE: ''
  };

  const fetch = (input: string | URL | Request, init?: RequestInit) => {
    const request = new Request(typeof input === 'string' ? new URL(input, ORIGIN) : input, init);
    if (!request.headers.has('cf-connecting-ip')) request.headers.set('cf-connecting-ip', SOMEONE);
    return relay.default.fetch(request, env, { waitUntil() {}, passThroughOnException() {} });
  };

  const post = (body: unknown, ip = SOMEONE) =>
    fetch('/room', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'cf-connecting-ip': ip },
      body: JSON.stringify(body)
    });

  // takes a room code or a whole socket URL, so it can stand in for new WebSocket(url)
  const connect = (target: string, ip = SOMEONE) => {
    const code = target.slice(target.lastIndexOf('/') + 1);
    const client = new Client(target.includes('/') ? target : `wss://napkin.peng.ly/room/${code}`);
    const upgrade = { headers: { Upgrade: 'websocket', 'cf-connecting-ip': ip } };
    void fetch(`/room/${code}`, upgrade).then((response) => {
      const line = (response as UpgradeResponse).webSocket?.line;
      if (!line?.host) return ended(client, 1006, '', false);
      line.client = client;
      lines.set(client, line);
      if (client.readyState === CONNECTING) return opened(client);
      line.host.leave(line, 1006, '');
      ended(client, 1006, '', false);
    });
    return client;
  };

  const hibernate = () => {
    for (const host of hosts.values()) host.sleep();
  };

  const freeze = (client: Client) => {
    const line = lines.get(client);
    if (line) line.frozen = true;
  };

  return { fetch, post, connect, hibernate, freeze };
}

export type Relay = ReturnType<typeof createRelay>;

/** Waits for everything already on its way to land */
export const settle = () => setImmediate();
