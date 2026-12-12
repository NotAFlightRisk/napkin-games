import { CODE_PATTERN } from '#lib/net/protocol.ts';

export const GAMES = {
  battleships: { title: 'Battleships', path: '/battleships' },
  'dots-and-boxes': { title: 'Dots and Boxes', path: '/dots-and-boxes' }
} as const;

export type GameKey = keyof typeof GAMES;

export const isGame = (value: unknown): value is GameKey =>
  typeof value === 'string' && Object.hasOwn(GAMES, value);

export const playPath = (game: GameKey, id: string) => `${GAMES[game].path}/play?game=${id}`;

/** Battleships links skip the game, so the ones already sent still work */
export const joinPath = (game: GameKey, code: string) =>
  `/join/${code}${game === 'battleships' ? '' : `?game=${game}`}`;

const INVITE_LINK = /\/join\/([a-z0-9]+)(?:\?([a-z0-9_=&%-]*))?(?:#([a-z0-9_%-]+))?/i;

/** Whatever was pasted or typed, work out which join page it should open */
export const joinPathFrom = (game: GameKey, typed: string): string | undefined => {
  const text = typed.trim();
  const invite = INVITE_LINK.exec(text);
  if (invite) {
    const code = invite[1].toUpperCase();
    if (!CODE_PATTERN.test(code)) return;
    return `/join/${code}${invite[2] ? `?${invite[2]}` : ''}${invite[3] ? `#${invite[3]}` : ''}`;
  }
  if (/^https?(?::|\/|$)/i.test(text)) return;
  const code = text.toUpperCase();
  return CODE_PATTERN.test(code) ? joinPath(game, code) : undefined;
};
