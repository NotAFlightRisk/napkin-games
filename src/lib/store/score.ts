const KEY = 'napkin:scores';

type Tally = Record<string, number>;

const read = (): Record<string, Tally> => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}');
  } catch {
    return {};
  }
};

/** The same people share a running score, whoever hosted */
const groupOf = (names: string[]) =>
  [...names]
    .map((name) => name.toLowerCase())
    .sort()
    .join(' / ');

export function scoreFor<T extends string[]>(names: [...T]) {
  const tally = read()[groupOf(names)] ?? {};
  return names.map((name) => tally[name.toLowerCase()] ?? 0) as { [K in keyof T]: number };
}

export function addWin(names: string[], winner: number) {
  const scores = read();
  const key = groupOf(names);
  const name = names[winner].toLowerCase();
  scores[key] = { ...scores[key], [name]: (scores[key]?.[name] ?? 0) + 1 };
  localStorage.setItem(KEY, JSON.stringify(scores));
}
