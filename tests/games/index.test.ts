import { describe, expect, it } from 'vitest';
import { joinPathFrom } from '#lib/games/index.ts';

describe('the join box', () => {
  it('takes a whole invite link through to the same game', () => {
    expect(
      joinPathFrom('battleships', 'https://napkin.peng.ly/join/K7QXD?game=dots-and-boxes#abc')
    ).toBe('/join/K7QXD?game=dots-and-boxes#abc');
  });

  it('finds the invite link inside a share message', () => {
    expect(
      joinPathFrom(
        'dots-and-boxes',
        'Fancy a game of Dots and Boxes? https://napkin.peng.ly/join/k7qxd?game=dots-and-boxes#abc — come and play'
      )
    ).toBe('/join/K7QXD?game=dots-and-boxes#abc');
  });

  it('ignores spaces round a bare code', () => {
    expect(joinPathFrom('dots-and-boxes', ' zz9zz ')).toBe('/join/ZZ9ZZ?game=dots-and-boxes');
  });

  it('does not mistake the start of a link for a code', () => {
    expect(joinPathFrom('battleships', 'https')).toBeUndefined();
  });
});
