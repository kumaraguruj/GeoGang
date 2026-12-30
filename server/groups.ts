import { ARRIVAL_LIFETIME_MS, FOREVER, MAX_STOPS, SOS_LIFETIME_MS, SOS_SHARE_MS } from '../shared/constants.ts';
import { metersToPath } from '../shared/geo.ts';
import type { GroupState, GroupSummary, Invite, Me, NewStop, Position, Trip } from '../shared/protocol.ts';
import type { Row, Snapshot, TabName } from './tables.ts';

const HOUR = 3_600_000;
const CODE_LIFETIME = 24 * HOUR;
const POSITION_LIFETIME = 24 * HOUR;
const MAX_MEMBERS = 50;
const MAX_GROUPS_PER_USER = 20;
// No 0/O, 1/I/L: people read these codes aloud.
export const CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';

/** Supplied by the platform, because Node and Apps Script have different crypto. */
export interface GroupCrypto {
  id(): string;
  /** Six random characters of CODE_ALPHABET. */
  code(): string;
  /** Keyed hash, so the stored value doesn't reveal the code. */
  hash(raw: string): string;
}

export class AppError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

export interface GroupEvents {
  dirty(tab: TabName, delayMs: number): void;
  groupChanged(groupId: string): void;
  positionChanged(groupId: string, userId: string, position: Position, trip: Trip | null): void;
  memberRemoved(groupId: string, userId: string): void;
  /** `reached` is everything this person has reached: stop id to time. */
  arrivalsChanged(groupId: string, userId: string, reached: Reached): void;
  /** `replies` is every SOS answer this person has given. */
  repliesChanged(groupId: string, userId: string, replies: Replies): void;
}
export type Reached = Record<string, number>;
/** One person's answers: who sent the SOS, to the answer. `sosAt` ties it to that one SOS. */
export type Replies = Record<string, { sosAt: number; coming: boolean; at: number }>;

/** What the Sheet doesn't hold, because it is short-lived or says where people have been. */
export interface Live {
  arrivals: { groupId: string; userId: string; reached: Reached }[];
  replies: { groupId: string; userId: string; replies: Replies }[];
  trips: { groupId: string; userId: string; trip: Trip }[];
}

type User = Row<'Users'>;
type Group = Row<'Groups'>;
type Membership = Row<'Members'>;
type StopRow = Row<'Stops'>;

// Positions further apart in time than this are not joined into one path.
const PATH_GAP = 60_000;

const SOON = 500;
const LOCATIONS_EVERY = 30_000;

/** All group rules. State lives in memory; the Sheet is its durable copy. */
export class Groups {
  private readonly users = new Map<string, User>();
  private readonly groups = new Map<string, Group>();
  private readonly members = new Map<string, Map<string, Membership>>();
  private readonly positions = new Map<string, Map<string, Position>>();
  private readonly stops = new Map<string, Map<string, StopRow>>();
  /** Group, then person, to when they sent an SOS that is still on. */
  private readonly sos = new Map<string, Map<string, number>>();
  /** Group, then person. Kept in memory only, because it says where people have been. */
  private readonly arrivals = new Map<string, Map<string, Reached>>();

  /** Group, then the person who answered. In memory only: it matters while the SOS is on. */
  private readonly replies = new Map<string, Map<string, Replies>>();
  private readonly trips = new Map<string, Map<string, Trip>>();

  constructor(
    data: Snapshot, private readonly crypto: GroupCrypto, private readonly events: GroupEvents,
    private readonly now: () => number = Date.now, live: Partial<Live> = {},
  ) {
    for (const user of data.Users) this.users.set(user.userId, user);
    for (const group of data.Groups) {
      this.groups.set(group.groupId, group);
      this.members.set(group.groupId, new Map());
      this.positions.set(group.groupId, new Map());
      this.stops.set(group.groupId, new Map());
      this.arrivals.set(group.groupId, new Map());
      this.sos.set(group.groupId, new Map());
      this.replies.set(group.groupId, new Map());
      this.trips.set(group.groupId, new Map());
    }
    for (const stop of data.Stops) this.stops.get(stop.groupId)?.set(stop.stopId, stop);
    for (const m of data.Members) {
      if (this.users.has(m.userId)) this.members.get(m.groupId)?.set(m.userId, m);
    }
    for (const { groupId, userId, ...position } of data.LastLocations) {
      if (this.members.get(groupId)?.has(userId)) this.positions.get(groupId)?.set(userId, position);
    }
    for (const { groupId, userId, startedAt } of data.SOS) {
      if (this.members.get(groupId)?.has(userId)) this.sos.get(groupId)?.set(userId, startedAt);
    }
    for (const { groupId, userId, reached } of live.arrivals ?? []) this.arrivals.get(groupId)?.set(userId, reached);
    for (const { groupId, userId, replies: given } of live.replies ?? []) this.replies.get(groupId)?.set(userId, given);
    for (const { groupId, userId, trip } of live.trips ?? []) this.trips.get(groupId)?.set(userId, trip);
  }

