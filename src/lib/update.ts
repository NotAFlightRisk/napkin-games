// New code only takes over from the home screen, never in the middle of a game

const registration = () => navigator.serviceWorker?.getRegistration().catch(() => undefined);

function swapTo(waiting: ServiceWorker) {
  navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), {
    once: true
  });
  waiting.postMessage('skip');
}

/** A tab with a game open holds its lock, and keeps the code it started with */
async function gameOpen() {
  const { held = [] } = (await navigator.locks?.query().catch(() => undefined)) ?? {};
  return held.some(({ name }) => name?.startsWith('napkin:'));
}

/** On the home screen: take a waiting update, and look for the next one */
export async function takeUpdate() {
  const found = await registration();
  if (found?.waiting && !(await gameOpen())) return swapTo(found.waiting);
  found?.update().catch(() => {});
}

/** For "they've got a newer version": fetch it, switch to it, reload */
export async function forceUpdate() {
  const found = await registration();
  setTimeout(() => location.reload(), 4000);
  if (!found) return location.reload();
  await found.update().catch(() => {});
  const fresh = found.waiting ?? found.installing;
  if (!fresh) return location.reload();
  if (fresh.state === 'installed') return swapTo(fresh);
  fresh.addEventListener('statechange', () => fresh.state === 'installed' && swapTo(fresh));
}
