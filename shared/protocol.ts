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

/** Totals since this person's trip began, measured by their own phone. `seconds` includes breaks. */
export const tripBody = z.object({
  meters: z.number().min(0).max(10_000_000), seconds: z.number().min(0).max(5_000_000), movingSeconds: z.number().min(0).max(5_000_000),
});
export type Trip = z.infer<typeof tripBody>;

export const positionMessage = z.object({
  type: z.literal('position'),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  accuracy: z.number().min(0).max(100_000),
  /** Percent. Only some browsers can tell. */
  battery: z.number().int().min(0).max(100).optional(),
  trip: tripBody.optional(),
});
export type PositionMessage = z.infer<typeof positionMessage>;

export interface Me { id: string; name: string; email: string; photoUrl: string }
export interface AppConfig { googleClientId: string | null; devLogin: boolean; mapStyleUrl: string; }
export interface GroupSummary { id: string; name: string; owner: boolean; pending: boolean; members: number }
export interface Invite { groupId: string; code: string; expiresAt: number }

export interface Position { lat: number; lng: number; accuracy: number; updatedAt: number; battery?: number | undefined }
/** Someone's answer to an SOS: they have seen it, or they are on their way. */
export interface SosReply { userId: string; coming: boolean; at: number }
export interface Member {
  id: string; name: string; photoUrl: string; owner: boolean; sharing: boolean; position: Position | null;
  /** Stays for a while after they stop sharing, so the group can compare at the end. */
  trip: Trip | null;
  /** When this person sent an SOS that is still on, or 0. */
  sosAt: number;
  /** Who has answered that SOS. */
  replies: SosReply[];
  /** Whether one of their phones rings while GeoGang is closed. Left out by servers that can't do that. */
  alerts?: boolean;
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
  | { type: 'state'; now: number; group: GroupState; token?: string }
  | { type: 'position'; userId: string; position: Position; trip: Trip | null }
  | { type: 'pending'; groupName: string }
  | { type: 'removed' };

export const replyBody = z.object({ coming: z.boolean() });

/** A phone's address for alerts, made by its browser. */
export interface AlertSubscription { endpoint: string; p256dh: string; auth: string }
/** What a phone is told while GeoGang is closed. web/public/sw.js reads this. */
export interface AlertMessage {
  kind: 'sos' | 'safe' | 'reached' | 'coming' | 'test';
  groupId: string; groupName: string; userId: string; person: string; at: number;
  stop?: string; lat?: number; lng?: number;
}
