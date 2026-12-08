import { other, type Seat, type State } from './game.ts';
import type { MatchRecord } from './match.svelte.ts';

export const LEVELS = {
  easy: { label: 'Easy', hint: 'Fires around until it hits something' },
  medium: { label: 'Medium', hint: 'Hunts in a pattern and follows a line' },
  hard: { label: 'Hard', hint: 'Works out where your ships are most likely to be' }
};

/** Who's on the other side, in a few words */
export function against({ mode, level, names, me }: MatchRecord) {
  if (mode === 'computer') return `Against the computer, ${LEVELS[level ?? 'easy'].label}`;
  if (mode === 'local') return `${names[0]} and ${names[1]}, one phone`;
  return `With ${names[other(me)] || 'someone'}, two phones`;
}

const nameOf = (record: MatchRecord, seat: Seat) =>
  record.mode === 'computer' && seat === 1 ? 'The computer' : record.names[seat];

/** Where the game's got to, from this phone's side */
export function whereAt(record: MatchRecord, state: State) {
  const me = record.me;
  if (state.phase === 'setup') return 'Waiting for the other phone';
  if (state.phase === 'placing') {
    if (record.mode === 'local') return 'Placing ships';
    return state.ready[me] ? 'Waiting for them to get ready' : 'Placing ships';
  }
  if (state.phase === 'over') return 'Finished';
  if (record.mode === 'local') return `${record.names[state.turn]}'s go`;
  return state.turn === me ? 'Your go' : `${nameOf(record, state.turn)}'s go`;
}

export const possessive = (name: string) => (name === 'You' ? 'Your' : `${name}'s`);

export const ago = (time: number) => {
  const minutes = Math.round((Date.now() - time) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  return hours < 24 ? `${hours} h ago` : `${Math.round(hours / 24)} d ago`;
};
