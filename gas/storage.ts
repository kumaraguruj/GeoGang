import type { Live, Reached, Replies } from '../server/groups.ts';
import { ARRIVAL_LIFETIME_MS } from '../shared/constants.ts';
import type { Row } from '../server/tables.ts';
import type { Position, Trip } from '../shared/protocol.ts';

/** What the Sheet holds. Positions and arrivals are deliberately absent: Sheets keeps version history, a cache doesn't. */
export interface SheetData { Users: Row<'Users'>[]; Groups: Row<'Groups'>[]; Members: Row<'Members'>[]; Stops: Row<'Stops'>[]; SOS: Row<'SOS'>[] }
export type SheetTab = keyof SheetData;
type Cell = string | number | boolean;
type Kind = 'text' | 'number' | 'decimal' | 'flag';
const FORMATS: Record<Kind, string> = { text: '@', number: '0', decimal: '0.000000', flag: '0' };

const COLUMNS: { [T in SheetTab]: { [C in keyof SheetData[T][number]]: Kind } } = {
  Users: { userId: 'text', name: 'text', email: 'text', photoUrl: 'text', createdAt: 'number' },
  Groups: {
    groupId: 'text', name: 'text', ownerId: 'text', codeHash: 'text', codeExpiresAt: 'number', approvalRequired: 'flag', createdAt: 'number',
  },
  Members: { groupId: 'text', userId: 'text', role: 'text', status: 'text', shareUntil: 'number' },
  Stops: {
    stopId: 'text', groupId: 'text', name: 'text', lat: 'decimal', lng: 'decimal', radius: 'number', createdBy: 'text', createdAt: 'number',
  },
  SOS: { groupId: 'text', userId: 'text', startedAt: 'number' },
};
const TABS = Object.keys(COLUMNS) as SheetTab[];
const DATA_KEY = 'sheet-data-3';
const DATA_SECONDS = 300;
const MAX_CACHE_CHARS = 90_000;
const MAX_CACHE_SECONDS = 21_600;

