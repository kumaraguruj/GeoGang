import { useCallback, useEffect, useState } from 'react';
import type { AlertSubscription } from '../../shared/protocol.ts';
import { t } from './i18n.tsx';
import { api, messageOf } from './api.ts';

/** `install`: an iPhone or iPad allows alerts only for apps on the Home Screen. */
export type AlertsState = 'checking' | 'unsupported' | 'install' | 'blocked' | 'off' | 'on';

interface InstallPrompt extends Event { prompt(): Promise<unknown> }
let installPrompt: InstallPrompt | null = null;
const installListeners = new Set<() => void>();
const changed = () => { for (const listener of installListeners) listener(); };
window.addEventListener('beforeinstallprompt', (event) => { event.preventDefault(); installPrompt = event as InstallPrompt; changed(); });
window.addEventListener('appinstalled', () => { installPrompt = null; changed(); });

export const isApple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const isInstalled = () => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;

/** Offers the browser's own install window, when it has one. */
export function useInstall(): (() => void) | null {
  const [, refresh] = useState(0);
  useEffect(() => {
    const listener = () => refresh((n) => n + 1);
    installListeners.add(listener);
    return () => { installListeners.delete(listener); };
  }, []);
  if (!installPrompt) return null;
  return () => { const prompt = installPrompt; installPrompt = null; changed(); void prompt?.prompt(); };
}

const SAVED = 'geogang.alerts';
const RENEW_MS = 24 * 3_600_000;
const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const worker = async () => { await navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`); return navigator.serviceWorker.ready; };
const bytesOf = (base64url: string) => Uint8Array.from(atob(base64url.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const sameKey = (held: ArrayBuffer | null, key: Uint8Array) => !!held && new Uint8Array(held).every((b, i) => b === key[i]);

function saved(): { endpoint: string; at: number } | null {
  try { return JSON.parse(localStorage.getItem(SAVED) ?? 'null') as { endpoint: string; at: number } | null; } catch { return null; }
}
function save(endpoint: string | null): void {
  try { if (endpoint) localStorage.setItem(SAVED, JSON.stringify({ endpoint, at: Date.now() })); else localStorage.removeItem(SAVED); } catch { /* It is sent again next time. */ }
}

async function subscribe(publicKey: string): Promise<void> {
  const { pushManager } = await worker();
  const key = bytesOf(publicKey);
  let subscription = await pushManager.getSubscription();
  if (subscription && !sameKey(subscription.options.applicationServerKey, key)) { await subscription.unsubscribe(); subscription = null; }
  subscription ??= await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  const { endpoint, keys } = subscription.toJSON();
  await api.alertsOn({ endpoint, p256dh: keys?.p256dh, auth: keys?.auth } as AlertSubscription);
  save(endpoint!);
}

/** Before signing out, so the next person on this phone doesn't get this person's alerts. */
export async function stopAlerts(): Promise<void> {
  if (!supported()) return;
  const subscription = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
  save(null);
  if (!subscription) return;
  await subscription.unsubscribe();
  await api.alertsOff(subscription.endpoint);
}

export function useAlerts() {
  const [state, setState] = useState<AlertsState>('checking');
  const [publicKey, setPublicKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const check = useCallback(async () => {
    const key = await api.alertsKey();
    if (!key) { setState('unsupported'); return; }
    setPublicKey(key);
    if (isApple && !isInstalled()) { setState('install'); return; }
    if (!supported()) { setState('unsupported'); return; }
    if (Notification.permission === 'denied') { setState('blocked'); return; }
    const subscription = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
    const known = saved();
    if (Notification.permission !== 'granted' || !subscription || !known) { setState('off'); return; }
    // Browsers replace addresses now and then, so hand this phone's in again each day.
    if (known.endpoint !== subscription.endpoint || Date.now() - known.at > RENEW_MS) await subscribe(key);
    setState('on');
  }, []);

  useEffect(() => {
    let status: PermissionStatus | null = null;
    // Without an answer from the server nothing can be turned on yet, so stay out of the way.
    const recheck = () => { check().catch(() => undefined); };
    recheck();
    navigator.permissions?.query({ name: 'notifications' }).then((found) => { status = found; found.onchange = recheck; }, () => undefined);
    return () => { if (status) status.onchange = null; };
  }, [check]);

  const turnOn = useCallback(async () => {
    setBusy(true);
    setError('');
    try {
      const permission = await Notification.requestPermission();
      if (permission === 'granted') { await subscribe(publicKey); setState('on'); return true; }
      if (permission === 'denied') setState('blocked');
      else setError(t('Your browser is still waiting for an answer. Tap Allow when it asks.'));
    } catch (e) {
      setError(`${t('Alerts are still off.')} ${messageOf(e)}`);
    } finally { setBusy(false); }
    return false;
  }, [publicKey]);

  const turnOff = useCallback(async () => {
    setBusy(true);
    setError('');
    try { await stopAlerts(); setState('off'); } catch (e) { setError(messageOf(e)); } finally { setBusy(false); }
  }, []);

  const test = useCallback(async (groupId: string) => {
    setError('');
    const endpoint = saved()?.endpoint;
    if (!endpoint) return;
    try { await api.testAlert(groupId, endpoint); } catch (e) {
      // The page is usually asleep by now, and a cut connection says nothing about the alert.
      if (document.visibilityState === 'visible') setError(messageOf(e));
    }
  }, []);

  return { state, busy, error, turnOn, turnOff, test };
}
export type AlertsControl = ReturnType<typeof useAlerts>;
