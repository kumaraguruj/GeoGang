import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { bundle } from '../gas/build.mjs';
import { FakeAppsScript } from './fake-apps-script.mjs';

const code = await bundle('test-client');
let gas: FakeAppsScript;
beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); gas = new FakeAppsScript(code); });
afterEach(() => { vi.useRealTimers(); expect(gas.errors).toEqual([]); });

function signIn(id: string, name: string) {
  gas.addPerson(id, name);
  const reply = gas.post({ action: 'signIn', credential: id });
  const token = reply.data.token as string;
  const call = (action: string, body: object = {}) => gas.post({ ...body, action, token });
  const ok = (action: string, body: object = {}) => { const r = call(action, body); expect(r.error).toBeUndefined(); return r.data; };
  return { id: reply.data.me.id as string, token, call, ok };
}
const at = (lat: number) => ({ lat, lng: 80.27, accuracy: 9.6 });

test('two people in one group see each other, and stopping hides you', () => {
  const [asha, ravi] = [signIn('1', 'Asha'), signIn('2', 'Ravi')];
  const { groupId, code: invite } = asha.ok('create', { name: 'Trek', approvalRequired: false });
  expect(ravi.ok('join', { code: invite.toLowerCase() })).toEqual({ groupId });
  asha.ok('share', { groupId, hours: 1 });
  ravi.ok('share', { groupId, hours: null });
  asha.ok('sync', { groupId, position: at(13.08) });
  const seen = ravi.ok('sync', { groupId, position: at(13.09) });
  expect(seen.type).toBe('state');
  expect(seen.group.members.map((m: any) => [m.name, m.position.lat, m.position.accuracy])).toEqual([['Asha', 13.08, 10], ['Ravi', 13.09, 10]]);

  asha.ok('stop', { groupId });
  const after = ravi.ok('sync', { groupId }).group.members[0];
  expect([after.sharing, after.position]).toEqual([false, null]);
  expect([...gas.cache.keys()].filter((k) => k.startsWith('at:'))).toEqual([`at:${groupId}:${ravi.id}`]);
  // Positions never reach the Sheet or its version history.
  expect([...gas.sheets.keys()].sort()).toEqual(['Groups', 'Members', 'SOS', 'Stops', 'Users']);
});

test('approval is required before anything is visible, and removal ends it', () => {
  const [asha, ravi, eve] = [signIn('1', 'Asha'), signIn('2', 'Ravi'), signIn('3', 'Eve')];
  const { groupId, code: invite } = asha.ok('create', { name: 'Trek', approvalRequired: true });
  ravi.ok('join', { code: invite });
  expect(ravi.ok('sync', { groupId })).toEqual({ type: 'pending', groupName: 'Trek' });
  expect(ravi.call('approve', { groupId, userId: ravi.id }).status).toBe(403);
  expect(eve.ok('sync', { groupId })).toEqual({ type: 'removed' });
  expect(asha.ok('sync', { groupId }).group.pending).toEqual([{ id: ravi.id, name: 'Ravi', email: '2@example.com' }]);
  asha.ok('approve', { groupId, userId: ravi.id });
  ravi.ok('share', { groupId, hours: 1 });
  ravi.ok('sync', { groupId, position: at(1) });
  asha.ok('remove', { groupId, userId: ravi.id });
  expect(ravi.ok('sync', { groupId, position: at(2) })).toEqual({ type: 'removed' });
  expect([...gas.cache.keys()].some((k) => k.startsWith('at:'))).toBe(false);
  asha.ok('remove', { groupId, userId: asha.id });
  expect(asha.ok('groups')).toEqual([]);
});

