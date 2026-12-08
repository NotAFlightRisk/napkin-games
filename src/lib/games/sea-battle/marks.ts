import { cellName, corners, waterRound, type Answer } from './board.ts';
import { other, type Seat, type Shot, type State } from './game.ts';
import { fleetOf, marksWater, type Rules } from './rules.ts';

export type Mark = { cell: number; kind: 'hit' | 'miss' | 'water' | 'pending' };

/** Ships this seat has sunk, cell by cell */
export const sunkBy = (state: State, seat: Seat) =>
  state.shots[seat].flatMap(({ res }) => (res?.hit && res.sunk ? [res.sunk.cells] : []));

/** What this seat has scribbled on the board it fires at, water it's worked out included */
export function targetMarks(state: State, seat: Seat, rules?: Rules, queued?: number): Mark[] {
  const shots = state.shots[seat];
  const marks: Mark[] = shots.map(({ at, res }) => ({
    cell: at,
    kind: res ? (res.hit ? 'hit' : 'miss') : 'pending'
  }));
  const taken = new Set(shots.map(({ at }) => at));
  if (queued !== undefined && !taken.has(queued)) {
    taken.add(queued);
    marks.push({ cell: queued, kind: 'pending' });
  }
  if (!rules || !marksWater(rules)) return marks;
  const hits = shots.filter(({ res }) => res?.hit).map(({ at }) => at);
  const water = [
    ...sunkBy(state, seat).flatMap((cells) => waterRound(cells, rules.touch)),
    ...(rules.touch === 'no' ? hits.flatMap(corners) : [])
  ];
  for (const cell of new Set(water)) {
    if (!taken.has(cell)) marks.push({ cell, kind: 'water' });
  }
  return marks;
}

/** The other side's shots, as they land on this seat's own fleet */
export const fleetMarks = (state: State, seat: Seat) => targetMarks(state, other(seat));

/** The fleet this seat is firing at, ticked off as it goes down. Unnamed sinkings go by length */
export function fleetTally(rules: Rules, state: State, seat: Seat) {
  const fleet = fleetOf(rules).map((ship) => ({ ...ship, sunk: false }));
  for (const { res } of state.shots[seat]) {
    if (!res?.hit || !res.sunk) continue;
    const name = res.sunk.name ?? res.name;
    const size = res.sunk.cells.length;
    const ship = fleet.find(
      (one) => !one.sunk && one.size === size && (!name || one.name === name)
    );
    if (ship) ship.sunk = true;
  }
  return fleet;
}

/** An answer the way it's called across the table */
export function answerLine(res: Answer) {
  if (!res.hit) return 'Miss';
  if (res.sunk) return res.sunk.name ? `${res.sunk.name} sunk` : 'Sunk';
  return res.name ? `Hit, ${res.name}` : 'Hit';
}

/** The latest of this seat's shots to get an answer */
export const lastAnswered = (state: State, seat: Seat) =>
  state.shots[seat].findLast((shot): shot is Required<Shot> => shot.res !== undefined);

/** What this seat has found out about the ships it's hit, cell by cell */
export function hitShips(state: State, seat: Seat) {
  const known = new Map<number, { name?: string; sunk: boolean }>();
  for (const { at, res } of state.shots[seat]) {
    if (!res?.hit) continue;
    known.set(at, { name: res.name, sunk: false });
    for (const cell of res.sunk?.cells ?? []) {
      known.set(cell, { name: res.sunk!.name ?? res.name, sunk: true });
    }
  }
  return known;
}

const WORDS = { hit: 'hit', miss: 'miss', water: 'water', pending: 'waiting for an answer' };

/** A cell for screen readers, like "D4, hit, Destroyer" */
export const cellWords = (cell: number, kind?: Mark['kind'], ship?: string, sunk = false) =>
  [cellName(cell), kind && WORDS[kind], ship, sunk && 'sunk'].filter(Boolean).join(', ');
