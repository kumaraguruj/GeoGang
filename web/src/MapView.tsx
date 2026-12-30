import type { FeatureCollection } from 'geojson';
import { LngLatBounds, Map as MapLibre, Marker, setWorkerUrl, type GeoJSONSource } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type RefObject } from 'react';
import type { Point } from '../../shared/geo.ts';
import type { Position, Stop } from '../../shared/protocol.ts';

import { t } from './i18n.tsx';
import type { Phrase } from './strings/index.ts';
import { Icon } from './Icon.tsx';
import { useDark } from './useDark.ts';

setWorkerUrl(workerUrl);

/** Must match the side-by-side rule in styles.css. */
const sideBySide = matchMedia('(min-width: 800px), (min-width: 560px) and (max-height: 520px)');
const onSideChange = (changed: () => void) => { sideBySide.addEventListener('change', changed); return () => sideBySide.removeEventListener('change', changed); };
const useBeside = () => useSyncExternalStore(onSideChange, () => sideBySide.matches);

export interface Pin { id: string; name: string; initial: string; color: string; stale: boolean; sos: boolean; position: Position }

interface Circle { lat: number; lng: number; meters: number }

/** Circles measured in metres, as GeoJSON polygons. */
function circles(list: Circle[]): FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: list.map(({ lat, lng, meters }) => {
      const dLat = meters / 111_320;
      const dLng = dLat / Math.max(0.01, Math.cos((lat * Math.PI) / 180));
      const ring = Array.from({ length: 49 }, (_, i) => {
        const angle = (i / 48) * 2 * Math.PI;
        return [lng + dLng * Math.cos(angle), lat + dLat * Math.sin(angle)];
      });
      return { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring] } };
    }),
  };
}

function stopMarker(name: string): HTMLButtonElement {
  const button = document.createElement('button');
  button.className = 'stop-pin';
  const label = document.createElement('span');
  label.textContent = name;
  button.append(label);
  return button;
}

interface Props {
  styleUrl: string; pins: Pin[]; stops: Stop[]; youId: string; selectedId: string | null;
  onSelectPerson: (id: string) => void; onSelectStop: (id: string) => void;
  /** While a stop is being placed: how close counts as reaching it. */
  placing: number | null;
  /** Lets the parent read the middle of the map. */
  centre: RefObject<() => Point | null>;
  /** Lets the parent move the map to a place. */
  goTo: RefObject<(point: Point) => void>;
  /** The list panel's size, so the map can keep its middle clear of it. */
  panel: { width: number; height: number };
  /** Height taken by the SOS strips at the top. */
  covered: number;
}

