import { z } from 'zod';

/** One schema per Sheet tab. Key order is column order. */
export const tabs = {
  Users: z.object({
    userId: z.string().min(1), name: z.string(), email: z.string(), photoUrl: z.string(), createdAt: z.number(),
  }),
  Groups: z.object({
    groupId: z.string().min(1), name: z.string(), ownerId: z.string(), codeHash: z.string(),
    codeExpiresAt: z.number(), approvalRequired: z.boolean(), createdAt: z.number(),
  }),
  Members: z.object({
    groupId: z.string().min(1), userId: z.string().min(1), role: z.enum(['owner', 'member']),
    status: z.enum(['active', 'pending']), shareUntil: z.number(),
  }),
  Stops: z.object({
    stopId: z.string().min(1), groupId: z.string().min(1), name: z.string(), lat: z.number(), lng: z.number(),
    radius: z.number(), createdBy: z.string(), createdAt: z.number(),
  }),
  SOS: z.object({ groupId: z.string().min(1), userId: z.string().min(1), startedAt: z.number() }),
  LastLocations: z.object({
    groupId: z.string().min(1), userId: z.string().min(1), lat: z.number(), lng: z.number(),
    accuracy: z.number(), updatedAt: z.number(),
  }),
};

export type TabName = keyof typeof tabs;
export type Row<T extends TabName> = z.infer<(typeof tabs)[T]>;
export type Snapshot = { [T in TabName]: Row<T>[] };
export const tabNames = Object.keys(tabs) as TabName[];
export const columns = (tab: TabName): string[] => Object.keys(tabs[tab].shape);

export interface Persistence {
  load(): Promise<Snapshot>;
  /** Replaces the full contents of each given tab. */
  save(changes: Partial<Snapshot>): Promise<void>;
}

export class MemoryPersistence implements Persistence {
  data: Snapshot = { Users: [], Groups: [], Members: [], Stops: [], SOS: [], LastLocations: [] };
  saves = 0;
  async load(): Promise<Snapshot> { return structuredClone(this.data); }
  async save(changes: Partial<Snapshot>): Promise<void> {
    this.saves += 1;
    Object.assign(this.data, structuredClone(changes));
  }
}