  rows(tab: TabName): Snapshot[TabName] {
    switch (tab) {
      case 'Users': return [...this.users.values()];
      case 'Groups': return [...this.groups.values()];
      case 'Members': return [...this.members.values()].flatMap((m) => [...m.values()]);
      case 'Stops': return [...this.stops.values()].flatMap((s) => [...s.values()]);
      case 'SOS':
        return [...this.sos].flatMap(([groupId, byUser]) => [...byUser].map(([userId, startedAt]) => ({ groupId, userId, startedAt })));
      case 'LastLocations':
        return [...this.positions].flatMap(([groupId, byUser]) =>
          [...byUser].map(([userId, { lat, lng, accuracy, updatedAt }]) => ({ groupId, userId, lat, lng, accuracy, updatedAt })));
    }
  }

  signIn(profile: Me): void {
    const known = this.users.get(profile.id);
    if (known && known.name === profile.name && known.email === profile.email && known.photoUrl === profile.photoUrl) return;
    const { id, ...rest } = profile;
    this.users.set(id, { userId: id, ...rest, createdAt: known?.createdAt ?? this.now() });
    this.events.dirty('Users', SOON);
  }

  me(userId: string): Me | null {
    const user = this.users.get(userId);
    return user ? { id: user.userId, name: user.name, email: user.email, photoUrl: user.photoUrl } : null;
  }

  listFor(userId: string): GroupSummary[] {
    return [...this.groups.values()].flatMap((group) => {
      const all = this.members.get(group.groupId)!;
      const mine = all.get(userId);
      if (!mine) return [];
      const pending = mine.status === 'pending';
      return [{
        id: group.groupId, name: group.name, owner: mine.role === 'owner', pending,
        members: pending ? 0 : [...all.values()].filter((m) => m.status === 'active').length,
      }];
    });
  }

  create(userId: string, name: string, approvalRequired: boolean): Invite {
    this.assertRoomForGroup(userId);
    const groupId = this.crypto.id();
    const group: Group = {
      groupId, name, ownerId: userId, codeHash: '', codeExpiresAt: 0, approvalRequired, createdAt: this.now(),
    };
    this.groups.set(groupId, group);
    this.members.set(groupId, new Map([[userId, { groupId, userId, role: 'owner', status: 'active', shareUntil: 0 }]]));
    this.positions.set(groupId, new Map());
    this.stops.set(groupId, new Map());
    this.arrivals.set(groupId, new Map());
    this.sos.set(groupId, new Map());
    this.replies.set(groupId, new Map());
    this.trips.set(groupId, new Map());
    this.events.dirty('Members', SOON);
    return this.newCode(userId, groupId);
  }

  /** Only a keyed hash is stored, so a new code replaces the old one. */
  newCode(userId: string, groupId: string): Invite {
    const group = this.ownedGroup(userId, groupId);
    let raw: string;
    do raw = this.crypto.code();
    while (this.findByCode(raw));
    group.codeHash = this.crypto.hash(raw);
    group.codeExpiresAt = this.now() + CODE_LIFETIME;
    this.events.dirty('Groups', SOON);
    return { groupId, code: `${raw.slice(0, 3)}-${raw.slice(3)}`, expiresAt: group.codeExpiresAt };
  }

  join(userId: string, code: string): { groupId: string } {
    const group = this.findByCode(code.toUpperCase().replace(/[^0-9A-Z]/g, ''));
    if (!group) throw new AppError(404, 'That code is wrong or has expired. Ask for a new one.');
    const all = this.members.get(group.groupId)!;
    if (!all.has(userId)) {
      this.assertRoomForGroup(userId);
      if (all.size >= MAX_MEMBERS) throw new AppError(409, `This group is full (${MAX_MEMBERS} people).`);
      all.set(userId, {
        groupId: group.groupId, userId, role: 'member', status: group.approvalRequired ? 'pending' : 'active', shareUntil: 0,
      });
      this.events.dirty('Members', SOON);
      this.events.groupChanged(group.groupId);
    }
    return { groupId: group.groupId };
  }

