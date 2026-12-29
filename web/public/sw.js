/* Rings this phone while GeoGang is closed. Messages are AlertMessage in shared/protocol.ts. */
const RINGS = 10;
const RING_GAP_MS = 5_000;
const scope = self.registration.scope;
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

function describe(m) {
  const time = new Date(m.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const place = typeof m.lat === 'number' && typeof m.lng === 'number';
  if (m.kind === 'sos') {
    return {
      title: `SOS: ${m.person} needs help`, tag: `sos-${m.groupId}-${m.userId}`, rings: true, buzz: [600, 150, 600, 150, 600],
      body: `${m.groupName}, sent at ${time}. ${place ? 'Tap to see where they are.' : 'Their location hasn’t arrived yet.'}`,
      actions: [...(place ? [{ action: 'directions', title: 'Directions' }] : []), { action: 'quiet', title: 'Stop ringing' }],
    };
  }
  if (m.kind === 'safe') return { title: `${m.person} is safe`, tag: `sos-${m.groupId}-${m.userId}`, body: `${m.groupName}. The SOS ended at ${time}.`, buzz: [200] };
  if (m.kind === 'reached') return { title: `${m.person} reached ${m.stop}`, tag: `stop-${m.groupId}-${m.userId}`, body: `${m.groupName}, at ${time}`, buzz: [200, 100, 200] };
  return {
    title: 'Test alert: this is how an SOS rings', tag: 'test', rings: true, buzz: [600, 150, 600, 150, 600], body: 'It keeps ringing for about a minute, or until you stop it.',
    actions: [{ action: 'quiet', title: 'Stop ringing' }],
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
  const d = describe(m);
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
    if (message?.kind === 'sos') event.waitUntil(show(message, describe(message), true));
  } else if (event.action === 'directions') {
    event.waitUntil(self.clients.openWindow(`https://www.google.com/maps/dir/?api=1&destination=${message.lat},${message.lng}`));
  } else event.waitUntil(openGroup(message?.groupId));
});
