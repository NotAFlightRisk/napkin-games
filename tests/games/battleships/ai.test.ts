import { beforeAll, describe, expect, it } from 'vitest';
import { computerLayout, nextShot, type Level, type Seen } from '#lib/games/battleships/ai.ts';
import {
  SIZE,
  answer,
  cellName,
  colOf,
  corners,
  layoutCells,
  randomLayout,
  rowOf,
  waterRound,
  type Answer,
  type Random
} from '#lib/games/battleships/board.ts';
import {
  DEFAULT_RULES,
  FLEETS,
  PRESETS,
  fleetOf,
  type Rules,
  type Touch
} from '#lib/games/battleships/rules.ts';
import { seeded } from '../../helpers/random.ts';

const levels: Level[] = ['easy', 'medium', 'hard'];
const touches: Touch[] = ['yes', 'corners', 'no'];

/** Cells a reply gives away as water, by the book */
const waterFrom = (at: number, res: Answer, touch: Touch) =>
  res.hit
    ? [
        ...(res.sunk ? waterRound(res.sunk.cells, touch) : []),
        ...(touch === 'no' ? corners(at) : [])
      ]
    : [at];

/** One game against seeded layout number `game`, binned the moment it wastes a shot */
function play(level: Level, rules: Rules, game: number, random: Random) {
  const { touch } = rules;
  const fleet = fleetOf(rules);
  const ships = layoutCells(fleet, randomLayout(fleet, touch, seeded(game)), touch)!;
  const seen: Seen = { fleet, touch, shots: [] };
  const hits = new Set<number>();
  const water = new Set<number>();
  let sunk = 0;
  while (sunk < fleet.length) {
    const at = nextShot(level, seen, random);
    if (hits.has(at) || water.has(at)) throw new Error(`${level} wasted a shot on ${cellName(at)}`);
    const res = answer(fleet, ships, hits, at, rules);
    seen.shots.push({ at, res });
    waterFrom(at, res, touch).forEach((cell) => water.add(cell));
    if (res.hit) hits.add(at);
    if (res.hit && res.sunk) sunk++;
  }
  return seen.shots.length;
}

const games = (level: Level, rules: Rules, count: number) => {
  const random = seeded(1);
  return Array.from({ length: count }, (_, game) => play(level, rules, game, random));
};

const median = (counts: number[]) =>
  counts.sort((low, high) => low - high)[Math.floor(counts.length / 2)];

describe('nextShot', () => {
  const medians = {} as Record<Level, number>;

  beforeAll(() => {
    for (const level of levels) medians[level] = median(games(level, DEFAULT_RULES, 200));
  });

  it.each([
    ['easy', 63],
    ['medium', 51],
    ['hard', 44]
  ] as const)('%s sinks a Classic fleet in about %i shots, like the research', (level, shots) => {
    expect(medians[level]).toBeGreaterThanOrEqual(shots - 5);
    expect(medians[level]).toBeLessThanOrEqual(shots + 5);
  });

  it('gets sharper with every level', () => {
    expect(medians.easy).toBeGreaterThan(medians.medium);
    expect(medians.medium).toBeGreaterThan(medians.hard);
  });

  it.each(levels)('%s never fires twice at a cell or into known water', (level) => {
    const everyRule: Rules[] = [
      ...PRESETS.map((preset) => preset.rules),
      { ...DEFAULT_RULES, touch: 'corners' }
    ];
    for (const rules of everyRule) expect(() => games(level, rules, 30)).not.toThrow();
  });

  const twentyShots = (level: Level, shots: Seen['shots']) => {
    const random = seeded(4);
    const seen: Seen = { fleet: FLEETS.classic, touch: 'yes', shots };
    return new Set(Array.from({ length: 20 }, () => nextShot(level, seen, random)));
  };

  it('medium follows a line of hits before poking round them', () => {
    const line = [55, 56].map((at) => ({ at, res: { hit: true as const } }));
    expect(twentyShots('medium', line)).toEqual(new Set([54, 57]));
  });

  it('hard keeps named hits to their own ship, so never chases a line across two', () => {
    const twoShips = [
      { at: 55, res: { hit: true as const, name: 'Carrier' } },
      { at: 56, res: { hit: true as const, name: 'Patrol Boat' } }
    ];
    expect(twentyShots('hard', twoShips)).toEqual(new Set([45, 65]));
  });
});

describe('computerLayout', () => {
  it.each(levels)('%s always lays out a legal fleet', (level) => {
    const random = seeded(2);
    for (const fleet of Object.values(FLEETS)) {
      for (const touch of touches) {
        const layouts = Array.from({ length: 10 }, () =>
          computerLayout(level, fleet, touch, random)
        );
        expect(layouts.every((layout) => layoutCells(fleet, layout, touch))).toBe(true);
      }
    }
  });

  it('leans on the edges in hard games', () => {
    const onEdge = (cell: number) =>
      [rowOf(cell), colOf(cell)].some((line) => line === 0 || line === SIZE - 1);
    const edgeCells = (level: Level) => {
      const random = seeded(3);
      const layouts = Array.from({ length: 200 }, () =>
        computerLayout(level, FLEETS.classic, 'yes', random)
      );
      const cells = layouts.flatMap((layout) => layoutCells(FLEETS.classic, layout, 'yes')!.flat());
      return cells.filter(onEdge).length / layouts.length;
    };
    expect(edgeCells('hard')).toBeGreaterThan(edgeCells('medium') + 2);
  });
});
