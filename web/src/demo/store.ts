import { FOREVER, type GroupState, type Invite, type Me, type Member, type Position } from '../../../shared/protocol.ts';

/** Everything the demo "server" knows. It lives in this tab and is gone on reload. */
interface Hiker { id: string; name: string; east: number; north: number; heading: number; speed: number; lastSeenAgo: number }
interface DemoGroup { id: string; name: string; owner: boolean; shareUntil: number; hikers: string[]; pending: string[] }

const TREK = '00000000-0000-4000-8000-000000000001';
const YOU = 'demo:you';
const OOTY = { lat: 11.4064, lng: 76.6932 };
const MINUTE = 60_000;

const hikers: Hiker[] = [
  { id: 'demo:priya', name: 'Priya', east: 420, north: 310, heading: 0.6, speed: 1.4, lastSeenAgo: 0 },
  { id: 'demo:arun', name: 'Arun', east: -360, north: 180, heading: 2.4, speed: 1.1, lastSeenAgo: 0 },
  { id: 'demo:meena', name: 'Meena', east: 150, north: -480, heading: 4.2, speed: 1.3, lastSeenAgo: 0 },
  { id: 'demo:karthik', name: 'Karthik', east: -620, north: -270, heading: 0, speed: 0, lastSeenAgo: 14 * MINUTE },
];
const groups = new Map<string, DemoGroup>([[TREK, {
  id: TREK, name: 'Weekend trek', owner: false, shareUntil: 0, hikers: hikers.map((h) => h.id), pending: [],
}]]);
const listeners = new Set<() => void>();
let me: Me | null = null;
let yourPosition: Position | null = null;
let centre = OOTY;
let steppedAt = Date.now();

const changed = () => { for (const listener of listeners) listener(); };

function step(): void {
  const now = Date.now();
  // Hidden tabs slow timers down; don't let anyone teleport on return.
  const seconds = Math.min(10, (now - steppedAt) / 1_000);
  steppedAt = now;
  for (const h of hikers) {
    if (!h.speed) continue;
    h.heading += (Math.random() - 0.5) * 0.5;
    // Turn back towards the group instead of wandering off the map.
    if (Math.hypot(h.east, h.north) > 700) h.heading = Math.atan2(-h.north, -h.east);
    h.east += Math.cos(h.heading) * h.speed * seconds;
    h.north += Math.sin(h.heading) * h.speed * seconds;
  }
  for (const group of groups.values()) {
    if (group.shareUntil && group.shareUntil <= now) group.shareUntil = 0;
  }
  changed();
}

function positionOf(h: Hiker): Position {
  const lat = centre.lat + h.north / 111_320;
  return {
    lat, lng: centre.lng + h.east / (111_320 * Math.cos((centre.lat * Math.PI) / 180)),
    accuracy: 12, updatedAt: (h.lastSeenAgo ? startedAt : Date.now()) - h.lastSeenAgo,
  };
}
const startedAt = Date.now();

export const demo = {
  me: () => me,
  signIn(name: string): Me {
    me = { id: YOU, name: name.trim(), email: 'demo visitor', photoUrl: '' };
    return me;
  },
  signOut(): void { me = null; yourPosition = null; centre = OOTY; for (const g of groups.values()) g.shareUntil = 0; },

  list: () => [...groups.values()],
  get: (id: string) => groups.get(id),
  joinTrek: () => TREK,

  create(name: string, approvalRequired: boolean): Invite {
    const id = crypto.randomUUID();
    groups.set(id, { id, name: name.trim(), owner: true, shareUntil: 0, hikers: [], pending: [] });
    // Someone "uses the invite" a few seconds later, so the owner can try approving.
    hikers.slice(0, 2).forEach((hiker, i) => setTimeout(() => {
      const group = groups.get(id);
      if (!group) return;
      (approvalRequired ? group.pending : group.hikers).push(hiker.id);
      changed();
    }, 8_000 + i * 6_000));
    return demo.invite(id);
  },
  invite(groupId: string): Invite {
    const letters = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
    const raw = Array.from(crypto.getRandomValues(new Uint8Array(6)), (n) => letters[n % letters.length]).join('');
    return { groupId, code: `${raw.slice(0, 3)}-${raw.slice(3)}`, expiresAt: Date.now() + 24 * 60 * MINUTE };
  },
  approve(groupId: string, userId: string): void {
    const group = groups.get(groupId);
    if (!group?.pending.includes(userId)) return;
    group.pending = group.pending.filter((id) => id !== userId);
    group.hikers.push(userId);
    changed();
  },
  remove(groupId: string, userId: string): void {
    const group = groups.get(groupId);
    if (!group) return;
    if (userId === YOU) groups.delete(groupId);
    group.pending = group.pending.filter((id) => id !== userId);
    group.hikers = group.hikers.filter((id) => id !== userId);
    changed();
  },
  share(groupId: string, hours: number | null): void {
    const group = groups.get(groupId);
    if (group) group.shareUntil = hours === null ? FOREVER : Date.now() + hours * 60 * MINUTE;
    changed();
  },
  stop(groupId: string): void {
    const group = groups.get(groupId);
    if (group) group.shareUntil = 0;
    yourPosition = null;
    changed();
  },
  move(at: Omit<Position, 'updatedAt'>): void {
    // The simulated hikers gather around wherever you first share from.
    if (!yourPosition) centre = { lat: at.lat, lng: at.lng };
    yourPosition = { lat: at.lat, lng: at.lng, accuracy: Math.round(at.accuracy), updatedAt: Date.now() };
    changed();
  },

  state(groupId: string): GroupState | null {
    const group = groups.get(groupId);
    if (!group || !me) return null;
    const sharing = group.shareUntil > Date.now();
    const you: Member = { id: YOU, name: me.name, photoUrl: '', owner: group.owner, sharing, position: sharing ? yourPosition : null };
    const inGroup = hikers.filter((h) => group.hikers.includes(h.id));
    return {
      id: group.id, name: group.name, owner: group.owner, youId: YOU, shareUntil: group.shareUntil,
      members: [you, ...inGroup.map((h, i): Member => ({
        id: h.id, name: h.name, photoUrl: '', owner: !group.owner && i === 0, sharing: true, position: positionOf(h),
      }))],
      pending: hikers.filter((h) => group.pending.includes(h.id)).map((h) => ({ id: h.id, name: h.name, email: 'simulated person' })),
    };
  },
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    const timer = setInterval(step, 2_000);
    return () => { listeners.delete(listener); clearInterval(timer); };
  },
};
