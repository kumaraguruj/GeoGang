import type { AddressInfo } from 'node:net';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { WebSocket } from 'ws';
import type { GroupState, Invite, ServerMessage } from '../shared/protocol.ts';
import { buildApp } from '../server/app.ts';
import { loadConfig } from '../server/config.ts';
import { AppError } from '../server/groups.ts';
import { MemoryPersistence } from '../server/tables.ts';

const origin = 'http://localhost:5173';
let app: FastifyInstance;
let store: MemoryPersistence;

beforeEach(async () => {
  store = new MemoryPersistence();
  app = await buildApp({
    config: loadConfig({ DEV_LOGIN: 'true', APP_ORIGIN: origin }), persistence: store, logger: false, webRoot: '/nonexistent',
    verifyGoogle: async (credential) => {
      if (credential !== 'good') throw new AppError(401, 'Google sign-in failed. Try again.');
      return { id: 'g:123', name: 'Gita', email: 'gita@example.com', photoUrl: '' };
    },
  });
  await app.listen({ port: 0 });
});
afterEach(() => app.close());

type Method = 'GET' | 'POST' | 'PUT' | 'DELETE';
async function call(cookie: string, method: Method, url: string, payload?: object, from = origin) {
  const response = await app.inject({ method, url, headers: { origin: from, cookie }, ...(payload ? { payload } : {}) });
  return { status: response.statusCode, body: response.body ? response.json() : null };
}
async function login(name: string): Promise<string> {
  const response = await app.inject({ method: 'POST', url: '/api/auth/dev', headers: { origin }, payload: { name } });
  const { name: key, value } = response.cookies[0]!;
  return `${key}=${encodeURIComponent(value)}`;
}
const makeGroup = async (cookie: string, approvalRequired = false): Promise<Invite> =>
  (await call(cookie, 'POST', '/api/groups', { name: 'Trip', approvalRequired })).body;

function phone(cookie: string, groupId: string, from = origin) {
  const { port } = app.server.address() as AddressInfo;
  const socket = new WebSocket(`ws://localhost:${port}/ws/${groupId}`, { headers: { cookie, origin: from } });
  const inbox: ServerMessage[] = [];
  socket.on('message', (raw) => inbox.push(JSON.parse(String(raw))));
  socket.on('error', () => undefined);
  const until = async <T>(find: (inbox: ServerMessage[]) => T | undefined): Promise<T> => {
    for (let i = 0; i < 200; i++) {
      const found = find(inbox);
      if (found !== undefined) return found;
      await new Promise((r) => setTimeout(r, 10));
    }
    throw new Error(`Timed out. Inbox: ${JSON.stringify(inbox)}`);
  };
  const state = (ok: (g: GroupState) => boolean) =>
    until((all) => all.flatMap((m) => (m.type === 'state' && ok(m.group) ? [m.group] : [])).at(-1));
  return { socket, inbox, until, state };
}
const closeCode = (socket: WebSocket) => new Promise<number>((r) => socket.on('close', r));

test('google sign-in sets a session, and a bad credential does not', async () => {
  const good = await app.inject({ method: 'POST', url: '/api/auth/google', headers: { origin }, payload: { credential: 'good' } });
  expect(good.statusCode).toBe(200);
  expect(good.cookies[0]).toMatchObject({ httpOnly: true, sameSite: 'Lax' });
  const bad = await app.inject({ method: 'POST', url: '/api/auth/google', headers: { origin }, payload: { credential: 'forged' } });
  expect(bad.statusCode).toBe(401);
  expect(bad.cookies).toHaveLength(0);
});

test('rejects missing and tampered sessions, and other origins', async () => {
  const asha = await login('Asha');
  expect((await call('', 'GET', '/api/me')).status).toBe(401);
  expect((await call(asha.replace('asha', 'ravi'), 'GET', '/api/me')).status).toBe(401);
  expect((await call(asha, 'POST', '/api/groups', { name: 'X', approvalRequired: false }, 'https://evil.example')).status).toBe(403);
});

test('two phones see each other move, and stopping removes the position', async () => {
  const [asha, ravi] = [await login('Asha'), await login('Ravi')];
  const { groupId, code } = await makeGroup(asha);
  expect((await call(ravi, 'POST', '/api/groups/join', { code: code.toLowerCase().replace('-', ' ') })).status).toBe(200);
  const a = phone(asha, groupId);
  const r = phone(ravi, groupId);
  await a.state((g) => g.members.length === 2);
  await r.state(() => true);

  r.socket.send(JSON.stringify({ type: 'position', lat: 13, lng: 80, accuracy: 9 }));
  await new Promise((done) => setTimeout(done, 50));
  expect(a.inbox.some((m) => m.type === 'position')).toBe(false);

  await call(asha, 'PUT', `/api/groups/${groupId}/share`, { hours: 1 });
  a.socket.send(JSON.stringify({ type: 'position', lat: 13.08, lng: 80.27, accuracy: 12 }));
  const moved = await r.until((all) => all.find((m) => m.type === 'position'));
  expect(moved).toMatchObject({ userId: 'dev:asha', position: { lat: 13.08, lng: 80.27, accuracy: 12 } });

  await call(asha, 'DELETE', `/api/groups/${groupId}/share`);
  await r.until((all) => {
    const last = all.at(-1);
    return last?.type === 'state' && last.group.members.every((m) => !m.sharing && m.position === null) ? true : undefined;
  });
  await app.close();
  expect(store.data.LastLocations).toEqual([]);
  expect(store.data.Members).toHaveLength(2);
});

