import type { ShipSpec, Touch } from './rules.ts';

export const SIZE = 10;
export const CELLS = SIZE * SIZE;
const ROWS = 'ABCDEFGHIJ';

export type Placement = { at: number; across: boolean };
export type Layout = Placement[];
export type Answer =
  { hit: false } | { hit: true; name?: string; sunk?: { cells: number[]; name?: string } };

export const rowOf = (cell: number) => Math.floor(cell / SIZE);
export const colOf = (cell: number) => cell % SIZE;
export const cellName = (cell: number) => `${ROWS[rowOf(cell)]}${colOf(cell) + 1}`;

/** The cells a ship covers, or null if it hangs off the board */
export function shipCells({ at, across }: Placement, size: number): number[] | null {
  if (at < 0 || at >= CELLS) return null;
  const end = (across ? colOf(at) : rowOf(at)) + size;
  if (end > SIZE) return null;
  return Array.from({ length: size }, (_, step) => at + step * (across ? 1 : SIZE));
}

const SIDES = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1]
];
const CORNERS = [
  [-1, -1],
  [-1, 1],
  [1, -1],
  [1, 1]
];

function offsets(cell: number, steps: number[][]) {
  const row = rowOf(cell);
  const col = colOf(cell);
  return steps
    .map(([down, right]) => [row + down, col + right])
    .filter(([r, c]) => r >= 0 && r < SIZE && c >= 0 && c < SIZE)
    .map(([r, c]) => r * SIZE + c);
}

export const sides = (cell: number) => offsets(cell, SIDES);
export const corners = (cell: number) => offsets(cell, CORNERS);

/** Cells another ship can't use next to this one, by the touching rule */
export function keepClear(cells: number[], touch: Touch): number[] {
  if (touch === 'yes') return [];
  const near = cells.flatMap((cell) =>
    touch === 'no' ? [...sides(cell), ...corners(cell)] : sides(cell)
  );
  return [...new Set(near)].filter((cell) => !cells.includes(cell));
}

/** Every cell of a layout, ship by ship, or null if it breaks the rules */
export function layoutCells(fleet: ShipSpec[], layout: Layout, touch: Touch): number[][] | null {
  if (layout.length !== fleet.length) return null;
  const taken = new Set<number>();
  const clear = new Set<number>();
  const ships: number[][] = [];
  for (const [index, ship] of fleet.entries()) {
    const cells = shipCells(layout[index], ship.size);
    if (!cells || cells.some((cell) => taken.has(cell) || clear.has(cell))) return null;
    cells.forEach((cell) => taken.add(cell));
    keepClear(cells, touch).forEach((cell) => clear.add(cell));
    ships.push(cells);
  }
  return ships;
}

/** Ships go on largest first, which is the quickest way to a legal layout */
const bySize = (fleet: ShipSpec[]) =>
  fleet.map((ship, index) => ({ ...ship, index })).sort((a, b) => b.size - a.size);

function candidates(size: number, taken: Set<number>, clear: Set<number>) {
  const out: { placement: Placement; cells: number[] }[] = [];
  for (let at = 0; at < CELLS; at++) {
    for (const across of size === 1 ? [true] : [true, false]) {
      const cells = shipCells({ at, across }, size);
      if (cells?.every((cell) => !taken.has(cell) && !clear.has(cell))) {
        out.push({ placement: { at, across }, cells });
      }
    }
  }
  return out;
}

export type Random = () => number;
export type Weigh = (cells: number[]) => number;

function pick<T>(items: T[], weights: number[], random: Random) {
  let roll = random() * weights.reduce((sum, weight) => sum + weight, 0);
  for (const [index, weight] of weights.entries()) {
    roll -= weight;
    if (roll < 0) return items[index];
  }
  return items[items.length - 1];
}

/** A random legal layout, starting over whenever a ship won't fit */
export function randomLayout(
  fleet: ShipSpec[],
  touch: Touch,
  random: Random = Math.random,
  weigh: Weigh = () => 1
): Layout {
  for (let attempt = 0; attempt < 500; attempt++) {
    const layout: Layout = [];
    const taken = new Set<number>();
    const clear = new Set<number>();
    const fitted = bySize(fleet).every(({ size, index }) => {
      const options = candidates(size, taken, clear);
      if (!options.length) return false;
      const choice = pick(
        options,
        options.map(({ cells }) => weigh(cells)),
        random
      );
      layout[index] = choice.placement;
      choice.cells.forEach((cell) => taken.add(cell));
      keepClear(choice.cells, touch).forEach((cell) => clear.add(cell));
      return true;
    });
    if (fitted) return layout;
  }
  const proof = proveLayout(fleet, touch);
  if (!proof) throw new Error('No legal layout for this fleet');
  return proof;
}

/** Backtracking search that proves a fleet fits, returning the first layout it finds */
export function proveLayout(fleet: ShipSpec[], touch: Touch): Layout | null {
  const order = bySize(fleet);
  const layout: Layout = [];
  const place = (depth: number, taken: Set<number>, clear: Set<number>): boolean => {
    if (depth === order.length) return true;
    const { size, index } = order[depth];
    return candidates(size, taken, clear).some(({ placement, cells }) => {
      layout[index] = placement;
      return place(
        depth + 1,
        new Set([...taken, ...cells]),
        new Set([...clear, ...keepClear(cells, touch)])
      );
    });
  };
  return place(0, new Set(), new Set()) ? layout : null;
}

/** The defender's reply to a shot, worked out from the fleet it saved at Ready */
export function answer(
  fleet: ShipSpec[],
  ships: number[][],
  hitBefore: Set<number>,
  at: number,
  calls: { nameOnHit: boolean; sunkCall: 'name' | 'sunk' }
): Answer {
  const index = ships.findIndex((cells) => cells.includes(at));
  if (index < 0) return { hit: false };
  const { name } = fleet[index];
  const sunk = ships[index].every((cell) => cell === at || hitBefore.has(cell));
  return {
    hit: true,
    ...(calls.nameOnHit && { name }),
    ...(sunk && {
      sunk: { cells: ships[index], ...(calls.sunkCall === 'name' && { name }) }
    })
  };
}

/** Cells that must be water round a sunk ship, so paper players would cross them off */
export const waterRound = (cells: number[], touch: Touch) => keepClear(cells, touch);
