import { expect, test } from 'vitest';
import { durationText, tripDistanceText } from '../web/src/format.ts';
import { advance, totals, type SavedTrip } from '../web/src/trip.ts';

const METER = 1 / 111_195;
/** One reading per second for `seconds`, moving north at `speed`, with GPS wander. */
function go(start: { trip: SavedTrip | null; now: number; north: number }, seconds: number, speed: number, accuracy = 8) {
  let { trip, now, north } = start;
  for (let i = 0; i < seconds; i++) {
    now += 1_000;
    north += speed;
    const wander = Math.sin(i * 1.7) * accuracy * 0.6;
    trip = advance(trip, { lat: 9.4 + (north + wander) * METER, lng: 77.07 + wander * METER, accuracy }, now);
  }
  return { trip: trip!, now, north };
}
const begin = { trip: null, now: 1_000_000, north: 0 };

test('a walk adds up to its real length, and a rest adds time but no distance', () => {
  const walked = go(begin, 3_600, 1.2);
  const first = totals(walked.trip);
  expect(Math.abs(first.meters - 4_320) / 4_320).toBeLessThan(0.05);
  expect(first.movingSeconds).toBeGreaterThan(3_400);
  const after = totals(go(walked, 1_800, 0).trip);
  expect(after.meters - first.meters).toBeLessThan(30);
  expect(after.seconds - first.seconds).toBe(1_800);
  expect(after.movingSeconds - first.movingSeconds).toBeLessThan(120);
});

test('vague positions and wild jumps add nothing', () => {
  const walked = go(begin, 600, 1.2);
  const { meters } = walked.trip;
  expect(advance(walked.trip, { lat: 9.6, lng: 77.07, accuracy: 900 }, walked.now + 1_000).meters).toBe(meters);
  const jumped = advance(walked.trip, { lat: 9.6, lng: 77.07, accuracy: 8 }, walked.now + 1_000);
  expect(jumped.meters).toBe(meters);
  expect(go({ ...walked, trip: jumped }, 600, 1.2).trip.meters - meters).toBeLessThan(760);
});

test('a wrong first position is dropped after a few readings', () => {
  const wrong = advance(null, { lat: 20, lng: 77.07, accuracy: 5 }, 1_000_000);
  const { meters } = go({ trip: wrong, now: 1_000_000, north: 0 }, 1_000, 1.2).trip;
  expect(meters).toBeGreaterThan(1_100);
  expect(meters).toBeLessThan(1_260);
});

test('a closed page counts as a straight line, and a new day starts a new trip', () => {
  const walked = go(begin, 60, 1.2);
  const later = advance(walked.trip, { lat: 9.4 + (walked.north + 1_000) * METER, lng: 77.07, accuracy: 8 }, walked.now + 20 * 60_000);
  expect(later.meters - walked.trip.meters).toBeGreaterThan(950);
  const nextDay = advance(later, { lat: 9.5, lng: 77.07, accuracy: 8 }, later.updatedAt + 7 * 3_600_000);
  expect(totals(nextDay)).toEqual({ meters: 0, seconds: 0, movingSeconds: 0 });
});

test('trip totals read naturally', () => {
  expect([durationText(20), durationText(59 * 60), durationText(7_800), durationText(7_200)]).toEqual(['under 1 min', '59 min', '2 h 10 min', '2 h']);
  expect([tripDistanceText(640), tripDistanceText(5_240), tripDistanceText(42_440)]).toEqual(['640 m', '5.2 km', '42.4 km']);
});
