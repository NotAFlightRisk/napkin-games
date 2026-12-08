import type { Rules, Start } from './rules.ts';

/** A board of size × size boxes. Horizontal lines come first, row by row, then the verticals */
export type Grid = {
  size: number;
  lines: number;
  boxes: number;
  /** Each box's four sides: top, right, bottom, left */
  sides: number[][];
  /** The one or two boxes each line borders */
  touching: number[][];
  /** Each line's two dots, as [row, col, row, col] */
  ends: [number, number, number, number][];
};

const grids = new Map<number, Grid>();

export function gridOf(size: number): Grid {
  const known = grids.get(size);
  if (known) return known;
  const across = size * (size + 1);
  const h = (row: number, col: number) => row * size + col;
  const v = (row: number, col: number) => across + row * (size + 1) + col;
  const ends: Grid['ends'] = [];
  for (let row = 0; row <= size; row++) {
    for (let col = 0; col < size; col++) ends.push([row, col, row, col + 1]);
  }
  for (let row = 0; row < size; row++) {
    for (let col = 0; col <= size; col++) ends.push([row, col, row + 1, col]);
  }
  const sides: number[][] = [];
  const touching: number[][] = ends.map(() => []);
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      const box = sides.length;
      sides.push([h(row, col), v(row, col + 1), h(row + 1, col), v(row, col)]);
      for (const line of sides[box]) touching[line].push(box);
    }
  }
  const grid = { size, lines: ends.length, boxes: sides.length, sides, touching, ends };
  grids.set(size, grid);
  return grid;
}

const EDGES: Record<Start, (grid: Grid, line: number) => boolean> = {
  american: () => false,
  swedish: (grid, line) => grid.touching[line].length === 1,
  icelandic: ({ size, ends }, line) => {
    const [row, col, row2, col2] = ends[line];
    return (col === 0 && col2 === 0) || (row === size && row2 === size);
  }
};

/** Lines the rules have drawn before anyone's had a go */
export const startingLines = ({ size, start }: Rules) => {
  const grid = gridOf(size);
  return Array.from({ length: grid.lines }, (_, line) => line).filter((line) =>
    EDGES[start](grid, line)
  );
};

const dot = (row: number, col: number) => `${String.fromCharCode(65 + col)}${row + 1}`;

export const lineLabel = (grid: Grid, line: number) => {
  const [row, col, row2, col2] = grid.ends[line];
  return `${dot(row, col)} to ${dot(row2, col2)}`;
};

export const boxLabel = (grid: Grid, box: number) =>
  `Box ${dot(Math.floor(box / grid.size), box % grid.size)}`;
