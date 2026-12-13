// Workers are V8, so there's one stack format, and Sentry wants the oldest call first
const frames = (stack = '') =>
  stack
    .split('\n')
    .slice(1)
    .reverse()
    .flatMap((line) => {
      const [, fn, filename, lineno, colno] =
        /at (?:(.+?) \()?(.+?):(\d+):(\d+)\)?$/.exec(line) ?? [];
      return filename
        ? [{ function: fn, filename, lineno: +lineno, colno: +colno, in_app: true }]
        : [];
    });

/** Logs an error and sends it straight to Bugsink, if there's a DSN, with nothing about who was playing */
export async function report(error: unknown, dsn = '', release = '') {
  console.error(error);
  if (!dsn) return;
  const { name, message, stack } = error instanceof Error ? error : new Error(String(error));
  const { origin, pathname, username } = new URL(dsn);
  const event = {
    platform: 'javascript',
    level: 'error',
    release: release || undefined,
    tags: { runtime: 'relay' },
    exception: { values: [{ type: name, value: message, stacktrace: { frames: frames(stack) } }] }
  };
  await fetch(`${origin}/api${pathname}/store/?sentry_key=${username}&sentry_version=7`, {
    method: 'POST',
    body: JSON.stringify(event)
  }).catch(() => {});
}
