import { AppError, Groups, type GroupEvents } from '../server/groups.ts';
import { STOP_RADII } from '../shared/constants.ts';
import type { Position, ServerMessage } from '../shared/protocol.ts';
import { newSession, readSession, scriptCrypto, verifyGoogle } from './auth.ts';
import {
  forgetPeople, forgetPositions, readCached, readLive, readSheet, saveSheet, underLimit, withLock, writePosition, writeReached, type SheetData, type SheetTab,
} from './storage.ts';

type Body = Record<string, unknown>;

const quiet: GroupEvents = { dirty() {}, groupChanged() {}, positionChanged() {}, memberRemoved() {}, arrivalsChanged() {} };

function text(body: Body, key: string, max: number, problem: string): string {
  const value = body[key];
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) throw new AppError(400, problem);
  return value.trim();
}
const groupIdIn = (body: Body) => text(body, 'groupId', 36, 'Group not found.');
const userIdIn = (body: Body) => text(body, 'userId', 100, 'Person not found.');

function positionIn(value: unknown): Omit<Position, 'updatedAt'> {
  const { lat, lng, accuracy } = (value ?? {}) as Record<string, unknown>;
  const within = (n: unknown, min: number, max: number): n is number => typeof n === 'number' && n >= min && n <= max;
  if (!within(lat, -90, 90) || !within(lng, -180, 180) || !within(accuracy, 0, 100_000)) throw new AppError(400, 'That position is not valid.');
  return { lat, lng, accuracy };
}

/** Runs one change to the shared data, start to finish, before the next one begins. */
function change<T>(work: (groups: Groups) => T): T {
  return withLock(() => {
    const dirty = new Set<string>();
    const groups = new Groups({ ...readSheet(), LastLocations: [] }, scriptCrypto, { ...quiet, dirty: (tab) => dirty.add(tab) });
    const result = work(groups);
    const all = { Users: groups.rows('Users'), Groups: groups.rows('Groups'), Members: groups.rows('Members'), Stops: groups.rows('Stops'), SOS: groups.rows('SOS') } as SheetData;
    const changes = Object.fromEntries((Object.keys(all) as SheetTab[]).filter((t) => dirty.has(t)).map((t) => [t, all[t]]));
    if (Object.keys(changes).length) saveSheet(changes, all);
    return result;
  });
}

const peopleIn = (data: SheetData, groupId: string) => data.Members.filter((m) => m.groupId === groupId).map((m) => m.userId);

/** The one call phones repeat: hands in this phone's position and gets the group back. */
function sync(userId: string, body: Body): ServerMessage {
  const groupId = groupIdIn(body);
  const data = readCached();
  const { positions, arrivals } = readLive(groupId, peopleIn(data, groupId));
  const groups = new Groups({ ...data, LastLocations: positions }, scriptCrypto, {
    ...quiet,
    arrivalsChanged: writeReached,
    positionChanged: (id, who, position) => {
      writePosition(id, who, position, data.Members.find((m) => m.groupId === id && m.userId === who)!.shareUntil);
    },
  }, Date.now, arrivals);
  const membership = groups.membership(userId, groupId);
  if (!membership) return { type: 'removed' };
  if (membership.status === 'pending') return { type: 'pending', groupName: membership.groupName };
  if (body.position) groups.updatePosition(userId, groupId, positionIn(body.position));
  return { type: 'state', now: Date.now(), group: groups.stateFor(userId, groupId) };
}

function handle(body: Body): unknown {
  if (body.action === 'signIn') {
    const me = verifyGoogle(text(body, 'credential', 8_192, 'Google sign-in failed. Try again.'));
    change((groups) => groups.signIn(me));
    return { me, token: newSession(me.id) };
  }

  const userId = readSession(body.token);
  const limit = (max: number) => {
    if (!underLimit(String(body.action), userId, max)) throw new AppError(429, 'Too many tries. Wait a minute and try again.');
  };
  const viewer = () => {
    const groups = new Groups({ ...readCached(), LastLocations: [] }, scriptCrypto, quiet);
    const me = groups.me(userId);
    if (!me) throw new AppError(401, 'Sign in to continue.');
    return { groups, me };
  };

  switch (body.action) {
    case 'sync': return sync(userId, body);
    case 'me': return viewer().me;
    case 'groups': return viewer().groups.listFor(userId);
    case 'create': {
      limit(10);
      viewer();
      const name = text(body, 'name', 40, 'Enter a group name of 40 characters or fewer.');
      return change((groups) => groups.create(userId, name, body.approvalRequired !== false));
    }
    case 'join': {
      limit(10);
      viewer();
      const code = text(body, 'code', 20, 'Enter a group code.');
      return change((groups) => groups.join(userId, code));
    }
    case 'newCode': limit(10); return change((groups) => groups.newCode(userId, groupIdIn(body)));
    case 'approve': return change((groups) => groups.approve(userId, groupIdIn(body), userIdIn(body)));
    case 'remove': {
      const groupId = groupIdIn(body);
      const gone = userIdIn(body);
      const before = peopleIn(readCached(), groupId);
      change((groups) => groups.remove(userId, groupId, gone));
      const after = new Set(peopleIn(readCached(), groupId));
      return forgetPeople(groupId, [...new Set([...before, gone])].filter((id) => !after.has(id)));
    }
    case 'share': {
      const { hours } = body;
      if (hours !== 1 && hours !== 8 && hours !== null) throw new AppError(400, 'Choose how long to share.');
      const groupId = groupIdIn(body);
      forgetPositions(groupId, [userId]);
      return change((groups) => groups.startSharing(userId, groupId, hours));
    }
    case 'stop': {
      const groupId = groupIdIn(body);
      change((groups) => groups.stopSharing(userId, groupId));
      return forgetPositions(groupId, [userId]);
    }
    case 'sos': limit(30); return change((groups) => groups.startSos(userId, groupIdIn(body)));
    case 'endSos': return change((groups) => groups.endSos(userId, groupIdIn(body), userIdIn(body)));
    case 'addStop': {
      limit(20);
      const name = text(body, 'name', 40, 'Name the stop, in 40 characters or fewer.');
      const { lat, lng } = positionIn({ lat: body.lat, lng: body.lng, accuracy: 0 });
      const radius = STOP_RADII.find((r) => r === body.radius);
      if (!radius) throw new AppError(400, 'Choose how close counts as reached.');
      return change((groups) => groups.addStop(userId, groupIdIn(body), { name, lat, lng, radius }));
    }
    case 'removeStop': return change((groups) => groups.removeStop(userId, groupIdIn(body), text(body, 'stopId', 36, 'Stop not found.')));
    default: throw new AppError(404, 'Unknown request.');
  }
}

export function doPost(event: GoogleAppsScript.Events.DoPost) {
  let reply: object;
  try {
    reply = { ok: true, data: handle(JSON.parse(event.postData.contents) as Body) ?? null };
  } catch (error) {
    if (error instanceof AppError) reply = { ok: false, status: error.status, error: error.message };
    else {
      console.error(error instanceof Error ? error.stack : error);
      reply = { ok: false, status: 500, error: 'Something went wrong. Try again.' };
    }
  }
  return ContentService.createTextOutput(JSON.stringify(reply)).setMimeType(ContentService.MimeType.JSON);
}

export function doGet() {
  return ContentService.createTextOutput('GeoGang is running.');
}

/** Run once from the editor: asks for permission and creates the tabs. */
export function setup() {
  withLock(() => readSheet());
  scriptCrypto.hash('ready');
  console.log('GeoGang is ready. Now deploy it as a web app.');
}
