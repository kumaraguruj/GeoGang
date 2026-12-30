import { AppError, CODE_ALPHABET, type GroupCrypto } from '../server/groups.ts';
import type { Me } from '../shared/protocol.ts';

/** Filled in from pages.config.json when the script is built. */
declare const GOOGLE_CLIENT_ID: string;
const WEEK_MS = 7 * 24 * 3_600_000;

function secret(): string {
  const store = PropertiesService.getScriptProperties();
  const saved = store.getProperty('SECRET');
  if (saved) return saved;
  const lock = LockService.getScriptLock();
  lock.waitLock(20_000);
  try {
    const raced = store.getProperty('SECRET');
    if (raced) return raced;
    const fresh = Utilities.getUuid() + Utilities.getUuid();
    store.setProperty('SECRET', fresh);
    return fresh;
  } finally { lock.releaseLock(); }
}

const encode = (bytes: number[] | string) => Utilities.base64EncodeWebSafe(bytes as string).replace(/=+$/, '');
const sign = (purpose: string, text: string) => Utilities.computeHmacSha256Signature(`${purpose}:${text}`, secret());

/** Apps Script has no random byte source, so stretch its random ids with the script's secret. */
export function randomBytes(length: number): Uint8Array {
  const bytes: number[] = [];
  while (bytes.length < length) bytes.push(...sign('random', Utilities.getUuid() + Utilities.getUuid()));
  return Uint8Array.from(bytes.slice(0, length), (b) => b & 255);
}

export const scriptCrypto: GroupCrypto = {
  id: () => Utilities.getUuid(),
  code: () => {
    let code = '';
    while (code.length < 6) {
      for (const signed of sign('code', Utilities.getUuid() + Utilities.getUuid())) {
        const byte = signed & 255;
        // 248 = 8 * 31. Skipping the rest keeps every character equally likely.
        if (byte < 248 && code.length < 6) code += CODE_ALPHABET[byte % CODE_ALPHABET.length];
      }
    }
    return code;
  },
  hash: (raw) => encode(sign('invite', raw)),
};

export function verifyGoogle(credential: string): Me {
  const response = UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo', {
    method: 'post', payload: { id_token: credential }, muteHttpExceptions: true,
  });
  const claims = (response.getResponseCode() === 200 ? JSON.parse(response.getContentText()) : {}) as Record<string, string | undefined>;
  const issuer = claims.iss === 'https://accounts.google.com' || claims.iss === 'accounts.google.com';
  if (!GOOGLE_CLIENT_ID || claims.aud !== GOOGLE_CLIENT_ID || !issuer || !claims.sub || !claims.email
    || String(claims.email_verified) !== 'true' || Number(claims.exp) * 1_000 <= Date.now()) {
    throw new AppError(401, 'Google sign-in failed. Try again.');
  }
  return { id: `g:${claims.sub}`, name: (claims.name || claims.email).trim(), email: claims.email, photoUrl: claims.picture ?? '' };
}

export function newSession(userId: string): string {
  const body = `${userId}|${Date.now() + WEEK_MS}`;
  return `${body}|${encode(sign('session', body))}`;
}

const DAY_MS = 86_400_000;

/** A new session for one that is over a day old, or null. Someone who uses GeoGang at least weekly stays signed in. */
export function renewSession(token: unknown): string | null {
  const userId = readSession(token);
  const expires = Number(String(token).slice(userId.length + 1).split('|')[0]);
  return expires - Date.now() < WEEK_MS - DAY_MS ? newSession(userId) : null;
}

/** Returns the user id in a valid session. */
export function readSession(token: unknown): string {
  if (typeof token === 'string' && token.length < 300) {
    const cut = token.lastIndexOf('|');
    const body = token.slice(0, cut);
    const given = token.slice(cut + 1);
    const expected = encode(sign('session', body));
    let different = given.length ^ expected.length;
    for (let i = 0; i < expected.length; i++) different |= expected.charCodeAt(i) ^ given.charCodeAt(i % (given.length || 1));
    if (cut > 0 && different === 0 && Number(body.slice(body.lastIndexOf('|') + 1)) > Date.now()) return body.slice(0, body.lastIndexOf('|'));
  }
  throw new AppError(401, 'Sign in to continue.');
}
