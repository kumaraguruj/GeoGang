import { PLACE_SEARCH_ORIGIN } from '../../shared/constants.ts';
import { metersBetween, type Point } from '../../shared/geo.ts';

export interface Place extends Point { title: string; detail: string }
interface Feature {
  geometry: { coordinates: [number, number] };
  properties: Partial<Record<'name' | 'housenumber' | 'street' | 'osm_value' | 'city' | 'county' | 'state' | 'country', string>>;
}

export const MIN_SEARCH = 3;
const MAX_RESULTS = 5;
const FAR_METERS = 1_500_000;
const cache = new Map<string, Place[]>();

/** Turns search results into short, distinct suggestions. */
export function toPlaces(features: Feature[], near: Point | null = null): Place[] {
  const places: Place[] = [];
  for (const { geometry, properties: p } of features) {
    const title = p.name ?? [p.housenumber, p.street].filter(Boolean).join(' ');
    const [lng, lat] = geometry.coordinates;
    if (!title || !Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    // Map data often holds one place twice, as a point and as an outline.
    if (places.some((other) => other.title === title && metersBetween(other, { lat, lng }) < 500)) continue;
    const kind = p.osm_value && p.osm_value !== 'yes' ? p.osm_value.replaceAll('_', ' ') : '';
    const parts = [kind && kind[0]!.toUpperCase() + kind.slice(1), p.city ?? p.county, p.state ?? p.country];
    places.push({ title, detail: [...new Set(parts)].filter((part) => part && part !== title).join(', '), lat, lng });
  }
  // A same-named village on another continent is only noise when there are matches closer by.
  const closer = near ? places.filter((place) => metersBetween(near, place) < FAR_METERS) : [];
  return (closer.length ? closer : places).slice(0, MAX_RESULTS);
}

export async function searchPlaces(text: string, near: Point | null, signal: AbortSignal): Promise<Place[]> {
  const query = new URLSearchParams({ q: text, limit: String(MAX_RESULTS * 2), lang: 'en' });
  if (near) {
    // Rounded to about 10 km: enough to put nearby places first without giving away a position.
    query.set('lat', near.lat.toFixed(1));
    query.set('lon', near.lng.toFixed(1));
  }
  const key = query.toString();
  const known = cache.get(key);
  if (known) return known;
  const response = await fetch(`${PLACE_SEARCH_ORIGIN}/api/?${key}`, { signal, referrerPolicy: 'origin' });
  if (!response.ok) throw new Error(`Search answered ${response.status}`);
  const places = toPlaces(((await response.json()) as { features?: Feature[] }).features ?? [], near);
  cache.set(key, places);
  return places;
}
