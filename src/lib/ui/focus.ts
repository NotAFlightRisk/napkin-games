import { tick } from 'svelte';

/** Once the screen's settled, puts focus that fell off the page onto its first heading */
export async function catchFocus(within: HTMLElement | undefined) {
  await tick();
  if (document.activeElement && document.activeElement !== document.body) return;
  const heading = within?.querySelector<HTMLElement>('h2');
  heading?.setAttribute('tabindex', '-1');
  heading?.focus();
}
