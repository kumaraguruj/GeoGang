import { z } from 'zod';

/** Stored as shareUntil when someone picks "Until I stop". */
export const FOREVER = 253_402_300_799_000;

/** How often a phone sends its position. */
export const SEND_INTERVAL_MS = 5_000;
/** An unmoving phone still confirms its position this often. */
export const HEARTBEAT_MS = 30_000;
/** Older than this, a position is shown as "last seen". */
export const LIVE_WINDOW_MS = 75_000;

export const createGroupBody = z.object({
  name: z.string().trim().min(1, 'Enter a group name').max(40, 'Use 40 characters or fewer'),
  approvalRequired: z.boolean(),
});
export const joinBody = z.object({ code: z.string().max(20) });
export const shareBody = z.object({ hours: z.union([z.literal(1), z.literal(8), z.null()]) });

export const positionMessage = z.object({
  type: z.literal('position'),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  accuracy: z.number().min(0).max(100_000),
});
export type PositionMessage = z.infer<typeof positionMessage>;

export interface Me { id: string; name: string; email: string; photoUrl: string }
export interface AppConfig { googleClientId: string | null; devLogin: boolean; mapStyleUrl: string; /** Set only in the static demo build. */ demo?: true }
export interface GroupSummary { id: string; name: string; owner: boolean; pending: boolean; members: number }
export interface Invite { groupId: string; code: string; expiresAt: number }

export interface Position { lat: number; lng: number; accuracy: number; updatedAt: number }
export interface Member {
  id: string; name: string; photoUrl: string; owner: boolean; sharing: boolean; position: Position | null;
}
export interface GroupState {
  id: string; name: string; owner: boolean; youId: string; shareUntil: number;
  members: Member[];
  /** People waiting for approval. Only the owner receives these. */
  pending: { id: string; name: string; email: string }[];
}

export type ServerMessage =
  | { type: 'state'; now: number; group: GroupState }
  | { type: 'position'; userId: string; position: Position }
  | { type: 'pending'; groupName: string }
  | { type: 'removed' };
