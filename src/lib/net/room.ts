import {
  CLOSE,
  PROTOCOL,
  type ClientMessage,
  type Entry,
  type NewRoom,
  type Presence,
  type RoomTicket,
  type ServerMessage
} from './protocol.ts';
import { report } from '#lib/report.ts';

export type Outgoing = { cid: string; body: unknown };
export type Ending = 'refused' | 'full' | 'gone' | 'swapped' | 'replaced';
export type Status =
  | { kind: 'connecting' | 'online' | 'offline' | 'waiting' }
  | { kind: 'ended'; why: Ending }
  | { kind: 'version'; protocol: number; rules: number; game?: string }
  | { kind: 'error'; why: string };

export type Hooks = {
  since(): number;
  outbox(): Outgoing[];
  hello(): { token?: string; secret?: string; game: string; rules: number; name: string };
  /** Entries arrive in order, each seq one past the last; persist them before resolving */
  apply(entries: Entry[]): Promise<void>;
  welcome(seat: number, token: string, presence: Presence[]): Promise<void>;
  presence(presence: Presence[]): void;
  knock(knock: string, name: string): void;
  unknock(knock: string): void;
  status(status: Status): void;
  stuck?(): void;
};

type Socket = Pick<WebSocket, 'readyState' | 'send' | 'close'> & {
  onopen: ((event: Event) => void) | null;
  onmessage: ((event: MessageEvent) => void) | null;
  onclose: ((event: CloseEvent) => void) | null;
  onerror: ((event: Event) => void) | null;
};

const ENDINGS: Record<number, Ending> = {
  [CLOSE.refused]: 'refused',
  [CLOSE.full]: 'full',
  [CLOSE.gone]: 'gone',
  [CLOSE.swapped]: 'swapped',
  [CLOSE.replaced]: 'replaced'
};

const OPEN = 1;
const CONNECTING = 0;

export const TIMING = { heartbeat: 2000, silence: 5000, gap: 1000, stuck: 4000, who: 10000 };

/** Where the relay lives: same origin unless the build points elsewhere */
export const relayBase = () => import.meta.env.PUBLIC_RELAY_URL || location.origin;

/** iOS can leave a fresh socket stuck connecting after a wake. A reload is cheap with IndexedDB */
export function unstick() {
  const last = Number(sessionStorage.getItem('napkin:unstuck') ?? 0);
  if (Date.now() - last < 60_000) return;
  sessionStorage.setItem('napkin:unstuck', String(Date.now()));
  location.reload();
}

export async function createRoom(room: NewRoom, base = relayBase()): Promise<RoomTicket> {
  const response = await fetch(`${base}/room`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(room)
  });
  if (!response.ok) throw new Error(`Room create failed with ${response.status}`);
  return response.json();
}

/** One phone's line to one room: hello, ordered entries, outbox resends and reconnects */
export class RoomClient {
  private socket?: Socket;
  private parked = new Map<number, Entry>();
  private applying = Promise.resolve();
  private seat?: number;
  private token?: string;
  private backoff = 250;
  private heard = 0;
  private stopped = false;
  private ended = false;
  private timers: ReturnType<typeof setInterval>[] = [];
  private retry?: ReturnType<typeof setTimeout>;
  private gapTimer?: ReturnType<typeof setTimeout>;

  constructor(
    private url: string,
    private hooks: Hooks,
    private open: (url: string) => Socket = (target) => new WebSocket(target)
  ) {}

  start() {
    this.connect();
    this.timers.push(
      setInterval(() => this.beat(), TIMING.heartbeat),
      setInterval(() => this.online && this.post({ t: 'who' }), TIMING.who)
    );
  }

  stop() {
    this.stopped = true;
    this.timers.forEach(clearInterval);
    clearTimeout(this.retry);
    clearTimeout(this.gapTimer);
    this.drop();
  }

  get online() {
    return this.seat !== undefined && this.socket?.readyState === OPEN;
  }

  send(item: Outgoing) {
    if (this.online) this.post({ t: 'move', ...item });
  }

  admit = (knock: string) => this.post({ t: 'admit', knock });
  refuse = (knock: string) => this.post({ t: 'refuse', knock });
  swap = () => this.post({ t: 'swap' });

  /** Back to the foreground or back online: check the line straight away */
  wake() {
    if (this.stopped || this.ended) return;
    if (!this.online || Date.now() - this.heard > TIMING.silence) this.reconnect();
  }

  private post(message: ClientMessage) {
    if (this.socket?.readyState === OPEN) this.socket.send(JSON.stringify(message));
  }

