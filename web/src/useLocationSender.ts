import { useCallback, useEffect, useRef, useState } from 'react';
import { batteryPercent } from './battery.ts';
import { advance, loadTrip, newTrip, saveTrip, totals } from './trip.ts';
import { HEARTBEAT_MS, SEND_INTERVAL_MS, type PositionMessage } from '../../shared/protocol.ts';

export type LocationProblem = 'denied' | 'unavailable' | null;

/**
 * Watches this phone's position while `watching` or `sharing`, and sends the newest one every few seconds while `sharing`.
 * One watch does both jobs: a second watch in the same page can wait a long time for its first position.
 */
export function useLocationSender(groupId: string, watching: boolean, sharing: boolean, send: (message: PositionMessage) => boolean) {
  const active = watching || sharing;
  const [here, setHere] = useState<PositionMessage | null>(null);
  const trip = useRef(loadTrip(groupId));
  const [tripTotals, setTripTotals] = useState(() => trip.current && totals(trip.current));
  const resetTrip = useCallback(() => {
    trip.current = newTrip(Date.now());
    saveTrip(groupId, trip.current);
    setTripTotals(totals(trip.current));
    flushNow.current(true);
  }, [groupId]);
  const isSharing = useRef(sharing);
  const flushNow = useRef<(first: boolean) => void>(() => undefined);
  const [problem, setProblem] = useState<LocationProblem>(null);

  useEffect(() => {
    if (!active) { setProblem(null); setHere(null); return; }
    if (!('geolocation' in navigator)) { setProblem('unavailable'); return; }
    let latest: PositionMessage | null = null;
    let sent: PositionMessage | null = null;
    let sentAt = 0;
    let watch: number | null = null;
    let lock: WakeLockSentinel | null = null;
    let ended = false;

    const flush = () => {
      if (!latest || !isSharing.current || document.visibilityState !== 'visible') return;
      if (Date.now() - sentAt < (latest === sent ? HEARTBEAT_MS : SEND_INTERVAL_MS)) return;
      const battery = batteryPercent();
      if (send({ ...latest, ...(battery === undefined ? {} : { battery }), ...(trip.current ? { trip: totals(trip.current) } : {}) })) { sent = latest; sentAt = Date.now(); }
    };
    const start = () => {
      if (watch !== null) navigator.geolocation.clearWatch(watch);
      watch = navigator.geolocation.watchPosition(({ coords }) => {
        setProblem(null);
        latest = { type: 'position', lat: coords.latitude, lng: coords.longitude, accuracy: coords.accuracy };
        setHere(latest);
        if (isSharing.current) {
          trip.current = advance(trip.current, latest, Date.now());
          saveTrip(groupId, trip.current);
          setTripTotals(totals(trip.current));
        }
        flush();
      }, (error) => {
        if (error.code === error.PERMISSION_DENIED) { latest = null; setHere(null); setProblem('denied'); } else setProblem('unavailable');
      }, { enableHighAccuracy: true, maximumAge: 5_000, timeout: 30_000 });
      // The browser stops location when the screen locks, so keep it on while sharing.
      navigator.wakeLock?.request('screen').then((held) => {
        if (ended) void held.release(); else lock = held;
      }, () => undefined);
    };
    const wake = () => {
      if (document.visibilityState !== 'visible') return;
      latest = null;
      start();
    };

    flushNow.current = (first) => { if (first) { sent = null; sentAt = 0; } flush(); };
    start();
    const timer = setInterval(flush, 1_000);
    document.addEventListener('visibilitychange', wake);
    return () => {
      ended = true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', wake);
      if (watch !== null) navigator.geolocation.clearWatch(watch);
      void lock?.release();
    };
  }, [active, send, groupId]);

  useEffect(() => {
    isSharing.current = sharing;
    if (sharing) flushNow.current(true);
  }, [sharing]);

  return { problem, here, trip: tripTotals, resetTrip };
}
