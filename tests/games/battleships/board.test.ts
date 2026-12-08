import { describe, expect, it } from 'vitest';
import {
  answer,
  layoutCells,
  proveLayout,
  randomLayout,
  waterRound,
  type Layout
} from '#lib/games/battleships/board.ts';
import { FLEETS, PRESETS, type Touch } from '#lib/games/battleships/rules.ts';

const touches: Touch[] = ['yes', 'corners', 'no'];
const cellsOf = (ships: { size: number }[]) => ships.reduce((sum, ship) => sum + ship.size, 0);

describe('fleets', () => {
  it('match the rule books', () => {
    expect(FLEETS.classic.map((ship) => ship.size)).toEqual([5, 4, 3, 3, 2]);
    expect(FLEETS['classic-1967'].map((ship) => ship.name)).toContain('Cruiser');
    expect([FLEETS.morskoy.length, cellsOf(FLEETS.morskoy)]).toEqual([10, 20]);
    expect([FLEETS.schiffe.length, cellsOf(FLEETS.schiffe)]).toEqual([10, 30]);
  });

  it.each(Object.keys(FLEETS))('%s fits under every touching rule', (fleet) => {
    const ships = FLEETS[fleet as keyof typeof FLEETS];
    for (const touch of touches) {
      const proof = proveLayout(ships, touch);
      expect(proof && layoutCells(ships, proof, touch)).toBeTruthy();
      expect(layoutCells(ships, randomLayout(ships, touch), touch)).toBeTruthy();
    }
  });

  it('every preset uses a fleet that exists', () => {
    for (const { rules } of PRESETS) expect(FLEETS[rules.fleet]).toBeDefined();
  });
});

describe('layoutCells', () => {
  const pair = [
    { name: 'One', size: 2 },
    { name: 'Two', size: 2 }
  ];
  const check = (layout: Layout, touch: Touch) => layoutCells(pair, layout, touch) !== null;

  it('refuses ships off the edge or on top of each other', () => {
    expect(
      check(
        [
          { at: 9, across: true },
          { at: 50, across: true }
        ],
        'yes'
      )
    ).toBe(false);
    expect(
      check(
        [
          { at: 95, across: false },
          { at: 50, across: true }
        ],
        'yes'
      )
    ).toBe(false);
    expect(
      check(
        [
          { at: 0, across: true },
          { at: 1, across: false }
        ],
        'yes'
      )
    ).toBe(false);
  });

  it('applies each touching rule', () => {
    const sideBySide: Layout = [
      { at: 0, across: true },
      { at: 10, across: true }
    ];
    const cornerToCorner: Layout = [
      { at: 0, across: true },
      { at: 12, across: true }
    ];
    expect(check(sideBySide, 'yes')).toBe(true);
    expect(check(sideBySide, 'corners')).toBe(false);
    expect(check(cornerToCorner, 'corners')).toBe(true);
    expect(check(cornerToCorner, 'no')).toBe(false);
  });
});

describe('answer', () => {
  const fleet = FLEETS.classic;
  const layout: Layout = [
    { at: 0, across: true },
    { at: 20, across: true },
    { at: 40, across: true },
    { at: 60, across: true },
    { at: 80, across: true }
  ];
  const ships = layoutCells(fleet, layout, 'yes')!;
  const named = { nameOnHit: true, sunkCall: 'name' as const };
  const quiet = { nameOnHit: false, sunkCall: 'sunk' as const };

  it('calls a miss', () => {
    expect(answer(fleet, ships, new Set(), 9, named)).toEqual({ hit: false });
  });

  it('names the ship on a hit only when asked to', () => {
    expect(answer(fleet, ships, new Set(), 80, named)).toEqual({ hit: true, name: 'Patrol Boat' });
    expect(answer(fleet, ships, new Set(), 80, quiet)).toEqual({ hit: true });
  });

  it('calls a sink on the last cell, with or without the name', () => {
    const before = new Set([80]);
    expect(answer(fleet, ships, before, 81, named)).toEqual({
      hit: true,
      name: 'Patrol Boat',
      sunk: { cells: [80, 81], name: 'Patrol Boat' }
    });
    expect(answer(fleet, ships, before, 81, quiet)).toEqual({
      hit: true,
      sunk: { cells: [80, 81] }
    });
  });
});

describe('waterRound', () => {
  it('marks every neighbour with no touching, only the sides with corners allowed', () => {
    expect(waterRound([0, 1], 'no').sort((a, b) => a - b)).toEqual([2, 10, 11, 12]);
    expect(waterRound([0, 1], 'corners').sort((a, b) => a - b)).toEqual([2, 10, 11]);
    expect(waterRound([0, 1], 'yes')).toEqual([]);
  });
});
