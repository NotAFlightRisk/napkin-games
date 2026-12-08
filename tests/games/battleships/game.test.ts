import { describe, expect, it } from 'vitest';
import { answer, layoutCells, type Layout } from '#lib/games/battleships/board.ts';
import {
  apply,
  hitsBy,
  nextFirst,
  replay,
  type Logged,
  type Move,
  type Seat,
  type State
} from '#lib/games/battleships/game.ts';
import { DEFAULT_RULES, FLEETS, PRESETS, type Rules } from '#lib/games/battleships/rules.ts';

const rows: Layout = [0, 20, 40, 60, 80].map((at) => ({ at, across: true }));
const ships = layoutCells(FLEETS.classic, rows, 'yes')!;

const run = (moves: [Seat, Move][], rules: Rules = DEFAULT_RULES) =>
  replay(
    [[0, { t: 'setup', rules, first: 0 }] as [Seat, Move], ...moves].map(
      ([seat, move]): Logged => ({ seat, move })
    )
  );

const playing: [Seat, Move][] = [
  [0, { t: 'ready' }],
  [1, { t: 'ready' }]
];

/** Seat 0 fires, seat 1 answers honestly from the rows layout */
function fire(state: State, at: number) {
  const shot = apply(state, 0, { t: 'shot', at });
  const res = answer(FLEETS.classic, ships, hitsBy(state, 0), at, state.rules!);
  return apply(shot, 1, { t: 'answer', at, res });
}

describe('setup and ready', () => {
  it('only takes setup from the host, once', () => {
    expect(apply(run([]), 1, { t: 'setup', rules: DEFAULT_RULES, first: 1 }).first).toBe(0);
    expect(replay([{ seat: 1, move: { t: 'setup', rules: DEFAULT_RULES, first: 0 } }]).phase).toBe(
      'setup'
    );
  });

  it('refuses rules it does not know', () => {
    const rules = { ...DEFAULT_RULES, fleet: 'pirates' } as unknown as Rules;
    expect(replay([{ seat: 0, move: { t: 'setup', rules, first: 0 } }]).phase).toBe('setup');
  });

  it('starts play once both are ready', () => {
    expect(run(playing.slice(0, 1)).phase).toBe('placing');
    expect(run(playing).phase).toBe('playing');
  });
});

describe('turns', () => {
  it('ignores a shot out of turn, twice at one cell, or before the last is answered', () => {
    const state = run(playing);
    expect(apply(state, 1, { t: 'shot', at: 5 })).toBe(state);
    const shot = apply(state, 0, { t: 'shot', at: 5 });
    expect(apply(shot, 0, { t: 'shot', at: 6 })).toBe(shot);
    const answered = apply(shot, 1, { t: 'answer', at: 5, res: { hit: false } });
    expect(apply(answered, 0, { t: 'shot', at: 5 })).toBe(answered);
  });

  it('only takes an answer from the defender, for the cell that was shot', () => {
    const shot = apply(run(playing), 0, { t: 'shot', at: 5 });
    expect(apply(shot, 0, { t: 'answer', at: 5, res: { hit: false } })).toBe(shot);
    expect(apply(shot, 1, { t: 'answer', at: 6, res: { hit: false } })).toBe(shot);
  });

  it('passes the turn after a miss and after a hit by default', () => {
    expect(fire(run(playing), 5).turn).toBe(1);
    expect(fire(run(playing), 0).turn).toBe(1);
  });

  it('keeps the turn on a hit when the rules say shoot again', () => {
    const morskoy = PRESETS.find((preset) => preset.key === 'morskoy')!.rules;
    const state = run(playing, { ...morskoy, fleet: 'classic', touch: 'yes' });
    expect(fire(state, 0).turn).toBe(0);
    expect(fire(state, 5).turn).toBe(1);
  });
});

describe('the end', () => {
  it('ends when the last ship sinks, with the shooter winning', () => {
    const again = { ...DEFAULT_RULES, againOnHit: true };
    let state = run(playing, again);
    for (const cell of ships.flat()) state = fire(state, cell);
    expect([state.phase, state.winner, state.sunk[0]]).toEqual(['over', 0, 5]);
  });

  it('records who left rather than a winner', () => {
    const state = run([...playing, [1, { t: 'leave', who: 0 }]]);
    expect([state.phase, state.left, state.winner]).toEqual(['over', 0, undefined]);
  });

  it('only posts the rematch room once both asked for one', () => {
    const over: [Seat, Move][] = [...playing, [1, { t: 'leave', who: 0 }], [0, { t: 'rematch' }]];
    const next: [Seat, Move] = [0, { t: 'next', code: 'ABCDE', secret: 's' }];
    expect(run([...over, next]).next).toBeUndefined();
    expect(run([...over, [1, { t: 'rematch' }], next]).next).toEqual({
      code: 'ABCDE',
      secret: 's'
    });
  });
});

describe('nextFirst', () => {
  const coin = () => 1 as Seat;
  it('gives the next game to the loser, the host, or the other player', () => {
    expect(nextFirst(DEFAULT_RULES, { first: 0, winner: 0 }, coin)).toBe(1);
    expect(nextFirst(DEFAULT_RULES, { first: 0 }, coin)).toBe(1);
    expect(nextFirst({ ...DEFAULT_RULES, starts: 'host' }, { first: 1, winner: 0 }, coin)).toBe(0);
    expect(nextFirst({ ...DEFAULT_RULES, starts: 'alternate' }, { first: 1 }, coin)).toBe(0);
  });
});
