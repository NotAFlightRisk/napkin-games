/** A computer player that thinks off the main thread when the browser lets it, one go at a time */
export function thinker<Level, Seen>(
  spawn: () => Worker,
  fallback: (level: Level, seen: Seen) => number
) {
  let worker: Worker | undefined;
  let queue: Promise<unknown> = Promise.resolve();

  const inWorker = (level: Level, seen: Seen) =>
    new Promise<number>((resolve, reject) => {
      worker ??= spawn();
      worker.onmessage = (event: MessageEvent<number>) => resolve(event.data);
      worker.onerror = reject;
      worker.postMessage({ level, seen });
    });

  return (level: Level, seen: Seen): Promise<number> => {
    const run = queue.then(() =>
      inWorker(level, seen).catch(() => {
        worker = undefined;
        return fallback(level, seen);
      })
    );
    queue = run.catch(() => {});
    return run;
  };
}
