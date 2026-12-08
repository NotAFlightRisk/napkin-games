import { gridOf, type Grid } from './board.ts';
import type { State } from './game.ts';

export type Level = 'easy' | 'medium' | 'hard';
export type Seen = Pick<State, 'lines' | 'scores' | 'seats' | 'gone' | 'turn'> & { size: number };

type Random = () => number;
/** A chain or loop of two-sided boxes: how many, and the line to open it with */
type Run = { size: number; line: number };

/** Positions hard may look at before giving up on the sums and going with its gut */
const BUDGET = 75_000;
/** Small enough boards get searched whatever, bigger ones once the safe lines run low */
const [FREE_SEARCH, SAFE_SEARCH] = [18, 4];
/** A bit of the position key per undrawn line, and a double's only got 52 to spare */
const KEY_BITS = 52;
const tooBig = new Error('Too big to solve in budget');
const [EXACT, LOWER, UPPER] = [0, 1, 2];

function shuffle(lines: number[], random: Random) {
  for (let at = lines.length - 1; at > 0; at--) {
    const swap = Math.floor(random() * (at + 1));
    [lines[at], lines[swap]] = [lines[swap], lines[at]];
  }
  return lines;
}

/** The paper, drawn in pencil so lines can be rubbed out again */
class Board {
  readonly free: Uint8Array;
  readonly count: Uint8Array;
  readonly open: number[];
  readonly history: number[] = [];
  left: number;
  /** Boxes with three sides drawn, there for the taking */
  threes: number;

  constructor(
    readonly grid: Grid,
    lines: Seen['lines'],
    random: Random
  ) {
    this.free = Uint8Array.from(lines, (owner) => (owner === null ? 1 : 0));
    this.count = Uint8Array.from(
      grid.sides,
      (sides) => sides.filter((line) => !this.free[line]).length
    );
    this.left = this.count.filter((drawn) => drawn < 4).length;
    this.threes = this.count.filter((drawn) => drawn === 3).length;
    this.open = shuffle(
      lines.flatMap((owner, line) => (owner === null ? [line] : [])),
      random
    );
  }

  lines() {
    return this.open.filter((line) => this.free[line]);
  }

  /** Draws a line and says how many boxes it finished */
  draw(line: number) {
    let took = 0;
    this.free[line] = 0;
    this.history.push(line);
    for (const box of this.grid.touching[line]) {
      const drawn = ++this.count[box];
      if (drawn === 3) this.threes++;
      if (drawn === 4) {
        this.threes--;
        took++;
      }
    }
    this.left -= took;
    return took;
  }

  undo() {
    const line = this.history.pop()!;
    this.free[line] = 1;
    for (const box of this.grid.touching[line]) {
      const drawn = this.count[box]--;
      if (drawn === 3) this.threes--;
      if (drawn === 4) {
        this.threes++;
        this.left++;
      }
    }
  }

  rewind(to: number) {
    while (this.history.length > to) this.undo();
  }
}

const sidedAt = (board: Board, line: number, sides: number) =>
  board.grid.touching[line].filter((box) => board.count[box] === sides).length;
const completes = (board: Board, line: number) => sidedAt(board, line, 3);
function isSafe({ grid, count }: Board, line: number) {
  const [near, far] = grid.touching[line];
  return count[near] < 2 && (far === undefined || count[far] < 2);
}
const captures = (board: Board) => board.lines().filter((line) => completes(board, line));
const safeLines = (board: Board) => board.lines().filter((line) => isSafe(board, line));
const freeSide = (board: Board, box: number, besides?: number) =>
  board.grid.sides[box].find((side) => board.free[side] && side !== besides)!;

/** The box across a line from this one, or nothing at the edge */
function across(grid: Grid, line: number, box: number): number | undefined {
  const [near, far] = grid.touching[line];
  return near === box ? far : near;
}

/** Draws some lines, has a look, then rubs them all out again */
function peek<T>(board: Board, look: () => T, ...lines: number[]) {
  const mark = board.history.length;
  lines.forEach((line) => board.draw(line));
  const seen = look();
  board.rewind(mark);
  return seen;
}

/** Takes every box going and counts them */
function eat(board: Board) {
  let took = 0;
  for (let line = captures(board)[0]; line !== undefined; line = captures(board)[0]) {
    took += board.draw(line);
  }
  return took;
}

/** Whether drawing past a pair leaves only double-dealt pairs, not a lone box and more besides */
function dealsClean(board: Board, pair: number, line: number) {
  const beyond = across(board.grid, line, pair);
  if (beyond === undefined || board.count[beyond] !== 2) return true;
  return completes(board, freeSide(board, beyond, line)) > 0;
}

/** Lines worth trying, captures first, as nothing left out can ever beat one of these */
function candidates(board: Board): number[] {
  if (!board.threes) {
    const moves = board.open.filter((line) => board.free[line] && isSafe(board, line));
    for (const { line } of chains(board)) moves.push(line);
    return moves;
  }
  const { grid, count } = board;
  const takes: number[] = [];
  const deals: number[] = [];
  for (let box = 0; box < grid.boxes; box++) {
    if (count[box] !== 3) continue;
    const line = freeSide(board, box);
    const pair = across(grid, line, box);
    if (pair === undefined || count[pair] !== 2) return [line];
    const deal = freeSide(board, pair, line);
    takes.push(line);
    if (dealsClean(board, pair, deal)) deals.push(deal);
  }
  for (const deal of deals) if (!takes.includes(deal)) takes.push(deal);
  return takes;
}

