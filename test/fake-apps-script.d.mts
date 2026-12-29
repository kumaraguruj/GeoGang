export class FakeAppsScript {
  constructor(code: string);
  sheets: Map<string, { cells: Map<string, unknown> }>;
  cache: Map<string, { value: string }>;
  errors: unknown[];
  sheetReads: number;
  post(body: object): { ok: boolean; status?: number; error?: string; data?: any };
  addPerson(credential: string, name: string, extra?: object): void;
}
