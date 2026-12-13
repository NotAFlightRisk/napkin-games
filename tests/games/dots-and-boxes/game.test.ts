import { describe, expect, it } from 'vitest';
import { gridOf, lineLabel, startingLines } from '#lib/games/dots-and-boxes/board.ts';
import {
  apply,
  NOBODY,
  openFrom,
  openLines,
  replay,
  type Logged,
  type Move,
  type State
} from '#lib/games/dots-and-boxes/game.ts';
import { DEFAULT_RULES, type Rules } from '#lib/games/dots-and-boxes/rules.ts';

const tiny: Rules = { size: 2, start: 'american' };

/** A game already going, everyone sat down */
function begun(seats = 2, rules: Rules = tiny, first = 0) {
  const log: Logged[] = [{ seat: 0, move: { t: 'setup', rules, seats, first } }];
  for (let seat = 1; seat < seats; seat++) log.push({ seat, move: { t: 'in' } });
  return replay(log);
}

const line = (at: number): Move => ({ t: 'line', at });
const draw = (state: State, ...lines: number[]) =>
  lines.reduce((now, at) => apply(now, now.turn, line(at)), state);

describe('the board', () => {
  it('has the right number of lines and boxes', () => {
    for (const size of [2, 3, 4, 5, 6]) {
      const grid = gridOf(size);
      expect(grid.lines).toBe(2 * size * (size + 1));
      expect(grid.boxes).toBe(size * size);
      expect(grid.touching.every((boxes) => boxes.length === 1 || boxes.length === 2)).toBe(true);
    }
  });

  it('names lines by their dots', () => {
    const grid = gridOf(2);
    expect(lineLabel(grid, 0)).toBe('A1 to B1');
    expect(lineLabel(grid, grid.lines - 1)).toBe('C2 to C3');
  });

  it('draws the border for Swedish rules and two edges for Icelandic', () => {
    expect(startingLines({ size: 4, start: 'american' })).toEqual([]);
    expect(startingLines({ size: 4, start: 'swedish' })).toHaveLength(16);
    expect(startingLines({ size: 4, start: 'icelandic' })).toHaveLength(8);
  });
});

describe('the board cursor', () => {
  it('starts on a line nobody has drawn, even with the Swedish border in', () => {
    const state = begun(2, { size: 3, start: 'swedish' });
    expect(state.lines[0]).toBe(NOBODY);
    expect(state.lines[openFrom(state, 0)]).toBeNull();
  });

  it('moves on to the next open line once its own is drawn, going round at the end', () => {
    const state = draw(begun(), 3);
    expect(openFrom(state, 3)).toBe(4);
    const last = state.lines.length - 1;
    expect(openFrom(draw(state, last), last)).toBe(0);
  });

  it('stays put once every line is drawn', () => {
    const state = begun();
    const full = { ...state, lines: state.lines.map(() => NOBODY) };
    expect(openFrom(full, 5)).toBe(5);
  });
});