/** The best line by exact search, or nothing if the board's too big to finish in budget */
function solve(board: Board): number | undefined {
  const lines = board.lines();
  const safe = lines.filter((line) => isSafe(board, line)).length;
  if (lines.length > KEY_BITS || (lines.length > FREE_SEARCH && safe > SAFE_SEARCH)) return;
  const bits = new Float64Array(board.grid.lines);
  lines.forEach((line, at) => (bits[line] = 2 ** at));
  const table = new Map<number, number>();
  const mark = board.history.length;
  let key = 0;
  let nodes = 0;
  let best: number | undefined;

  const play = (line: number, alpha: number, beta: number) => {
    const took = board.draw(line);
    key += bits[line];
    const score = took ? took + search(alpha - took, beta - took) : -search(-beta, -alpha);
    board.undo();
    key -= bits[line];
    return score;
  };

  const search = (alpha: number, beta: number, top = false): number => {
    if (!board.left) return 0;
    if (++nodes > BUDGET) throw tooBig;
    const known = table.get(key);
    if (known !== undefined) {
      const value = (known >> 2) - 64;
      const bound = known & 3;
      if (bound === EXACT || (bound === LOWER ? value >= beta : value <= alpha)) return value;
    }
    const moves = candidates(board);
    if (moves.length === 1 && !top) return play(moves[0], alpha, beta);
    const floor = alpha;
    let value = -Infinity;
    for (const line of moves) {
      const score = play(line, alpha, beta);
      if (score > value) {
        value = score;
        if (top) best = line;
      }
      alpha = Math.max(alpha, value);
      if (alpha >= beta) break;
    }
    const bound = value <= floor ? UPPER : value >= beta ? LOWER : EXACT;
    table.set(key, (value + 64) * 4 + bound);
    return value;
  };

  try {
    search(-board.left, board.left, true);
    return best;
  } catch (error) {
    if (error !== tooBig) throw error;
    board.rewind(mark);
  }
}

/** Every run of two-sided boxes, smallest first, opened from an end or down the middle of a pair */
function chains(board: Board): Run[] {
  const { grid, count, free } = board;
  const seen: boolean[] = [];
  const runs: Run[] = [];
  for (let box = 0; box < grid.boxes; box++) {
    if (count[box] !== 2 || seen[box]) continue;
    const run = [box];
    const ends: number[] = [];
    const links: number[] = [];
    seen[box] = true;
    for (const at of run) {
      for (const line of grid.sides[at]) {
        if (!free[line]) continue;
        const next = across(grid, line, at);
        if (next === undefined || count[next] !== 2) ends.push(line);
        else if (!seen[next]) {
          seen[next] = true;
          run.push(next);
          links.push(line);
        }
      }
    }
    const middle = !ends.length || run.length === 2;
    runs.push({ size: run.length, line: middle ? links[0] : ends[0] });
  }
  return runs.sort((one, two) => one.size - two.size);
}

/** My boxes if everyone just eats what they're handed, then opens the smallest run left */
const shareOf = (runs: Run[], players: number, wait: number) =>
  runs.reduce((mine, { size }, at) => ((at + wait) % players ? mine : mine + size), 0);

/** Leaves a double-dealt pair (or two, round a loop) when that clearly beats taking the lot */
function keepControl(board: Board, players: number) {
  if (!board.threes) return;
  const pairsOnly = () => captures(board).every((line) => completes(board, line) === 2);
  const moves = candidates(board);
  const deal = moves.find((line) => !completes(board, line) && peek(board, pairsOnly, line));
  if (deal === undefined) return;
  const worthIt = peek(board, () => {
    const handed = eat(board);
    if (!board.left || safeLines(board).length) return false;
    const runs = chains(board);
    return shareOf(runs, players, 2) >= handed + shareOf(runs, players, 1) + 2;
  });
  return worthIt ? deal : undefined;
}

/** The line handing over fewest boxes, splitting a pair down the middle so it can't be dealt */
function cheapest(board: Board) {
  const lines = board.lines().sort((one, two) => sidedAt(board, two, 2) - sidedAt(board, one, 2));
  const handouts = lines.map((line) => peek(board, () => eat(board), line));
  return lines[handouts.indexOf(Math.min(...handouts))];
}

const easy = (board: Board) => captures(board)[0] ?? board.lines()[0];

const medium = (board: Board) => captures(board)[0] ?? safeLines(board)[0] ?? cheapest(board);

const hard = (board: Board, players: number) =>
  (players === 2 ? solve(board) : undefined) ?? keepControl(board, players) ?? medium(board);

/** The computer's next line, from the same paper everyone else can see */
export function nextLine(level: Level, seen: Seen, random: Random = Math.random): number {
  const board = new Board(gridOf(seen.size), seen.lines, random);
  if (!board.left) throw new Error('Every line is drawn already');
  if (level === 'easy') return easy(board);
  if (level === 'medium') return medium(board);
  return hard(board, seen.gone.filter((gone) => !gone).length);
}
