import { describe, expect, it } from 'vitest';
import { answer, layoutCells, randomLayout, type Answer } from '#lib/games/battleships/board.ts';
import { check, seal } from '#lib/games/battleships/seal.ts';
import { DEFAULT_RULES, FLEETS } from '#lib/games/battleships/rules.ts';

const fleet = FLEETS.classic;
const layout = randomLayout(fleet, 'yes');
const ships = layoutCells(fleet, layout, 'yes')!;

function honestShots() {
  const hit = new Set<number>();
  return Array.from({ length: 60 }, (_, index) => {
    const at = (index * 37) % 100;
    const res: Answer = answer(fleet, ships, hit, at, DEFAULT_RULES);
    if (res.hit) hit.add(at);
    return { at, res };
  });
}

describe('the post-game check', () => {
  it('passes an honest game', async () => {
    const { hash, salt } = await seal(layout);
    expect(await check(DEFAULT_RULES, hash, { layout, salt }, honestShots())).toEqual({ ok: true });
  });

  it('names the cell where a hit was called a miss', async () => {
    const { hash, salt } = await seal(layout);
    const shots = honestShots();
    const lie = shots.findIndex((shot) => shot.res.hit);
    shots[lie] = { at: shots[lie].at, res: { hit: false } };
    expect(await check(DEFAULT_RULES, hash, { layout, salt }, shots)).toEqual({
      ok: false,
      at: shots[lie].at
    });
  });

  it('catches a fleet that moved after Ready', async () => {
    const { hash, salt } = await seal(layout);
    const moved = layout.map((ship, index) => (index ? ship : { ...ship, across: !ship.across }));
    expect(await check(DEFAULT_RULES, hash, { layout: moved, salt }, [])).toEqual({ ok: false });
  });

  it('catches a reveal with the wrong salt, or no hash at all', async () => {
    const { hash } = await seal(layout);
    expect((await check(DEFAULT_RULES, hash, { layout, salt: 'nope' }, [])).ok).toBe(false);
    expect((await check(DEFAULT_RULES, undefined, { layout, salt: 'nope' }, [])).ok).toBe(false);
  });
});
