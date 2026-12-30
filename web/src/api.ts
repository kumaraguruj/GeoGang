import { translated } from './i18n.tsx';
import type { AlertSubscription, AppConfig, GroupSummary, Invite, Me, NewStop, PositionMessage } from '../../shared/protocol.ts';

export class ApiError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

async function call<T>(method: string, url: string, body?: object): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, {
      method, ...(body ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}),
    });
  } catch {
    throw new ApiError(0, 'No connection. Check your internet and try again.');
  }
  if (response.status === 204) return undefined as T;
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message = data && typeof data === 'object' && 'error' in data ? String(data.error) : 'Something went wrong. Try again.';
    throw new ApiError(response.status, message);
  }
  return data as T;
}

const member = (groupId: string, userId: string) => `/api/groups/${groupId}/members/${encodeURIComponent(userId)}`;

export const api = {
  config: () => call<AppConfig>('GET', '/api/config'),
  me: () => call<Me>('GET', '/api/me'),
  signInGoogle: (credential: string) => call<Me>('POST', '/api/auth/google', { credential }),
  signInDev: (name: string) => call<Me>('POST', '/api/auth/dev', { name }),
  signOut: () => call<void>('POST', '/api/auth/logout'),
  groups: () => call<GroupSummary[]>('GET', '/api/groups'),
  createGroup: (name: string, approvalRequired: boolean) => call<Invite>('POST', '/api/groups', { name, approvalRequired }),
  join: (code: string) => call<{ groupId: string }>('POST', '/api/groups/join', { code }),
  newCode: (groupId: string) => call<Invite>('POST', `/api/groups/${groupId}/code`),
  approve: (groupId: string, userId: string) => call<void>('POST', `${member(groupId, userId)}/approve`),
  remove: (groupId: string, userId: string) => call<void>('DELETE', member(groupId, userId)),
  startSharing: (groupId: string, hours: 1 | 8 | null) => call<void>('PUT', `/api/groups/${groupId}/share`, { hours }),
  startSos: (groupId: string, _here?: PositionMessage | null) => call<void>('POST', `/api/groups/${groupId}/sos`),
  endSos: (groupId: string, userId: string) => call<void>('DELETE', `/api/groups/${groupId}/sos/${encodeURIComponent(userId)}`),
  replySos: (groupId: string, userId: string, coming: boolean) => call<void>('POST', `/api/groups/${groupId}/sos/${encodeURIComponent(userId)}/reply`, { coming }),
  addStop: (groupId: string, stop: NewStop) => call<{ stopId: string }>('POST', `/api/groups/${groupId}/stops`, stop),
  removeStop: (groupId: string, stopId: string) => call<void>('DELETE', `/api/groups/${groupId}/stops/${stopId}`),
  // Only the Apps Script backend can alert closed phones, so there is no key here and the page doesn't offer it.
  alertsKey: async (): Promise<string | null> => null,
  alertsOn: async (_subscription: AlertSubscription): Promise<void> => undefined,
  alertsOff: async (_endpoint: string): Promise<void> => undefined,
  testAlert: async (_groupId: string, _endpoint: string): Promise<void> => undefined,
  stopSharing: (groupId: string) => call<void>('DELETE', `/api/groups/${groupId}/share`),
};

export const messageOf = (error: unknown) => translated(error instanceof Error ? error.message : 'Something went wrong. Try again.');
