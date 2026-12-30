import { createECDH, createPublicKey, randomBytes, verify } from 'node:crypto';
import { createRequire } from 'node:module';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { bundle } from '../gas/build.mjs';
import type { AlertMessage } from '../shared/protocol.ts';
import { FakeAppsScript } from './fake-apps-script.mjs';

// The library that the common web-push package decrypts with, so this doesn't test our encryption against itself.
const ece = createRequire(import.meta.url)('http_ece') as { decrypt(body: Buffer, options: object): Buffer };

const code = await bundle('test-client');
let gas: FakeAppsScript;
beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); gas = new FakeAppsScript(code); });
afterEach(() => { vi.useRealTimers(); expect(gas.errors).toEqual([]); });

function person(id: string, name: string) {
  gas.addPerson(id, name);
  const { me, token } = gas.post({ action: 'signIn', credential: id }).data;
  const call = (action: string, body: object = {}) => gas.post({ ...body, action, token });
  const ok = (action: string, body: object = {}) => { const r = call(action, body); expect(r.error).toBeUndefined(); return r.data; };
  return { id: me.id as string, call, ok };
}
function phone(path: string, host = 'fcm.googleapis.com/fcm/send') {
  const keys = createECDH('prime256v1');
  const p256dh = keys.generateKeys().toString('base64url');
  const auth = randomBytes(16).toString('base64url');
  const endpoint = `https://${host}/${path}`;
  return {
    subscription: { endpoint, p256dh, auth }, endpoint,
    read: (): AlertMessage[] => gas.pushes.filter((p) => p.url === endpoint).map(({ body }) =>
      JSON.parse(ece.decrypt(body, { version: 'aes128gcm', privateKey: keys, authSecret: auth }).toString())),
  };
}
const at = (lat: number, lng = 80.27) => ({ lat, lng, accuracy: 10 });

function trio() {
  const [asha, ravi, mani] = [person('1', 'Asha'), person('2', 'ரவி'), person('3', 'Mani')];
  const { groupId, code: invite } = asha.ok('create', { name: 'சபரிமலை Trek', approvalRequired: false });
  ravi.ok('join', { code: invite });
  mani.ok('join', { code: invite });
  return { asha, ravi, mani, groupId };
}

test('an SOS and its end reach closed phones, readable only by them, once each', () => {
  const { asha, ravi, mani, groupId } = trio();
  const [ashas, ravis, manis] = [phone('a'), phone('r'), phone('m', 'web.push.apple.com')];
  asha.ok('alertsOn', { subscription: ashas.subscription });
  ravi.ok('alertsOn', { subscription: ravis.subscription });
  mani.ok('alertsOn', { subscription: manis.subscription });
  ravi.ok('sos', { groupId, position: at(9.41, 77.07) });
  const expected = { kind: 'sos', groupId, groupName: 'சபரிமலை Trek', userId: ravi.id, person: 'ரவி', at: Date.now(), lat: 9.41, lng: 77.07 };
  expect(ashas.read()).toEqual([expected]);
  expect(manis.read()).toEqual([expected]);
  expect(ravis.read()).toEqual([]);
  // The position also went onto the map, without waiting for the next check-in.
  expect(asha.ok('sync', { groupId }).group.members.find((m: any) => m.id === ravi.id).position.lat).toBe(9.41);

  ravi.ok('sos', { groupId, position: at(9.42, 77.07) });
  expect(ashas.read()).toHaveLength(1);
  ravi.ok('endSos', { groupId, userId: ravi.id });
  expect(ashas.read()[1]).toMatchObject({ kind: 'safe', userId: ravi.id });
  ravi.ok('endSos', { groupId, userId: ravi.id });
  expect(ashas.read()).toHaveLength(2);
});

