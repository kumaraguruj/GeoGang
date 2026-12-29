export interface Point { lat: number; lng: number }

const EARTH_METERS = 6_371_000;
const RAD = Math.PI / 180;

export function metersBetween(a: Point, b: Point): number {
  const h = Math.sin(((b.lat - a.lat) * RAD) / 2) ** 2
    + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(((b.lng - a.lng) * RAD) / 2) ** 2;
  return 2 * EARTH_METERS * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Shortest distance from `target` to the straight line walked from `from` to `to`. Flat-earth maths, fine at city scale. */
export function metersToPath(target: Point, from: Point, to: Point): number {
  const wrap = (degrees: number) => ((degrees + 540) % 360) - 180;
  const flat = (p: Point) => ({
    x: wrap(p.lng - target.lng) * RAD * EARTH_METERS * Math.cos(target.lat * RAD), y: (p.lat - target.lat) * RAD * EARTH_METERS,
  });
  const a = flat(from);
  const b = flat(to);
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const length = dx * dx + dy * dy;
  const along = length ? Math.max(0, Math.min(1, -(a.x * dx + a.y * dy) / length)) : 0;
  return Math.hypot(a.x + along * dx, a.y + along * dy);
}
