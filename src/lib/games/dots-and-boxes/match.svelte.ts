import type { Level } from './ai.ts';
import { think } from './computer.ts';
import { apply, replay, type Logged, type Move, type Seat, type State } from './game.ts';
import { RULES_VERSION, type Rules } from './rules.ts';
import {
  bookkeeping,
  Match as Plumbing,
  openRoom,
  outgoing,
  type Bookkeeping,
  type Room
} from '#lib/net/match.svelte.ts';
import { load } from '#lib/store/db.svelte.ts';
import { COLOURS, type Colour } from '#lib/store/settings.svelte.ts';

export const GAME = 'dots-and-boxes';

export type MatchRecord = Bookkeeping<Move> & {
  game: typeof GAME;
  level?: Level;
  rules: Rules;
  seats: number;
  colour: Colour;
  me: Seat;
  log: Logged[];
};

const PAUSE = 450;
const IN: Move = { t: 'in' };

type Setup = Pick<MatchRecord, 'mode' | 'rules' | 'seats' | 'names' | 'colour' | 'level'> & {
  first?: Seat;
  room?: Room;
};

export function newMatch({ first = 0, room, ...setup }: Setup): MatchRecord {
  const record: MatchRecord = { ...setup, ...bookkeeping(GAME, room) };
  const opening: Move = { t: 'setup', rules: setup.rules, seats: setup.seats, first };
  if (setup.mode !== 'online') {
    const others = Array.from({ length: setup.seats - 1 }, (_, at) => at + 1);
    record.log = [{ seat: 0, move: opening }, ...others.map((seat) => ({ seat, move: IN }))];
  } else if (room?.host) outgoing(record, opening);
  return record;
}

/** Starts an online game as host: makes the room, then the record that drives it */
export const hostMatch = async (setup: Omit<Setup, 'room' | 'mode'>) =>
  newMatch({ ...setup, mode: 'online', room: await openRoom(GAME, setup.seats, RULES_VERSION) });

/** A guest's names before it knows its seat: its own, in the seat it'll most likely get */
export const guestNames = (mine: string) => ['', mine];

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

/** One game of Dots and Boxes on this phone, whichever way it's being played */
export class Match extends Plumbing<MatchRecord, Move, State> {
  constructor(record: MatchRecord) {
    super(record, { game: GAME, version: RULES_VERSION, replay, apply });
  }

  protected get seats() {
    return this.state.seats;
  }

  get names() {
    return namesOf(this.record, this.state.seats || this.record.seats);
  }

  draw = (at: number) => {
    const seat = this.online ? this.record.me : this.state.turn;
    if (this.record.mode === 'computer' && seat !== 0) return;
    return this.play(seat, { t: 'line', at });
  };

  leave = (who: Seat) => this.play(this.record.me, { t: 'leave', who });

  quit = () => this.play(this.state.turn, { t: 'quit' });

  protected successor(room?: Room) {
    const { mode, rules, names, colour, level } = this.record;
    const { first, seats } = this.state;
    return newMatch({ mode, rules, seats, names, colour, level, first: (first + 1) % seats, room });
  }

  protected follow(room: Room) {
    const { rules, seats } = this.state;
    const { names, me, colour } = this.record;
    return newMatch({
      mode: 'online',
      rules: rules!,
      seats,
      names: guestNames(names[me]),
      colour,
      room
    });
  }

  protected async settle() {
    const { state, record } = this;
    if (this.closed) return;
    if (state.phase === 'over') return this.count();
    if (record.mode === 'computer' && state.phase === 'playing' && state.turn !== 0) {
      const { lines, gone, turn } = $state.snapshot(state);
      const seen = { size: record.rules.size, lines, gone };
      const pick = async (): Promise<Move> => ({ t: 'line', at: await think(record.level!, seen) });
      return this.computerGo(turn, pick, PAUSE);
    }
  }

  protected async afterOnline() {
    const { state, record } = this;
    if (state.phase !== 'over' && !state.gone[record.me]) return;
    await this.count();
    await this.followRematch();
  }

  /** A win only counts when it's outright and everyone stuck around to the end */
  private count() {
    const { winners, ended, gone } = this.state;
    const [winner, ...tied] = winners;
    const counts = winner !== undefined && !tied.length && !ended && !gone.some(Boolean);
    return this.finish(counts ? winner : undefined);
  }

  protected adopt(record: MatchRecord, state: State) {
    if (state.rules) Object.assign(record, { rules: state.rules, seats: state.seats });
  }

  /** Saying it's in, once it's sat down */
  protected owed(record: MatchRecord, state: State) {
    const sayIn = state.phase === 'waiting' && !state.in[record.me];
    return sayIn && !record.outbox.some((item) => item.body.t === 'in') ? [IN] : [];
  }

  protected takeSeat(record: MatchRecord, seat: number) {
    const mine = record.names[record.me] ?? '';
    record.names[record.me] = '';
    record.names[seat] = mine;
  }
}

/** The game saved under this id, ready to play, if this phone has it */
export async function openMatch(id: string) {
  const record = await load<MatchRecord>(id);
  return record && new Match(record);
}
