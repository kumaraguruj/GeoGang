import type { FeatureCollection } from 'geojson';
import { LngLatBounds, Map as MapLibre, Marker, setWorkerUrl, type GeoJSONSource } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import { useEffect, useRef, useState } from 'react';
import type { Position } from '../../shared/protocol.ts';

setWorkerUrl(workerUrl);

export interface Pin { id: string; name: string; initial: string; color: string; stale: boolean; position: Position }

/** A circle of `position.accuracy` metres as a GeoJSON polygon. */
function accuracyArea(position: Position | null): FeatureCollection {
  if (!position) return { type: 'FeatureCollection', features: [] };
  const dLat = position.accuracy / 111_320;
  const dLng = dLat / Math.max(0.01, Math.cos((position.lat * Math.PI) / 180));
  const ring = Array.from({ length: 49 }, (_, i) => {
    const angle = (i / 48) * 2 * Math.PI;
    return [position.lng + dLng * Math.cos(angle), position.lat + dLat * Math.sin(angle)];
  });
  return { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring] } }] };
}

interface Props {
  styleUrl: string; pins: Pin[]; youId: string; selectedId: string | null; onSelect: (id: string) => void;
}

export function MapView({ styleUrl, pins, youId, selectedId, onSelect }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibre | null>(null);
  const markers = useRef(new Map<string, { marker: Marker; button: HTMLButtonElement }>());
  const select = useRef(onSelect);
  const fitted = useRef(false);
  const [loaded, setLoaded] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  select.current = onSelect;

  const fitAll = () => {
    const map = mapRef.current;
    if (!map || !pins.length) return;
    const bounds = new LngLatBounds();
    // Clears the header and a pin's height, but leaves room on short screens.
    const top = Math.min(140, map.getContainer().clientHeight * 0.4);
    for (const { position } of pins) bounds.extend([position.lng, position.lat]);
    const animate = fitted.current && !matchMedia('(prefers-reduced-motion: reduce)').matches;
    map.fitBounds(bounds, { padding: { top, bottom: 50, left: 50, right: 50 }, maxZoom: 16, animate, maxDuration: 1_500 });
    fitted.current = true;
  };

  useEffect(() => {
    let map: MapLibre;
    try {
      map = new MapLibre({ container: box.current!, style: styleUrl, center: [78.9, 21.5], zoom: 3.5, attributionControl: { compact: true } });
    } catch {
      setProblem('This browser can’t draw the map. The list below still works.');
      return;
    }
    mapRef.current = map;
    const placed = markers.current;
    map.on('load', () => {
      map.addSource('accuracy', { type: 'geojson', data: accuracyArea(null) });
      map.addLayer({ id: 'accuracy', type: 'fill', source: 'accuracy', paint: { 'fill-color': '#2B3AF0', 'fill-opacity': 0.16 } });
      setLoaded(true);
      setProblem(null);
    });
    map.on('error', () => { if (!map.isStyleLoaded()) setProblem('The map background didn’t load. Positions are still live.'); });
    const resize = new ResizeObserver(() => map.resize());
    resize.observe(box.current!);
    return () => { resize.disconnect(); placed.clear(); mapRef.current = null; map.remove(); };
  }, [styleUrl]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    for (const pin of pins) {
      let entry = markers.current.get(pin.id);
      if (!entry) {
        const button = document.createElement('button');
        button.className = 'pin';
        button.append(document.createElement('span'));
        button.addEventListener('click', (event) => { event.stopPropagation(); select.current(pin.id); });
        entry = { button, marker: new Marker({ element: button, anchor: 'bottom' }).setLngLat([pin.position.lng, pin.position.lat]).addTo(map) };
        markers.current.set(pin.id, entry);
      }
      const { button, marker } = entry;
      marker.setLngLat([pin.position.lng, pin.position.lat]);
      button.firstElementChild!.textContent = pin.initial;
      button.ariaLabel = `Show ${pin.name}`;
      button.style.setProperty('--pin', pin.color);
      button.classList.toggle('stale', pin.stale);
      button.classList.toggle('selected', pin.id === selectedId);
    }
    for (const [id, { marker }] of markers.current) {
      if (!pins.some((pin) => pin.id === id)) { marker.remove(); markers.current.delete(id); }
    }
    if (!fitted.current && pins.length) fitAll();
  });

  const you = pins.find((pin) => pin.id === youId)?.position ?? null;
  useEffect(() => {
    if (loaded) mapRef.current?.getSource<GeoJSONSource>('accuracy')?.setData(accuracyArea(you));
  }, [loaded, you]);

  // When you start sharing, bring yourself and everyone else into view.
  const placed = you !== null;
  useEffect(() => {
    if (placed) fitAll();
  }, [placed]);

  useEffect(() => {
    const pin = pins.find((p) => p.id === selectedId);
    const map = mapRef.current;
    if (pin && map) map.easeTo({ center: [pin.position.lng, pin.position.lat], zoom: Math.max(map.getZoom(), 14) });
    // Only when the choice changes: following every update would fight someone panning the map.
  }, [selectedId]);

  return (
    <div className="map">
      <div ref={box} className="map-canvas" />
      {problem && <p className="map-note" role="status">{problem}</p>}
      {pins.length > 0 && <button className="fit" onClick={fitAll}>Fit everyone</button>}
    </div>
  );
}
