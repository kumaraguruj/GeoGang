import { t } from './i18n.tsx';

const COLORS = ['#C2185B', '#B24A00', '#7B2CBF', '#00695C', '#8A1C1C', '#455A00', '#5D4037', '#00618A'];
export const YOU_COLOR = '#2B3AF0';
export const SOS_COLOR = '#D5002F';
export const STALE_COLOR = '#5B5870';

/** Gives people different colours (until the palette runs out), and the same ones on every phone. */
export function colorsFor(ids: string[]): Map<string, string> {
  const result = new Map<string, string>();
  const used = new Set<number>();
  for (const id of [...ids].sort()) {
    let slot = 0;
    for (const char of id) slot = (slot * 31 + char.codePointAt(0)!) >>> 0;
    slot %= COLORS.length;
    if (used.size === COLORS.length) used.clear();
    while (used.has(slot)) slot = (slot + 1) % COLORS.length;
    used.add(slot);
    result.set(id, COLORS[slot]!);
  }
  return result;
}

export const initialOf = (name: string) => (Array.from(name.trim())[0] ?? '?').toUpperCase();

export function distanceText(meters: number): string {
  if (meters < 1_000) return t('{n} m', { n: Math.round(meters / 10) * 10 });
  return t('{n} km', { n: (meters / 1_000).toFixed(meters < 10_000 ? 1 : 0) });
}
export const accuracyText = (meters: number) => t('{n} m', { n: Math.round(meters) });
export const tripDistanceText = (meters: number) => (meters < 1_000 ? distanceText(meters) : t('{n} km', { n: (meters / 1_000).toFixed(1) }));

export function durationText(seconds: number): string {
  const [h, m] = [Math.floor(seconds / 3_600), Math.floor(seconds / 60) % 60];
  if (seconds < 60) return t('under 1 min');
  return !h ? t('{m} min', { m }) : m ? t('{h} h {m} min', { h, m }) : t('{h} h', { h });
}

export function agoText(ms: number): string {
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 1) return t('Just now');
  return minutes < 60 ? t('{n} min ago', { n: minutes }) : t('{n} h ago', { n: Math.floor(minutes / 60) });
}
/** For the middle of a sentence. */
export const agoInText = (ms: number) => agoText(ms).toLowerCase();
