import { describe, expect, it } from 'vitest';
import { nextLine, type Level, type Seen } from '#lib/games/dots-and-boxes/ai.ts';
import { gridOf, lineLabel, type Grid } from '#lib/games/dots-and-boxes/board.ts';
import { apply, replay, type State } from '#lib/games/dots-and-boxes/game.ts';
import { SIZES, type Rules, type Size, type Start } from '#lib/games/dots-and-boxes/rules.ts';
import { seeded } from '../../helpers/random.ts';

const levels: Level[] = ['easy', 'medium', 'hard'];
const starts: Start[] = ['american', 'swedish', 'icelandic'];

const begin = (rules: Rules, seats = 2) =>
  replay([
    { seat: 0, move: { t: 'setup', rules, seats, first: 0 } },
    ...Array.from({ length: seats }, (_, seat) => ({ seat, move: { t: 'in' as const } }))
  ]);

const draw = (state: State, at: number) => apply(state, state.turn, { t: 'line', at });
const seenOf = (state: State): Seen => ({ ...state, size: state.rules!.size });
const gridFor = (state: State) => gridOf(state.rules!.size);

/** A position from a sketch, with + for dots and - or | for the lines drawn so far */
function sketch(picture: string, seats = 2) {
  const rows = picture.split('\n').slice(1, -1);
  const indent = rows[0].indexOf('+');
  const size = (rows[0].trim().length - 1) / 2;
  const { ends } = gridOf(size);
  const lineAt = (...dots: number[]) => ends.findIndex((end) => end.join() === dots.join());
  const drawn = rows.flatMap((row, y) =>
    [...row.slice(indent)].flatMap((mark, x) => {
      if (mark !== '-' && mark !== '|') return [];
      const [across, down] = mark === '-' ? [1, 0] : [0, 1];
      return [lineAt((y - down) / 2, (x - across) / 2, (y + down) / 2, (x + across) / 2)];
    })
  );
  return drawn.reduce(draw, begin({ size: size as Size, start: 'american' }, seats));
}

/** Every line a level picks over a dozen different dice rolls, by name */
const picks = (level: Level, state: State) =>
  new Set(
    Array.from({ length: 12 }, (_, seed) =>
      lineLabel(gridFor(state), nextLine(level, seenOf(state), seeded(seed)))
    )
  );

const threeSided = (state: State) =>
  gridFor(state).sides.filter(
    (sides) => sides.filter((line) => state.lines[line] !== null).length === 3
  ).length;

/** A whole game between computers, binned the moment one picks a line that's already drawn */
function play(rules: Rules, players: Level[], random: () => number) {
  let state = begin(rules, players.length);
  while (state.phase === 'playing') {
    const at = nextLine(players[state.turn], seenOf(state), random);
    expect(state.lines[at]).toBeNull();
    state = draw(state, at);
  }
  return state;
}

/** Net boxes the mover makes from here with perfect play, worked out the slow way */
function perfect(grid: Grid, drawn: boolean[], memo: Map<string, number>): number {
  const key = drawn.map(Number).join('');
  if (!memo.has(key)) {
    const nets = drawn.flatMap((done, line) => (done ? [] : [netOf(grid, drawn, line, memo)]));
    memo.set(key, nets.length ? Math.max(...nets) : 0);
  }
  return memo.get(key)!;
}

function netOf(grid: Grid, drawn: boolean[], line: number, memo: Map<string, number>) {
  drawn[line] = true;
  const took = grid.touching[line].filter((box) => grid.sides[box].every((side) => drawn[side]));
  const after = perfect(grid, drawn, memo);
  drawn[line] = false;
  return took.length ? took.length + after : -after;
}

// A 2-chain down the left, A1 and A2, and a 7-chain snaking round the rest
const pairAndSnake = `
  +-+-+-+
    |   |
  + + + +
    | | |
  +-+ + +
      |
  +-+-+-+
`;

