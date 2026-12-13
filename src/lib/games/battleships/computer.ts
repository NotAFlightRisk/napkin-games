import { thinker } from '../computer.ts';
import { nextShot } from './ai.ts';

/** The computer's next shot */
export const think = thinker(
  () => new Worker(new URL('./ai.worker.ts', import.meta.url), { type: 'module' }),
  nextShot
);