  approve(ownerId: string, groupId: string, userId: string): void {
    this.ownedGroup(ownerId, groupId);
    const member = this.members.get(groupId)!.get(userId);
    if (!member) throw new AppError(404, 'That person is no longer waiting.');
    member.status = 'active';
    this.events.dirty('Members', SOON);
    this.events.groupChanged(groupId);
  }

  /** The owner can remove anyone; anyone can leave. When the owner leaves, the group is deleted. */
  remove(actorId: string, groupId: string, userId: string): void {
    const all = this.members.get(groupId);
    const actor = all?.get(actorId);
    if (!all || !actor) throw new AppError(404, 'Group not found.');
    if (actorId !== userId && actor.role !== 'owner') throw new AppError(403, 'Only the group owner can do that.');
    const target = all.get(userId);
    if (!target) return;

    const removed = target.role === 'owner' ? [...all.keys()] : [userId];
    if (target.role === 'owner') {
      this.groups.delete(groupId);
      this.members.delete(groupId);
      this.positions.delete(groupId);
      if (this.stops.get(groupId)?.size) this.events.dirty('Stops', 0);
      this.stops.delete(groupId);
      this.arrivals.delete(groupId);
      if (this.sos.get(groupId)?.size) this.events.dirty('SOS', 0);
      this.sos.delete(groupId);
      this.replies.delete(groupId);
      this.trips.delete(groupId);
      this.events.dirty('Groups', 0);
    } else {
      all.delete(userId);
      this.positions.get(groupId)!.delete(userId);
      this.arrivals.get(groupId)!.delete(userId);
      this.replies.get(groupId)!.delete(userId);
      this.trips.get(groupId)!.delete(userId);
      if (this.sos.get(groupId)!.delete(userId)) this.events.dirty('SOS', 0);
    }
    this.events.dirty('Members', 0);
    this.events.dirty('LastLocations', 0);
    for (const id of removed) this.events.memberRemoved(groupId, id);
    if (this.groups.has(groupId)) this.events.groupChanged(groupId);
  }

  startSharing(userId: string, groupId: string, hours: number | null): void {
    this.activeMember(userId, groupId).shareUntil = hours === null ? FOREVER : this.now() + hours * HOUR;
    this.events.dirty('Members', SOON);
    this.events.groupChanged(groupId);
  }

  stopSharing(userId: string, groupId: string): void {
    this.endSharing(this.activeMember(userId, groupId));
    this.events.groupChanged(groupId);
  }

  /** Returns false when the sender isn't sharing, so the position is dropped. */
  updatePosition(userId: string, groupId: string, at: Omit<Position, 'updatedAt'>, trip: Trip | null = null): boolean {
    const member = this.members.get(groupId)?.get(userId);
    if (!member || member.status !== 'active' || member.shareUntil <= this.now()) return false;
    const previous = this.positions.get(groupId)!.get(userId);
    const position: Position = { lat: at.lat, lng: at.lng, accuracy: Math.round(at.accuracy), updatedAt: this.now(), ...(at.battery === undefined ? {} : { battery: at.battery }) };
    this.positions.get(groupId)!.set(userId, position);
    this.events.dirty('LastLocations', LOCATIONS_EVERY);
    if (trip) this.trips.get(groupId)!.set(userId, trip);
    this.events.positionChanged(groupId, userId, position, trip);
    this.checkStops(groupId, userId, previous, position);
    return true;
  }

  /** Alerts the whole group. Returns false for a repeat. Also shares the sender's location, because an SOS without a place is little help. */
  startSos(userId: string, groupId: string): boolean {
    const member = this.activeMember(userId, groupId);
    const now = this.now();
    const all = this.sos.get(groupId)!;
    // A repeat, as when a phone retries on a bad signal, keeps the first time so that it doesn't ring twice.
    const isNew = now - (all.get(userId) ?? -Infinity) > SOS_LIFETIME_MS;
    if (isNew) {
      all.set(userId, now);
      this.events.dirty('SOS', 0);
    }
    if (member.shareUntil < now + SOS_SHARE_MS) {
      member.shareUntil = now + SOS_SHARE_MS;
      this.events.dirty('Members', 0);
    }
    this.events.groupChanged(groupId);
    return isNew;
  }

