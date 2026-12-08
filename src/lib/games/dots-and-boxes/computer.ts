import { nextLine, type Level, type Seen } from './ai.ts';

let worker: Worker | undefined;
let queue: Promise<unknown> = Promise.resolve();

function inWorker(level: Level, seen: Seen) {
  return new Promise<number>((resolve, reject) => {
    worker ??= new Worker(new URL('./ai.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (event: MessageEvent<number>) => resolve(event.data);
    worker.onerror = reject;
    worker.postMessage({ level, seen });
  });
}

/** The computer's next line, worked out off the main thread when the browser lets us */
export function think(level: Level, seen: Seen): Promise<number> {
  const run = queue.then(() =>
    inWorker(level, seen).catch(() => {
      worker = undefined;
      return nextLine(level, seen);
    })
  );
  queue = run.catch(() => {});
  return run;
}
