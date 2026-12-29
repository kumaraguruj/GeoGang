import { useEffect, useState } from 'react';
import { HEARTBEAT_MS, SEND_INTERVAL_MS, type PositionMessage } from '../../shared/protocol.ts';

export type LocationProblem = 'denied' | 'unavailable' | null;

/** While `active`, watches this phone's position and sends the newest one every few seconds. */
export function useLocationSender(active: boolean, send: (message: PositionMessage) => boolean): LocationProblem {
  const [problem, setProblem] = useState<LocationProblem>(null);

  useEffect(() => {
    if (!active) { setProblem(null); return; }
    if (!('geolocation' in navigator)) { setProblem('unavailable'); return; }
    let latest: PositionMessage | null = null;
    let sent: PositionMessage | null = null;
    let sentAt = 0;
    let watch: number | null = null;
    let lock: WakeLockSentinel | null = null;
    let ended = false;

    const flush = () => {
      if (!latest || document.visibilityState !== 'visible') return;
      if (Date.now() - sentAt < (latest === sent ? HEARTBEAT_MS : SEND_INTERVAL_MS)) return;
      if (send(latest)) { sent = latest; sentAt = Date.now(); }
    };
    const start = () => {
      if (watch !== null) navigator.geolocation.clearWatch(watch);
      watch = navigator.geolocation.watchPosition(({ coords }) => {
        setProblem(null);
        latest = { type: 'position', lat: coords.latitude, lng: coords.longitude, accuracy: coords.accuracy };
        flush();
      }, (error) => {
        if (error.code === error.PERMISSION_DENIED) { latest = null; setProblem('denied'); } else setProblem('unavailable');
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
  }, [active, send]);

  return problem;
}
