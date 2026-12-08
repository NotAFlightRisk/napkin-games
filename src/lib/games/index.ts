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
