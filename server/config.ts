import { randomBytes } from 'node:crypto';
import { z } from 'zod';

const optional = z.string().trim().transform((v) => v || undefined).optional();

const schema = z.object({
  NODE_ENV: z.string().default('development'),
  APP_ORIGIN: z.url().transform((v) => new URL(v).origin).default('http://localhost:5173'),
  PORT: z.coerce.number().int().positive().default(8080),
  SESSION_SECRET: optional,
  GOOGLE_CLIENT_ID: optional,
  SHEET_ID: optional,
  GOOGLE_SERVICE_ACCOUNT_EMAIL: optional,
  GOOGLE_PRIVATE_KEY: optional,
  DEV_LOGIN: z.string().default('false').transform((v) => v === 'true'),
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).default(0),
  MAP_STYLE_URL: z.url().default('https://tiles.openfreemap.org/styles/liberty'),
});

export interface SheetsConfig { sheetId: string; email: string; privateKey: string }
export interface Config {
  production: boolean; appOrigin: string; port: number; sessionSecret: string;
  googleClientId: string | null; sheets: SheetsConfig | null; devLogin: boolean;
  trustProxyHops: number; mapStyleUrl: string;
}

export function loadConfig(env: NodeJS.ProcessEnv): Config {
  const e = schema.parse(env);
  const production = e.NODE_ENV === 'production';
  const problems: string[] = [];

  if (e.SESSION_SECRET && e.SESSION_SECRET.length < 32) problems.push('SESSION_SECRET must have at least 32 characters.');
  const { SHEET_ID, GOOGLE_SERVICE_ACCOUNT_EMAIL: email, GOOGLE_PRIVATE_KEY: key } = e;
  if (SHEET_ID && (!email || !key)) problems.push('SHEET_ID also needs GOOGLE_SERVICE_ACCOUNT_EMAIL and GOOGLE_PRIVATE_KEY.');
  // Invite codes are keyed with this secret, so a random one would break them after a restart.
  if (SHEET_ID && !e.SESSION_SECRET) problems.push('SHEET_ID also needs SESSION_SECRET.');
  if (!e.GOOGLE_CLIENT_ID && !e.DEV_LOGIN) problems.push('Set GOOGLE_CLIENT_ID, or DEV_LOGIN=true for local development.');
  if (production) {
    if (e.DEV_LOGIN) problems.push('DEV_LOGIN must be off in production.');
    if (!SHEET_ID) problems.push('SHEET_ID is required in production.');
    if (!e.APP_ORIGIN.startsWith('https://')) problems.push('APP_ORIGIN must use https in production.');
  }
  if (problems.length) throw new Error(`Configuration problem:\n- ${problems.join('\n- ')}`);

  return {
    production,
    appOrigin: e.APP_ORIGIN,
    port: e.PORT,
    sessionSecret: e.SESSION_SECRET ?? randomBytes(32).toString('hex'),
    googleClientId: e.GOOGLE_CLIENT_ID ?? null,
    sheets: SHEET_ID && email && key ? { sheetId: SHEET_ID, email, privateKey: key.replaceAll('\\n', '\n') } : null,
    devLogin: e.DEV_LOGIN,
    trustProxyHops: e.TRUST_PROXY_HOPS,
    mapStyleUrl: e.MAP_STYLE_URL,
  };
}
