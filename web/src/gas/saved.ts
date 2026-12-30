import type { GroupState, GroupSummary, Me } from '../../../shared/protocol.ts';

/** What this phone remembers so that GeoGang still opens without a signal. Cleared on sign-out. */
const PREFIX = 'geogang.saved.';
const MAX_AGE_MS = 24 * 3_600_000;

function read<T>(name: string): T | null {
  try { return JSON.parse(localStorage.getItem(PREFIX + name) ?? 'null') as T | null; } catch { return null; }
}
function write(name: string, value: unknown): void {
  try { localStorage.setItem(PREFIX + name, JSON.stringify(value)); } catch { /* Full or blocked storage: it just won't open offline. */ }
}

export const savedMe = { get: () => read<Me>('me'), set: (me: Me) => write('me', me) };
export const savedGroups = { get: () => read<GroupSummary[]>('groups'), set: (groups: GroupSummary[]) => write('groups', groups) };

export interface SavedGroup { group: GroupState; updatedAt: number; clockOffset: number }
export function saveGroup(saved: SavedGroup): void {
  // People asking to join are only for the owner to see, live.
  write(`group.${saved.group.id}`, { ...saved, group: { ...saved.group, pending: [] } });
  // Someone who came by an invite link may never have seen their list of groups.
  const { id, name, owner, members } = saved.group;
  const others = (savedGroups.get() ?? []).filter((g) => g.id !== id);
  savedGroups.set([...others, { id, name, owner, pending: false, members: members.length }]);
}
export function savedGroup(groupId: string): SavedGroup | null {
  const saved = read<SavedGroup>(`group.${groupId}`);
  if (!saved || Date.now() - saved.updatedAt > MAX_AGE_MS) { forgetGroup(groupId); return null; }
  const { group } = saved;
  const now = Date.now() + saved.clockOffset;
  return { ...saved, group: { ...group, shareUntil: group.shareUntil > now ? group.shareUntil : 0 } };
}
export function forgetGroup(groupId: string): void {
  try { localStorage.removeItem(`${PREFIX}group.${groupId}`); } catch { /* Nothing was saved. */ }
}
export function forgetSaved(): void {
  try { for (const key of Object.keys(localStorage)) if (key.startsWith(PREFIX)) localStorage.removeItem(key); } catch { /* Nothing was saved. */ }
}