describe('a game', () => {
  it('waits for every seat before anyone draws', () => {
    const log: Logged[] = [{ seat: 0, move: { t: 'setup', rules: tiny, seats: 3, first: 0 } }];
    let state = replay(log);
    expect(state.phase).toBe('waiting');
    expect(apply(state, 0, line(0))).toBe(state);
    state = apply(apply(state, 1, { t: 'in' }), 2, { t: 'in' });
    expect(state.phase).toBe('playing');
  });

  it('passes the turn round the table on a plain line', () => {
    let state = begun(3);
    state = draw(state, 0);
    expect(state.turn).toBe(1);
    state = draw(state, 1);
    expect(state.turn).toBe(2);
    state = draw(state, 2);
    expect(state.turn).toBe(0);
  });

  it('gives the box to whoever closes it, and another go', () => {
    const grid = gridOf(2);
    const [top, right, bottom, left] = grid.sides[0];
    let state = draw(begun(), top, right, bottom);
    expect(state.turn).toBe(1);
    state = draw(state, left);
    expect(state.boxes[0]).toBe(1);
    expect(state.scores).toEqual([0, 1]);
    expect(state.turn).toBe(1);
    expect(state.last).toEqual({ by: 1, at: left, took: [0] });
  });

  it('can close two boxes with one line', () => {
    const grid = gridOf(2);
    const middle = grid.sides[0][1];
    const others = [...grid.sides[0], ...grid.sides[1]].filter((side) => side !== middle);
    let state = draw(begun(), ...new Set(others));
    const turn = state.turn;
    state = draw(state, middle);
    expect(state.last?.took).toEqual([0, 1]);
    expect(state.scores[turn]).toBe(2);
    expect(state.turn).toBe(turn);
  });

  it('ignores lines that are drawn, out of turn or off the board', () => {
    const state = draw(begun(), 0);
    expect(apply(state, 1, line(0))).toBe(state);
    expect(apply(state, 0, line(1))).toBe(state);
    expect(apply(state, 1, line(99))).toBe(state);
    expect(apply(state, 1, line(-1))).toBe(state);
    expect(apply(state, 1, { t: 'line', at: 1.5 })).toBe(state);
    expect(apply(state, 7, line(1))).toBe(state);
  });

  it('starts Swedish games with the border drawn by nobody', () => {
    const state = begun(2, { size: 3, start: 'swedish' });
    const border = startingLines({ size: 3, start: 'swedish' });
    expect(border.every((at) => state.lines[at] === NOBODY)).toBe(true);
    expect(openLines(state)).toHaveLength(gridOf(3).lines - border.length);
    expect(state.boxes.every((owner) => owner === null)).toBe(true);
  });

  it('ends when every box is taken, naming the winner or the tie', () => {
    for (const seats of [2, 3, 4]) {
      let state = begun(seats, DEFAULT_RULES);
      while (state.phase === 'playing') state = draw(state, openLines(state)[0]);
      expect(state.phase).toBe('over');
      expect(state.scores.reduce((sum, score) => sum + score, 0)).toBe(16);
      const best = Math.max(...state.scores);
      expect(state.winners).toEqual(
        state.scores.flatMap((score, seat) => (score === best ? [seat] : []))
      );
    }
  });

  it('skips a player who leaves, and ends when one is left', () => {
    let state = draw(begun(3), 0);
    state = apply(state, 0, { t: 'leave', who: 1 });
    expect(state.phase).toBe('playing');
    expect(state.turn).toBe(2);
    state = draw(state, 1);
    expect(state.turn).toBe(0);
    expect(apply(state, 1, line(2))).toBe(state);
    state = apply(state, 2, { t: 'leave', who: 2 });
    expect(state.phase).toBe('over');
    expect(state.ended).toBe('left');
  });

  it('ends for everyone when someone leaves before it starts, or quits', () => {
    const waiting = replay([{ seat: 0, move: { t: 'setup', rules: tiny, seats: 3, first: 0 } }]);
    expect(apply(waiting, 1, { t: 'leave', who: 1 }).ended).toBe('left');
    expect(apply(begun(4), 2, { t: 'quit' })).toMatchObject({ phase: 'over', ended: 'quit' });
  });

  it('sets up a rematch room only once everyone still here agrees', () => {
    let state = begun(3);
    while (state.phase === 'playing') state = draw(state, openLines(state)[0]);
    const next: Move = { t: 'next', code: 'ABCDE', secret: 'shh' };
    state = apply(apply(state, 0, { t: 'rematch' }), 1, { t: 'rematch' });
    expect(apply(state, 0, next)).toBe(state);
    state = apply(state, 2, { t: 'rematch' });
    expect(apply(state, 1, next)).toBe(state);
    expect(apply(state, 0, next).next).toEqual({ code: 'ABCDE', secret: 'shh' });
  });

  it('turns away a setup with silly seats or rules', () => {
    const bad: Move[] = [
      { t: 'setup', rules: tiny, seats: 1, first: 0 },
      { t: 'setup', rules: tiny, seats: 5, first: 0 },
      { t: 'setup', rules: tiny, seats: 2, first: 2 },
      { t: 'setup', rules: { size: 7, start: 'american' } as unknown as Rules, seats: 2, first: 0 }
    ];
    for (const move of bad) expect(replay([{ seat: 0, move }]).phase).toBe('setup');
    expect(replay([{ seat: 1, move: { t: 'setup', rules: tiny, seats: 2, first: 0 } }]).phase).toBe(
      'setup'
    );
  });
});
