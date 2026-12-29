import { createHmac, randomUUID } from 'node:crypto';
import vm from 'node:vm';

/** The parts of Google Apps Script that GeoGang uses. Every request gets a fresh script, as on the real thing. */
export class FakeAppsScript {
  sheets = new Map();
  cache = new Map();
  properties = new Map();
  /** credential -> the claims Google would report */
  tokens = new Map();
  errors = [];
  /** Every alert handed to a push service, and what the service answers for an address. */
  pushes = [];
  pushStatus = new Map();
  slept = 0;
  sheetReads = 0;
  locked = false;

  constructor(code) { this.script = new vm.Script(code); }

  post(body) {
    const context = this.context();
    this.script.runInContext(context);
    context.event = { postData: { contents: JSON.stringify(body) } };
    return JSON.parse(vm.runInContext('doPost(event)', context).content);
  }

  context() {
    const fake = this;
    const range = (sheet, row, col, rows, cols) => {
      if (row < 1 || rows < 1 || row + rows - 1 > sheet.max) throw new Error('The coordinates of the range are outside the dimensions of the sheet.');
      const each = (fn) => { for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) fn(r, c, `${row + r}:${col + c}`); };
      return {
        getValues() {
          fake.sheetReads += 1;
          return Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_, c) => sheet.cells.get(`${row + r}:${col + c}`) ?? ''));
        },
        setValues(values) {
          if (values.length !== rows || values.some((v) => v.length !== cols)) throw new Error('Wrong size');
          each((r, c, key) => {
            const value = values[r][c];
            if (!['string', 'number', 'boolean'].includes(typeof value)) throw new Error(`Bad cell ${key}: ${value}`);
            const text = sheet.formats.get(key) === '@';
            if (typeof value === 'string' && value.startsWith('=')) sheet.cells.set(key, '#FORMULA');
            // Outside plain-text cells, Sheets turns number-like text into numbers.
            else sheet.cells.set(key, typeof value === 'string' && !text && value.trim() && !Number.isNaN(Number(value)) ? Number(value) : value);
          });
        },
        setNumberFormats(formats) { each((r, c, key) => sheet.formats.set(key, formats[r][c])); },
        clearContent() { each((_r, _c, key) => sheet.cells.delete(key)); },
      };
    };
    const wrap = (sheet) => sheet && {
      getRange: (...at) => range(sheet, ...at),
      getLastRow: () => Math.max(0, ...[...sheet.cells].filter(([, v]) => v !== '').map(([key]) => Number(key.split(':')[0]))),
      getMaxRows: () => sheet.max,
      insertRowsAfter: (_at, count) => { sheet.max += count; },
      setFrozenRows() {},
    };
    const live = (key) => { const hit = this.cache.get(key); return hit && hit.until > Date.now() ? hit.value : null; };
    return vm.createContext({
      Date,
      console: { log() {}, error: (e) => this.errors.push(e) },
      SpreadsheetApp: {
        flush() {},
        getActiveSpreadsheet: () => ({
          getSheetByName: (name) => wrap(this.sheets.get(name)) ?? null,
          insertSheet: (name) => { this.sheets.set(name, { max: 8, cells: new Map(), formats: new Map() }); return wrap(this.sheets.get(name)); },
        }),
      },
      CacheService: { getScriptCache: () => ({
        get: live,
        getAll: (keys) => Object.fromEntries(keys.flatMap((k) => (live(k) === null ? [] : [[k, live(k)]]))),
        put: (key, value, seconds) => {
          if (key.length > 250 || value.length > 100_000 || seconds < 1 || seconds > 21_600) throw new Error('Argument out of range');
          this.cache.set(key, { value, until: Date.now() + seconds * 1_000 });
        },
        remove: (key) => { this.cache.delete(key); },
        removeAll: (keys) => { for (const key of keys) this.cache.delete(key); },
      }) },
      LockService: { getScriptLock: () => ({
        waitLock: () => { if (this.locked) throw new Error('Lock timeout: nested lock'); this.locked = true; },
        releaseLock: () => { this.locked = false; },
      }) },
      PropertiesService: { getScriptProperties: () => ({
        getProperty: (key) => this.properties.get(key) ?? null, setProperty: (key, value) => { if (value.length > 9_000) throw new Error('Property too long'); this.properties.set(key, value); },
        getProperties: () => Object.fromEntries(this.properties), deleteProperty: (key) => { this.properties.delete(key); },
      }) },
      Utilities: {
        getUuid: () => randomUUID(),
        sleep: (ms) => { this.slept += ms; if (this.locked) throw new Error('Slept while holding the lock'); },
        computeHmacSha256Signature: (value, key) => [...createHmac('sha256', key).update(value).digest()].map((b) => (b > 127 ? b - 256 : b)),
        base64EncodeWebSafe: (bytes) => Buffer.from(Array.from(bytes, (b) => b & 255)).toString('base64url').padEnd(44, '='),
      },
      UrlFetchApp: { fetchAll: (requests) => {
        if (this.locked) throw new Error('Called out while holding the lock');
        return requests.map((request) => {
          if (!request.payload.every((b) => Number.isInteger(b) && b >= -128 && b <= 127)) throw new Error('Payload must be signed bytes');
          this.pushes.push({ ...request, body: Buffer.from(request.payload.map((b) => b & 255)) });
          return { getResponseCode: () => this.pushStatus.get(request.url) ?? 201, getContentText: () => '' };
        });
      }, fetch: (_url, { payload }) => {
        const claims = this.tokens.get(payload.id_token);
        return { getResponseCode: () => (claims ? 200 : 400), getContentText: () => JSON.stringify(claims ?? { error: 'invalid_token' }) };
      } },
      ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (content) => ({ content, setMimeType() { return this; } }) },
    });
  }

  addPerson(credential, name, extra = {}) {
    this.tokens.set(credential, {
      iss: 'https://accounts.google.com', aud: 'test-client', sub: `10000${credential}`, name, email: `${credential}@example.com`,
      email_verified: 'true', exp: String(Math.floor(Date.now() / 1_000) + 3_600), ...extra,
    });
  }
}
