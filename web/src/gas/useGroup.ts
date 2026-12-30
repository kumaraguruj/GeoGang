import { useCallback, useEffect, useRef, useState } from 'react';
import type { PositionMessage } from '../../../shared/protocol.ts';
import { ApiError } from '../api.ts';
import type { GroupView, useGroup as serverUseGroup } from '../useGroup.ts';
import { onChange, sync } from './api.ts';
import { forgetGroup, savedGroup, savedGroups, saveGroup } from './saved.ts';

const POLL_MS = 10_000;
const TIMEOUT_MS = 25_000;

/** Same shape as the WebSocket version. Apps Script can't push, so this asks every few seconds while the page is visible. */
export const useGroup: typeof serverUseGroup = (groupId) => {
  const [saved] = useState(() => savedGroup(groupId));
  const [view, setView] = useState<GroupView>(saved ? { status: 'ready', group: saved.group } : { status: 'loading' });
  /** False while the screen shows only what this phone saved earlier. */
  const [fresh, setFresh] = useState(false);
  /** By this phone's clock. */
  const [updatedAt, setUpdatedAt] = useState(saved?.updatedAt ?? 0);
  const [online, setOnline] = useState(true);
  const [clockOffset, setClockOffset] = useState(saved?.clockOffset ?? 0);
  const waiting = useRef<PositionMessage | null>(null);
  const sentOnce = useRef(false);
  const refresh = useRef<() => void>(() => undefined);

  useEffect(() => {
    let stopped = false;
    let busy = false;
    let again = false;
    let failures = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let request: AbortController | null = null;

    const run = async () => {
      clearTimeout(timer);
      if (stopped || document.visibilityState !== 'visible') return;
      if (busy) { again = true; return; }
      busy = true;
      again = false;
      const position = waiting.current;
      waiting.current = null;
      const controller = new AbortController();
      request = controller;
      const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);
      try {
        const message = await sync(groupId, position?.trip, position && { lat: position.lat, lng: position.lng, accuracy: position.accuracy, ...(position.battery === undefined ? {} : { battery: position.battery }) }, controller.signal);
        if (stopped) return;
        failures = 0;
        setOnline(true);
        // A change finished while this answer was on its way, so the next answer is the true one.
        if (!again) {
          if (message.type === 'state') {
            // So that the first position of the next share also goes out at once.
            if (message.group.shareUntil === 0) sentOnce.current = false;
            const at = Date.now();
            setClockOffset(message.now - at);
            setView({ status: 'ready', group: message.group });
            setFresh(true);
            setUpdatedAt(at);
            saveGroup({ group: message.group, updatedAt: at, clockOffset: message.now - at });
          }
          else if (message.type === 'pending') setView({ status: 'pending', groupName: message.groupName });
          else if (message.type === 'removed') { stopped = true; forgetGroup(groupId); savedGroups.set((savedGroups.get() ?? []).filter((g) => g.id !== groupId)); setView({ status: 'removed' }); }
        }
      } catch (error) {
        if (stopped) return;
        failures += 1;
        waiting.current ??= position;
        setOnline(false);
        if (error instanceof ApiError && error.status === 401) { location.reload(); return; }
      } finally {
        clearTimeout(timeout);
        busy = false;
        if (!stopped) timer = setTimeout(() => void run(), again ? 0 : Math.min(60_000, POLL_MS * 2 ** Math.max(0, failures - 1)));
      }
    };
    refresh.current = () => void run();
    const wake = () => void run();
    const unsubscribe = onChange(wake);
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('online', wake);
    void run();
    return () => {
      stopped = true;
      clearTimeout(timer);
      request?.abort();
      unsubscribe();
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('online', wake);
    };
  }, [groupId]);

  const send = useCallback((message: PositionMessage) => {
    const first = waiting.current === null && !sentOnce.current;
    waiting.current = message;
    // The first position goes out at once; later ones ride on the regular check.
    if (first) { sentOnce.current = true; refresh.current(); }
    return true;
  }, []);

  return { view, online, clockOffset, send, fresh, updatedAt };
};