test('rejects tokens for other apps, unverified email, and altered or old sessions', () => {
  gas.addPerson('a', 'A', { aud: 'another-app' });
  gas.addPerson('b', 'B', { email_verified: 'false' });
  gas.addPerson('c', 'C', { iss: 'https://evil.example' });
  for (const credential of ['a', 'b', 'c', 'unknown']) expect(gas.post({ action: 'signIn', credential }).status).toBe(401);
  const asha = signIn('1', 'Asha');
  signIn('2', 'Ravi');
  expect(asha.ok('me').name).toBe('Asha');
  for (const token of [undefined, '', '|', asha.token.replace('100001', '100002'), asha.token.slice(0, -1), `${asha.token}x`]) {
    expect(gas.post({ action: 'me', token }).status).toBe(401);
  }
  vi.advanceTimersByTime(8 * 24 * 3_600_000);
  expect(asha.call('me').status).toBe(401);
});

test('odd names survive the Sheet, and formulas never run', () => {
  const people = ['=IMPORTXML("x")', '+91 98', '007', 'யாழினி', "'quoted", '-5'].map((name, i) => signIn(String(i), name));
  vi.advanceTimersByTime(301_000);
  expect(people.map((p) => p.ok('me').name)).toEqual(['=IMPORTXML("x")', '+91 98', '007', 'யாழினி', "'quoted", '-5']);
  // The fake tabs start with 8 rows, so this also proves that they grow.
  for (let i = 10; i < 22; i++) signIn(String(i), `P${i}`);
  expect(signIn('30', 'Last').ok('me').name).toBe('Last');
});

test('repeated checks do not read the Sheet, and shares expire', () => {
  const asha = signIn('1', 'Asha');
  const { groupId } = asha.ok('create', { name: 'Trek', approvalRequired: true });
  asha.ok('share', { groupId, hours: 1 });
  const reads = gas.sheetReads;
  for (let i = 0; i < 20; i++) asha.ok('sync', { groupId, position: at(i) });
  expect(gas.sheetReads).toBe(reads);
  vi.advanceTimersByTime(3_600_000);
  const state = asha.ok('sync', { groupId, position: at(5) }).group;
  expect([state.shareUntil, state.members[0].sharing, state.members[0].position]).toEqual([0, false, null]);
});

test('bad input is refused, and guessing codes is limited', () => {
  const asha = signIn('1', 'Asha');
  const { groupId } = asha.ok('create', { name: 'Trek', approvalRequired: true });
  expect(asha.call('create', { name: 'x'.repeat(41) }).status).toBe(400);
  expect(asha.call('share', { groupId, hours: 99 }).status).toBe(400);
  expect(asha.call('sync', { groupId, position: { lat: 'x', lng: 0, accuracy: 1 } }).status).toBe(400);
  expect(asha.call('nonsense').status).toBe(404);
  const statuses = Array.from({ length: 11 }, () => asha.call('join', { code: 'ZZZZZZ' }).status);
  expect(statuses.slice(-2)).toEqual([404, 429]);
});

test('everyone hears once when someone reaches a stop', () => {
  const [asha, ravi, eve] = [signIn('1', 'Asha'), signIn('2', 'Ravi'), signIn('3', 'Eve')];
  const { groupId, code: invite } = asha.ok('create', { name: 'Trek', approvalRequired: false });
  ravi.ok('join', { code: invite });
  const camp = { groupId, name: '=Base camp', lat: 13.08, lng: 80.27, radius: 100 };
  const { stopId } = ravi.ok('addStop', camp);
  expect(eve.call('addStop', camp).status).toBe(404);
  expect(asha.call('addStop', { ...camp, radius: 7 }).status).toBe(400);
  expect(asha.call('addStop', { ...camp, lat: 91 }).status).toBe(400);
  const stopSeenBy = (who: typeof asha) => who.ok('sync', { groupId }).group.stops[0];
  expect(stopSeenBy(asha)).toMatchObject({ id: stopId, name: '=Base camp', lat: 13.08, radius: 100, removable: true, arrivals: [] });

  asha.ok('share', { groupId, hours: null });
  const move = (lat: number, accuracy = 10) => { vi.advanceTimersByTime(10_000); return asha.ok('sync', { groupId, position: { lat, lng: 80.27, accuracy } }).group.stops[0].arrivals; };
  expect(move(13.07)).toEqual([]);
  expect(move(13.0801, 900)).toEqual([]);
  expect(move(13.07)).toEqual([]);
  // From 1 km south to 1 km north between two updates: drove straight past.
  const [arrival] = move(13.09);
  expect(arrival.userId).toBe(asha.id);
  expect(move(13.08)).toEqual([arrival]);
  expect(stopSeenBy(ravi).arrivals).toEqual([arrival]);

  // Arrivals say where someone was, so they stay out of the Sheet and expire.
  expect(JSON.stringify([...gas.sheets.values()].map((s) => [...s.cells.values()]))).not.toContain(String(arrival.at));
  vi.advanceTimersByTime(6 * 3_600_000 + 1);
  expect(stopSeenBy(ravi).arrivals).toEqual([]);
});

