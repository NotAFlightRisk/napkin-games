import { answer, layoutCells, randomLayout, type Layout } from './board.ts';
import { computerLayout, type Level } from './ai.ts';
import { think } from './computer.ts';
import {
  apply,
  hitsBy,
  nextFirst,
  other,
  pending,
  replay,
  type Logged,
  type Move,
  type Seat,
  type State
} from './game.ts';
import { fleetOf, RULES_VERSION, type Rules } from './rules.ts';
import { check, seal, type Check } from './seal.ts';
import { createRoom, relayBase, RoomClient, unstick, type Status } from '#lib/net/room.ts';
import { PROTOCOL, type Entry, type Presence } from '#lib/net/protocol.ts';
import { load, remove, save } from '#lib/store/db.svelte.ts';
import { addWin, scoreFor } from '#lib/store/score.ts';
import { track } from '#lib/plausible.ts';
import { report } from '#lib/report.ts';
import type { Colour } from '#lib/store/settings.svelte.ts';

export const GAME = 'battleships';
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
  names: [string, string];
  colours: [Colour, Colour];
  me: Seat;
  log: Logged[];
  layouts: [Layout | null, Layout | null];
  salt?: string;
  room?: Room;
  since: number;
  outbox: Outgoing[];
  sent: number;
  scored?: boolean;
  nextId?: string;
};

const coin = (): Seat => (Math.random() < 0.5 ? 0 : 1);
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const tag = (room: Room) => room.token!.slice(0, 8);

type Setup = Pick<MatchRecord, 'mode' | 'rules' | 'names' | 'colours' | 'level'> & {
  first?: Seat;
  room?: Room;
};

export function newMatch({ first, room, ...setup }: Setup): MatchRecord {
  first ??= setup.rules.starts === 'loser' ? coin() : 0;
  const now = Date.now();
  const fleet = fleetOf(setup.rules);
  const touch = setup.rules.touch;
  const record: MatchRecord = {
    ...setup,
    id: crypto.randomUUID(),
    game: GAME,
    status: 'live',
    created: now,
    updated: now,
    me: room && !room.host ? 1 : 0,
    log: [],
    layouts: [randomLayout(fleet, touch), null],
    room,
    since: 0,
    outbox: [],
    sent: 0
  };
  const opening: Move = { t: 'setup', rules: setup.rules, first };
  if (setup.mode === 'computer') record.layouts[1] = computerLayout(setup.level!, fleet, touch);
  if (setup.mode === 'local') record.layouts[1] = randomLayout(fleet, touch);
  if (setup.mode !== 'online') record.log.push({ seat: 0, move: opening });
  else if (room?.host) record.outbox.push({ cid: `${tag(room)}-${++record.sent}`, body: opening });
  if (record.me === 1) record.layouts = [null, record.layouts[0]];
  return record;
}

/** Starts an online game as host: makes the room, then the record that drives it */
export async function hostMatch(setup: Omit<Setup, 'room' | 'mode'>) {
  const ticket = await createRoom({
    game: GAME,
    seats: 2,
    protocol: PROTOCOL,
    rules: RULES_VERSION
  });
  return newMatch({ ...setup, mode: 'online', room: { ...ticket, host: true } });
}

export const loadMatch = (id: string) => load<MatchRecord>(id);

/** Everything the computer would know: its own shots and the replies */
const seenBy = (state: State, seat: Seat, rules: Rules) => ({
  fleet: fleetOf(rules),
  touch: rules.touch,
  shots: state.shots[seat].flatMap((shot) => (shot.res ? [{ at: shot.at, res: shot.res }] : []))
});

function answerFrom(record: MatchRecord, state: State, defender: Seat, at: number) {
  const fleet = fleetOf(record.rules);
  const ships = layoutCells(fleet, record.layouts[defender]!, record.rules.touch)!;
  return answer(fleet, ships, hitsBy(state, other(defender)), at, record.rules);
}

