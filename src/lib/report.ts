const dsn = import.meta.env.PUBLIC_SENTRY_DSN;
let sentry: Promise<(error: unknown) => void> | undefined;

/** Sends an error to Bugsink. The SDK only downloads once something's broken */
export function report(error: unknown) {
  if (!dsn) return;
  sentry ??= import('./sentry.ts').then(({ start }) => start(dsn)).catch(() => () => {});
  sentry.then((capture) => capture(error));
}

export const reporting = Boolean(dsn);
