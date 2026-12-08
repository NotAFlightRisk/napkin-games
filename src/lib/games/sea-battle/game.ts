import { CELLS, type Answer, type Layout } from './board.ts';
import { fleetOf, isRules, type Rules } from './rules.ts';

export type Seat = 0 | 1;
export type Move =
  | { t: 'setup'; rules: Rules; first: Seat }
  | { t: 'ready'; hash?: string }
  | { t: 'shot'; at: number }
  | { t: 'answer'; at: number; res: Answer }
  | { t: 'reveal'; layout: Layout; salt: string }
  | { t: 'leave'; who: Seat }
  | { t: 'rematch' }
  | { t: 'next'; code: string; secret: string };

export type Shot = { at: number; res?: Answer };
export type Pair<T> = [T, T];

export type State = {
  phase: 'setup' | 'placing' | 'playing' | 'over';
  rules?: Rules;
  first: Seat;
  turn: Seat;
  ready: Pair<boolean>;
  hashes: Pair<string | undefined>;
  shots: Pair<Shot[]>;
  sunk: Pair<number>;
  last?: { by: Seat; at: number };
  winner?: Seat;
  left?: Seat;
  reveals: Pair<{ layout: Layout; salt: string } | undefined>;
  rematch: Pair<boolean>;
  next?: { code: string; secret: string };
};

export const other = (seat: Seat): Seat => (seat ? 0 : 1);

export const start = (): State => ({
  phase: 'setup',
  first: 0,
  turn: 0,
  ready: [false, false],
  hashes: [undefined, undefined],
  shots: [[], []],
  sunk: [0, 0],
  reveals: [undefined, undefined],
  rematch: [false, false]
});

const isSeat = (value: unknown): value is Seat => value === 0 || value === 1;
const isCell = (value: unknown): value is number =>
  Number.isInteger(value) && (value as number) >= 0 && (value as number) < CELLS;

/** The shot still waiting on an answer, if there is one */
export function pending({ shots, turn, phase }: State): Shot | undefined {
  const last = shots[turn].at(-1);
  return phase === 'playing' && last && !last.res ? last : undefined;
}

function isAnswer(res: Answer, at: number) {
  if (typeof res !== 'object' || res === null || typeof res.hit !== 'boolean') return false;
  if (!res.hit || !res.sunk) return true;
  const { cells } = res.sunk;
  return Array.isArray(cells) && cells.every(isCell) && cells.includes(at);
}

const set = <T>(pair: Pair<T>, seat: Seat, value: T): Pair<T> =>
  seat ? [pair[0], value] : [value, pair[1]];

/** The only rules code: any move that isn't legal right now hands back the same state */
export function apply(state: State, seat: Seat, move: Move): State {
  if (!isSeat(seat) || typeof move !== 'object' || move === null) return state;
  const { phase, rules } = state;

  switch (move.t) {
    case 'setup':
      if (phase !== 'setup' || seat !== 0 || !isRules(move.rules) || !isSeat(move.first)) {
        return state;
      }
      return { ...state, phase: 'placing', rules: move.rules, first: move.first, turn: move.first };

    case 'ready': {
      if (phase !== 'placing' || state.ready[seat]) return state;
      const ready = set(state.ready, seat, true);
      const hash = typeof move.hash === 'string' ? move.hash : undefined;
      return {
        ...state,
        ready,
        hashes: set(state.hashes, seat, hash),
        phase: ready[0] && ready[1] ? 'playing' : 'placing'
      };
    }

    case 'shot': {
      const fired = state.shots[seat];
      if (phase !== 'playing' || seat !== state.turn || pending(state) || !isCell(move.at)) {
        return state;
      }
      if (fired.some((shot) => shot.at === move.at)) return state;
      return { ...state, shots: set(state.shots, seat, [...fired, { at: move.at }]) };
    }

    case 'answer': {
      const shooter = state.turn;
      const waiting = pending(state);
      if (!rules || seat !== other(shooter) || waiting?.at !== move.at) return state;
      if (!isAnswer(move.res, move.at)) return state;
      const shots = set(state.shots, shooter, [
        ...state.shots[shooter].slice(0, -1),
        { at: move.at, res: move.res }
      ]);
      const sunk = set(
        state.sunk,
        shooter,
        state.sunk[shooter] + (move.res.hit && move.res.sunk ? 1 : 0)
      );
      const last = { by: shooter, at: move.at };
      if (sunk[shooter] === fleetOf(rules).length) {
        return { ...state, shots, sunk, last, phase: 'over', winner: shooter };
      }
      const again = move.res.hit && rules.againOnHit;
      return { ...state, shots, sunk, last, turn: again ? shooter : other(shooter) };
    }

    case 'reveal':
      if (phase !== 'over' || state.reveals[seat] || !Array.isArray(move.layout)) return state;
      if (typeof move.salt !== 'string') return state;
      return {
        ...state,
        reveals: set(state.reveals, seat, { layout: move.layout, salt: move.salt })
      };

    case 'leave':
      if (phase === 'over' || !isSeat(move.who)) return state;
      return { ...state, phase: 'over', left: move.who };

    case 'rematch':
      if (phase !== 'over') return state;
      return { ...state, rematch: set(state.rematch, seat, true) };

    case 'next':
      if (phase !== 'over' || seat !== 0 || !state.rematch.every(Boolean) || state.next) {
        return state;
      }
      if (typeof move.code !== 'string' || typeof move.secret !== 'string') return state;
      return { ...state, next: { code: move.code, secret: move.secret } };

    default:
      return state;
  }
}

export type Logged = { seat: Seat; move: Move };

export const replay = (log: Logged[]) =>
  log.reduce((state, { seat, move }) => apply(state, seat, move), start());

/** Cells this seat has hit on the other board, so far */
export const hitsBy = (state: State, seat: Seat) =>
  new Set(state.shots[seat].filter((shot) => shot.res?.hit).map((shot) => shot.at));

/** Who starts the next game, by the rules and whoever lost this one */
export function nextFirst(rules: Rules, last: { first: Seat; winner?: Seat }, coin: () => Seat) {
  if (rules.starts === 'host') return 0;
  if (rules.starts === 'alternate') return other(last.first);
  return last.winner === undefined ? coin() : other(last.winner);
}
