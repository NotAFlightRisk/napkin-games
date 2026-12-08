import { cellName, corners, waterRound } from './board.ts';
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

/** One shot in words, for the line under the board and for screen readers */
export function shotLine({ at, res }: Shot, by: string) {
  const where = `${by} fired at ${cellName(at)}`;
  if (!res) return where;
  if (!res.hit) return `${where}: miss`;
  if (res.sunk) return `${where}: sunk${res.sunk.name ? ` the ${res.sunk.name}` : ''}`;
  return `${where}: hit${res.name ? `, ${res.name}` : ''}`;
}

/** The shot answered most recently, from either side */
export function lastShot(state: State) {
  if (!state.last) return undefined;
  const { by, at } = state.last;
  const shot = state.shots[by].find((one) => one.at === at)!;
  return { by, shot };
}
