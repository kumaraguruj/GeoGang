/* Opens GeoGang without a signal, and rings this phone while GeoGang is closed. Messages are AlertMessage in shared/protocol.ts. */
// vite.pages.config.ts fills these two in.
const VERSION = 'dev';
const FILES = [];
const RINGS = 10;
const RING_GAP_MS = 5_000;
const scope = self.registration.scope;
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

const SHELL = `shell-${VERSION}`;
const MAP = 'map-1';
const MAP_HOST = 'tiles.openfreemap.org';
const MAX_MAP_FILES = 1_500;
const PATIENCE_MS = 4_000;

async function keepShell() {
  const cache = await caches.open(SHELL);
  await cache.addAll([new Request(scope, { cache: 'reload' }), ...[...FILES, 'icon-192.png', 'badge-96.png', 'favicon.svg', 'manifest.webmanifest'].map((file) => scope + file)]);
}
async function dropOldShells() {
  for (const name of await caches.keys()) if (name.startsWith('shell-') && name !== SHELL) await caches.delete(name);
}
self.addEventListener('install', (event) => { self.skipWaiting(); event.waitUntil(keepShell()); });
self.addEventListener('activate', (event) => event.waitUntil(Promise.all([dropOldShells(), self.clients.claim()])));

/** The network's answer, or the kept copy if the network fails or is too slow. */
async function networkFirst(request, kept, keep) {
  const network = fetch(request).then((response) => { if (response.ok) keep?.(response.clone()); return response; });
  const slow = wait(PATIENCE_MS).then(kept);
  try { return await Promise.race([network, slow.then((copy) => copy ?? network)]); } catch (error) {
    const copy = await kept();
    if (copy) return copy;
    throw error;
  }
}

let mapFilesAdded = 0;
async function keepMapFile(key, response) {
  try {
    const cache = await caches.open(MAP);
    await cache.put(key, response);
    mapFilesAdded += 1;
    if (mapFilesAdded % 100 !== 1) return;
    const keys = await cache.keys();
    for (const old of keys.slice(0, Math.max(0, keys.length - MAX_MAP_FILES))) await cache.delete(old);
  } catch { /* Out of space. The map still works online. */ }
}
/** Parts of the map this phone has shown before stay available. */
async function mapFile(request) {
  // The address of a map square includes the date of the map data. Without it, an older copy still matches.
  const key = request.url.replace(/(\/planet)\/[^/]+(\/\d+\/\d+\/\d+)/, '$1$2');
  const kept = async () => (await caches.open(MAP)).match(key);
  if (/\/styles\/|\/planet$|\.json$/.test(new URL(request.url).pathname)) return networkFirst(request, kept, (copy) => void keepMapFile(key, copy));
  const copy = await kept();
  if (copy) return copy;
  const response = await fetch(request);
  if (response.ok) void keepMapFile(key, response.clone());
  return response;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || VERSION === 'dev') return;
  const url = new URL(request.url);
  if (url.host === MAP_HOST) { event.respondWith(mapFile(request)); return; }
  if (!request.url.startsWith(scope) || url.pathname.endsWith('/privacy.html')) return;
  if (request.mode === 'navigate') event.respondWith(networkFirst(request, async () => (await caches.open(SHELL)).match(scope)));
  else event.respondWith(caches.open(SHELL).then((cache) => cache.match(request)).then((copy) => copy ?? fetch(request)));
});

/** The page leaves the chosen language's phrases here. Without them, the phrase itself is the English. */
async function wordsNow() {
  try { return await (await (await caches.open('words')).match(`${scope}words.json`)).json(); } catch { return { lang: 'en', phrases: {} }; }
}

