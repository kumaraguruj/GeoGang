export class FakeAppsScript {
  constructor(code: string);
  sheets: Map<string, { cells: Map<string, unknown> }>;
  cache: Map<string, { value: string }>;
  errors: unknown[];
  sheetReads: number;
  slept: number;
  properties: Map<string, string>;
  pushes: { url: string; headers: Record<string, string>; body: Buffer }[];
  pushStatus: Map<string, number>;
  post(body: object): { ok: boolean; status?: number; error?: string; data?: any };
  addPerson(credential: string, name: string, extra?: object): void;
}
