import type { State } from './game.ts';
import { namesOf, type MatchRecord } from './match.svelte.ts';

export const LEVELS = {
  easy: { label: 'Easy', hint: 'Takes any box going, and draws anywhere else' },
  medium: { label: 'Medium', hint: "Won't hand you a box while it has a choice" },
  hard: { label: 'Hard', hint: 'Plays the long game with chains, and counts to the end' }
};

/** Who's playing, in a few words */
export function against(record: MatchRecord, state: State) {
  const seats = state.seats || record.seats;
  const others = seats - 1;
  if (record.mode === 'computer') {
    const level = LEVELS[record.level ?? 'easy'].label;
    return others === 1
      ? `Against the computer, ${level}`
      : `Against ${others} computers, ${level}`;
  }
  if (record.mode === 'local') return `${seats} players, one phone`;
  return `${seats} players, ${seats} phones`;
}

/** Where the game's got to, from this phone's side */
export function whereAt(record: MatchRecord, state: State) {
  if (state.phase === 'setup' || state.phase === 'waiting') return 'Waiting for players';
  if (state.phase === 'over' || state.gone[record.me]) return 'Finished';
  const names = namesOf(record, state.seats);
  if (record.mode === 'local') return `${names[state.turn]}'s go`;
  return state.turn === record.me ? 'Your go' : `${names[state.turn]}'s go`;
}
