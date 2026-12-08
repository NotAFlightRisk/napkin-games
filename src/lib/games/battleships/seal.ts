import { answer, layoutCells, type Answer, type Layout } from './board.ts';
import { fleetOf, type Rules } from './rules.ts';

const hex = (bytes: ArrayBuffer | Uint8Array) =>
  [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, '0')).join('');

export async function hashOf(layout: Layout, salt: string) {
  const text = new TextEncoder().encode(`${JSON.stringify(layout)}:${salt}`);
  return hex(await crypto.subtle.digest('SHA-256', text));
}

/** A salted hash of the fleet, sent at Ready and checked against the reveal at the end */
export async function seal(layout: Layout) {
  const salt = hex(crypto.getRandomValues(new Uint8Array(32)));
  return { salt, hash: await hashOf(layout, salt) };
}

export type Check = { ok: true } | { ok: false; at?: number };

const key = (res: Answer) =>
  res.hit ? ['hit', res.name, res.sunk?.name, res.sunk?.cells.join()].join('|') : 'miss';
const sameAnswer = (said: Answer, truth: Answer) => key(said) === key(truth);

/** Replays every answer the other phone gave against the fleet it revealed */
export async function check(
  rules: Rules,
  hash: string | undefined,
  reveal: { layout: Layout; salt: string },
  shots: { at: number; res?: Answer }[]
): Promise<Check> {
  if (!hash || (await hashOf(reveal.layout, reveal.salt)) !== hash) return { ok: false };
  const fleet = fleetOf(rules);
  const ships = layoutCells(fleet, reveal.layout, rules.touch);
  if (!ships) return { ok: false };
  const hit = new Set<number>();
  for (const { at, res } of shots) {
    if (!res) continue;
    if (!sameAnswer(res, answer(fleet, ships, hit, at, rules))) return { ok: false, at };
    if (res.hit) hit.add(at);
  }
  return { ok: true };
}
