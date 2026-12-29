import { expect, test } from 'vitest';
import { metersBetween, metersToPath } from '../shared/geo.ts';
import { agoText, colorsFor, distanceText } from '../web/src/format.ts';

test('eight people get eight colours, in any order', () => {
  const ids = ['priya', 'arun', 'meena', 'karthik', 'divya', 'ravi', 'asha', 'you'];
  const colors = colorsFor(ids);
  expect(new Set(colors.values()).size).toBe(8);
  expect(colorsFor([...ids].reverse())).toEqual(colors);
  expect(colorsFor([...ids, 'ninth', 'tenth']).size).toBe(10);
});

test('the distance to a path catches passing by', () => {
  const stop = { lat: 13, lng: 80 };
  const [west, east] = [{ lat: 13.0003, lng: 79.99 }, { lat: 13.0003, lng: 80.01 }];
  expect(metersBetween(stop, west)).toBeGreaterThan(1_000);
  expect(metersToPath(stop, west, east)).toBeCloseTo(33.4, 0);
  expect(metersToPath(stop, west, west)).toBeCloseTo(metersBetween(stop, west), 0);
  expect(metersToPath({ lat: 0, lng: 180 }, { lat: 0, lng: 179.999 }, { lat: 0, lng: -179.999 })).toBeCloseTo(0, 0);
});

test('distances and ages read naturally', () => {
  const at = (lat: number, lng: number) => ({ lat, lng, accuracy: 5, updatedAt: 0 });
  // One degree of latitude is about 111.2 km.
  expect(metersBetween(at(13, 80), at(14, 80)) / 1_000).toBeCloseTo(111.2, 0);
  expect([distanceText(404), distanceText(1_140), distanceText(42_400)]).toEqual(['400 m', '1.1 km', '42 km']);
  expect([agoText(5_000), agoText(14 * 60_000), agoText(3 * 3_600_000)]).toEqual(['Just now', '14 min ago', '3 h ago']);
});
