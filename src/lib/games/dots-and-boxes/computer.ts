import { thinker } from '../computer.ts';
import { nextLine } from './ai.ts';

/** The computer's next line */
export const think = thinker(
  () => new Worker(new URL('./ai.worker.ts', import.meta.url), { type: 'module' }),
  nextLine
);
