import { createRoom, relayBase, RoomClient, unstick, type Status } from './room.ts';
import { PROTOCOL, type Entry, type Presence } from './protocol.ts';
import type { GameKey } from '#lib/games/index.ts';
import { remove, save } from '#lib/store/db.svelte.ts';
import { addWin, scoreFor } from '#lib/store/score.ts';
import { track } from '#lib/plausible.ts';
import { report } from '#lib/report.ts';

export type Mode = 'computer' | 'local' | 'online';
export type Room = { code: string; secret: string; token?: string; host: boolean };
type Outgoing<Move> = { cid: string; body: Move };

/** Moves the plumbing makes itself, so every game's rules have to know them */
type Rematch = { t: 'rematch' } | { t: 'next'; code: string; secret: string };

/** What every game saves, whatever's being played */
export type Bookkeeping<Move> = {
  id: string;
  game: GameKey;
  status: 'live' | 'done';
  created: number;
  updated: number;
  mode: Mode;
  names: string[];
  me: number;
  log: { seat: number; move: Move | Rematch }[];
  room?: Room;
  since: number;
  outbox: Outgoing<Move | Rematch>[];
  sent: number;
  scored?: boolean;
  nextId?: string;
};

/** The bits of a game's rules the plumbing needs to keep up */
interface Rulebook<Move, State> {
  game: GameKey;
  version: number;
  replay(log: Bookkeeping<Move>['log']): State;
  apply(state: State, seat: number, move: Move | Rematch): State;
}

type Agreed = { rematch: boolean[]; next?: { code: string; secret: string } };

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** A new game's bookkeeping, before its own rules add theirs */
export function bookkeeping<Game extends GameKey>(game: Game, room?: Room) {
  const now = Date.now();
  const me: 0 | 1 = room && !room.host ? 1 : 0;
  return {
    id: crypto.randomUUID(),
    game,
    status: 'live' as const,
    created: now,
    updated: now,
    me,
    log: [],
    room,
    since: 0,
    outbox: [],
    sent: 0
  };
}

/** Makes a room on the relay, with this phone as its host */
export async function openRoom(game: GameKey, seats: number, rules: number): Promise<Room> {
  const ticket = await createRoom({ game, seats, protocol: PROTOCOL, rules });
  return { ...ticket, host: true };
}

/** Queues a move for the room, with an id the relay hands back once it's in */
export function outgoing<Move>(
  record: { room?: Room; sent: number; outbox: Outgoing<Move>[] },
  body: Move
) {
  const item = { cid: `${record.room!.token!.slice(0, 8)}-${++record.sent}`, body };
  record.outbox.push(item);
  return item;
}

/** One game on this phone, whichever way it's being played. Each game brings its own rules */
export abstract class Match<
  Saved extends Bookkeeping<Move>,
  Move extends { t: string },
  State extends Agreed