  /** Tells the sender that this person has seen the SOS, or is on the way. Returns true when they have just said they're coming. */
  replySos(userId: string, groupId: string, senderId: string, coming: boolean): boolean {
    this.activeMember(userId, groupId);
    const sosAt = this.sosAt(groupId, senderId);
    if (!sosAt || senderId === userId) throw new AppError(409, 'This SOS has ended.');
    const given = this.replies.get(groupId)!.get(userId) ?? {};
    const before = given[senderId]?.sosAt === sosAt ? given[senderId] : null;
    if (before?.coming === coming) return false;
    given[senderId] = { sosAt, coming, at: this.now() };
    this.replies.get(groupId)!.set(userId, given);
    this.events.repliesChanged(groupId, userId, given);
    return coming;
  }

  /** When this person sent an SOS that is still on, or 0. */
  private sosAt(groupId: string, userId: string): number {
    const at = this.sos.get(groupId)!.get(userId) ?? 0;
    return this.now() - at <= SOS_LIFETIME_MS ? at : 0;
  }

  /** The sender ends an SOS. The owner can too, in case the sender's phone has died. */
  endSos(actorId: string, groupId: string, userId: string): boolean {
    const actor = this.activeMember(actorId, groupId);
    if (actorId !== userId && actor.role !== 'owner') throw new AppError(403, 'Only the person who sent this SOS, or the group owner, can end it.');
    if (!this.sos.get(groupId)!.delete(userId)) return false;
    this.events.dirty('SOS', 0);
    this.events.groupChanged(groupId);
    return true;
  }

  /** Any member can add a stop for the whole group. */
  addStop(userId: string, groupId: string, { name, lat, lng, radius }: NewStop): { stopId: string } {
    this.activeMember(userId, groupId);
    const stops = this.stops.get(groupId)!;
    if (stops.size >= MAX_STOPS) throw new AppError(409, `A group can have ${MAX_STOPS} stops. Remove one first.`);
    const stopId = this.crypto.id();
    stops.set(stopId, { stopId, groupId, name, lat, lng, radius, createdBy: userId, createdAt: this.now() });
    this.events.dirty('Stops', SOON);
    this.events.groupChanged(groupId);
    return { stopId };
  }

  removeStop(userId: string, groupId: string, stopId: string): void {
    const member = this.activeMember(userId, groupId);
    const stop = this.stops.get(groupId)!.get(stopId);
    if (!stop) return;
    if (stop.createdBy !== userId && member.role !== 'owner') {
      throw new AppError(403, 'Only the person who added this stop, or the group owner, can remove it.');
    }
    this.stops.get(groupId)!.delete(stopId);
    for (const reached of this.arrivals.get(groupId)!.values()) delete reached[stopId];
    this.events.dirty('Stops', SOON);
    this.events.groupChanged(groupId);
  }

  /** Ends expired shares, and deletes positions older than a day and arrivals older than six hours. */
  sweep(): void {
    const now = this.now();
    for (const [groupId, all] of this.members) {
      let changed = false;
      for (const member of all.values()) {
        if (member.shareUntil > 0 && member.shareUntil <= now) { this.endSharing(member); changed = true; }
      }
      const positions = this.positions.get(groupId)!;
      for (const [userId, position] of positions) {
        if (now - position.updatedAt > POSITION_LIFETIME) {
          positions.delete(userId);
          this.events.dirty('LastLocations', 0);
          changed = true;
        }
      }
      for (const reached of this.arrivals.get(groupId)!.values()) {
        for (const [stopId, at] of Object.entries(reached)) {
          if (now - at > ARRIVAL_LIFETIME_MS) { delete reached[stopId]; changed = true; }
        }
      }
      for (const [userId, startedAt] of this.sos.get(groupId)!) {
        if (now - startedAt > SOS_LIFETIME_MS) { this.sos.get(groupId)!.delete(userId); this.events.dirty('SOS', 0); changed = true; }
      }
      if (changed) this.events.groupChanged(groupId);
    }
  }

  membership(userId: string, groupId: string): { status: Membership['status']; groupName: string } | null {
    const member = this.members.get(groupId)?.get(userId);
    return member ? { status: member.status, groupName: this.groups.get(groupId)!.name } : null;
  }

