import { JWT } from 'google-auth-library';
import type { SheetsConfig } from './config.ts';
import { columns, tabNames, tabs, type Persistence, type Snapshot, type TabName } from './tables.ts';

export type Request = <T>(options: { url: string; method?: 'GET' | 'POST'; data?: unknown }) => Promise<T>;
type Cell = string | number | boolean;

interface SpreadsheetMeta {
  sheets?: { properties: { sheetId: number; title: string; gridProperties: { rowCount: number } } }[];
}

export function googleRequest(config: SheetsConfig): Request {
  const jwt = new JWT({
    email: config.email, key: config.privateKey, scopes: ['https://www.googleapis.com/auth/spreadsheets'],
  });
  return async <T>(options: { url: string; method?: 'GET' | 'POST'; data?: unknown }) =>
    (await jwt.request<T>({ ...options, timeout: 20_000 })).data;
}

const lastColumn = (tab: TabName) => String.fromCharCode(64 + columns(tab).length);

export class SheetsPersistence implements Persistence {
  private readonly base: string;
  private readonly grid = new Map<TabName, { sheetId: number; rowCount: number }>();
  /** Rows each tab holds now, so that shorter data blanks out what it no longer covers. */
  private readonly written = new Map<TabName, number>();

  constructor(sheetId: string, private readonly request: Request) {
    this.base = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(sheetId)}`;
  }

  async load(): Promise<Snapshot> {
    let meta = await this.readMeta();
    const missing = tabNames.filter((t) => !meta.has(t));
    if (missing.length) {
      await this.request({
        url: `${this.base}:batchUpdate`, method: 'POST',
        data: { requests: missing.map((title) => ({ addSheet: { properties: { title } } })) },
      });
      meta = await this.readMeta();
    }
    for (const tab of tabNames) {
      const grid = meta.get(tab);
      if (!grid) throw new Error(`The Sheet has no "${tab}" tab and it could not be created.`);
      this.grid.set(tab, grid);
    }

    const query = new URLSearchParams({ valueRenderOption: 'UNFORMATTED_VALUE' });
    for (const tab of tabNames) query.append('ranges', `${tab}!A1:${lastColumn(tab)}`);
    const { valueRanges } = await this.request<{ valueRanges: { values?: Cell[][] }[] }>({
      url: `${this.base}/values:batchGet?${query}`,
    });

    const snapshot: Record<string, unknown[]> = {};
    tabNames.forEach((tab, i) => { snapshot[tab] = this.parse(tab, valueRanges[i]?.values ?? []); });
    const result = snapshot as unknown as Snapshot;
    const fresh = tabNames.filter((tab) => !valueRanges[tabNames.indexOf(tab)]?.values?.length);
    if (fresh.length) await this.save(Object.fromEntries(fresh.map((tab) => [tab, []])));
    return result;
  }

  async save(changes: Partial<Snapshot>): Promise<void> {
    const changed = tabNames.filter((tab) => changes[tab]);
    if (!changed.length) return;
    const data: { range: string; values: Cell[][] }[] = [];
    const counts = new Map<TabName, number>();
    const growth: { tab: TabName; add: number }[] = [];

    for (const tab of changed) {
      const names = columns(tab);
      const rows = changes[tab] as unknown as Record<string, Cell>[];
      const values: Cell[][] = [names, ...rows.map((row) => names.map((name) => row[name] ?? ''))];
      counts.set(tab, values.length);
      while (values.length < (this.written.get(tab) ?? 0)) values.push(names.map(() => ''));
      const capacity = this.grid.get(tab)?.rowCount ?? 0;
      if (values.length > capacity) growth.push({ tab, add: values.length - capacity + 500 });
      data.push({ range: `${tab}!A1:${lastColumn(tab)}${values.length}`, values });
    }

    if (growth.length) {
      await this.request({
        url: `${this.base}:batchUpdate`, method: 'POST',
        data: {
          requests: growth.map(({ tab, add }) => ({
            appendDimension: { sheetId: this.grid.get(tab)!.sheetId, dimension: 'ROWS', length: add },
          })),
        },
      });
      for (const { tab, add } of growth) this.grid.get(tab)!.rowCount += add;
    }
    // RAW stores text as text, so a group named "=IMPORTXML(...)" never runs as a formula.
    await this.request({
      url: `${this.base}/values:batchUpdate`, method: 'POST', data: { valueInputOption: 'RAW', data },
    });
    for (const [tab, count] of counts) this.written.set(tab, count);
  }

  private async readMeta() {
    const meta = await this.request<SpreadsheetMeta>({
      url: `${this.base}?fields=sheets.properties(sheetId,title,gridProperties.rowCount)`,
    });
    return new Map((meta.sheets ?? []).map(({ properties: p }) =>
      [p.title as TabName, { sheetId: p.sheetId, rowCount: p.gridProperties.rowCount }]));
  }

  /** Stops on a bad row: skipping it would delete it at the next save. */
  private parse(tab: TabName, values: Cell[][]): unknown[] {
    this.written.set(tab, values.length);
    const [header, ...body] = values;
    if (!header) return [];
    const names = columns(tab);
    if (names.some((name, c) => header[c] !== name)) {
      throw new Error(`"${tab}" row 1 must be: ${names.join(', ')}`);
    }
    return body.flatMap((cells, r) => {
      if (cells.every((cell) => cell === '')) return [];
      const parsed = tabs[tab].safeParse(Object.fromEntries(names.map((name, c) => [name, cells[c] ?? ''])));
      if (!parsed.success) {
        const issue = parsed.error.issues[0];
        throw new Error(`"${tab}" row ${r + 2}, column ${issue?.path.join('.')}: ${issue?.message}`);
      }
      return [parsed.data];
    });
  }
}
