import { browser } from '$app/env';
import { LIMITS } from '#lib/net/protocol.ts';

export const COLOURS = ['blue', 'green', 'plum', 'teal', 'gold', 'slate'] as const;
export type Colour = (typeof COLOURS)[number];
export type Theme = 'system' | 'light' | 'dark';

export type Settings = {
  theme: Theme;
  sound: boolean;
  vibrate: boolean;
  reduceMotion: boolean;
  name: string;
  colour: Colour;
  awake: boolean;
};

const KEY = 'napkin:settings';

const defaults = (): Settings => ({
  theme: 'system',
  sound: true,
  vibrate: true,
  reduceMotion: browser && matchMedia('(prefers-reduced-motion: reduce)').matches,
  name: '',
  colour: 'blue',
  awake: true
});

function read(): Settings {
  if (!browser) return defaults();
  try {
    return { ...defaults(), ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
  } catch {
    return defaults();
  }
}

export const settings = $state(read());

export const canVibrate = () => browser && 'vibrate' in navigator;

/** Puts the theme and motion choices on the page */
export function applySettings() {
  const root = document.documentElement;
  if (settings.theme === 'system') delete root.dataset.theme;
  else root.dataset.theme = settings.theme;
  root.dataset.motion = settings.reduceMotion ? 'reduced' : 'full';
}

export function saveSettings() {
  settings.name = cleanName(settings.name);
  localStorage.setItem(KEY, JSON.stringify(settings));
  applySettings();
}

export const cleanName = (name: string) => name.trim().slice(0, LIMITS.nameLength);

/** A colour for the other player that isn't yours */
export const otherColour = (mine: Colour): Colour => (mine === 'plum' ? 'teal' : 'plum');
