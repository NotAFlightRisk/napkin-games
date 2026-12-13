import { browser } from '$app/env';
import { LIMITS } from '#lib/net/protocol.ts';

export const COLOURS = ['blue', 'green', 'plum', 'teal', 'gold', 'slate'] as const;
export type Colour = (typeof COLOURS)[number];
export type Theme = 'system' | 'light' | 'dark';
export type Motion = 'reduced' | 'full';

export type Settings = {
  theme: Theme;
  sound: boolean;
  vibrate: boolean;
  /** Left out until someone flips the switch, so the phone's setting wins */
  motion?: Motion;
  name: string;
  colour: Colour;
  awake: boolean;
};

const KEY = 'napkin:settings';

const defaults = (): Settings => ({
  theme: 'system',
  sound: true,
  vibrate: true,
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

export const reducesMotion = () =>
  settings.motion
    ? settings.motion === 'reduced'
    : browser && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Puts the theme and motion choices on the page */
export function applySettings() {
  const root = document.documentElement;
  if (settings.theme === 'system') delete root.dataset.theme;
  else root.dataset.theme = settings.theme;
  if (settings.motion) root.dataset.motion = settings.motion;
  else delete root.dataset.motion;
  paintBars();
}

/** The browser's bars only know the phone's theme, so a forced one goes on both */
function paintBars() {
  const metas = [...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')];
  const own = metas.map((meta) => (meta.dataset.own ??= meta.content));
  const forced = own[metas.findIndex((meta) => meta.media.includes(settings.theme))];
  metas.forEach((meta, index) => (meta.content = forced ?? own[index]));
}

export function saveSettings() {
  settings.name = cleanName(settings.name);
  localStorage.setItem(KEY, JSON.stringify(settings));
  applySettings();
}

export const cleanName = (name: string) => name.trim().slice(0, LIMITS.nameLength);

/** A colour for the other player that isn't yours */
export const otherColour = (mine: Colour): Colour => (mine === 'plum' ? 'teal' : 'plum');