test('only whoever added a stop, or the owner, can remove it', () => {
  const [asha, ravi, mala] = [signIn('1', 'Asha'), signIn('2', 'Ravi'), signIn('3', 'Mala')];
  const { groupId, code: invite } = asha.ok('create', { name: 'Trek', approvalRequired: false });
  for (const who of [ravi, mala]) who.ok('join', { code: invite });
  const add = (who: typeof asha) => who.ok('addStop', { groupId, name: 'Falls', lat: 1, lng: 2, radius: 50 }).stopId;
  const [first, second] = [add(ravi), add(ravi)];
  expect(mala.call('removeStop', { groupId, stopId: first }).status).toBe(403);
  ravi.ok('removeStop', { groupId, stopId: first });
  asha.ok('removeStop', { groupId, stopId: second });
  expect(asha.ok('sync', { groupId }).group.stops).toEqual([]);
  for (let i = 0; i < 20; i++) { if (i === 15) vi.advanceTimersByTime(61_000); add(mala); }
  vi.advanceTimersByTime(61_000);
  expect(mala.call('addStop', { groupId, name: 'x', lat: 1, lng: 2, radius: 50 }).status).toBe(409);
  asha.ok('remove', { groupId, userId: asha.id });
  expect([...gas.sheets.get('Stops')!.cells.keys()].every((key) => key.startsWith('1:'))).toBe(true);
});

test('an SOS reaches the group, shares the sender, and only the sender or owner can end it', () => {
  const [asha, ravi, mani, eve] = [signIn('1', 'Asha'), signIn('2', 'Ravi'), signIn('3', 'Mani'), signIn('4', 'Eve')];
  const { groupId, code: invite } = asha.ok('create', { name: 'Trek', approvalRequired: false });
  ravi.ok('join', { code: invite });
  mani.ok('join', { code: invite });
  const ravisSos = () => mani.ok('sync', { groupId }).group.members.find((m: any) => m.id === ravi.id).sosAt;
  expect(ravisSos()).toBe(0);
  expect(eve.call('sos', { groupId }).error).toBeDefined();

  const sentAt = Date.now();
  ravi.ok('sos', { groupId });
  ravi.ok('sync', { groupId, position: at(9.41) });
  const seen = mani.ok('sync', { groupId }).group.members.find((m: any) => m.id === ravi.id);
  expect([seen.sosAt, seen.sharing, seen.position.lat]).toEqual([sentAt, true, 9.41]);

  // A retry on a bad signal must not ring every phone again.
  vi.advanceTimersByTime(60_000);
  ravi.ok('sos', { groupId });
  expect(ravisSos()).toBe(sentAt);

  expect(mani.call('endSos', { groupId, userId: ravi.id }).status).toBe(403);
  expect(ravisSos()).toBe(sentAt);
  ravi.ok('endSos', { groupId, userId: ravi.id });
  expect(ravisSos()).toBe(0);

  ravi.ok('sos', { groupId });
  asha.ok('endSos', { groupId, userId: ravi.id });
  expect(ravisSos()).toBe(0);

  ravi.ok('sos', { groupId });
  vi.advanceTimersByTime(12 * 3_600_000 + 1_000);
  expect(ravisSos()).toBe(0);
  ravi.ok('sos', { groupId });
  expect(ravisSos()).toBe(Date.now());
  ravi.ok('remove', { groupId, userId: ravi.id });
  ravi.ok('join', { code: invite });
  expect(ravisSos()).toBe(0);
});