function describe(m, { lang, phrases }) {
  const time = new Date(m.at).toLocaleTimeString(lang === 'en' ? [] : `${lang}-IN-u-nu-latn`, { hour: 'numeric', minute: '2-digit' });
  const values = { person: m.person, group: m.groupName, stop: m.stop, time };
  const say = (phrase) => (phrases[phrase] ?? phrase).replace(/\{(\w+)\}/g, (whole, name) => values[name] ?? whole);
  const place = typeof m.lat === 'number' && typeof m.lng === 'number';
  if (m.kind === 'sos') {
    return {
      title: say('SOS: {person} needs help'), tag: `sos-${m.groupId}-${m.userId}`, rings: true, buzz: [600, 150, 600, 150, 600],
      body: say(place ? '{group}, sent at {time}. Tap to see where they are.' : '{group}, sent at {time}. Their location hasn’t arrived yet.'),
      actions: [...(place ? [{ action: 'directions', title: say('Directions') }] : []), { action: 'quiet', title: say('Stop ringing') }],
    };
  }
  if (m.kind === 'safe') return { title: say('{person} is safe'), tag: `sos-${m.groupId}-${m.userId}`, body: say('{group}. The SOS ended at {time}.'), buzz: [200] };
  if (m.kind === 'coming') return { title: say('{person} is on the way to you'), tag: `coming-${m.groupId}-${m.userId}`, body: say('{group}, sent at {time}. Tap to see where they are.'), buzz: [300, 100, 300] };
  if (m.kind === 'reached') return { title: say('{person} reached {stop}'), tag: `stop-${m.groupId}-${m.userId}`, body: say('{group}, at {time}'), buzz: [200, 100, 200] };
  return {
    title: say('Test alert: this is how an SOS rings'), tag: 'test', rings: true, buzz: [600, 150, 600, 150, 600], body: say('It keeps ringing for about a minute, or until you stop it.'),
    actions: [{ action: 'quiet', title: say('Stop ringing') }],
  };
}

const show = (m, d, quiet) => self.registration.showNotification(d.title, {
  body: d.body, tag: d.tag, icon: `${scope}icon-192.png`, badge: `${scope}badge-96.png`, timestamp: m.at,
  data: { message: m, quiet }, actions: quiet ? (d.actions ?? []).filter((a) => a.action !== 'quiet') : d.actions ?? [],
  requireInteraction: m.kind === 'sos', renotify: !quiet, ...(quiet ? { silent: true } : { vibrate: d.buzz }),
});

/** Asks each page, because the address browsers report is the one it was first opened at. No answer means no. */
async function isOnScreen(groupId) {
  const pages = await self.clients.matchAll({ type: 'window' });
  const answers = pages.filter((p) => p.visibilityState === 'visible').map((page) => Promise.race([wait(500), new Promise((done) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = ({ data }) => done(data === groupId);
    page.postMessage('which-group', [port2]);
  })]));
  return (await Promise.all(answers)).includes(true);
}

async function ring(m) {
  const d = describe(m, await wordsNow());
  // An open group sounds its own alarm.
  const open = m.kind !== 'test' && await isOnScreen(m.groupId);
  await show(m, d, open);
  if (open || !d.rings) return;
  for (let i = 1; i < RINGS; i++) {
    await wait(RING_GAP_MS);
    const [current] = await self.registration.getNotifications({ tag: d.tag });
    // Gone, answered, or replaced by "is safe".
    if (!current || current.data?.quiet || current.data?.message.kind !== m.kind || current.data.message.at !== m.at) return;
    await show(m, d, false);
  }
}

self.addEventListener('push', (event) => {
  let message;
  try { message = event.data.json(); } catch { message = null; }
  // Browsers take the permission away from a page that receives an alert and shows nothing.
  event.waitUntil(message?.kind ? ring(message) : self.registration.showNotification('GeoGang', { body: 'Something happened in your group. Tap to see.', tag: 'other' }));
});

async function openGroup(groupId) {
  const url = groupId ? `${scope}g/${groupId}` : scope;
  const pages = await self.clients.matchAll({ type: 'window' });
  const [page] = pages;
  if (page) {
    try {
      await page.navigate(url);
      await page.focus();
      return;
    } catch { /* A page this worker doesn't control can't be moved, so open another. */ }
  }
  await self.clients.openWindow(url);
}

self.addEventListener('notificationclick', (event) => {
  const { message } = event.notification.data ?? {};
  event.notification.close();
  if (event.action === 'quiet') {
    if (message?.kind === 'sos') event.waitUntil(wordsNow().then((words) => show(message, describe(message, words), true)));
  } else if (event.action === 'directions') {
    event.waitUntil(self.clients.openWindow(`https://www.google.com/maps/dir/?api=1&destination=${message.lat},${message.lng}`));
  } else event.waitUntil(openGroup(message?.groupId));
});
