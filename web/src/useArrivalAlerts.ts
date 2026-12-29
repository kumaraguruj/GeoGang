import { useCallback, useEffect, useRef, useState } from 'react';
import type { GroupState } from '../../shared/protocol.ts';

export interface ArrivalAlert { id: string; userId: string; stopName: string; at: number }
const SHOW_MS = 15_000;

let audio: AudioContext | null = null;
/** Browsers only allow sound after a tap, so get ready on the first one. */
function unlockSound(): void {
  try { audio ??= new AudioContext(); void audio.resume(); } catch { /* Alerts still show and vibrate. */ }
}
function chime(): void {
  if (audio?.state !== 'running') return;
  [660, 880].forEach((pitch, i) => {
    const start = audio!.currentTime + i * 0.18;
    const [tone, volume] = [audio!.createOscillator(), audio!.createGain()];
    tone.frequency.value = pitch;
    volume.gain.setValueAtTime(0.0001, start);
    volume.gain.exponentialRampToValueAtTime(0.25, start + 0.02);
    volume.gain.exponentialRampToValueAtTime(0.0001, start + 0.35);
    tone.connect(volume).connect(audio!.destination);
    tone.start(start);
    tone.stop(start + 0.4);
  });
}

/** Alerts once per arrival on this phone, including those that happened while the page was closed. */
export function useArrivalAlerts(group: GroupState) {
  const key = `geogang.arrivals.${group.id}`;
  const seen = useRef<Set<string> | null>(null);
  const [alerts, setAlerts] = useState<ArrivalAlert[]>([]);
  const dismiss = useCallback((id: string) => setAlerts((now) => now.filter((a) => a.id !== id)), []);

  useEffect(() => {
    window.addEventListener('pointerdown', unlockSound);
    return () => window.removeEventListener('pointerdown', unlockSound);
  }, []);

  useEffect(() => {
    const all: ArrivalAlert[] = group.stops.flatMap((stop) =>
      stop.arrivals.map(({ userId, at }) => ({ id: `${stop.id}|${userId}|${at}`, userId, stopName: stop.name, at })));
    if (!seen.current) {
      let saved: string[] | null = null;
      try { saved = JSON.parse(localStorage.getItem(key) ?? 'null') as string[] | null; } catch { /* Start fresh. */ }
      // On the first visit to a group, what already happened isn't news.
      seen.current = new Set(Array.isArray(saved) ? saved : all.map((a) => a.id));
    }
    const fresh = all.filter((a) => !seen.current!.has(a.id)).sort((a, b) => a.at - b.at);
    seen.current = new Set(all.map((a) => a.id));
    try { localStorage.setItem(key, JSON.stringify([...seen.current])); } catch { /* Alerts may repeat after a reload. */ }
    if (!fresh.length) return;
    setAlerts((now) => [...now, ...fresh].slice(-3));
    chime();
    navigator.vibrate?.([200, 100, 200]);
    setTimeout(() => setAlerts((now) => now.filter((a) => !fresh.some((f) => f.id === a.id))), SHOW_MS);
  }, [group, key]);

  return { alerts, dismiss };
}
