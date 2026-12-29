import type { Position } from '../../shared/protocol.ts';

const COLORS = ['#C2185B', '#B24A00', '#7B2CBF', '#00695C', '#8A1C1C', '#455A00', '#5D4037', '#00618A'];
export const YOU_COLOR = '#2B3AF0';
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

export function metersBetween(a: Position, b: Position): number {
  const rad = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * rad) / 2) ** 2
    + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lng - a.lng) * rad) / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function distanceText(meters: number): string {
  if (meters < 1_000) return `${Math.round(meters / 10) * 10} m`;
  return `${(meters / 1_000).toFixed(meters < 10_000 ? 1 : 0)} km`;
}

export function agoText(ms: number): string {
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 1) return 'Just now';
  return minutes < 60 ? `${minutes} min ago` : `${Math.floor(minutes / 60)} h ago`;
}
