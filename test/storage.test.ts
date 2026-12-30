import { afterEach, expect, test, vi } from 'vitest';
import { FOREVER } from '../shared/protocol.ts';
import { Groups } from '../server/groups.ts';
import { nodeCrypto } from '../server/node-crypto.ts';
import { SheetsPersistence, type Request } from '../server/sheets.ts';
import { MemoryPersistence, type Snapshot } from '../server/tables.ts';
import { WriteBehind } from '../server/write-behind.ts';

afterEach(() => vi.useRealTimers());

/** Behaves like the parts of the Sheets API the app uses, including its grid limit. */
class FakeSheet {
  tabs = new Map<string, { sheetId: number; rowCount: number; cells: unknown[][] }>();
  calls = 0;
  request: Request = async <T>({ url, data }: { url: string; data?: unknown }) => {
    this.calls += 1;
    return this.handle(new URL(url), data as never) as T;
  };
  private handle(url: URL, data: { requests: Record<string, never>[]; data: { range: string; values: unknown[][] }[]; valueInputOption: string }) {
    if (url.pathname.endsWith('/values:batchGet')) {
      return {
        valueRanges: url.searchParams.getAll('ranges').map((range) => {
          const cells = this.tabs.get(range.split('!')[0]!)!.cells
            .map((row) => row.slice(0, row.findLastIndex((c) => c !== '') + 1));
          const values = cells.slice(0, cells.findLastIndex((row) => row.length) + 1);
          return values.length ? { values } : {};
        }),
      };
    }
    if (url.pathname.endsWith('/values:batchUpdate')) {
      expect(data.valueInputOption).toBe('RAW');
      for (const { range, values } of data.data) {
        const tab = this.tabs.get(range.split('!')[0]!)!;
        if (values.length > tab.rowCount) throw new Error('exceeds grid limits');
        values.forEach((row, i) => { tab.cells[i] = row; });
      }
      return {};
    }
    if (url.pathname.endsWith(':batchUpdate')) {
      for (const r of data.requests as unknown as { addSheet?: { properties: { title: string } }; appendDimension?: { sheetId: number; length: number } }[]) {
        if (r.addSheet) this.tabs.set(r.addSheet.properties.title, { sheetId: this.tabs.size + 1, rowCount: 5, cells: [] });
        if (r.appendDimension) [...this.tabs.values()].find((t) => t.sheetId === r.appendDimension!.sheetId)!.rowCount += r.appendDimension.length;
      }
      return {};
    }
    return { sheets: [...this.tabs].map(([title, t]) => ({ properties: { title, sheetId: t.sheetId, gridProperties: { rowCount: t.rowCount } } })) };
  }
}

const user = (n: number) => ({ userId: `g:${n}`, name: n ? `P${n}` : '=1+1', email: 'p@example.com', photoUrl: '', createdAt: n });

test('sets up an empty Sheet, grows it, and reads back what it wrote', async () => {
  const sheet = new FakeSheet();
  const store = new SheetsPersistence('id', sheet.request);
  expect(await store.load()).toEqual({ Users: [], Groups: [], Members: [], Stops: [], SOS: [], LastLocations: [] });
  expect(sheet.tabs.get('LastLocations')!.cells[0]).toEqual(['groupId', 'userId', 'lat', 'lng', 'accuracy', 'updatedAt']);

  const people = Array.from({ length: 20 }, (_, n) => user(n));
  await store.save({ Users: people });
  expect((await new SheetsPersistence('id', sheet.request).load()).Users).toEqual(people);

  await store.save({ Users: people.slice(0, 2) });
  expect((await new SheetsPersistence('id', sheet.request).load()).Users).toEqual(people.slice(0, 2));
});

test('a hand-edited bad row stops loading and names the row', async () => {
  const sheet = new FakeSheet();
  const store = new SheetsPersistence('id', sheet.request);
  await store.load();
  await store.save({ Users: [user(1), user(2)] });
  sheet.tabs.get('Users')!.cells[2]![4] = 'yesterday';
  await expect(new SheetsPersistence('id', sheet.request).load()).rejects.toThrow('"Users" row 3, column createdAt');
});

test('five people sending every 5 seconds cost at most 3 saves a minute', async () => {
  vi.useFakeTimers();
  const store = new MemoryPersistence();
  const writer = new WriteBehind(store, () => [], { error: () => undefined });
  for (let second = 0; second < 60; second += 5) {
    for (let person = 0; person < 5; person++) writer.mark('LastLocations', 30_000);
    await vi.advanceTimersByTimeAsync(5_000);
  }
  expect(store.saves).toBeGreaterThan(0);
  expect(store.saves).toBeLessThanOrEqual(3);
  await writer.close();
});

test('a failed save is retried with the newest data', async () => {
  vi.useFakeTimers();
  let failing = true;
  let rows: Snapshot['Users'] = [user(1)];
  const saved: Partial<Snapshot>[] = [];
  const writer = new WriteBehind({
    load: () => new MemoryPersistence().load(),
    save: async (changes) => { if (failing) throw new Error('429'); saved.push(changes); },
  }, () => rows, { error: () => undefined });
  writer.mark('Users', 0);
  await vi.advanceTimersByTimeAsync(100);
  expect(saved).toEqual([]);
  failing = false;
  rows = [user(1), user(2)];
  await vi.advanceTimersByTimeAsync(10_000);
  expect(saved).toEqual([{ Users: rows }]);
});

test('timed shares expire, open-ended ones do not, and old positions are deleted', () => {
  let now = 1_000_000;
  const groups = new Groups({ Users: [], Groups: [], Members: [], Stops: [], SOS: [], LastLocations: [] }, nodeCrypto('secret'),
    { dirty() {}, groupChanged() {}, positionChanged() {}, memberRemoved() {}, arrivalsChanged() {}, repliesChanged() {} }, () => now);
  for (const id of ['a', 'b']) groups.signIn({ id, name: id, email: '', photoUrl: '' });
  const { groupId, code } = groups.create('a', 'Trip', false);
  groups.join('b', code);
  groups.startSharing('a', groupId, 1);
  groups.startSharing('b', groupId, null);
  for (const id of ['a', 'b']) expect(groups.updatePosition(id, groupId, { lat: 1, lng: 2, accuracy: 3 })).toBe(true);

  now += 3_600_000;
  expect(groups.updatePosition('a', groupId, { lat: 1, lng: 2, accuracy: 3 })).toBe(false);
  groups.sweep();
  expect(groups.rows('LastLocations')).toHaveLength(1);
  expect(groups.stateFor('b', groupId).shareUntil).toBe(FOREVER);

  now += 24 * 3_600_000;
  groups.sweep();
  expect(groups.rows('LastLocations')).toEqual([]);
  expect(() => groups.join('c', code)).toThrow('expired');
});
