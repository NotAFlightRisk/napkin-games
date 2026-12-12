import type { Level } from './ai.ts';
import { think } from './computer.ts';
import { apply, replay, type Logged, type Move, type Seat, type State } from './game.ts';
import { RULES_VERSION, type Rules } from './rules.ts';
import { createRoom, relayBase, RoomClient, unstick, type Status } from '#lib/net/room.ts';
import { PROTOCOL, type Entry, type Presence } from '#lib/net/protocol.ts';
import { load, remove, save } from '#lib/store/db.svelte.ts';
import { addWin, scoreFor } from '#lib/store/score.ts';
import { track } from '#lib/plausible.ts';
import { report } from '#lib/report.ts';
import { COLOURS, type Colour } from '#lib/store/settings.svelte.ts';

export const GAME = 'dots-and-boxes';
export type Mode = 'computer' | 'local' | 'online';
export type Room = { code: string; secret: string; token?: string; host: boolean };
type Outgoing = { cid: string; body: Move };

export type MatchRecord = {
  id: string;
  game: typeof GAME;
  status: 'live' | 'done';
  created: number;
  updated: number;
  mode: Mode;
  level?: Level;
  rules: Rules;
  seats: number;
  names: string[];
  colour: Colour;
  me: Seat;
  log: Logged[];
  room?: Room;
  since: number;
  outbox: Outgoing[];
  sent: number;
  scored?: boolean;
  nextId?: string;
};

const PAUSE = 450;
const IN: Move = { t: 'in' };
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const tag = (room: Room) => room.token!.slice(0, 8);
const outgoing = (record: MatchRecord, body: Move) => {
  const item = { cid: `${tag(record.room!)}-${++record.sent}`, body };
  record.outbox.push(item);
  return item;
};

type Setup = Pick<MatchRecord, 'mode' | 'rules' | 'seats' | 'names' | 'colour' | 'level'> & {
  first?: Seat;
  room?: Room;
};

export function newMatch({ first = 0, room, ...setup }: Setup): MatchRecord {
  const now = Date.now();
  const record: MatchRecord = {
    ...setup,
    id: crypto.randomUUID(),
    game: GAME,
    status: 'live',
    created: now,
    updated: now,
    me: room && !room.host ? 1 : 0,
    log: [],
    room,
    since: 0,
    outbox: [],
    sent: 0
  };
  const opening: Move = { t: 'setup', rules: setup.rules, seats: setup.seats, first };
  if (setup.mode !== 'online') {
    const others = Array.from({ length: setup.seats - 1 }, (_, at) => at + 1);
    record.log = [{ seat: 0, move: opening }, ...others.map((seat) => ({ seat, move: IN }))];
  } else if (room?.host) outgoing(record, opening);
  return record;
}

/** Starts an online game as host: makes the room, then the record that drives it */
export async function hostMatch(setup: Omit<Setup, 'room' | 'mode'>) {
  const ticket = await createRoom({
    game: GAME,
    seats: setup.seats,
    protocol: PROTOCOL,
    rules: RULES_VERSION
  });
  return newMatch({ ...setup, mode: 'online', room: { ...ticket, host: true } });
}

/** A guest's names before it knows its seat: its own, in the seat it'll most likely get */
export const guestNames = (mine: string) => ['', mine];

export const loadMatch = (id: string) => load<MatchRecord>(id);

/** Everyone's name, with a stand-in for anyone who didn't type one */
export const namesOf = ({ names }: MatchRecord, seats: number) =>
  Array.from({ length: seats }, (_, seat) => names[seat] || `Player ${seat + 1}`);

const ORDER: Colour[] = ['plum', 'gold', 'green', 'teal', 'blue', 'slate'];

/** Your colour for you, and the most different ones left for everyone else */
export function coloursOf(me: Seat, mine: Colour, seats: number) {
  const rest = ORDER.filter((colour) => colour !== mine && COLOURS.includes(colour));
  let next = 0;
  return Array.from({ length: seats }, (_, seat) => (seat === me ? mine : rest[next++]));
}

/** One game on this phone, whichever way it's being played */
export class Match {
  record: MatchRecord = $state()!;
  state: State = $derived(replay(this.record.log));
  presence: Presence[] = $state([]);
  status: Status = $state({ kind: 'connecting' });
  knocks: { id: string; name: string }[] = $state([]);
  saveFailed = $state(false);
  score: number[] = $state([]);

  private client?: RoomClient;
  private queue: Promise<unknown> = Promise.resolve();
  private closed = false;
  private thinking = false;
  private makingNext = false;

  constructor(record: MatchRecord) {
    this.record = record;
    this.score = scoreFor(this.names);
  }

  get online() {
    return this.record.mode === 'online';
  }

  get names() {
    return namesOf(this.record, this.state.seats || this.record.seats);
  }

