import { metersBetween } from '../../shared/geo.ts';
import type { Trip } from '../../shared/protocol.ts';

interface Fix { lat: number; lng: number; accuracy: number }
/** Kept on the phone that is moving, so it goes on counting without a signal. Times are by this phone's clock. */
export interface SavedTrip { startedAt: number; updatedAt: number; meters: number; movingMs: number; last: (Fix & { at: number }) | null; jumps: number }

/** After a gap this long, the next move starts a new trip. */
const NEW_TRIP_MS = 6 * 3_600_000;
/** Positions vaguer than this say too little about movement. */
const MAX_ACCURACY = 50;
const MIN_STEP = 15;
const MAX_SPEED = 70;
/** Meters per second. Slower than this over a step counts as a rest. */
const MIN_SPEED = 0.3;

export const newTrip = (now: number): SavedTrip => ({ startedAt: now, updatedAt: now, meters: 0, movingMs: 0, last: null, jumps: 0 });

/**
 * Adds one position. GPS wanders by its accuracy even at rest, so a step counts only once it is longer than that,
 * measured from the last counted point: slow walking still adds up, and standing still doesn't.
 */
export function advance(before: SavedTrip | null, fix: Fix, now: number): SavedTrip {
  const trip = { ...(before && now - before.updatedAt < NEW_TRIP_MS ? before : newTrip(now)), updatedAt: now };
  if (fix.accuracy > MAX_ACCURACY) return trip;
  const last = { lat: fix.lat, lng: fix.lng, accuracy: fix.accuracy, at: now };
  if (!trip.last) return { ...trip, last };
  const step = metersBetween(trip.last, fix);
  if (step < Math.max(MIN_STEP, fix.accuracy + trip.last.accuracy)) return { ...trip, jumps: 0 };
  const ms = now - trip.last.at;
  if (step / Math.max(1, ms / 1_000) > MAX_SPEED) {
    // One wild reading is ignored. Several in a row mean the earlier point was the wrong one.
    return trip.jumps < 2 ? { ...trip, jumps: trip.jumps + 1 } : { ...trip, last, jumps: 0 };
  }
  return { ...trip, meters: trip.meters + step, movingMs: trip.movingMs + (step / (ms / 1_000) >= MIN_SPEED ? ms : 0), last, jumps: 0 };
}

export const totals = (trip: SavedTrip): Trip => ({
  meters: Math.round(trip.meters), seconds: Math.round((trip.updatedAt - trip.startedAt) / 1_000), movingSeconds: Math.round(trip.movingMs / 1_000),
});

// "geogang.saved." is cleared on sign-out.
const key = (groupId: string) => `geogang.saved.trip.${groupId}`;
export function loadTrip(groupId: string): SavedTrip | null {
  try { return JSON.parse(localStorage.getItem(key(groupId)) ?? 'null') as SavedTrip | null; } catch { return null; }
}
export function saveTrip(groupId: string, trip: SavedTrip): void {
  try { localStorage.setItem(key(groupId), JSON.stringify(trip)); } catch { /* It then lasts until the page closes. */ }
}
