import type { AlertMessage, AlertSubscription } from '../shared/protocol.ts';
import { randomBytes } from './auth.ts';
import { encryptor, newSenderKeys, senderToken, serviceOrigin, validSubscription, type SenderKeys } from './push.ts';
import { withLock } from './storage.ts';

/** Phones that asked to be alerted while GeoGang is closed. Kept in the script's private settings, never in the Sheet. */
const CONTACT = 'https://github.com/kumaraguruj/GeoGang';
const MAX_PHONES = 5;
const WHO_KEY = 'alerts-on';
const personKey = (userId: string) => `push:${userId}`;
const store = () => PropertiesService.getScriptProperties();
const cache = () => CacheService.getScriptCache();
const parse = (json: string | null | undefined) => (json ? JSON.parse(json) as AlertSubscription[] : []);

function senderKeys(): SenderKeys {
  const saved = store().getProperty('PUSH_KEYS');
  if (saved) return JSON.parse(saved) as SenderKeys;
  return withLock(() => {
    const raced = store().getProperty('PUSH_KEYS');
    if (raced) return JSON.parse(raced) as SenderKeys;
    const fresh = newSenderKeys(randomBytes);
    store().setProperty('PUSH_KEYS', JSON.stringify(fresh));
    return fresh;
  });
}
export const alertsKey = () => senderKeys().publicKey;

function save(userId: string, phones: AlertSubscription[]): void {
  if (phones.length) store().setProperty(personKey(userId), JSON.stringify(phones));
  else store().deleteProperty(personKey(userId));
  cache().remove(WHO_KEY);
}

export function addPhone(userId: string, value: unknown): boolean {
  const phone = validSubscription(value);
  if (!phone) return false;
  withLock(() => {
    // A phone belongs to whoever signed in on it last.
    for (const [key, json] of Object.entries(store().getProperties())) {
      if (key.startsWith('push:') && key !== personKey(userId) && json.includes(phone.endpoint)) {
        save(key.slice(5), parse(json).filter((p) => p.endpoint !== phone.endpoint));
      }
    }
    save(userId, [...parse(store().getProperty(personKey(userId))).filter((p) => p.endpoint !== phone.endpoint), phone].slice(-MAX_PHONES));
  });
  return true;
}

export function removePhones(userId: string, endpoints: string[]): void {
  withLock(() => save(userId, parse(store().getProperty(personKey(userId))).filter((p) => !endpoints.includes(p.endpoint))));
}

/** Which people can be alerted. Cached, because every phone asks every few seconds and settings reads are limited per day. */
export function peopleWithAlerts(): Set<string> {
  const hit = cache().get(WHO_KEY);
  if (hit) return new Set(JSON.parse(hit) as string[]);
  const people = Object.keys(store().getProperties()).filter((k) => k.startsWith('push:')).map((k) => k.slice(5));
  cache().put(WHO_KEY, JSON.stringify(people), 21_600);
  return new Set(people);
}

/** Never throws: a failed alert must not undo the SOS that caused it. */
export function alertPeople(userIds: string[], message: AlertMessage, onlyEndpoint?: string): number {
  try {
    const able = peopleWithAlerts();
    const phones = userIds.filter((id) => able.has(id)).flatMap((userId) =>
      parse(store().getProperty(personKey(userId))).filter((p) => !onlyEndpoint || p.endpoint === onlyEndpoint).map((phone) => ({ userId, phone })));
    if (!phones.length) return 0;
    const keys = senderKeys();
    const encrypt = encryptor(randomBytes);
    const urgent = message.kind === 'sos' || message.kind === 'coming' || message.kind === 'test';
    const token = (origin: string) => {
      const saved = cache().get(`push-token:${origin}`);
      if (saved) return saved;
      const fresh = senderToken(origin, keys, CONTACT, Date.now());
      cache().put(`push-token:${origin}`, fresh, 6 * 3_600);
      return fresh;
    };
    const replies = UrlFetchApp.fetchAll(phones.map(({ phone }) => ({
      url: phone.endpoint,
      method: 'post' as const,
      contentType: 'application/octet-stream',
      // Apps Script wants signed bytes.
      payload: Array.from(encrypt(message, phone), (b) => (b > 127 ? b - 256 : b)),
      headers: {
        Authorization: `vapid t=${token(serviceOrigin(phone.endpoint)!)}, k=${keys.publicKey}`,
        'Content-Encoding': 'aes128gcm',
        // How long to keep trying a phone that is off or has no signal.
        TTL: String(message.kind === 'test' ? 60 : message.kind === 'reached' ? 3_600 : 12 * 3_600),
        Urgency: urgent ? 'high' : 'normal',
      },
      muteHttpExceptions: true,
    })));
    let sent = 0;
    const gone = new Map<string, string[]>();
    replies.forEach((reply, i) => {
      const { userId, phone } = phones[i]!;
      const status = reply.getResponseCode();
      if (status >= 200 && status < 300) sent += 1;
      else if (status === 404 || status === 410) gone.set(userId, [...(gone.get(userId) ?? []), phone.endpoint]);
      else console.error(`Alert refused by ${serviceOrigin(phone.endpoint)}: ${status} ${reply.getContentText().slice(0, 300)}`);
    });
    for (const [userId, endpoints] of gone) removePhones(userId, endpoints);
    return sent;
  } catch (error) {
    console.error(error instanceof Error ? error.stack : error);
    return 0;
  }
}
