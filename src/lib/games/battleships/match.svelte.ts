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
import {
  bookkeeping,
  Match as Plumbing,
  openRoom,
  outgoing,
  type Bookkeeping,
  type Room
} from '#lib/net/match.svelte.ts';
import { load } from '#lib/store/db.svelte.ts';
import type { Colour } from '#lib/store/settings.svelte.ts';

export const GAME = 'battleships';

export type MatchRecord = Bookkeeping<Move> & {
  game: typeof GAME;
  level?: Level;
  rules: Rules;
  names: [string, string];
  colours: [Colour, Colour];
  me: Seat;
  log: Logged[];
  layouts: [Layout | null, Layout | null];
  salt?: string;
};

const coin = (): Seat => (Math.random() < 0.5 ? 0 : 1);

type Setup = Pick<MatchRecord, 'mode' | 'rules' | 'names' | 'colours' | 'level'> & {
  first?: Seat;
  room?: Room;
};

export function newMatch({ first, room, ...setup }: Setup): MatchRecord {
  first ??= setup.rules.starts === 'loser' ? coin() : 0;
  const fleet = fleetOf(setup.rules);
  const touch = setup.rules.touch;
  const record: MatchRecord = {
    ...setup,
    ...bookkeeping(GAME, room),
    layouts: [randomLayout(fleet, touch), null]
  };
  const opening: Move = { t: 'setup', rules: setup.rules, first };
  if (setup.mode === 'computer') record.layouts[1] = computerLayout(setup.level!, fleet, touch);
  if (setup.mode === 'local') record.layouts[1] = randomLayout(fleet, touch);
  if (setup.mode !== 'online') record.log.push({ seat: 0, move: opening });
  else if (room?.host) outgoing(record, opening);
  if (record.me === 1) record.layouts = [null, record.layouts[0]];
  return record;
}

/** Starts an online game as host: makes the room, then the record that drives it */
export const hostMatch = async (setup: Omit<Setup, 'room' | 'mode'>) =>
  newMatch({ ...setup, mode: 'online', room: await openRoom(GAME, 2, RULES_VERSION) });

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

/** One game of Battleships on this phone, whichever way it's being played */
export class Match extends Plumbing<MatchRecord, Move, State> {
  checked: Check | undefined = $state();

  private sealing = $state(false);

  constructor(record: MatchRecord) {
    super(record, { game: GAME, version: RULES_VERSION, replay, apply });
  }

  protected get seats() {
    return 2;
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

  swapGuest = () => this.client?.swap();

  protected successor(room?: Room) {
    const { mode, rules, names, colours, level } = this.record;
    const first = nextFirst(rules, this.state, coin);
    return newMatch({ mode, rules, names, colours, level, first, room });
  }

  protected async settle() {
    const { state, record } = this;
    if (this.closed) return;
    if (state.phase === 'over') {
      return this.finish(state.left === undefined ? state.winner : undefined);
    }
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
      const seen = seenBy(state, 1, record.rules);
      const shoot = async (): Promise<Move> => ({
        t: 'shot',
        at: await think(record.level!, seen)
      });
      return this.computerGo(1, shoot, 700);
    }
  }

  protected async afterOnline() {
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
    if (state.left !== undefined || state.reveals[them]) {
      const honest = this.checked?.ok !== false;
      await this.finish(state.left === undefined && honest ? state.winner : undefined);
    }
    await this.followRematch();
  }

  /** A guest's fleet catches up once it hears the rules in the host's opening move */
  protected adopt(record: MatchRecord, { rules }: State) {
    if (!rules || JSON.stringify(rules) === JSON.stringify(record.rules)) return;
    record.rules = rules;
    const fleet = fleetOf(rules);
    const mine = record.layouts[record.me];
    if (!mine || !layoutCells(fleet, mine, rules.touch)) {
      record.layouts[record.me] = randomLayout(fleet, rules.touch);
    }
  }

  /** Answers to shots at this phone, and the reveal at the end */
  protected owed(record: MatchRecord, state: State) {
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

  protected takeSeat(record: MatchRecord, seat: number) {
    if (record.me !== seat) record.layouts = [record.layouts[1], record.layouts[0]];
  }
}

/** The game saved under this id, ready to play, if this phone has it */
export async function openMatch(id: string) {
  const record = await load<MatchRecord>(id);
  return record && new Match(record);
}
