import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import cookie from '@fastify/cookie';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import fastifyStatic from '@fastify/static';
import websocket from '@fastify/websocket';
import Fastify, { type FastifyInstance, type FastifyRequest } from 'fastify';
import { OAuth2Client } from 'google-auth-library';
import { z } from 'zod';
import { PLACE_SEARCH_ORIGIN } from '../shared/constants.ts';
import { createGroupBody, joinBody, replyBody, shareBody, stopBody, type AppConfig, type Me } from '../shared/protocol.ts';
import type { Config } from './config.ts';
import { AppError, Groups } from './groups.ts';
import { nodeCrypto } from './node-crypto.ts';
import { Realtime } from './realtime.ts';
import type { Persistence } from './tables.ts';
import { WriteBehind } from './write-behind.ts';

const WEEK_SECONDS = 7 * 24 * 3_600;

export type VerifyGoogle = (credential: string) => Promise<Me>;

export function googleVerifier(clientId: string): VerifyGoogle {
  const client = new OAuth2Client();
  return async (credential) => {
    const payload = await client.verifyIdToken({ idToken: credential, audience: clientId })
      .then((ticket) => ticket.getPayload(), () => undefined);
    if (!payload?.email || !payload.email_verified) throw new AppError(401, 'Google sign-in failed. Try again.');
    return {
      id: `g:${payload.sub}`, name: payload.name || payload.email, email: payload.email, photoUrl: payload.picture ?? '',
    };
  };
}

export interface AppOptions {
  config: Config; persistence: Persistence; verifyGoogle?: VerifyGoogle | undefined;
  logger?: boolean; webRoot?: string;
}