/** Moves this phone owes the room by itself: answers to shots at it, and the reveal */
function owed(record: MatchRecord, state: State): Move[] {
  const me = record.me;
  const queued = (t: Move['t']) => record.outbox.some((item) => item.body.t === t);
  const moves: Move[] = [];
  const waiting = pending(state);
  if (waiting && state.turn !== me && record.layouts[me] && !queued('answer')) {
    moves.push({ t: 'answer', at: waiting.at, res: answerFrom(record, state, me, waiting.at) });
  }
  const sealed = record.layouts[me] && record.salt && state.ready[me];
  if (state.phase === 'over' && sealed && !state.reveals[me] && !queued('reveal')) {
    moves.push({ t: 'reveal', layout: record.layouts[me]!, salt: record.salt! });
  }
  return moves;
}

/** One game on this phone, whichever way it's being played */
export class Match {
  record: MatchRecord = $state()!;
  state: State = $derived(replay(this.record.log));
  presence: Presence[] = $state([]);
  status: Status = $state({ kind: 'connecting' });
  knocks: { id: string; name: string }[] = $state([]);
  checked: Check | undefined = $state();
  saveFailed = $state(false);
  score: [number, number] = $state([0, 0]);

  private client?: RoomClient;
  private queue: Promise<unknown> = Promise.resolve();
  private closed = false;
  private thinking = false;
  private makingNext = false;
  private sealing = $state(false);

  constructor(record: MatchRecord) {
    this.record = record;
    this.score = scoreFor(record.names);
  }

  get online() {
    return this.record.mode === 'online';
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

  /** Ready on this phone, even if the relay hasn't heard yet. The ships stay put from here */
  get readied() {
    const { record, state } = this;
    const queued = record.outbox.some((item) => item.body.t === 'ready');
    return this.sealing || queued || state.ready[record.me];
  }

  async place(seat: Seat, layout: Layout) {
    if (this.online && this.readied) return;
    await this.commit((record) => {
      record.layouts[seat] = layout;
    });
  }

  async ready(seat: Seat) {
    if (!this.online) return this.play(seat, { t: 'ready' });
    if (this.readied) return;
    this.sealing = true;
    try {
      await this.queue;
      const { hash, salt } = await seal(this.record.layouts[this.record.me]!);
      await this.send({ t: 'ready', hash }, (record) => {
        record.salt = salt;
      });
    } finally {
      this.sealing = false;
    }
  }

  fire = (at: number) =>
    this.play(this.online ? this.record.me : this.state.turn, { t: 'shot', at });

  leave = (who: Seat) => this.play(who, { t: 'leave', who });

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
    const { mode, rules, names, colours, level } = this.record;
    const first = nextFirst(rules, this.state, coin);
    return newMatch({ mode, rules, names, colours, level, first, room });
  }

  /** The computer and the phone's own answers, for games that never leave this phone */
  private async settle() {
    const { state, record } = this;
    if (this.closed) return;
    if (state.phase === 'over') return this.wrapUp();
    if (record.mode === 'computer' && state.phase === 'placing' && !state.ready[1]) {
      return this.play(1, { t: 'ready' });
    }
    const waiting = pending(state);
    if (waiting) {
      const defender = other(state.turn);
      const res = answerFrom(record, state, defender, waiting.at);
      return this.play(defender, { t: 'answer', at: waiting.at, res });
    }
    if (record.mode === 'computer' && state.phase === 'playing' && state.turn === 1) {
      return this.computerTurn();
    }
  }

  private async computerTurn() {
    if (this.thinking) return;
    this.thinking = true;
    const [at] = await Promise.all([
      think(this.record.level!, seenBy(this.state, 1, this.record.rules)),
      wait(700)
    ]).finally(() => (this.thinking = false));
    if (!this.closed) await this.play(1, { t: 'shot', at });
  }

  private async wrapUp() {
    const { state, record } = this;
    if (record.scored) return;
    await this.count(state.winner !== undefined && state.left === undefined);
  }

