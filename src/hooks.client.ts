import type { ClientInit, HandleClientError } from '@sveltejs/kit/hooks';
import { loadPlausible } from '#lib/plausible.ts';
import { report, reporting } from '#lib/report.ts';

if (reporting) {
  addEventListener('error', (event) => event.error && report(event.error));
  addEventListener('unhandledrejection', (event) => report(event.reason));
}

export const handleError: HandleClientError = ({ kind, error }) => {
  if (kind === 'unknown') report(error);
};

// before any page mounts, so a 404 on arrival still counts
export const init: ClientInit = () => loadPlausible();