// The same, but someone's opened the pair from the end, A1 to A2
const pairOpened = `
  +-+-+-+
  | |   |
  + + + +
    | | |
  +-+ + +
      |
  +-+-+-+
`;

// The same, with the bottom edge still blank so there are safe lines about
const safeBottom = `
  +-+-+-+
    |   |
  + + + +
    | | |
  +-+ + +
      |
  + + + +
`;

// Just the top pair left, opened from the left
const lastPair = `
  +-+-+
  |
  +-+-+
  | | |
  +-+-+
`;

describe('nextLine', () => {
  it.each(['easy', 'medium'] as const)('%s takes a box that is going', (level) => {
    expect(picks(level, sketch(pairOpened))).toEqual(new Set(['A2 to B2']));
  });

  it('medium never draws a third side while a safe line is left', () => {
    const state = sketch(safeBottom);
    for (let seed = 0; seed < 20; seed++) {
      const at = nextLine('medium', seenOf(state), seeded(seed));
      expect(threeSided(draw(state, at))).toBe(0);
    }
  });

  it.each(['medium', 'hard'] as const)(
    '%s opens the smallest chain when forced, down the middle so it cannot be double-dealt',
    (level) => {
      expect(picks(level, sketch(pairAndSnake))).toEqual(new Set(['A2 to B2']));
    }
  );

  it('hard leaves a double-dealt pair to keep control of a longer chain', () => {
    expect(picks('hard', sketch(pairOpened))).toEqual(new Set(['A2 to A3']));
  });

  it('hard just takes the pair with three playing, as keeping control only helps someone else', () => {
    expect(picks('hard', sketch(pairOpened, 3))).toEqual(new Set(['A2 to B2']));
  });

  it('hard takes the lot when the chain is the last one', () => {
    expect(picks('hard', sketch(lastPair))).toEqual(new Set(['B1 to B2']));
  });

  it('hard plays perfectly once the board is small', () => {
    const random = seeded(6);
    for (let game = 0; game < 40; game++) {
      let state = begin({ size: 3, start: 'american' });
      while (state.lines.filter((owner) => owner === null).length > 10 + (game % 4)) {
        state = draw(state, nextLine('easy', seenOf(state), random));
      }
      const drawn = state.lines.map((owner) => owner !== null);
      const memo = new Map<string, number>();
      const line = nextLine('hard', seenOf(state), random);
      expect(netOf(gridFor(state), drawn, line, memo)).toBe(perfect(gridFor(state), drawn, memo));
    }
  });

  it.each(levels)('%s only draws undrawn lines, and every game gets finished', (level) => {
    const random = seeded(1);
    for (const size of SIZES) {
      for (const start of starts) {
        for (let seats = 2; seats <= 4; seats++) {
          const { boxes } = play({ size, start }, Array(seats).fill(level), random);
          expect(boxes.every((owner) => owner !== null)).toBe(true);
        }
      }
    }
  });

  it.each([
    ['hard', 'medium'],
    ['medium', 'easy']
  ] as const)('%s beats %s most of the time on 4×4', (strong, weak) => {
    const random = seeded(2);
    let won = 0;
    for (let game = 0; game < 40; game++) {
      const players: Level[] = game % 2 ? [strong, weak] : [weak, strong];
      const { winners } = play({ size: 4, start: 'american' }, players, random);
      if (winners.length === 1 && players[winners[0]] === strong) won++;
    }
    expect(won).toBeGreaterThanOrEqual(30);
  });

  it('hard never takes anywhere near a second over a 6×6 move', () => {
    const random = seeded(3);
    let state = begin({ size: 6, start: 'american' });
    let slowest = 0;
    while (state.phase === 'playing') {
      const started = performance.now();
      const at = nextLine('hard', seenOf(state), random);
      slowest = Math.max(slowest, performance.now() - started);
      state = draw(state, at);
    }
    expect(slowest).toBeLessThan(500);
  });
});
