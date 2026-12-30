import { AppError, Groups, type GroupEvents } from '../server/groups.ts';
import { STOP_RADII } from '../shared/constants.ts';
import type { AlertMessage, Position, ServerMessage, Trip } from '../shared/protocol.ts';
import { addPhone, alertPeople, alertsKey, peopleWithAlerts, removePhones } from './alerts.ts';
import { newSession, readSession, renewSession, scriptCrypto, verifyGoogle } from './auth.ts';
import {
  forgetPeople, forgetPositions, readCached, readLive, readSheet, saveSheet, underLimit, withLock, writePosition, writeReached, writeReplies, writeTrip, type SheetData, type SheetTab,
} from './storage.ts';

type Body = Record<string, unknown>;

const quiet: GroupEvents = { dirty() {}, groupChanged() {}, positionChanged() {}, memberRemoved() {}, arrivalsChanged() {}, repliesChanged() {} };

function text(body: Body, key: string, max: number, problem: string): string {
  const value = body[key];
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) throw new AppError(400, problem);
  return value.trim();
}
const groupIdIn = (body: Body) => text(body, 'groupId', 36, 'Group not found.');
const userIdIn = (body: Body) => text(body, 'userId', 100, 'Person not found.');

function positionIn(value: unknown): Omit<Position, 'updatedAt'> {
  const { lat, lng, accuracy, battery } = (value ?? {}) as Record<string, unknown>;
  const within = (n: unknown, min: number, max: number): n is number => typeof n === 'number' && n >= min && n <= max;
  if (!within(lat, -90, 90) || !within(lng, -180, 180) || !within(accuracy, 0, 100_000)) throw new AppError(400, 'That position is not valid.');
  return { lat, lng, accuracy, ...(within(battery, 0, 100) ? { battery: Math.round(battery) } : {}) };
}

function tripIn(value: unknown): Trip | null {
  const { meters, seconds, movingSeconds } = (value ?? {}) as Record<string, unknown>;
  const amount = (n: unknown, max: number): n is number => typeof n === 'number' && n >= 0 && n <= max;
  return amount(meters, 10_000_000) && amount(seconds, 5_000_000) && amount(movingSeconds, 5_000_000) ? { meters, seconds, movingSeconds } : null;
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

/** Tells everyone else in the group, on phones where GeoGang is closed or locked. */
function tellGroup(from: string, groupId: string, userId: string, about: Pick<AlertMessage, 'kind' | 'at' | 'stop' | 'lat' | 'lng'>): void {
  const others = readCached().Members.filter((m) => m.groupId === groupId && m.status === 'active' && m.userId !== from).map((m) => m.userId);
  tellPeople(others, groupId, userId, about);
}

function tellPeople(to: string[], groupId: string, userId: string, about: Pick<AlertMessage, 'kind' | 'at' | 'stop' | 'lat' | 'lng'>): void {
  const data = readCached();
  alertPeople(to, {
    ...about, groupId, userId,
    groupName: data.Groups.find((g) => g.groupId === groupId)?.name ?? '',
    person: data.Users.find((u) => u.userId === userId)?.name ?? 'Someone',
  });
}

/** The one call phones repeat: hands in this phone's position and gets the group back. */
function sync(userId: string, body: Body): ServerMessage {
  const groupId = groupIdIn(body);
  const data = readCached();
  const { positions, ...live } = readLive(groupId, peopleIn(data, groupId));
  const before = { ...live.arrivals.find((a) => a.userId === userId)?.reached };
  const newlyReached: { stop: string; at: number }[] = [];
  const groups = new Groups({ ...data, LastLocations: positions }, scriptCrypto, {
    ...quiet,
    arrivalsChanged: (id, who, reached) => {
      writeReached(id, who, reached);
      for (const stop of data.Stops) {
        const at = reached[stop.stopId];
        if (stop.groupId === id && at !== undefined && at !== before[stop.stopId]) newlyReached.push({ stop: stop.name, at });
      }
    },
    positionChanged: (id, who, position, trip) => {
      if (trip) writeTrip(id, who, trip);
      writePosition(id, who, position, data.Members.find((m) => m.groupId === id && m.userId === who)!.shareUntil);
    },
  }, Date.now, live);
  const membership = groups.membership(userId, groupId);
  if (!membership) return { type: 'removed' };
  if (membership.status === 'pending') return { type: 'pending', groupName: membership.groupName };
  if (body.position) groups.updatePosition(userId, groupId, positionIn(body.position), tripIn(body.trip));
  for (const reached of newlyReached) tellGroup(userId, groupId, userId, { kind: 'reached', ...reached });
  const group = groups.stateFor(userId, groupId);
  const able = peopleWithAlerts();
  for (const member of group.members) member.alerts = able.has(member.id);
  return { type: 'state', now: Date.now(), group };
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
    case 'sync': {
      const message = sync(userId, body);
      // Using the app keeps you signed in. A trek is a bad place to be asked for a password.
      const token = message.type === 'state' ? renewSession(body.token) : null;
      return token ? { ...message, token } : message;
    }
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
    case 'sos': {
      limit(30);
      const groupId = groupIdIn(body);
      const position = body.position ? positionIn(body.position) : null;
      const isNew = change((groups) => groups.startSos(userId, groupId));
      if (position) sync(userId, { groupId, position });
      if (!isNew) return null;
      const last = readLive(groupId, [userId]).positions[0];
      return tellGroup(userId, groupId, userId, { kind: 'sos', at: Date.now(), ...(last ? { lat: last.lat, lng: last.lng } : {}) });
    }
    case 'endSos': {
      const [groupId, about] = [groupIdIn(body), userIdIn(body)];
      if (change((groups) => groups.endSos(userId, groupId, about))) tellGroup(userId, groupId, about, { kind: 'safe', at: Date.now() });
      return null;
    }
    case 'replySos': {
      const [groupId, sender] = [groupIdIn(body), userIdIn(body)];
      const data = readCached();
      const { replies } = readLive(groupId, [userId]);
      const groups = new Groups({ ...data, LastLocations: [] }, scriptCrypto, { ...quiet, repliesChanged: writeReplies }, Date.now, { replies });
      if (groups.replySos(userId, groupId, sender, body.coming === true)) tellPeople([sender], groupId, userId, { kind: 'coming', at: Date.now() });
      return null;
    }
    case 'alertsKey': viewer(); return alertsKey();
    case 'alertsOn':
      limit(20);
      viewer();
      if (!addPhone(userId, body.subscription)) throw new AppError(400, 'This browser’s alerts aren’t supported.');
      return null;
    case 'alertsOff': return removePhones(userId, [text(body, 'endpoint', 1_000, 'Phone not found.')]);
    case 'testAlert': {
      limit(4);
      const { me } = viewer();
      const endpoint = text(body, 'endpoint', 1_000, 'Phone not found.');
      // Time to lock the phone.
      Utilities.sleep(8_000);
      const sent = alertPeople([userId], { kind: 'test', groupId: groupIdIn(body), groupName: '', userId, person: me.name, at: Date.now() }, endpoint);
      if (!sent) throw new AppError(502, 'The test alert couldn’t be sent. Turn alerts off and on again.');
      return null;
    }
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