> {
  private readonly rulebook: Rulebook<Move, State>;

  record: Saved = $state()!;
  state: State = $derived.by(() => this.rulebook.replay(this.record.log));
  presence: Presence[] = $state([]);
  status: Status = $state({ kind: 'connecting' });
  knocks: { id: string; name: string }[] = $state([]);
  saveFailed = $state(false);
  score: number[] = $state([]);

  protected client?: RoomClient;
  protected queue: Promise<unknown> = Promise.resolve();
  protected closed = false;
  private thinking = false;
  private makingNext = false;

  constructor(record: Saved, rulebook: Rulebook<Move, State>) {
    this.rulebook = rulebook;
    this.record = record;
    this.score = scoreFor(this.names);
  }

  /** How many seats the next room needs */
  protected abstract get seats(): number;
  /** The next game, once everyone's up for a rematch */
  protected abstract successor(room?: Room): Saved;
  /** The computer and the phone's own goes, for games that never leave this phone */
  protected abstract settle(): Promise<void>;
  /** Whatever an online game does once the room's caught it up */
  protected abstract afterOnline(): Promise<void>;
  /** Picks up the rules the host chose, which a guest only hears once it's in */
  protected abstract adopt(record: Saved, state: State): void;
  /** Moves this phone owes the room by itself */
  protected abstract owed(record: Saved, state: State): Move[];
  /** Moves this phone's own bits across when the relay seats it somewhere else */
  protected abstract takeSeat(record: Saved, seat: number): void;

  get online() {
    return this.record.mode === 'online';
  }

  get names(): string[] {
    return this.record.names;
  }

  /** Every change is one IndexedDB put, made in order, and the page only moves on once it's saved */
  protected commit(change: (record: Saved) => void) {
    const run = this.queue.then(async () => {
      const next = $state.snapshot(this.record) as Saved;
      change(next);
      next.updated = Date.now();
      try {
        await save(next);
        this.saveFailed = false;
      } catch (error) {
        this.saveFailed = true;
        report(error);
        throw error;
      }
      this.record = next;
    });
    this.queue = run.catch(() => {});
    return run;
  }

  start() {
    if (!this.online) return void this.settle();
    this.connect();
    void this.afterOnline();
  }

  stop() {
    this.closed = true;
    this.client?.stop();
  }

  /** Walks away from a game that never got going, leaving nothing on the home screen */
  async forget() {
    this.stop();
    await this.queue;
    await remove(this.record.id);
  }

  async rematch() {
    if (this.online) return this.play(this.record.me, { t: 'rematch' });
    const next = this.successor();
    await save(next);
    track('Game started', { mode: next.mode, game: this.rulebook.game });
    await this.commit((record) => {
      record.nextId = next.id;
    });
  }

  async play(seat: number, move: Move | Rematch) {
    if (this.online) return this.send(move);
    await this.commit((record) => {
      const before = this.rulebook.replay(record.log);
      if (this.rulebook.apply(before, seat, move) !== before) record.log.push({ seat, move });
    });
    await this.settle();
  }

  /** The guest's copy of the next game, in the room the host made for it */
  protected follow(room: Room) {
    return this.successor(room);
  }

  /** Lets the computer have a think, with a pause so its go doesn't land on top of yours */
  protected async computerGo(seat: number, pick: () => Promise<Move>, pause: number) {
    if (this.thinking) return;
    this.thinking = true;
    const [move] = await Promise.all([pick(), wait(pause)]).finally(() => (this.thinking = false));
    if (!this.closed) await this.play(seat, move);
  }

  /** Marks the game done, adding the win to the running score if there is one */
  protected async finish(winner?: number) {
    if (this.record.scored) return;
    if (winner !== undefined) addWin(this.names, winner);
    await this.commit((record) => {
      record.scored = true;
      record.status = 'done';
    });
    this.score = scoreFor(this.names);
  }

  protected async send(body: Move | Rematch, also?: (record: Saved) => void) {
    let item: Outgoing<Move | Rematch> | undefined;
    await this.commit((record) => {
      item = outgoing(record, body);
      also?.(record);
    });
    if (item) this.client?.send(item);
  }

  private connect() {
    const { room } = this.record;
    const url = `${relayBase().replace(/^http/, 'ws')}/room/${room!.code}`;
    this.client = new RoomClient(url, {
      since: () => this.record.since,
      outbox: () => this.record.outbox,
      hello: () => ({
        token: this.record.room?.token,
        secret: this.record.room?.token ? undefined : this.record.room?.secret || undefined,
        game: this.rulebook.game,
        rules: this.rulebook.version,
        name: this.record.names[this.record.me] ?? ''
      }),
      apply: (entries) => this.receive(entries),
      welcome: async (seat, token, presence) => {
        this.presence = presence;
        await this.commit((record) => {
          this.takeSeat(record, seat);
          record.me = seat;
          record.room = { ...record.room!, token };
          nameSeats(record, presence);
        });
      },
      presence: (presence) => {
        this.presence = presence;
        const renamed = presence.some(({ seat, name }) => name && this.record.names[seat] !== name);
        if (renamed) void this.commit((record) => nameSeats(record, presence));
      },
      knock: (id, name) => (this.knocks = [...this.knocks, { id, name }]),
      unknock: (id) => this.dropKnock(id),
      status: (status) => this.hear(status),
      stuck: unstick
    });
    this.client.start();
  }

  private hear(status: Status) {
    this.status = status;
    // the relay says who's still at the door each time the host gets back in
    if (status.kind === 'connecting') this.knocks = [];
    if (status.kind !== 'ended' || status.why === 'replaced') return;
    void this.commit((record) => (record.status = 'done'));
  }

  private async receive(entries: Entry[]) {
    const fresh: Outgoing<Move | Rematch>[] = [];
    await this.commit((record) => {
      for (const entry of entries) {
        record.log.push({ seat: entry.seat, move: entry.body as Move });
        record.since = entry.seq;
        record.outbox = record.outbox.filter((item) => item.cid !== entry.cid);
      }
      const state = this.rulebook.replay(record.log);
      this.adopt(record, state);
      for (const body of this.owed(record, state)) fresh.push(outgoing(record, body));
    });
    fresh.forEach((item) => this.client?.send(item));
    await this.afterOnline();
  }

  protected async followRematch() {
    const { state, record } = this;
    if (record.nextId || this.makingNext || !state.rematch.every(Boolean)) return;
    this.makingNext = true;
    try {
      if (state.next && !record.room!.host) {
        const next = this.follow({ code: state.next.code, secret: state.next.secret, host: false });
        await save(next);
        await this.commit((current) => (current.nextId = next.id));
      } else if (!state.next && record.room!.host) {
        const { game, version } = this.rulebook;
        const room = await openRoom(game, this.seats, version);
        const next = this.successor(room);
        await save(next);
        track('Game started', { mode: 'online', game });
        const move = { t: 'next' as const, code: room.code, secret: room.secret };
        await this.send(move, (current) => {
          current.nextId = next.id;
        });
      }
    } catch (error) {
      report(error);
    } finally {
      this.makingNext = false;
    }
  }

  admit = (id: string) => this.answerKnock(id, true);
  refuse = (id: string) => this.answerKnock(id, false);

  private answerKnock(id: string, yes: boolean) {
    if (yes) this.client?.admit(id);
    else this.client?.refuse(id);
    this.dropKnock(id);
  }

  private dropKnock(id: string) {
    this.knocks = this.knocks.filter((knock) => knock.id !== id);
  }

  wake = () => this.client?.wake();
}

function nameSeats(record: { names: string[] }, presence: Presence[]) {
  for (const { seat, name } of presence) if (name) record.names[seat] = name;
  for (let seat = 0; seat < record.names.length; seat++) record.names[seat] ??= '';
}
