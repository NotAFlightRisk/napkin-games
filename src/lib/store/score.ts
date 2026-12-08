const KEY = 'napkin:scores';

type Tally = Record<string, number>;

const read = (): Record<string, Tally> => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}');
  } catch {
    return {};
  }
};

/** The same two people share a running score, whoever hosted */
const pairOf = (names: string[]) =>
  [...names]
    .map((name) => name.toLowerCase())
    .sort()
    .join(' / ');

export function scoreFor(names: [string, string]): [number, number] {
  const tally = read()[pairOf(names)] ?? {};
  return [tally[names[0].toLowerCase()] ?? 0, tally[names[1].toLowerCase()] ?? 0];
}

export function addWin(names: [string, string], winner: 0 | 1) {
  const scores = read();
  const key = pairOf(names);
  const name = names[winner].toLowerCase();
  scores[key] = { ...scores[key], [name]: (scores[key]?.[name] ?? 0) + 1 };
  localStorage.setItem(KEY, JSON.stringify(scores));
}