// A leading space stops Sheets from running a name such as "=IMPORTXML(...)" as a formula. Reading removes it.
const toCell = (value: Cell): Cell => (typeof value === 'string' && /^[=+\-@']/.test(value) ? ` ${value}` : value);

function sheetFor(tab: SheetTab): GoogleAppsScript.Spreadsheet.Sheet {
  const book = SpreadsheetApp.getActiveSpreadsheet();
  const existing = book.getSheetByName(tab);
  if (existing) return existing;
  const names = Object.keys(COLUMNS[tab]);
  const sheet = book.insertSheet(tab);
  sheet.getRange(1, 1, 1, names.length).setValues([names]);
  sheet.setFrozenRows(1);
  return sheet;
}

function readTab(tab: SheetTab): unknown[] {
  const kinds = COLUMNS[tab] as Record<string, Kind>;
  const names = Object.keys(kinds);
  const sheet = sheetFor(tab);
  const values = sheet.getRange(1, 1, Math.max(1, sheet.getLastRow()), names.length).getValues() as Cell[][];
  if (names.some((name, c) => values[0]![c] !== name)) throw new Error(`"${tab}" row 1 must be: ${names.join(', ')}`);
  return values.slice(1).flatMap((cells, r) => {
    if (cells.every((cell) => cell === '')) return [];
    return [Object.fromEntries(names.map((name, c) => {
      const cell = cells[c]!;
      const kind = kinds[name]!;
      if (kind === 'text') return [name, String(cell).trimStart()];
      // Stop on a bad value: guessing would save the guess over it.
      if (typeof cell !== (kind === 'flag' ? 'boolean' : 'number')) throw new Error(`"${tab}" row ${r + 2}, column ${name}: expected a ${kind}`);
      return [name, cell];
    }))];
  });
}

function writeTab(tab: SheetTab, rows: object[]): void {
  const kinds = COLUMNS[tab] as Record<string, Kind>;
  const names = Object.keys(kinds);
  const sheet = sheetFor(tab);
  const before = sheet.getLastRow() - 1;
  if (rows.length) {
    const short = rows.length + 1 - sheet.getMaxRows();
    if (short > 0) sheet.insertRowsAfter(sheet.getMaxRows(), short + 200);
    const range = sheet.getRange(2, 1, rows.length, names.length);
    range.setNumberFormats(rows.map(() => names.map((name) => FORMATS[kinds[name]!])));
    range.setValues(rows.map((row) => names.map((name) => toCell((row as Record<string, Cell>)[name]!))));
  }
  if (before > rows.length) sheet.getRange(2 + rows.length, 1, before - rows.length, names.length).clearContent();
}

const cache = () => CacheService.getScriptCache();

function remember(data: SheetData): void {
  const json = JSON.stringify(data);
  if (json.length <= MAX_CACHE_CHARS) cache().put(DATA_KEY, json, DATA_SECONDS);
  else cache().remove(DATA_KEY);
}

export function withLock<T>(work: () => T): T {
  const lock = LockService.getScriptLock();
  lock.waitLock(20_000);
  try { return work(); } finally { lock.releaseLock(); }
}

/** Call inside withLock. */
export function readSheet(): SheetData {
  return Object.fromEntries(TABS.map((tab) => [tab, readTab(tab)])) as unknown as SheetData;
}

/** Call inside withLock. */
export function saveSheet(changes: Partial<SheetData>, all: SheetData): void {
  // Cleared first, so a failed save can't leave readers with the old copy.
  cache().remove(DATA_KEY);
  for (const tab of TABS) if (changes[tab]) writeTab(tab, changes[tab]);
  SpreadsheetApp.flush();
  remember(all);
}

/** Fast path for frequent reads. A hand edit to the Sheet shows up within five minutes. */
export function readCached(): SheetData {
  const hit = cache().get(DATA_KEY);
  if (hit) return JSON.parse(hit) as SheetData;
  return withLock(() => {
    const data = readSheet();
    remember(data);
    return data;
  });
}

const positionKey = (groupId: string, userId: string) => `at:${groupId}:${userId}`;

const reachedKey = (groupId: string, userId: string) => `reached:${groupId}:${userId}`;

const repliesKey = (groupId: string, userId: string) => `replies:${groupId}:${userId}`;
const tripKey = (groupId: string, userId: string) => `trip:${groupId}:${userId}`;
const liveKeys = (groupId: string, userId: string) => [positionKey(groupId, userId), reachedKey(groupId, userId), repliesKey(groupId, userId), tripKey(groupId, userId)];

/** Where people are, which stops they have reached, and how they answered an SOS. */
export function readLive(groupId: string, userIds: string[]): Live & { positions: Row<'LastLocations'>[] } {
  const keys = userIds.flatMap((id) => liveKeys(groupId, id));
  const found = (keys.length ? cache().getAll(keys) : {}) as Record<string, string>;
  const positions: Row<'LastLocations'>[] = [];
  const arrivals: Live['arrivals'] = [];
  const trips: Live['trips'] = [];
  const replies: Live['replies'] = [];
  for (const userId of userIds) {
    const trip = found[tripKey(groupId, userId)];
    if (trip) trips.push({ groupId, userId, trip: JSON.parse(trip) as Trip });
    const answers = found[repliesKey(groupId, userId)];
    if (answers) replies.push({ groupId, userId, replies: JSON.parse(answers) as Replies });
    const position = found[positionKey(groupId, userId)];
    const reached = found[reachedKey(groupId, userId)];
    if (position) positions.push({ groupId, userId, ...(JSON.parse(position) as Position) });
    if (reached) arrivals.push({ groupId, userId, reached: JSON.parse(reached) as Reached });
  }
  return { positions, arrivals, replies, trips };
}

/** Only this person's own phone writes this entry, so two phones never overwrite each other. */
export function writeReached(groupId: string, userId: string, reached: Reached): void {
  const recent = Object.entries(reached).filter(([, at]) => Date.now() - at <= ARRIVAL_LIFETIME_MS);
  cache().put(reachedKey(groupId, userId), JSON.stringify(Object.fromEntries(recent)), MAX_CACHE_SECONDS);
}

export function forgetPeople(groupId: string, userIds: string[]): void {
  if (userIds.length) cache().removeAll(userIds.flatMap((id) => liveKeys(groupId, id)));
}

/** Like writeReached, only the person who answered writes this. */
export function writeReplies(groupId: string, userId: string, replies: Replies): void {
  cache().put(repliesKey(groupId, userId), JSON.stringify(replies), MAX_CACHE_SECONDS);
}

export function writeTrip(groupId: string, userId: string, trip: Trip): void {
  cache().put(tripKey(groupId, userId), JSON.stringify(trip), MAX_CACHE_SECONDS);
}

export function writePosition(groupId: string, userId: string, position: Position, shareUntil: number): void {
  const seconds = Math.min(MAX_CACHE_SECONDS, Math.ceil((shareUntil - position.updatedAt) / 1_000));
  if (seconds > 0) cache().put(positionKey(groupId, userId), JSON.stringify(position), seconds);
}

export function forgetPositions(groupId: string, userIds: string[]): void {
  if (userIds.length) cache().removeAll(userIds.map((id) => positionKey(groupId, id)));
}

/** Answers whether this user is still under the limit for the current minute. */
export function underLimit(what: string, userId: string, max: number): boolean {
  const key = `limit:${what}:${userId}:${Math.floor(Date.now() / 60_000)}`;
  const count = Number(cache().get(key) ?? 0) + 1;
  cache().put(key, String(count), 120);
  return count <= max;
}
