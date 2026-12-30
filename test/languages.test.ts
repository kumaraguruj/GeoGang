import { readdirSync, readFileSync } from 'node:fs';
import { afterEach, expect, test } from 'vitest';
import { agoText, distanceText, durationText } from '../web/src/format.ts';
import { setLang, t, translated } from '../web/src/i18n.tsx';
import { strings } from '../web/src/strings/index.ts';

afterEach(() => setLang('en'));
const marks = (text: string) => [...(text.match(/\{\w+\}/g) ?? []), ...(text.match(/\*/g) ?? [])].sort();
const SCRIPTS = [/\p{Script=Tamil}/u, /\p{Script=Malayalam}/u, /\p{Script=Telugu}/u, /\p{Script=Kannada}/u, /\p{Script=Devanagari}/u];

test('every phrase is translated, in the right script, with the same blanks and bold marks', () => {
  for (const [english, all] of Object.entries(strings)) {
    all.forEach((text, i) => {
      expect(marks(text), `${english} -> ${text}`).toEqual(marks(english));
      expect(text, english).toMatch(SCRIPTS[i]!);
      SCRIPTS.forEach((other, j) => { if (j !== i) expect(text, english).not.toMatch(other); });
    });
  }
});

test('everything the server can say has a translation', () => {
  const read = (folder: string) => readdirSync(folder).filter((f) => f.endsWith('.ts')).map((f) => readFileSync(`${folder}/${f}`, 'utf8')).join('\n');
  const source = [read('server'), read('gas'), readFileSync('shared/protocol.ts', 'utf8')].join('\n')
    .replace('${MAX_STOPS}', '20').replace('${MAX_MEMBERS}', '50').replace('${MAX_GROUPS_PER_USER}', '20');
  const said = [
    ...source.matchAll(/AppError\(\d+, (['`])(.+?)\1\)/g), ...source.matchAll(/\b(?:text\(body, '\w+', [\d_]+, )(')(.+?)'\)/g),
    ...source.matchAll(/error: (')(.+?)'/g), ...source.matchAll(/\.(?:min|max)\(\d+, (')(.+?)'\)/g),
  ].map((m) => m[2]!);
  expect(said.length).toBeGreaterThan(30);
  expect(said.filter((message) => !(message in strings))).toEqual([]);
});

test('no screen has English left in its code', () => {
  const left = readdirSync('web/src').filter((f) => f.endsWith('.tsx')).flatMap((file) =>
    [...readFileSync(`web/src/${file}`, 'utf8').matchAll(/>\s*([A-Z][a-z’]+(?: [a-z]+)[^<>{}]*)<|(?:aria-label|title|placeholder)="([^"]+)"/g)].map((m) => `${file}: ${m[1] ?? m[2]}`));
  expect(left.filter((l) => !l.endsWith('K7M-4QX'))).toEqual([]);
});

test('numbers, times and server messages follow the language', () => {
  setLang('ta');
  expect([distanceText(5_240), durationText(7_800), agoText(14 * 60_000)]).toEqual(['5.2 கி.மீ', '2 மணி 10 நிமி', '14 நிமிடம் முன்']);
  expect(t('{person} reached {stop}', { person: 'Ravi', stop: 'Pamba' })).toBe('Ravi சென்றடைந்த இடம்: Pamba');
  expect(translated('This SOS has ended.')).toBe('இந்த SOS முடிந்துவிட்டது.');
  expect(translated('Something new')).toBe('Something new');
});
