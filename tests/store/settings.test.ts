import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('$app/env', () => ({ browser: true }));

const KEY = 'napkin:settings';

/** A fresh copy of the settings, on a phone that does or doesn't ask for less motion */
async function phone(saved: string | null, reduce: boolean) {
  vi.resetModules();
  const stored = new Map(saved === null ? [] : [[KEY, saved]]);
  const root = { dataset: {} as Record<string, string> };
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => stored.set(key, value)
  });
  vi.stubGlobal('matchMedia', () => ({ matches: reduce }));
  vi.stubGlobal('document', { documentElement: root, querySelectorAll: () => [] });
  const module = await import('#lib/store/settings.svelte.ts');
  return { ...module, root, saved: () => stored.get(KEY) ?? null };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('reduce motion', () => {
  it('keeps following the phone after a save nobody touched it in', async () => {
    const before = await phone(null, false);
    before.saveSettings();
    expect(before.root.dataset.motion).toBeUndefined();

    const after = await phone(before.saved(), true);
    after.applySettings();
    expect(after.reducesMotion()).toBe(true);
    expect(after.root.dataset.motion).toBeUndefined();
  });

  it('sticks with a choice made in the app, whatever the phone says', async () => {
    const before = await phone(null, true);
    before.settings.motion = 'full';
    before.saveSettings();
    expect(before.root.dataset.motion).toBe('full');

    const after = await phone(before.saved(), true);
    after.applySettings();
    expect(after.reducesMotion()).toBe(false);
    expect(after.root.dataset.motion).toBe('full');
  });
});