test('the person in trouble sees who has seen the SOS and who is coming', () => {
  const [asha, ravi, mani] = [signIn('1', 'Asha'), signIn('2', 'Ravi'), signIn('3', 'Mani')];
  const { groupId, code: invite } = asha.ok('create', { name: 'Trek', approvalRequired: false });
  ravi.ok('join', { code: invite });
  mani.ok('join', { code: invite });
  const answers = () => ravi.ok('sync', { groupId }).group.members.find((m: any) => m.id === ravi.id).replies.map((r: any) => [r.userId, r.coming]);
  const say = (who: typeof asha, coming: boolean, about = ravi.id) => who.call('replySos', { groupId, userId: about, coming });
  expect(say(asha, true).status).toBe(409);
  ravi.ok('sos', { groupId });
  expect(say(ravi, true).status).toBe(409);
  const reads = gas.sheetReads;
  say(asha, false);
  vi.advanceTimersByTime(1_000);
  say(mani, true);
  expect(answers()).toEqual([[asha.id, false], [mani.id, true]]);
  say(asha, true);
  say(mani, false);
  expect(Object.fromEntries(answers())).toEqual({ [asha.id]: true, [mani.id]: false });
  // Answering must stay quick: no waiting for the Sheet.
  expect(gas.sheetReads).toBe(reads);

  // Answers belong to one SOS. The next one starts empty.
  ravi.ok('endSos', { groupId, userId: ravi.id });
  expect(answers()).toEqual([]);
  vi.advanceTimersByTime(1_000);
  ravi.ok('sos', { groupId });
  expect(answers()).toEqual([]);
  say(mani, true);
  asha.ok('remove', { groupId, userId: mani.id });
  expect(answers()).toEqual([]);
  expect(say(mani, true).status).toBe(404);
});

test('battery level travels with the position, and nonsense is left out', () => {
  const asha = signIn('1', 'Asha');
  const { groupId } = asha.ok('create', { name: 'Trek', approvalRequired: false });
  asha.ok('share', { groupId, hours: 1 });
  const seen = (battery: unknown) => asha.ok('sync', { groupId, position: { ...at(13.08), battery } }).group.members[0].position.battery;
  expect([seen(42.4), seen(undefined), seen('full'), seen(900)]).toEqual([42, undefined, undefined, undefined]);
});

test('someone who keeps using the app stays signed in', () => {
  const asha = signIn('1', 'Asha');
  const { groupId } = asha.ok('create', { name: 'Trek', approvalRequired: false });
  const DAY = 86_400_000;
  expect(asha.ok('sync', { groupId }).token).toBeUndefined();
  vi.advanceTimersByTime(5 * DAY);
  const { token } = asha.ok('sync', { groupId });
  vi.advanceTimersByTime(5 * DAY);
  expect(asha.call('sync', { groupId }).status).toBe(401);
  expect(gas.post({ action: 'me', token }).data.id).toBe(asha.id);
});

test('trip totals reach the group, outlast sharing, and are cleaned up', () => {
  const [asha, ravi] = [signIn('1', 'Asha'), signIn('2', 'Ravi')];
  const { groupId, code: invite } = asha.ok('create', { name: 'Trek', approvalRequired: false });
  ravi.ok('join', { code: invite });
  ravi.ok('share', { groupId, hours: 1 });
  const trip = { meters: 5_240, seconds: 7_800, movingSeconds: 6_000 };
  const seen = () => asha.ok('sync', { groupId }).group.members.find((m: any) => m.id === ravi.id)?.trip;
  expect(seen()).toBeNull();
  ravi.ok('sync', { groupId, position: at(9.41), trip });
  expect(seen()).toEqual(trip);
  ravi.ok('sync', { groupId, position: at(9.41), trip: { ...trip, meters: 'far' } });
  expect(seen()).toEqual(trip);
  ravi.ok('stop', { groupId });
  expect(seen()).toEqual(trip);
  ravi.ok('remove', { groupId, userId: ravi.id });
  ravi.ok('join', { code: invite });
  expect(seen()).toBeNull();
});