  private connect() {
    if (this.stopped || this.ended) return;
    clearTimeout(this.retry);
    this.seat = undefined;
    this.hooks.status({ kind: 'connecting' });
    const socket = this.open(this.url);
    const opened = Date.now();
    this.socket = socket;
    this.heard = opened;

    socket.onopen = () => {
      this.heard = Date.now();
      this.post({
        t: 'hello',
        since: this.hooks.since(),
        protocol: PROTOCOL,
        ...this.hooks.hello(),
        ...(this.token && { token: this.token })
      });
    };
    socket.onmessage = (event) => {
      if (socket !== this.socket) return;
      this.heard = Date.now();
      this.receive(JSON.parse(String(event.data)));
    };
    socket.onclose = (event) => {
      if (socket !== this.socket) return;
      const ending = ENDINGS[event.code];
      if (ending) return this.end({ kind: 'ended', why: ending });
      if (event.code === CLOSE.version) return;
      this.hooks.status({ kind: 'offline' });
      this.later();
    };
    socket.onerror = () => {};
    this.watchStuck(socket, opened);
  }

  private watchStuck(socket: Socket, opened: number) {
    setTimeout(
      () => {
        if (socket !== this.socket || socket.readyState !== CONNECTING) return;
        if (this.hooks.stuck) this.hooks.stuck();
        else this.reconnect();
      },
      TIMING.stuck - (Date.now() - opened)
    );
  }

  private later() {
    clearTimeout(this.retry);
    const wait = Math.min(this.backoff, 8000) * (0.5 + Math.random());
    this.backoff = Math.min(this.backoff * 2, 8000);
    this.retry = setTimeout(() => this.connect(), wait);
  }

  private drop() {
    const socket = this.socket;
    this.socket = undefined;
    this.seat = undefined;
    try {
      socket?.close();
    } catch {
      // already gone, which is the point
    }
  }

  /** One at a time, in order. If one can't be saved, start again from the last that was */
  private next(work: () => Promise<void>) {
    this.applying = this.applying.then(work).catch((error) => {
      report(error);
      this.resync();
    });
  }

  private resync() {
    if (this.stopped || this.ended) return;
    this.drop();
    clearTimeout(this.gapTimer);
    this.parked.clear();
    this.hooks.status({ kind: 'offline' });
    this.later();
  }

  private reconnect() {
    this.drop();
    this.connect();
  }

  private end(status: Status) {
    this.ended = true;
    this.drop();
    this.hooks.status(status);
  }

  private beat() {
    if (this.stopped || this.ended || !this.socket) return;
    if (this.socket.readyState === OPEN) this.socket.send('{"t":"ping"}');
    if (Date.now() - this.heard > TIMING.silence) this.reconnect();
  }

  private receive(message: ServerMessage) {
    switch (message.t) {
      case 'welcome':
        this.token = message.token;
        this.next(async () => {
          await this.hooks.welcome(message.seat, message.token, message.presence);
          this.seat = message.seat;
          this.hooks.status({ kind: 'online' });
          message.missed.forEach((entry) => this.park(entry));
          await this.drain();
          for (const item of this.hooks.outbox()) this.send(item);
          this.backoff = 250;
        });
        return;
      case 'entry':
        this.park(message);
        return this.next(() => this.drain());
      case 'ack': {
        const mine = this.hooks.outbox().find((item) => item.cid === message.cid);
        if (mine && this.seat !== undefined) {
          this.park({ seq: message.seq, seat: this.seat, cid: mine.cid, body: mine.body });
          this.next(() => this.drain());
        }
        return;
      }
      case 'presence':
        return this.hooks.presence(message.presence);
      case 'knock':
        return this.hooks.knock(message.knock, message.name);
      case 'unknock':
        return this.hooks.unknock(message.knock);
      case 'waiting':
        return this.hooks.status({ kind: 'waiting' });
      case 'version': {
        const { protocol, rules, game } = message;
        return this.end({ kind: 'version', protocol, rules, game });
      }
      case 'refused':
      case 'full':
      case 'gone':
      case 'swapped':
        return this.end({ kind: 'ended', why: message.t });
      case 'error':
        if (message.why === 'too-fast') this.retry = setTimeout(() => this.reconnect(), TIMING.gap);
        return this.hooks.status({ kind: 'error', why: message.why });
    }
  }

  private park(entry: Entry) {
    if (entry.seq > this.hooks.since()) this.parked.set(entry.seq, entry);
  }

  /** Only ever applies the next seq. Later ones wait, and a gap that won't fill means resync */
  private async drain() {
    const batch: Entry[] = [];
    for (let next = this.hooks.since() + 1; this.parked.has(next); next++) {
      batch.push(this.parked.get(next)!);
      this.parked.delete(next);
    }
    if (batch.length) await this.hooks.apply(batch);
    for (const seq of this.parked.keys()) if (seq <= this.hooks.since()) this.parked.delete(seq);
    clearTimeout(this.gapTimer);
    if (this.parked.size) {
      this.gapTimer = setTimeout(() => this.parked.size && this.reconnect(), TIMING.gap);
    }
  }
}