  /** Marks the game done, adding the win to the running score if it counts */
  private async count(counts: boolean) {
    const { state, record } = this;
    if (counts) addWin(record.names, state.winner!);
    await this.commit((next) => {
      next.scored = true;
      next.status = 'done';
    });
    this.score = scoreFor(record.names);
  }

  private async send(body: Move, also?: (record: MatchRecord) => void) {
    let item: Outgoing | undefined;
    await this.commit((record) => {
      item = { cid: `${tag(record.room!)}-${++record.sent}`, body };
      record.outbox.push(item);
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
        game: GAME,
        rules: RULES_VERSION,
        name: this.record.names[this.record.me]
      }),
      apply: (entries) => this.receive(entries),
      welcome: async (seat, token, presence) => {
        this.presence = presence;
        await this.commit((record) => {
          if (record.me !== seat) record.layouts = [record.layouts[1], record.layouts[0]];
          record.me = seat as Seat;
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
        record.log.push({ seat: entry.seat as Seat, move: entry.body as Move });
        record.since = entry.seq;
        record.outbox = record.outbox.filter((item) => item.cid !== entry.cid);
      }
      const state = replay(record.log);
      adoptRules(record, state);
      for (const body of owed(record, state)) {
        const item = { cid: `${tag(record.room!)}-${++record.sent}`, body };
        record.outbox.push(item);
        fresh.push(item);
      }
    });
    fresh.forEach((item) => this.client?.send(item));
    await this.afterOnline();
  }

  private async afterOnline() {
    const { state, record } = this;
    const them = other(record.me);
    if (state.phase !== 'over') return;
    if (state.reveals[them] && !this.checked) {
      this.checked = await check(
        record.rules,
        state.hashes[them],
        state.reveals[them]!,
        state.shots[record.me]
      );
    }
    if (!record.scored && (state.left !== undefined || state.reveals[them])) {
      const honest = this.checked?.ok !== false;
      await this.count(state.winner !== undefined && state.left === undefined && honest);
    }
    await this.followRematch();
  }

  private async followRematch() {
    const { state, record } = this;
    if (record.nextId || this.makingNext || !state.rematch.every(Boolean)) return;
    this.makingNext = true;
    try {
      if (state.next && !record.room!.host) {
        const next = newMatch({
          ...this.successorSetup(),
          room: { code: state.next.code, secret: state.next.secret, host: false }
        });
        await save(next);
        await this.commit((current) => (current.nextId = next.id));
      } else if (!state.next && record.room!.host) {
        const ticket = await createRoom({
          game: GAME,
          seats: 2,
          protocol: PROTOCOL,
          rules: RULES_VERSION
        });
        const next = this.successor({ ...ticket, host: true });
        await save(next);
        track('Game started', { mode: 'online', game: GAME });
        await this.send({ t: 'next', code: ticket.code, secret: ticket.secret }, (current) => {
          current.nextId = next.id;
        });
      }
    } catch (error) {
      report(error);
    } finally {
      this.makingNext = false;
    }
  }

  private successorSetup() {
    const { rules, names, colours, level } = this.record;
    return { mode: 'online' as const, rules, names, colours, level };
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

  swapGuest = () => this.client?.swap();
  wake = () => this.client?.wake();
}

/** A guest only hears the rules in the host's opening move, so its fleet catches up then */
function adoptRules(record: MatchRecord, { rules }: State) {
  if (!rules || JSON.stringify(rules) === JSON.stringify(record.rules)) return;
  record.rules = rules;
  const fleet = fleetOf(rules);
  const mine = record.layouts[record.me];
  if (!mine || !layoutCells(fleet, mine, rules.touch)) {
    record.layouts[record.me] = randomLayout(fleet, rules.touch);
  }
}

function nameSeats(record: MatchRecord, presence: Presence[]) {
  for (const { seat, name } of presence) if (name && seat < 2) record.names[seat] = name;
}