  stateFor(userId: string, groupId: string): GroupState {
    const you = this.activeMember(userId, groupId);
    const group = this.groups.get(groupId)!;
    const now = this.now();
    const all = [...this.members.get(groupId)!.values()];
    const owner = you.role === 'owner';
    return {
      id: groupId, name: group.name, owner, youId: userId, shareUntil: you.shareUntil > now ? you.shareUntil : 0,
      members: all.filter((m) => m.status === 'active').map((m) => {
        const user = this.users.get(m.userId)!;
        const sharing = m.shareUntil > now;
        return {
          id: m.userId, name: user.name, photoUrl: user.photoUrl, owner: m.role === 'owner', sharing,
          trip: this.trips.get(groupId)!.get(m.userId) ?? null,
          sosAt: this.sosAt(groupId, m.userId),
          replies: [...this.replies.get(groupId)!].flatMap(([who, given]) => {
            const reply = given[m.userId];
            return reply && reply.sosAt === this.sosAt(groupId, m.userId) ? [{ userId: who, coming: reply.coming, at: reply.at }] : [];
          }).sort((a, b) => a.at - b.at),
          position: sharing ? this.positions.get(groupId)!.get(m.userId) ?? null : null,
        };
      }),
      stops: [...this.stops.get(groupId)!.values()].map((s) => ({
        id: s.stopId, name: s.name, lat: s.lat, lng: s.lng, radius: s.radius, removable: owner || s.createdBy === userId,
        arrivals: [...this.arrivals.get(groupId)!]
          .flatMap(([who, reached]) => {
            const at = reached[s.stopId];
            return at !== undefined && now - at <= ARRIVAL_LIFETIME_MS && this.members.get(groupId)!.has(who) ? [{ userId: who, at }] : [];
          })
          .sort((a, b) => a.at - b.at),
      })),
      pending: owner ? all.filter((m) => m.status === 'pending').map((m) => {
        const user = this.users.get(m.userId)!;
        return { id: m.userId, name: user.name, email: user.email };
      }) : [],
    };
  }

  /** Records each stop the first time this person comes within its radius. */
  private checkStops(groupId: string, userId: string, previous: Position | undefined, position: Position): void {
    const reached = this.arrivals.get(groupId)!.get(userId) ?? {};
    let news = false;
    for (const stop of this.stops.get(groupId)!.values()) {
      const at = reached[stop.stopId];
      if (at !== undefined && position.updatedAt - at <= ARRIVAL_LIFETIME_MS) continue;
      // A vague position could be anywhere in its circle, so it can't prove an arrival.
      const precise = (p: Position) => p.accuracy <= Math.max(100, stop.radius);
      if (!precise(position)) continue;
      // Joining the last two positions catches someone who drove past between updates.
      const joined = previous && precise(previous) && previous.updatedAt >= stop.createdAt && position.updatedAt - previous.updatedAt <= PATH_GAP;
      if (metersToPath(stop, joined ? previous : position, position) > stop.radius) continue;
      reached[stop.stopId] = position.updatedAt;
      news = true;
    }
    if (!news) return;
    this.arrivals.get(groupId)!.set(userId, reached);
    this.events.arrivalsChanged(groupId, userId, reached);
  }

  private endSharing(member: Membership): void {
    member.shareUntil = 0;
    this.positions.get(member.groupId)!.delete(member.userId);
    this.events.dirty('Members', 0);
    this.events.dirty('LastLocations', 0);
  }

  private activeMember(userId: string, groupId: string): Membership {
    const member = this.members.get(groupId)?.get(userId);
    if (!member) throw new AppError(404, 'Group not found.');
    if (member.status !== 'active') throw new AppError(403, 'The group owner has not approved you yet.');
    return member;
  }

  private ownedGroup(userId: string, groupId: string): Group {
    if (this.activeMember(userId, groupId).role !== 'owner') throw new AppError(403, 'Only the group owner can do that.');
    return this.groups.get(groupId)!;
  }

  private assertRoomForGroup(userId: string): void {
    if (this.listFor(userId).length >= MAX_GROUPS_PER_USER) {
      throw new AppError(409, `You can be in ${MAX_GROUPS_PER_USER} groups. Leave one first.`);
    }
  }

  private findByCode(raw: string): Group | undefined {
    const hash = this.crypto.hash(raw);
    return [...this.groups.values()].find((g) => g.codeHash === hash && g.codeExpiresAt > this.now());
  }
}
