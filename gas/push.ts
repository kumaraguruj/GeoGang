import { gcm } from '@noble/ciphers/aes.js';
import { ecdsa, weierstrass } from '@noble/curves/abstract/weierstrass.js';
import { extract, expand } from '@noble/hashes/hkdf.js';
import { sha256 } from '@noble/hashes/sha2.js';
import type { AlertMessage, AlertSubscription } from '../shared/protocol.ts';

/** Web Push, in plain JavaScript because Apps Script has no elliptic curves: RFC 8291 encryption and RFC 8292 sender identity. */

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

export function toBase64Url(bytes: ArrayLike<number>): string {
  let text = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const [a, b, c] = [bytes[i]!, bytes[i + 1], bytes[i + 2]];
    text += ALPHABET[a >> 2]! + ALPHABET[((a & 3) << 4) | ((b ?? 0) >> 4)]!;
    if (b !== undefined) text += ALPHABET[((b & 15) << 2) | ((c ?? 0) >> 6)]!;
    if (c !== undefined) text += ALPHABET[c & 63]!;
  }
  return text;
}

export function fromBase64Url(text: string): Uint8Array {
  const clean = text.replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
  const bytes: number[] = [];
  let [bits, held] = [0, 0];
  for (const letter of clean) {
    const value = ALPHABET.indexOf(letter);
    if (value < 0) throw new Error('Not base64');
    held = ((held << 6) | value) & 0xffff;
    bits += 6;
    if (bits >= 8) { bits -= 8; bytes.push((held >> bits) & 255); }
  }
  return Uint8Array.from(bytes);
}

const utf8 = (text: string) => Uint8Array.from(unescape(encodeURIComponent(text)), (c) => c.charCodeAt(0));

function join(...parts: Uint8Array[]): Uint8Array {
  const all = new Uint8Array(parts.reduce((sum, p) => sum + p.length, 0));
  let at = 0;
  for (const part of parts) { all.set(part, at); at += part.length; }
  return all;
}

/** P-256, set up only when a message is sent: the script starts afresh for every request, and most requests don't need it. */
function curve() {
  const Point = weierstrass({
    p: BigInt('0xffffffff00000001000000000000000000000000ffffffffffffffffffffffff'),
    n: BigInt('0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551'),
    h: BigInt(1),
    a: BigInt('0xffffffff00000001000000000000000000000000fffffffffffffffffffffffc'),
    b: BigInt('0x5ac635d8aa3a93e7b3ebbd55769886bc651d06b0cc53b0f63bce3c3e27d2604b'),
    Gx: BigInt('0x6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296'),
    Gy: BigInt('0x4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5'),
  });
  return ecdsa(Point, sha256);
}

export type RandomBytes = (length: number) => Uint8Array;
export interface SenderKeys { privateKey: string; publicKey: string }

export function newSenderKeys(random: RandomBytes): SenderKeys {
  const p256 = curve();
  const secret = p256.utils.randomSecretKey(random(48));
  return { privateKey: toBase64Url(secret), publicKey: toBase64Url(p256.getPublicKey(secret, false)) };
}

/** Proves to one push service who is sending. Valid for 12 hours. */
export function senderToken(origin: string, keys: SenderKeys, contact: string, now: number): string {
  const part = (value: object) => toBase64Url(utf8(JSON.stringify(value)));
  const body = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud: origin, exp: Math.floor(now / 1_000) + 12 * 3_600, sub: contact })}`;
  const signature = curve().sign(utf8(body), fromBase64Url(keys.privateKey), { prehash: true });
  return `${body}.${toBase64Url(signature)}`;
}

/** Only the phone that subscribed can read the result. */
export function encryptor(random: RandomBytes) {
  const p256 = curve();
  return (message: AlertMessage, to: AlertSubscription): Uint8Array => {
    const theirs = fromBase64Url(to.p256dh);
    const secret = p256.utils.randomSecretKey(random(48));
    const ours = p256.getPublicKey(secret, false);
    const shared = p256.getSharedSecret(secret, theirs).slice(1);
    const salt = random(16);
    const input = expand(sha256, extract(sha256, shared, fromBase64Url(to.auth)), join(utf8('WebPush: info\0'), theirs, ours), 32);
    const seed = extract(sha256, input, salt);
    const key = expand(sha256, seed, utf8('Content-Encoding: aes128gcm\0'), 16);
    const nonce = expand(sha256, seed, utf8('Content-Encoding: nonce\0'), 12);
    // 2 marks the last (and only) record. 4096 is the record size.
    const sealed = gcm(key, nonce).encrypt(join(utf8(JSON.stringify(message)), Uint8Array.of(2)));
    return join(salt, Uint8Array.of(0, 0, 16, 0, ours.length), ours, sealed);
  };
}

const SERVICES = [/^fcm\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /^(.+\.)?push\.apple\.com$/, /^(.+\.)?notify\.windows\.com$/];

/** The push service's origin, or null for any address that isn't one: the script must not be made to call other sites. */
export function serviceOrigin(endpoint: string): string | null {
  const host = /^https:\/\/([a-z0-9.-]+)\/[\x21-\x7e]+$/.exec(endpoint)?.[1];
  return host && SERVICES.some((s) => s.test(host)) ? `https://${host}` : null;
}

export function validSubscription(value: unknown): AlertSubscription | null {
  const { endpoint, p256dh, auth } = (value ?? {}) as Record<string, unknown>;
  if (typeof endpoint !== 'string' || typeof p256dh !== 'string' || typeof auth !== 'string') return null;
  if (endpoint.length > 1_000 || p256dh.length > 100 || auth.length > 50 || !serviceOrigin(endpoint)) return null;
  try {
    if (fromBase64Url(auth).length !== 16 || !curve().utils.isValidPublicKey(fromBase64Url(p256dh), false)) return null;
  } catch { return null; }
  return { endpoint, p256dh, auth };
}