test('each push service can check who sent the alert', () => {
  const { asha, mani, groupId } = trio();
  const manis = phone('m', 'web.push.apple.com');
  const key = Buffer.from(mani.ok('alertsKey'), 'base64url');
  expect(mani.ok('alertsKey')).toBe(key.toString('base64url'));
  mani.ok('alertsOn', { subscription: manis.subscription });
  asha.ok('sos', { groupId });
  const { headers } = gas.pushes[0]!;
  expect(headers).toMatchObject({ Urgency: 'high', 'Content-Encoding': 'aes128gcm' });
  const [, token, k] = /^vapid t=(.+), k=(.+)$/.exec(headers.Authorization!)!;
  expect(k).toBe(key.toString('base64url'));
  const [head, body, signature] = token!.split('.');
  const publicKey = createPublicKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', x: key.subarray(1, 33).toString('base64url'), y: key.subarray(33).toString('base64url') } });
  expect(verify('sha256', Buffer.from(`${head}.${body}`), { key: publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(signature!, 'base64url'))).toBe(true);
  const claims = JSON.parse(Buffer.from(body!, 'base64url').toString());
  expect(claims.aud).toBe('https://web.push.apple.com');
  expect(claims.exp * 1_000 - Date.now()).toBeLessThanOrEqual(24 * 3_600_000);
});

test('only push services can be given as a phone, and only by someone signed in', () => {
  const { asha } = trio();
  const good = phone('a').subscription;
  for (const endpoint of ['http://fcm.googleapis.com/x', 'https://evil.example/x', 'https://fcm.googleapis.com.evil.example/x', 'https://fcm.googleapis.com@evil.example/x', 'https://evilpush.apple.com/x']) {
    expect(asha.call('alertsOn', { subscription: { ...good, endpoint } }).status).toBe(400);
  }
  for (const bad of [null, {}, { ...good, auth: 'short' }, { ...good, p256dh: Buffer.alloc(65, 4).toString('base64url') }]) {
    expect(asha.call('alertsOn', { subscription: bad }).status).toBe(400);
  }
  expect(gas.post({ action: 'alertsOn', subscription: good }).status).toBe(401);
});

test('the group sees who can be alerted, and dead or handed-over phones are dropped', () => {
  const { asha, ravi, mani, groupId } = trio();
  const able = () => asha.ok('sync', { groupId }).group.members.filter((m: any) => m.alerts).map((m: any) => m.name);
  expect(able()).toEqual([]);
  const [old, current, shared] = [phone('old'), phone('new'), phone('shared')];
  ravi.ok('alertsOn', { subscription: old.subscription });
  ravi.ok('alertsOn', { subscription: current.subscription });
  ravi.ok('alertsOn', { subscription: shared.subscription });
  expect(able()).toEqual(['ரவி']);
  mani.ok('alertsOn', { subscription: shared.subscription });
  gas.pushStatus.set(old.endpoint, 410);
  asha.ok('sos', { groupId });
  expect([old, current, shared].map((p) => gas.pushes.filter((x) => x.url === p.endpoint).length)).toEqual([1, 1, 1]);
  asha.ok('endSos', { groupId, userId: asha.id });
  expect([old, current, shared].map((p) => gas.pushes.filter((x) => x.url === p.endpoint).length)).toEqual([1, 2, 2]);
  ravi.ok('alertsOff', { endpoint: current.endpoint });
  mani.ok('alertsOff', { endpoint: shared.endpoint });
  expect(able()).toEqual([]);
  // Nothing about phones is in the Sheet.
  expect([...gas.sheets.keys()].sort()).toEqual(['Groups', 'Members', 'SOS', 'Stops', 'Users']);
});

test('people outside the group, or waiting for approval, are never told', () => {
  const [asha, ravi, eve] = [person('1', 'Asha'), person('2', 'Ravi'), person('3', 'Eve')];
  const { groupId, code: invite } = asha.ok('create', { name: 'Trek', approvalRequired: true });
  ravi.ok('join', { code: invite });
  ravi.ok('alertsOn', { subscription: phone('r').subscription });
  eve.ok('alertsOn', { subscription: phone('e').subscription });
  asha.ok('sos', { groupId });
  expect(gas.pushes).toEqual([]);
});

test('reaching a stop tells closed phones once', () => {
  const { asha, ravi, mani, groupId } = trio();
  const [ravis, manis] = [phone('r'), phone('m')];
  ravi.ok('alertsOn', { subscription: ravis.subscription });
  mani.ok('alertsOn', { subscription: manis.subscription });
  asha.ok('addStop', { groupId, name: 'Pamba', lat: 9.41, lng: 77.07, radius: 100 });
  vi.advanceTimersByTime(1_000);
  ravi.ok('share', { groupId, hours: 1 });
  ravi.ok('sync', { groupId, position: at(9.5, 77.07) });
  expect(gas.pushes).toEqual([]);
  for (let i = 0; i < 3; i++) { vi.advanceTimersByTime(10_000); ravi.ok('sync', { groupId, position: at(9.41, 77.07) }); }
  expect(manis.read()).toMatchObject([{ kind: 'reached', stop: 'Pamba', person: 'ரவி' }]);
  expect(ravis.read()).toEqual([]);
});

test('a test alert reaches only the phone that asked, after time to lock it', () => {
  const { ravi, groupId } = trio();
  const [one, two] = [phone('1'), phone('2')];
  ravi.ok('alertsOn', { subscription: one.subscription });
  ravi.ok('alertsOn', { subscription: two.subscription });
  ravi.ok('testAlert', { groupId, endpoint: two.endpoint });
  expect([one.read().length, two.read()[0]?.kind, gas.slept]).toEqual([0, 'test', 8_000]);
  expect(ravi.call('testAlert', { groupId, endpoint: 'https://fcm.googleapis.com/fcm/send/someone-else' }).status).toBe(502);
});

test('the person in trouble is told, even when locked, that someone is coming', () => {
  const { asha, ravi, mani, groupId } = trio();
  const [ashas, ravis] = [phone('a'), phone('r')];
  asha.ok('alertsOn', { subscription: ashas.subscription });
  ravi.ok('alertsOn', { subscription: ravis.subscription });
  ravi.ok('sos', { groupId });
  mani.ok('replySos', { groupId, userId: ravi.id, coming: false });
  expect(ravis.read()).toEqual([]);
  mani.ok('replySos', { groupId, userId: ravi.id, coming: true });
  mani.ok('replySos', { groupId, userId: ravi.id, coming: true });
  expect(ravis.read()).toMatchObject([{ kind: 'coming', person: 'Mani', userId: mani.id }]);
  expect(ashas.read()).toHaveLength(1);
});