export async function buildApp({ config, persistence, verifyGoogle, logger = true, webRoot }: AppOptions): Promise<FastifyInstance> {
  const app = Fastify({ logger, bodyLimit: 16_384, trustProxy: (_address, hop) => hop < config.trustProxyHops });
  const realtime = new Realtime();
  const data = await persistence.load();
  const groups: Groups = new Groups(data, nodeCrypto(config.sessionSecret), {
    dirty: (tab, delay) => writer.mark(tab, delay),
    groupChanged: (id) => realtime.groupChanged(id),
    positionChanged: (id, userId, position, trip) => realtime.positionChanged(id, userId, position, trip),
    memberRemoved: (id, userId) => realtime.memberRemoved(id, userId),
    arrivalsChanged: (id) => realtime.groupChanged(id),
    repliesChanged: (id) => realtime.groupChanged(id),
  });
  const writer = new WriteBehind(persistence, (tab) => groups.rows(tab), app.log);
  realtime.groups = groups;

  const sweeper = setInterval(() => groups.sweep(), 5_000);
  const pinger = setInterval(() => realtime.ping(), 25_000);
  app.addHook('onClose', async () => {
    clearInterval(sweeper);
    clearInterval(pinger);
    await writer.close();
  });

  const tiles = new URL(config.mapStyleUrl).origin;
  await app.register(helmet, {
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'self'"], baseUri: ["'none'"], objectSrc: ["'none'"], frameAncestors: ["'none'"], formAction: ["'self'"],
        scriptSrc: ["'self'", 'https://accounts.google.com/gsi/client'],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://accounts.google.com/gsi/style'],
        frameSrc: ['https://accounts.google.com/gsi/'],
        connectSrc: ["'self'", config.appOrigin.replace(/^http/, 'ws'), 'https://accounts.google.com/gsi/', tiles, PLACE_SEARCH_ORIGIN],
        imgSrc: ["'self'", 'data:', 'blob:', 'https://*.googleusercontent.com', tiles],
        workerSrc: ["'self'", 'blob:'], fontSrc: ["'self'"],
      },
    },
    // Google's sign-in popup has to be able to answer this page.
    crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
    crossOriginEmbedderPolicy: false,
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  });
  await app.register(cookie, { secret: createHash('sha256').update(`cookie:${config.sessionSecret}`).digest('hex') });
  await app.register(rateLimit, { max: 300, timeWindow: '1 minute' });
  await app.register(websocket, { options: { maxPayload: 1_024 } });

  app.setErrorHandler((error: Error & { statusCode?: number }, request, reply) => {
    if (error instanceof AppError) return reply.code(error.status).send({ error: error.message });
    if (error instanceof z.ZodError) return reply.code(400).send({ error: error.issues[0]?.message ?? 'Check what you entered.' });
    if (error.statusCode === 429) return reply.code(429).send({ error: 'Too many tries. Wait a minute and try again.' });
    if (error.statusCode && error.statusCode < 500) return reply.code(error.statusCode).send({ error: 'That request was not valid.' });
    request.log.error(error);
    return reply.code(500).send({ error: 'Something went wrong. Try again.' });
  });

  // Blocks other sites from acting, or opening a live socket, with a signed-in person's cookie.
  app.addHook('onRequest', async (request) => {
    const isSocket = request.headers.upgrade !== undefined;
    if ((request.method === 'GET' || request.method === 'HEAD') && !isSocket) return;
    if (request.headers.origin !== config.appOrigin) throw new AppError(403, 'Request came from another site.');
  });

  const cookieName = config.production ? '__Host-session' : 'session';
  const cookieOptions = { path: '/', httpOnly: true, sameSite: 'lax', secure: config.production, signed: true } as const;

  const currentUser = (request: FastifyRequest): Me => {
    const raw = request.cookies[cookieName];
    const session = raw ? request.unsignCookie(raw) : null;
    if (session?.valid && session.value) {
      const split = session.value.lastIndexOf('|');
      const me = Number(session.value.slice(split + 1)) > Date.now() ? groups.me(session.value.slice(0, split)) : null;
      if (me) return me;
    }
    throw new AppError(401, 'Sign in to continue.');
  };

  const signIn = (me: Me) => {
    groups.signIn(me);
    return `${me.id}|${Date.now() + WEEK_SECONDS * 1_000}`;
  };
  const strict = { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } };
  const idParam = z.object({ id: z.uuid() });
  const memberParams = idParam.extend({ userId: z.string().min(1).max(100) });

  app.get('/healthz', async () => ({ ok: true }));
  app.get('/api/config', async (): Promise<AppConfig> => ({
    googleClientId: config.googleClientId, devLogin: config.devLogin, mapStyleUrl: config.mapStyleUrl,
  }));

  app.post('/api/auth/google', strict, async (request, reply) => {
    if (!verifyGoogle) throw new AppError(404, 'Google sign-in is not set up.');
    const me = await verifyGoogle(z.object({ credential: z.string().max(8_192) }).parse(request.body).credential);
    return reply.setCookie(cookieName, signIn(me), { ...cookieOptions, maxAge: WEEK_SECONDS }).send(me);
  });
  if (config.devLogin) {
    app.post('/api/auth/dev', async (request, reply) => {
      const { name } = z.object({ name: z.string().trim().min(1, 'Enter a name').max(40) }).parse(request.body);
      const slug = encodeURIComponent(name.toLowerCase()).slice(0, 80);
      const me: Me = { id: `dev:${slug}`, name, email: `${slug}@example.com`, photoUrl: '' };
      return reply.setCookie(cookieName, signIn(me), { ...cookieOptions, maxAge: WEEK_SECONDS }).send(me);
    });
  }
  app.post('/api/auth/logout', async (_request, reply) => reply.clearCookie(cookieName, cookieOptions).code(204).send());
  app.get('/api/me', async (request) => currentUser(request));

  app.get('/api/groups', async (request) => groups.listFor(currentUser(request).id));
  app.post('/api/groups', strict, async (request) => {
    const me = currentUser(request);
    const body = createGroupBody.parse(request.body);
    return groups.create(me.id, body.name, body.approvalRequired);
  });
  app.post('/api/groups/join', strict, async (request) => {
    const me = currentUser(request);
    return groups.join(me.id, joinBody.parse(request.body).code);
  });
  app.post('/api/groups/:id/code', strict, async (request) =>
    groups.newCode(currentUser(request).id, idParam.parse(request.params).id));
  app.post('/api/groups/:id/members/:userId/approve', async (request, reply) => {
    const { id, userId } = memberParams.parse(request.params);
    groups.approve(currentUser(request).id, id, userId);
    return reply.code(204).send();
  });
  app.delete('/api/groups/:id/members/:userId', async (request, reply) => {
    const { id, userId } = memberParams.parse(request.params);
    groups.remove(currentUser(request).id, id, userId);
    return reply.code(204).send();
  });
  app.put('/api/groups/:id/share', async (request, reply) => {
    const me = currentUser(request);
    groups.startSharing(me.id, idParam.parse(request.params).id, shareBody.parse(request.body).hours);
    return reply.code(204).send();
  });
  app.delete('/api/groups/:id/share', async (request, reply) => {
    groups.stopSharing(currentUser(request).id, idParam.parse(request.params).id);
    return reply.code(204).send();
  });

  app.post('/api/groups/:id/sos', async (request, reply) => {
    groups.startSos(currentUser(request).id, idParam.parse(request.params).id);
    return reply.code(204).send();
  });
  app.delete('/api/groups/:id/sos/:userId', async (request, reply) => {
    const { id, userId } = memberParams.parse(request.params);
    groups.endSos(currentUser(request).id, id, userId);
    return reply.code(204).send();
  });
  app.post('/api/groups/:id/sos/:userId/reply', async (request, reply) => {
    const { id, userId } = memberParams.parse(request.params);
    groups.replySos(currentUser(request).id, id, userId, replyBody.parse(request.body).coming);
    return reply.code(204).send();
  });
  app.post('/api/groups/:id/stops', async (request) => {
    const me = currentUser(request);
    return groups.addStop(me.id, idParam.parse(request.params).id, stopBody.parse(request.body));
  });
  app.delete('/api/groups/:id/stops/:stopId', async (request, reply) => {
    const { id, stopId } = idParam.extend({ stopId: z.uuid() }).parse(request.params);
    groups.removeStop(currentUser(request).id, id, stopId);
    return reply.code(204).send();
  });

  app.get('/ws/:id', {
    websocket: true,
    preValidation: async (request) => { currentUser(request); idParam.parse(request.params); },
  }, (socket, request) => {
    realtime.connect(socket, currentUser(request).id, idParam.parse(request.params).id);
  });

  const root = resolve(webRoot ?? 'dist/web');
  if (config.production && !existsSync(root)) throw new Error('dist/web is missing. Run "npm run build" first.');
  if (existsSync(root)) {
    await app.register(fastifyStatic, { root });
    app.setNotFoundHandler((request, reply) => {
      const page = request.method === 'GET' && !/^\/(api|ws|assets)\//.test(request.url);
      return page ? reply.sendFile('index.html') : reply.code(404).send({ error: 'Not found.' });
    });
  }
  return app;
}