export function MapView({ styleUrl, pins, stops, youId, selectedId, onSelectPerson, onSelectStop, placing, centre, goTo, panel, covered }: Props) {
  const dark = useDark();
  // The default map has a night version. A custom style is used as it is.
  const style = dark ? styleUrl.replace(/\/styles\/liberty$/, '/styles/fiord') : styleUrl;
  const beside = useBeside();
  const lastView = useRef<{ center: [number, number]; zoom: number }>({ center: [78.9, 21.5], zoom: 3.5 });
  const box = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibre | null>(null);
  const markers = useRef(new Map<string, { marker: Marker; button: HTMLButtonElement }>());
  const stopMarkers = useRef(new Map<string, { marker: Marker; button: HTMLButtonElement }>());
  const select = useRef({ person: onSelectPerson, stop: onSelectStop });
  const fitted = useRef(false);
  const [loaded, setLoaded] = useState(false);
  const [problem, setProblem] = useState<Phrase | null>(null);
  select.current = { person: onSelectPerson, stop: onSelectStop };
  centre.current = () => {
    const middle = mapRef.current?.getCenter().wrap();
    return middle ? { lat: middle.lat, lng: middle.lng } : null;
  };
  // A jump, not a flight: the place may be hundreds of kilometres away.
  goTo.current = ({ lat, lng }) => mapRef.current?.jumpTo({ center: [lng, lat], zoom: 15 });

  /** Until the panel has a size, there is no telling which part of the map is free. */
  const measured = panel.height > 0;
  const fitAll = () => {
    const map = mapRef.current;
    if (!map || !measured || !(pins.length || stops.length)) return;
    const bounds = new LngLatBounds();
    // Clears the header and a pin's height, but leaves room on short screens.
    const free = map.getContainer().clientHeight - inset.bottom;
    const top = covered ? Math.min(64, Math.max(0, free - covered) * 0.4) : Math.min(beside ? 90 : 150, free * 0.4);
    for (const { position } of pins) bounds.extend([position.lng, position.lat]);
    for (const stop of stops) bounds.extend([stop.lng, stop.lat]);
    const animate = fitted.current && !matchMedia('(prefers-reduced-motion: reduce)').matches;
    map.fitBounds(bounds, { padding: { top, bottom: Math.min(56, free * 0.2), left: 56, right: 72 }, maxZoom: 16, animate, maxDuration: 1_500 });
    fitted.current = true;
  };

  useEffect(() => {
    let map: MapLibre;
    try {
      map = new MapLibre({ container: box.current!, style, ...lastView.current, attributionControl: { compact: true } });
    } catch {
      setProblem('This browser can’t draw the map. The list below still works.');
      return;
    }
    mapRef.current = map;
    setLoaded(false);
    map.on('moveend', () => { const { lng, lat } = map.getCenter(); lastView.current = { center: [lng, lat], zoom: map.getZoom() }; });
    const placed = [markers.current, stopMarkers.current];
    map.on('load', () => {
      map.addSource('stops', { type: 'geojson', data: circles([]) });
      map.addLayer({ id: 'stops', type: 'fill', source: 'stops', paint: { 'fill-color': '#FFB800', 'fill-opacity': 0.22 } });
      map.addLayer({ id: 'stops-edge', type: 'line', source: 'stops', paint: { 'line-color': '#8A5A00', 'line-width': 1.5, 'line-dasharray': [3, 2] } });
      map.addSource('accuracy', { type: 'geojson', data: circles([]) });
      map.addLayer({ id: 'accuracy', type: 'fill', source: 'accuracy', paint: { 'fill-color': '#2B3AF0', 'fill-opacity': 0.16 } });
      setLoaded(true);
      setProblem(null);
    });
    map.on('error', () => { if (!map.isStyleLoaded()) setProblem('The map background didn’t load. Positions are still live.'); });
    const resize = new ResizeObserver(() => map.resize());
    resize.observe(box.current!);
    return () => { resize.disconnect(); for (const kind of placed) kind.clear(); mapRef.current = null; map.remove(); };
  }, [style]);

  // Keep the middle of the map in the part that nothing covers.
  const inset = beside ? { left: panel.width + 12, bottom: 0 } : { left: 0, bottom: Math.min(panel.height, (box.current?.clientHeight ?? 0) * 0.62) };
  useEffect(() => { mapRef.current?.setPadding({ top: covered, right: 0, ...inset }); }, [style, inset.left, inset.bottom, covered]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    // Someone who has just appeared off-screen should be brought into view, once.
    let hidden = false;
    for (const pin of pins) {
      let entry = markers.current.get(pin.id);
      if (!entry) {
        const button = document.createElement('button');
        button.className = 'pin';
        button.append(document.createElement('span'));
        button.addEventListener('click', (event) => { event.stopPropagation(); select.current.person(pin.id); });
        entry = { button, marker: new Marker({ element: button, anchor: 'bottom' }).setLngLat([pin.position.lng, pin.position.lat]).addTo(map) };
        markers.current.set(pin.id, entry);
        if (fitted.current && placing === null && !map.getBounds().contains([pin.position.lng, pin.position.lat])) hidden = true;
      }
      const { button, marker } = entry;
      marker.setLngLat([pin.position.lng, pin.position.lat]);
      button.firstElementChild!.textContent = pin.initial;
      button.ariaLabel = `${t('Show {name}', { name: pin.name })}${pin.sos ? ', SOS' : ''}`;
      button.style.setProperty('--pin', pin.color);
      button.classList.toggle('stale', pin.stale);
      button.classList.toggle('calling', pin.sos);
      button.classList.toggle('selected', pin.id === selectedId);
    }
    for (const [id, { marker }] of markers.current) {
      if (!pins.some((pin) => pin.id === id)) { marker.remove(); markers.current.delete(id); }
    }
    for (const stop of stops) {
      let entry = stopMarkers.current.get(stop.id);
      if (!entry) {
        const button = stopMarker(stop.name);
        button.addEventListener('click', (event) => { event.stopPropagation(); select.current.stop(stop.id); });
        entry = { button, marker: new Marker({ element: button, anchor: 'top' }).setLngLat([stop.lng, stop.lat]).addTo(map) };
        stopMarkers.current.set(stop.id, entry);
      }
      entry.button.ariaLabel = `Show stop ${stop.name}`;
      entry.button.classList.toggle('done', stop.arrivals.length > 0);
      entry.button.classList.toggle('selected', stop.id === selectedId);
    }
    for (const [id, { marker }] of stopMarkers.current) {
      if (!stops.some((stop) => stop.id === id)) { marker.remove(); stopMarkers.current.delete(id); }
    }
    if (hidden || (!fitted.current && (pins.length || stops.length))) fitAll();
  });

  const you = pins.find((pin) => pin.id === youId)?.position ?? null;
  useEffect(() => {
    if (loaded) mapRef.current?.getSource<GeoJSONSource>('accuracy')?.setData(circles(you ? [{ ...you, meters: you.accuracy }] : []));
  }, [loaded, you]);

  useEffect(() => {
    const map = mapRef.current;
    if (!loaded || !map) return;
    const draw = () => {
      const list = stops.map((stop) => ({ lat: stop.lat, lng: stop.lng, meters: stop.radius }));
      const middle = map.getCenter();
      if (placing !== null) list.push({ lat: middle.lat, lng: middle.lng, meters: placing });
      map.getSource<GeoJSONSource>('stops')?.setData(circles(list));
    };
    draw();
    if (placing === null) return;
    map.on('move', draw);
    return () => { map.off('move', draw); };
  }, [loaded, stops, placing]);

  // A 500 m circle is pointless on a map of all India, so start close enough to aim.
  const aiming = placing !== null;
  useEffect(() => {
    const map = mapRef.current;
    if (aiming && map && map.getZoom() < 13) map.easeTo({ zoom: 13, ...(you ? { center: [you.lng, you.lat] as [number, number] } : {}) });
  }, [aiming]);

  useEffect(() => { if (measured && !fitted.current) fitAll(); }, [measured]);

  // When you start sharing, bring yourself and everyone else into view.
  const placed = you !== null;
  useEffect(() => {
    if (placed) fitAll();
  }, [placed]);

  useEffect(() => {
    const target: Point | undefined = pins.find((p) => p.id === selectedId)?.position ?? stops.find((s) => s.id === selectedId);
    const map = mapRef.current;
    if (target && map) map.easeTo({ center: [target.lng, target.lat], zoom: Math.max(map.getZoom(), 14) });
    // Only when the choice changes: following every update would fight someone panning the map.
  }, [selectedId]);

  return (
    <div className="map" style={{ '--left': `${inset.left}px`, '--bottom': `${inset.bottom}px` } as CSSProperties}>
      <div ref={box} className="map-canvas" />
      {problem && <p className="map-note" role="status">{t(problem)}</p>}
      {aiming && (
        <div className="aim" aria-hidden="true">
          <svg width="44" height="54" viewBox="0 0 44 54"><path d="M22 53L14 40h16z" fill="#14162B" /><rect x="2" y="2" width="40" height="40" rx="12" fill="#FFD45C" stroke="#14162B" strokeWidth="3" /><path d="M15 33V12h15l-4 5.500 4 5.500H15" fill="#14162B" stroke="#14162B" strokeWidth="2.500" strokeLinecap="round" strokeLinejoin="round" /></svg>
        </div>
      )}
      {!aiming && (
        <div className="tools">
          {you && <button className="round" aria-label={t('Go to my location')} title={t('Go to my location')} onClick={() => mapRef.current?.easeTo({ center: [you.lng, you.lat], zoom: 16 })}><Icon name="locate" /></button>}
          {(pins.length > 0 || stops.length > 0) && <button className="round" aria-label={t('Fit everyone')} title={t('Fit everyone')} onClick={fitAll}><Icon name="fit" /></button>}
        </div>
      )}
    </div>
  );
}
