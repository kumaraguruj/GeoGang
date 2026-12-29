import { z } from 'zod';
import { STOP_RADII } from './constants.ts';

export * from './constants.ts';

export const createGroupBody = z.object({
  name: z.string().trim().min(1, 'Enter a group name').max(40, 'Use 40 characters or fewer'),
  approvalRequired: z.boolean(),
});
export const joinBody = z.object({ code: z.string().max(20) });
export const shareBody = z.object({ hours: z.union([z.literal(1), z.literal(8), z.null()]) });

export const stopBody = z.object({
  name: z.string().trim().min(1, 'Name the stop').max(40, 'Use 40 characters or fewer'),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  radius: z.literal([...STOP_RADII]),
});
export type NewStop = z.infer<typeof stopBody>;

export const positionMessage = z.object({
  type: z.literal('position'),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  accuracy: z.number().min(0).max(100_000),
});
export type PositionMessage = z.infer<typeof positionMessage>;

export interface Me { id: string; name: string; email: string; photoUrl: string }
export interface AppConfig { googleClientId: string | null; devLogin: boolean; mapStyleUrl: string; }
export interface GroupSummary { id: string; name: string; owner: boolean; pending: boolean; members: number }
export interface Invite { groupId: string; code: string; expiresAt: number }

export interface Position { lat: number; lng: number; accuracy: number; updatedAt: number }
export interface Member {
  id: string; name: string; photoUrl: string; owner: boolean; sharing: boolean; position: Position | null;
  /** When this person sent an SOS that is still on, or 0. */
  sosAt: number;
}
export interface Stop {
  id: string; name: string; lat: number; lng: number; radius: number;
  /** Whether you may remove it: you added it, or you own the group. */
  removable: boolean;
  arrivals: { userId: string; at: number }[];
}
export interface GroupState {
  id: string; name: string; owner: boolean; youId: string; shareUntil: number;
  members: Member[];
  stops: Stop[];
  /** People waiting for approval. Only the owner receives these. */
  pending: { id: string; name: string; email: string }[];
}

export type ServerMessage =
  | { type: 'state'; now: number; group: GroupState }
  | { type: 'position'; userId: string; position: Position }
  | { type: 'pending'; groupName: string }
  | { type: 'removed' };