test('a stop reaches every phone, and so does an arrival', async () => {
  const [asha, ravi] = [await login('Asha'), await login('Ravi')];
  const { groupId, code } = await makeGroup(asha);
  await call(ravi, 'POST', '/api/groups/join', { code });
  const [a, r] = [phone(asha, groupId), phone(ravi, groupId)];
  await a.state(() => true);
  const made = await call(ravi, 'POST', `/api/groups/${groupId}/stops`, { name: 'Falls', lat: 13.08, lng: 80.27, radius: 50 });
  expect((await call(ravi, 'POST', `/api/groups/${groupId}/stops`, { name: '', lat: 13, lng: 80, radius: 50 })).status).toBe(400);
  await a.state((g) => g.stops[0]?.name === 'Falls');
  await call(asha, 'PUT', `/api/groups/${groupId}/share`, { hours: 1 });
  a.socket.send(JSON.stringify({ type: 'position', lat: 13.0801, lng: 80.27, accuracy: 12 }));
  const { stops } = await r.state((g) => g.stops[0]?.arrivals.length === 1);
  expect(stops[0]!.arrivals[0]!.userId).toBe('dev:asha');
  expect((await call(ravi, 'DELETE', `/api/groups/${groupId}/stops/${made.body.stopId}`)).status).toBe(204);
  await a.state((g) => g.stops.length === 0);
});

test('a pending person sees nothing until approved, and removal cuts them off', async () => {
  const [asha, ravi] = [await login('Asha'), await login('Ravi')];
  const { groupId, code } = await makeGroup(asha, true);
  await call(ravi, 'POST', '/api/groups/join', { code });
  const r = phone(ravi, groupId);
  await r.until((all) => all.find((m) => m.type === 'pending'));
  expect(r.inbox).toEqual([{ type: 'pending', groupName: 'Trip' }]);
  expect((await call(ravi, 'PUT', `/api/groups/${groupId}/share`, { hours: 1 })).status).toBe(403);
  expect((await call(ravi, 'POST', `/api/groups/${groupId}/members/dev%3Aravi/approve`)).status).toBe(403);

  expect((await call(asha, 'POST', `/api/groups/${groupId}/members/dev%3Aravi/approve`)).status).toBe(204);
  await r.state((g) => g.members.length === 2 && g.pending.length === 0);

  const closed = closeCode(r.socket);
  await call(asha, 'DELETE', `/api/groups/${groupId}/members/dev%3Aravi`);
  expect(await closed).toBe(4404);
  expect(r.inbox.at(-1)).toEqual({ type: 'removed' });
});

test('strangers and other sites cannot open a live connection', async () => {
  const [asha, eve] = [await login('Asha'), await login('Eve')];
  const { groupId } = await makeGroup(asha);
  const stranger = phone(eve, groupId);
  expect(await closeCode(stranger.socket)).toBe(4404);
  expect(stranger.inbox).toEqual([{ type: 'removed' }]);
  for (const blocked of [phone('', groupId), phone(asha, groupId, 'https://evil.example')]) {
    await closeCode(blocked.socket);
    expect(blocked.inbox).toEqual([]);
  }
});

test('a new code replaces the old one, and guessing is rate limited', async () => {
  const [asha, ravi] = [await login('Asha'), await login('Ravi')];
  const first = await makeGroup(asha);
  const second = (await call(asha, 'POST', `/api/groups/${first.groupId}/code`)).body as Invite;
  expect((await call(ravi, 'POST', '/api/groups/join', { code: first.code })).status).toBe(404);
  expect((await call(ravi, 'POST', '/api/groups/join', { code: second.code })).status).toBe(200);
  const statuses = [];
  for (let i = 0; i < 12; i++) statuses.push((await call(ravi, 'POST', '/api/groups/join', { code: 'ZZZZZZ' })).status);
  expect(statuses.at(-1)).toBe(429);
});

test('an SOS reaches open phones at once, survives a restart, and ends for everyone', async () => {
  const [asha, ravi] = [await login('Asha'), await login('Ravi')];
  const { groupId, code } = await makeGroup(asha);
  await call(ravi, 'POST', '/api/groups/join', { code });
  const a = phone(asha, groupId);
  const sos = (g: GroupState) => g.members.find((m) => m.id === 'dev:ravi')?.sosAt ?? 0;
  await a.state((g) => g.members.length === 2 && sos(g) === 0);
  expect((await call(ravi, 'POST', `/api/groups/${groupId}/sos`)).status).toBe(204);
  await a.state((g) => sos(g) > 0);
  expect((await call(asha, 'POST', `/api/groups/${groupId}/sos/dev:ravi/reply`, { coming: true })).status).toBe(204);
  await a.state((g) => g.members.some((m) => m.replies.some((r) => r.userId === 'dev:asha' && r.coming)));
  await app.close();
  expect((await store.load()).SOS).toMatchObject([{ groupId, userId: 'dev:ravi' }]);
  expect((await store.load()).Members.find((m) => m.userId === 'dev:ravi')!.shareUntil).toBeGreaterThan(Date.now() + 7 * 3_600_000);
});

test('unsafe production settings stop the server', () => {
  expect(() => loadConfig({ NODE_ENV: 'production', DEV_LOGIN: 'true', APP_ORIGIN: 'http://x.example' }))
    .toThrow(/DEV_LOGIN must be off[\s\S]*SHEET_ID is required[\s\S]*https/);
});
