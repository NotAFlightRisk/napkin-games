import { gridOf, startingLines } from './board.ts';
import { isRules, type Rules } from './rules.ts';

export type Seat = number;
export const MIN_SEATS = 2;
export const MAX_SEATS = 4;
/** Who drew a line the rules put there before the game */
export const NOBODY = -1;

export type Move =
  | { t: 'setup'; rules: Rules; seats: number; first: Seat }
  | { t: 'in' }
  | { t: 'line'; at: number }
  | { t: 'leave'; who: Seat }
  | { t: 'quit' }
  | { t: 'rematch' }
  | { t: 'next'; code: string; secret: string };

export type State = {
  phase: 'setup' | 'waiting' | 'playing' | 'over';
  rules?: Rules;
  seats: number;
  first: Seat;
  turn: Seat;
  in: boolean[];
  gone: boolean[];
  lines: (Seat | null)[];
  boxes: (Seat | null)[];
  scores: number[];
  last?: { by: Seat; at: number; took: number[] };
  winners: Seat[];
  ended?: 'quit' | 'left';
  rematch: boolean[];
  next?: { code: string; secret: string };
};

export const start = (): State => ({
  phase: 'setup',
  seats: 0,
  first: 0,
  turn: 0,
  in: [],
  gone: [],
  lines: [],
  boxes: [],
  scores: [],
  winners: [],
  rematch: []
});

const isInt = (value: unknown, below: number): value is number =>
  Number.isInteger(value) && (value as number) >= 0 && (value as number) < below;

const fill = <T>(length: number, value: T) => Array.from({ length }, () => value);
const put = <T>(list: T[], at: number, value: T) =>
  list.map((was, index) => (index === at ? value : was));

/** The next seat round the table that's still playing */
export function nextSeat({ seats, gone }: State, seat: Seat) {
  let next = (seat + 1) % seats;
  while (gone[next] && next !== seat) next = (next + 1) % seats;
  return next;
}

const playing = (state: State) => state.gone.filter((gone) => !gone).length;

function winnersOf({ scores, gone }: State) {
  const best = Math.max(...scores.filter((_, seat) => !gone[seat]));
  return scores.flatMap((score, seat) => (score === best && !gone[seat] ? [seat] : []));
}

/** The only rules code: any move that isn't legal right now hands back the same state */
export function apply(state: State, seat: Seat, move: Move): State {
  if (typeof move !== 'object' || move === null) return state;
  if (state.phase !== 'setup' && !isInt(seat, state.seats)) return state;
  const { phase } = state;

  switch (move.t) {
    case 'setup': {
      const { rules, seats, first } = move;
      if (phase !== 'setup' || seat !== 0 || !isRules(rules)) return state;
      if (!isInt(seats, MAX_SEATS + 1) || seats < MIN_SEATS || !isInt(first, seats)) return state;
      const grid = gridOf(rules.size);
      const lines: (Seat | null)[] = fill(grid.lines, null);
      for (const line of startingLines(rules)) lines[line] = NOBODY;
      return {
        ...start(),
        phase: 'waiting',
        rules,
        seats,
        first,
        turn: first,
        in: fill(seats, false).map((_, at) => at === 0),
        gone: fill(seats, false),
        lines,
        boxes: fill(grid.boxes, null),
        scores: fill(seats, 0),
        rematch: fill(seats, false)
      };
    }

    case 'in': {
      if (phase !== 'waiting' || state.in[seat]) return state;
      const ready = state.in.map((was, at) => was || at === seat);
      return { ...state, in: ready, phase: ready.every(Boolean) ? 'playing' : 'waiting' };
    }

    case 'line': {
      const { rules, lines, turn } = state;
      if (phase !== 'playing' || seat !== turn || !rules) return state;
      if (!isInt(move.at, lines.length) || lines[move.at] !== null) return state;
      const grid = gridOf(rules.size);
      const drawn = put(lines, move.at, seat);
      const took = grid.touching[move.at].filter((box) =>
        grid.sides[box].every((side) => drawn[side] !== null)
      );
      const boxes = state.boxes.map((owner, box) => (took.includes(box) ? seat : owner));
      const scores = put(state.scores, seat, state.scores[seat] + took.length);
      const next = { ...state, lines: drawn, boxes, scores, last: { by: seat, at: move.at, took } };
      if (boxes.every((owner) => owner !== null)) {
        return { ...next, phase: 'over', winners: winnersOf(next) };
      }
      return { ...next, turn: took.length ? seat : nextSeat(state, seat) };
    }

    case 'leave': {
      const { who } = move;
      if ((phase !== 'waiting' && phase !== 'playing') || !isInt(who, state.seats)) return state;
      if (state.gone[who]) return state;
      const left = { ...state, gone: put(state.gone, who, true) };
      if (phase === 'waiting' || playing(left) < MIN_SEATS) {
        return { ...left, phase: 'over', ended: 'left' };
      }
      return state.turn === who ? { ...left, turn: nextSeat(left, who) } : left;
    }

    case 'quit':
      if (phase !== 'waiting' && phase !== 'playing') return state;
      return { ...state, phase: 'over', ended: 'quit' };

    case 'rematch':
      if (phase !== 'over' || state.gone[seat]) return state;
      return { ...state, rematch: put(state.rematch, seat, true) };

    case 'next': {
      const agreed = state.rematch.every((yes, at) => yes || state.gone[at]);
      if (phase !== 'over' || seat !== 0 || !agreed || state.next) return state;
      if (typeof move.code !== 'string' || typeof move.secret !== 'string') return state;
      return { ...state, next: { code: move.code, secret: move.secret } };
    }

    default:
      return state;
  }
}

export type Logged = { seat: Seat; move: Move };

export const replay = (log: Logged[]) =>
  log.reduce((state, { seat, move }) => apply(state, seat, move), start());

/** Undrawn lines, in board order */
export const openLines = ({ lines }: State) =>
  lines.flatMap((owner, line) => (owner === null ? [line] : []));

/** The first undrawn line from here on, going round to the start if need be */
export const openFrom = (state: State, from: number) => {
  const open = openLines(state);
  return open.find((line) => line >= from) ?? open[0] ?? from;
};
