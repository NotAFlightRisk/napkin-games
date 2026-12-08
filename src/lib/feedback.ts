import { canVibrate, settings } from '#lib/store/settings.svelte.ts';

export type Feel = 'miss' | 'hit' | 'sunk';

let audio: AudioContext | undefined;

/** iOS only lets sound start inside a tap, so the first tap of a game wakes the speaker */
export function primeSound() {
  if (!settings.sound || typeof AudioContext === 'undefined') return;
  audio ??= new AudioContext();
  if (audio.state === 'suspended') void audio.resume();
}

function blip(from: number, to: number, length: number, delay = 0) {
  if (!audio) return;
  const start = audio.currentTime + delay;
  const tone = audio.createOscillator();
  const level = audio.createGain();
  tone.type = 'triangle';
  tone.frequency.setValueAtTime(from, start);
  tone.frequency.exponentialRampToValueAtTime(to, start + length);
  level.gain.setValueAtTime(0.3, start);
  level.gain.exponentialRampToValueAtTime(0.001, start + length);
  tone.connect(level).connect(audio.destination);
  tone.start(start);
  tone.stop(start + length);
}

const SOUNDS: Record<Feel, () => void> = {
  miss: () => blip(700, 300, 0.12),
  hit: () => blip(190, 45, 0.25),
  sunk: () => {
    blip(170, 40, 0.3);
    blip(120, 30, 0.5, 0.18);
  }
};

const BUZZ: Record<Feel, number[]> = { miss: [], hit: [35], sunk: [40, 70, 90] };

/** A plop, a thud or a boom, made on the spot so there's nothing to download */
export function feel(kind: Feel) {
  if (settings.sound) SOUNDS[kind]();
  if (settings.vibrate && canVibrate() && BUZZ[kind].length) navigator.vibrate(BUZZ[kind]);
}

let lock: WakeLockSentinel | undefined;

/** Keeps the screen on while a game's going, if the setting's on and the phone allows it */
export async function stayAwake(on: boolean) {
  if (!on || !settings.awake) {
    await lock?.release().catch(() => {});
    lock = undefined;
    return;
  }
  if (lock && !lock.released) return;
  lock = await navigator.wakeLock?.request('screen').catch(() => undefined);
}
