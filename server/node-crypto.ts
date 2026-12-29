import { createHmac, randomInt, randomUUID } from 'node:crypto';
import { CODE_ALPHABET, type GroupCrypto } from './groups.ts';

export const nodeCrypto = (secret: string): GroupCrypto => ({
  id: () => randomUUID(),
  code: () => Array.from({ length: 6 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join(''),
  hash: (raw) => createHmac('sha256', secret).update(`invite:${raw}`).digest('base64url'),
});
