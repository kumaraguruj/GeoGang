import { useSyncExternalStore } from 'react';
import { Icon } from './Icon.tsx';
import { strings, type Phrase } from './strings/index.ts';

export const LANGUAGES = { en: 'English', ta: 'தமிழ்', ml: 'മലയാളം', te: 'తెలుగు', kn: 'ಕನ್ನಡ', hi: 'हिन्दी' } as const;
export type Lang = keyof typeof LANGUAGES;
/** Matches the order in strings/. */
const COLUMN: Lang[] = ['ta', 'ml', 'te', 'kn', 'hi'];
const KEY = 'geogang.language';
const isLang = (value: unknown): value is Lang => typeof value === 'string' && value in LANGUAGES;

/** The person's choice, or else the first of their phone's languages that GeoGang speaks. */
function firstLang(): Lang {
  try { const saved = localStorage.getItem(KEY); if (isLang(saved)) return saved; } catch { /* Use the phone's language. */ }
  return navigator.languages.map((l) => l.slice(0, 2).toLowerCase()).find(isLang) ?? 'en';
}

let lang: Lang = 'en';
const listeners = new Set<() => void>();
type Vars = Record<string, string | number>;
const lookUp = (phrase: Phrase) => (lang === 'en' ? phrase : strings[phrase][COLUMN.indexOf(lang)]!);
const fill = (text: string, vars: Vars) => text.replace(/\{(\w+)\}/g, (whole, name: string) => String(vars[name] ?? whole));

export const t = (phrase: Phrase, vars: Vars = {}) => fill(lookUp(phrase), vars);
/** For messages that come from the server, which always answers in English. */
export const translated = (message: string) => (message in strings ? lookUp(message as Phrase) : message);

/** Like `t`, with the *starred* parts in bold. */
export function Rich({ phrase, vars = {} }: { phrase: Phrase; vars?: Vars }) {
  // Split first, so a star in someone's name stays a star.
  return lookUp(phrase).split('*').map((part, i) => (i % 2 ? <strong key={i}>{fill(part, vars)}</strong> : fill(part, vars)));
}

/** Everyday digits in every language, because people read these numbers out to each other. */
export const clock = (at: number, options: Intl.DateTimeFormatOptions = {}) =>
  new Date(at).toLocaleString(lang === 'en' ? [] : `${lang}-IN-u-nu-latn`, { hour: 'numeric', minute: '2-digit', ...options });

const FOR_ALERTS = [
  'SOS: {person} needs help', '{group}, sent at {time}. Tap to see where they are.', '{group}, sent at {time}. Their location hasn’t arrived yet.',
  'Directions', 'Stop ringing', '{person} is safe', '{group}. The SOS ended at {time}.', '{person} is on the way to you',
  '{person} reached {stop}', '{group}, at {time}', 'Test alert: this is how an SOS rings', 'It keeps ringing for about a minute, or until you stop it.',
] as const satisfies Phrase[];

/** sw.js runs while the page is closed and can't read the page's settings, so leave it its words. */
async function tellWorker(): Promise<void> {
  const words = { lang, phrases: Object.fromEntries(FOR_ALERTS.map((phrase) => [phrase, lookUp(phrase)])) };
  await (await caches.open('words')).put(`${import.meta.env.BASE_URL}words.json`, new Response(JSON.stringify(words)));
}

function apply(next: Lang): void {
  lang = next;
  if (typeof document !== 'undefined') {
    document.documentElement.lang = next;
    if ('caches' in window) tellWorker().catch(() => undefined);
  }
  for (const listener of listeners) listener();
}
if (typeof document !== 'undefined') apply(firstLang());

export function setLang(next: Lang): void {
  try { localStorage.setItem(KEY, next); } catch { /* It lasts until the page closes. */ }
  apply(next);
}
/** Call this in the topmost component, so that everything is drawn again when the language changes. */
export const useLang = () => useSyncExternalStore((listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; }, () => lang);

export function LanguagePicker() {
  const current = useLang();
  return (
    <label className="language">
      <Icon name="globe" size={20} />
      {/* "Language" stays visible to screen readers in English too, for someone who can't read the current one. */}
      <select aria-label={current === 'en' ? 'Language' : `${t('Language')} (Language)`} value={current} onChange={(e) => setLang(e.target.value as Lang)}>
        {Object.entries(LANGUAGES).map(([code, name]) => <option key={code} value={code} lang={code}>{name}</option>)}
      </select>
    </label>
  );
}
