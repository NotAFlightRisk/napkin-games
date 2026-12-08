import {
  CELLS,
  SIZE,
  colOf,
  corners,
  randomLayout,
  rowOf,
  shipCells,
  sides,
  waterRound,
  type Answer,
  type Layout,
  type Random
} from './board.ts';
import type { ShipSpec, Touch } from './rules.ts';

export type Level = 'easy' | 'medium' | 'hard';
export type Seen = { fleet: ShipSpec[]; touch: Touch; shots: { at: number; res: Answer }[] };

type Sunk = { cells: number[]; name?: string };
type Notes = {
  untried: number[];
  open: Set<number>;
  wounded: Map<number, string | undefined>;
  afloat: ShipSpec[];
};
type Tactic = (notes: Notes) => number[];

const EVERY_CELL = Array.from({ length: CELLS }, (_, cell) => cell);

/** The fleet with one ship crossed off per sinking, by name if the reply gave one */
const crossOff = (fleet: ShipSpec[], sunk: Sunk[]) =>
  sunk.reduce((left, { cells, name }) => {
    const gone = left.findIndex(
      (ship) => ship.size === cells.length && (!name || ship.name === name)
    );
    return left.filter((_, index) => index !== gone);
  }, fleet);

/** What a paper player would have scribbled down from the shots and replies so far */
function takeNotes({ fleet, touch, shots }: Seen): Notes {
  const hits = shots.flatMap(({ at, res }) => (res.hit ? [{ at, ...res }] : []));
  const sunk = hits.flatMap((hit) =>
    hit.sunk ? [{ cells: hit.sunk.cells, name: hit.sunk.name ?? hit.name }] : []
  );
  const wrecks = sunk.flatMap(({ cells }) => cells);
  const water = new Set([
    ...shots.filter(({ res }) => !res.hit).map(({ at }) => at),
    ...waterRound(wrecks, touch),
    ...(touch === 'no' ? hits.flatMap(({ at }) => corners(at)) : [])
  ]);
  const tried = new Set(shots.map(({ at }) => at));
  const untried = EVERY_CELL.filter((cell) => !tried.has(cell));
  return {
    untried,
    open: new Set(untried.filter((cell) => !water.has(cell))),
    wounded: new Map(
      hits.filter(({ at }) => !wrecks.includes(at)).map(({ at, name }) => [at, name] as const)
    ),
    afloat: crossOff(fleet, sunk)
  };
}

const nearWounded: Tactic = ({ open, wounded }) =>
  [...wounded.keys()].flatMap(sides).filter((cell) => open.has(cell));

/** Open cells at either end of two or more wounded cells in a row */
const lineEnds: Tactic = ({ open, wounded }) =>
  [...wounded.keys()].flatMap((hit) => {
    const around = sides(hit);
    return around.filter(
      (end) => open.has(end) && around.some((far) => far - hit === hit - end && wounded.has(far))
    );
  });

/** Diagonal stripes as far apart as the shortest ship afloat, so none can hide between them */
const stripes: Tactic = ({ open, afloat }) => {
  const shortest = Math.min(...afloat.map(({ size }) => size));
  return [...open].filter((cell) => (rowOf(cell) + colOf(cell)) % shortest === 0);
};

const spots: number[][][] = [];

/** Every spot a ship this long fits on an empty board, worked out once per length */
const placements = (size: number) =>
  (spots[size] ??= EVERY_CELL.flatMap((at) =>
    (size > 1 ? [true, false] : [true]).map((across) => shipCells({ at, across }, size))
  ).filter((cells) => cells !== null));

/** Open cells the most placements could cover, a placement counting 20x per wound it covers */
const hottest: Tactic = ({ open, wounded, afloat }) => {
  const heat = EVERY_CELL.map(() => 0);
  for (const ship of afloat) {
    const mine = [...wounded].filter(([, name]) => !name || name === ship.name).map(([at]) => at);
    const fits = (cells: number[]) => cells.every((cell) => open.has(cell) || mine.includes(cell));
    for (const cells of placements(ship.size).filter(fits)) {
      const covered = cells.filter((cell) => mine.includes(cell)).length;
      if (covered || !wounded.size) cells.forEach((cell) => (heat[cell] += 20 ** covered));
    }
  }
  const best = Math.max(...[...open].map((cell) => heat[cell]));
  return [...open].filter((cell) => heat[cell] === best);
};

const anyOpen: Tactic = ({ open }) => [...open];
const anyUntried: Tactic = ({ untried }) => untried;

const TACTICS: Record<Level, Tactic[]> = {
  easy: [nearWounded],
  medium: [lineEnds, nearWounded, stripes],
  hard: [hottest]
};

/** The computer's next shot, from nothing but what a human in its seat would know */
export function nextShot(level: Level, seen: Seen, random: Random = Math.random): number {
  const notes = takeNotes(seen);
  for (const tactic of [...TACTICS[level], anyOpen, anyUntried]) {
    const cells = tactic(notes);
    if (cells.length) return cells[Math.floor(random() * cells.length)];
  }
  throw new Error('Every cell has been shot already');
}

const onEdge = (cell: number) =>
  [rowOf(cell), colOf(cell)].some((line) => line === 0 || line === SIZE - 1);

const edgeHugger = (cells: number[]) => 1 + 8 * cells.filter(onEdge).length;

/** The computer's own fleet, where hard tosses a coin between scattered and edge-hugging */
export function computerLayout(
  level: Level,
  fleet: ShipSpec[],
  touch: Touch,
  random: Random = Math.random
): Layout {
  const hugEdges = level === 'hard' && random() < 0.5;
  return randomLayout(fleet, touch, random, hugEdges ? edgeHugger : undefined);
}