  /** Every change is one IndexedDB put, made in order, and the page only moves on once it's saved */
  private commit(change: (record: MatchRecord) => void) {
    const run = this.queue.then(async () => {
      const next = $state.snapshot(this.record) as MatchRecord;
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

  draw = (at: number) => {
    const seat = this.online ? this.record.me : this.state.turn;
    if (this.record.mode === 'computer' && seat !== 0) return;
    return this.play(seat, { t: 'line', at });
  };

  leave = (who: Seat) => this.play(this.record.me, { t: 'leave', who });

  quit = () => this.play(this.state.turn, { t: 'quit' });

  async rematch() {
    if (this.online) return this.play(this.record.me, { t: 'rematch' });
    const next = this.successor();
    await save(next);
    track('Game started', { mode: next.mode, game: GAME });
    await this.commit((record) => {
      record.nextId = next.id;
    });
  }

  async play(seat: Seat, move: Move) {
    if (this.online) return this.send(move);
    await this.commit((record) => {
      const before = replay(record.log);
      if (apply(before, seat, move) !== before) record.log.push({ seat, move });
    });
    await this.settle();
  }

  private successor(room?: Room): MatchRecord {
    const { mode, rules, names, colour, level } = this.record;
    const { first, seats } = this.state;
    return newMatch({ mode, rules, seats, names, colour, level, first: (first + 1) % seats, room });
  }

  /** The computer's goes, for games that never leave this phone */
  private async settle() {
    const { state, record } = this;
    if (this.closed) return;
    if (state.phase === 'over') return this.count();
    if (record.mode === 'computer' && state.phase === 'playing' && state.turn !== 0) {
      return this.computerTurn();
    }
  }

  private async computerTurn() {
    if (this.thinking) return;
    this.thinking = true;
    const { lines, scores, seats, gone, turn } = $state.snapshot(this.state);
    const seen = { size: this.record.rules.size, lines, scores, seats, gone, turn };
    const [at] = await Promise.all([think(this.record.level!, seen), wait(PAUSE)]).finally(
      () => (this.thinking = false)
    );
    if (!this.closed) await this.play(turn, { t: 'line', at });
  }

  /** Marks the game done, adding the win to the running score if it counts */
  private async count() {
    const { state, record, names } = this;
    if (record.scored) return;
    const [winner, ...tied] = state.winners;
    const counts =
      winner !== undefined && !tied.length && !state.ended && !state.gone.some(Boolean);
    if (counts) addWin(names, winner);
    await this.commit((next) => {
      next.scored = true;
      next.status = 'done';
    });
    this.score = scoreFor(names);
  }

  private async send(body: Move) {
    let item: Outgoing | undefined;
    await this.commit((record) => {
      item = outgoing(record, body);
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
        game: GAME,
        rules: RULES_VERSION,
        name: this.record.names[this.record.me] ?? ''
      }),
      apply: (entries) => this.receive(entries),
      welcome: async (seat, token, presence) => {
        this.presence = presence;
        await this.commit((record) => {
          const mine = record.names[record.me] ?? '';
          record.names[record.me] = '';
          record.names[seat] = mine;
          record.names = Array.from(record.names, (name) => name ?? '');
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
    const fresh: Outgoing[] = [];
    await this.commit((record) => {
      for (const entry of entries) {
        record.log.push({ seat: entry.seat, move: entry.body as Move });
        record.since = entry.seq;
        record.outbox = record.outbox.filter((item) => item.cid !== entry.cid);
      }
      const state = replay(record.log);
      if (state.rules) Object.assign(record, { rules: state.rules, seats: state.seats });
      const sayIn = state.phase === 'waiting' && !state.in[record.me];
      if (sayIn && !record.outbox.some((item) => item.body.t === 'in')) {
        fresh.push(outgoing(record, IN));
      }
    });
    fresh.forEach((item) => this.client?.send(item));
    await this.afterOnline();
  }

  private async afterOnline() {
    const { state, record } = this;
    if (state.phase !== 'over' && !state.gone[record.me]) return;
    await this.count();
    await this.followRematch();
  }

  private async followRematch() {
    const { state, record } = this;
    if (record.nextId || this.makingNext || !state.rematch.every(Boolean)) return;
    this.makingNext = true;
    try {
      if (state.next && !record.room!.host) {
        const { rules, seats } = state;
        const next = newMatch({
          mode: 'online',
          rules: rules!,
          seats,
          names: guestNames(record.names[record.me]),
          colour: record.colour,
          room: { code: state.next.code, secret: state.next.secret, host: false }
        });
        await save(next);
        await this.commit((current) => (current.nextId = next.id));
      } else if (!state.next && record.room!.host) {
        const ticket = await createRoom({
          game: GAME,
          seats: state.seats,
          protocol: PROTOCOL,
          rules: RULES_VERSION
        });
        const next = this.successor({ ...ticket, host: true });
        await save(next);
        track('Game started', { mode: 'online', game: GAME });
        let item: Outgoing | undefined;
        await this.commit((current) => {
          item = outgoing(current, { t: 'next', code: ticket.code, secret: ticket.secret });
          current.nextId = next.id;
        });
        if (item) this.client?.send(item);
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

function nameSeats(record: MatchRecord, presence: Presence[]) {
  for (const { seat, name } of presence) if (name) record.names[seat] = name;
  record.names = Array.from(record.names, (name) => name ?? '');
}
