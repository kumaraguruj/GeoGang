import type { GroupSummary, Me, ServerMessage, Trip } from '../../../shared/protocol.ts';
import { ApiError, messageOf, type api as serverApi } from '../api.ts';

import { forgetSaved, savedGroups, savedMe } from './saved.ts';

export { ApiError, messageOf };

const KEY = 'geogang.session';
let session: string | null = null;
try { session = localStorage.getItem(KEY); } catch { /* Private modes can block storage; sign-in then lasts until reload. */ }

function keep(token: string | null): void {
  session = token;
  try { if (token) localStorage.setItem(KEY, token); else localStorage.removeItem(KEY); } catch { /* As above. */ }
  if (!token) forgetSaved();
}

const TIMEOUT_MS = 25_000;

/** Text, not JSON, as the content type: Apps Script can't answer the browser's permission check for JSON. */
async function call<T>(action: string, body: object = {}, signal?: AbortSignal, timeoutMs = TIMEOUT_MS): Promise<T> {
  if (action !== 'signIn' && !session) throw new ApiError(401, 'Sign in to continue.');
  // On a weak signal a request can hang for minutes, which would hold up the next try.
  const controller = new AbortController();
  const stop = () => controller.abort();
  const timer = setTimeout(stop, timeoutMs);
  signal?.addEventListener('abort', stop);
  let reply: { ok: true; data: T } | { ok: false; status: number; error: string };
  try {
    const response = await fetch(import.meta.env.VITE_BACKEND_URL as string, {
      method: 'POST', headers: { 'content-type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ ...body, action, token: session }),
      signal: controller.signal,
    });
    reply = await response.json() as typeof reply;
  } catch {
    throw new ApiError(0, 'No answer from GeoGang. Check your internet and try again.');
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', stop);
  }
  if (reply.ok) return reply.data;
  if (reply.status === 401) keep(null);
  throw new ApiError(reply.status, reply.error);
}

const listeners = new Set<() => void>();
/** Lets the open group refresh at once after this phone changes something. */
export const onChange = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
async function change<T>(action: string, body: object): Promise<T> {
  const result = await call<T>(action, body);
  for (const listener of listeners) listener();
  return result;
}

export async function sync(groupId: string, trip: Trip | undefined, position: object | null, signal: AbortSignal): Promise<ServerMessage> {
  const used = session;
  const message = await call<ServerMessage>('sync', { groupId, ...(position ? { position } : {}), ...(trip ? { trip } : {}) }, signal);
  // Not if they signed out, or in as someone else, while this was on its way.
  if (message.type === 'state' && message.token && session === used) keep(message.token);
  return message;
}

/** Shows what this phone saved right away, and checks it in the background. */
async function me(): Promise<Me> {
  const fresh = call<Me>('me').then((found) => { savedMe.set(found); return found; });
  const saved = session ? savedMe.get() : null;
  if (!saved) return fresh;
  fresh.catch((error: unknown) => { if (error instanceof ApiError && error.status === 401) location.reload(); });
  return saved;
}

async function groups(): Promise<GroupSummary[]> {
  const saved = savedGroups.get();
  try {
    const found = await call<GroupSummary[]>('groups', {}, undefined, saved ? 6_000 : TIMEOUT_MS);
    savedGroups.set(found);
    return found;
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) location.reload();
    if (saved && error instanceof ApiError && error.status === 0) return saved;
    throw error;
  }
}

export const api: typeof serverApi = {
  config: async () => ({
    googleClientId: import.meta.env.VITE_GOOGLE_CLIENT_ID as string, devLogin: false,
    mapStyleUrl: 'https://tiles.openfreemap.org/styles/liberty',
  }),
  me,
  signInGoogle: async (credential) => {
    const { me, token } = await call<{ me: Me; token: string }>('signIn', { credential });
    keep(token);
    savedMe.set(me);
    return me;
  },
  signInDev: async () => { throw new ApiError(404, 'Sign in with Google.'); },
  signOut: async () => keep(null),
  groups,
  createGroup: (name, approvalRequired) => call('create', { name, approvalRequired }),
  join: (code) => call('join', { code }),
  newCode: (groupId) => call('newCode', { groupId }),
  approve: (groupId, userId) => change('approve', { groupId, userId }),
  remove: (groupId, userId) => change('remove', { groupId, userId }),
  startSharing: (groupId, hours) => change('share', { groupId, hours }),
  startSos: (groupId, here) => change('sos', { groupId, ...(here ? { position: { lat: here.lat, lng: here.lng, accuracy: here.accuracy, ...(here.battery === undefined ? {} : { battery: here.battery }) } } : {}) }),
  endSos: (groupId, userId) => change('endSos', { groupId, userId }),
  replySos: (groupId, userId, coming) => change('replySos', { groupId, userId, coming }),
  addStop: (groupId, stop) => change('addStop', { groupId, ...stop }),
  removeStop: (groupId, stopId) => change('removeStop', { groupId, stopId }),
  alertsKey: () => call('alertsKey'),
  alertsOn: (subscription) => change('alertsOn', { subscription }),
  alertsOff: (endpoint) => change('alertsOff', { endpoint }),
  testAlert: (groupId, endpoint) => call('testAlert', { groupId, endpoint }),
  stopSharing: (groupId) => change('stop', { groupId }),
};
