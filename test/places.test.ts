import { expect, test } from 'vitest';
import { toPlaces } from '../web/src/places.ts';

const at = (name: string | undefined, lng: number, lat: number, more: object = {}) =>
  ({ geometry: { coordinates: [lng, lat] as [number, number] }, properties: { ...(name ? { name } : {}), country: 'India', state: 'Kerala', ...more } });

test('suggestions are short, distinct and limited', () => {
  const places = toPlaces([
    at('Nilakkal Parking Lot', 77.013, 9.392, { osm_value: 'parking', county: 'Konni' }),
    at('Nilakkal Parking Lot', 77.013, 9.389, { osm_value: 'parking', county: 'Konni' }),
    at('Pamba', 77.068, 9.416, { osm_value: 'village' }),
    at('Pamba', 77.168, 9.381, { osm_value: 'reservoir' }),
    at(undefined, 77, 9, { street: 'Temple Road', housenumber: '4', osm_value: 'yes' }),
    at(undefined, 77, 9),
    ...['A', 'B', 'C'].map((name) => at(name, 70, 9)),
  ]);
  expect(places).toHaveLength(5);
  expect(places.slice(0, 4).map((p) => [p.title, p.detail])).toEqual([
    ['Nilakkal Parking Lot', 'Parking, Konni, Kerala'], ['Pamba', 'Village, Kerala'], ['Pamba', 'Reservoir, Kerala'], ['4 Temple Road', 'Kerala'],
  ]);
  expect(places[1]).toMatchObject({ lat: 9.416, lng: 77.068 });
});

test('far-off namesakes show only when nothing is closer', () => {
  const found = [at('Pambak', 45.6, 40.4), at('Pamba', 77.068, 9.416)];
  const chennai = { lat: 13.1, lng: 80.3 };
  expect(toPlaces(found, chennai).map((p) => p.title)).toEqual(['Pamba']);
  expect(toPlaces(found.slice(0, 1), chennai).map((p) => p.title)).toEqual(['Pambak']);
  expect(toPlaces(found)).toHaveLength(2);
});
