'use strict';
// Modern owns its shell cache. It never evicts Legacy's cache or saved offline media.
const VERSION = '__VERSION__';
const PREFIX = 'superstation-modern-shell-';
const NAME = PREFIX + VERSION;
const SHELL = ['/modern', '/modern/assets/app.js', '/modern/assets/style.css', '/modern/assets/catalog-worker.js', '/modern/languages.json'];
self.addEventListener('install', event => {
  event.waitUntil(caches.open(NAME).then(cache => Promise.all(SHELL.map(async path => {
    try { const response = await fetch(path, { credentials: 'same-origin', cache: 'no-store' }); if (response.ok && !response.redirected) await cache.put(path, response); } catch {}
  }))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith(PREFIX) && key !== NAME).map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('message', event => {
  if (event.data?.type !== 'language' || !/^[a-z]{2,3}(?:-[a-z0-9]{2,8})?$/.test(event.data.code || '')) return;
  const path = `/modern/lang/${event.data.code}.json`;
  event.waitUntil(fetch(path, { credentials: 'same-origin', cache: 'no-store' }).then(async response => { if (response.ok) { const cache = await caches.open(NAME); await cache.put(path, response); } }).catch(() => {}));
});
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin || event.request.method !== 'GET') return;
  const path = url.pathname;
  if (!SHELL.includes(path) && !/^\/modern\/(?:lang|errors)\/[a-z0-9-]+\.json$/.test(path)) return;
  event.respondWith(fetch(new Request(event.request, { cache: 'no-store' })).then(async response => {
    if (response.ok && !response.redirected) { const cache = await caches.open(NAME); await cache.put(path, response.clone()); }
    return response;
  }).catch(async () => { const response = await caches.match(path); return response || new Response('', { status: 503 }); }));
});
// A notification (a new episode, a wishlist arrival) opens its title in Modern: the open window if there is one.
self.addEventListener('notificationclick', event => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || '/modern';
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    const open = list.find(c => new URL(c.url).pathname.startsWith('/modern'));
    if (open) { open.navigate(url).catch(() => {}); return open.focus(); }
    return self.clients.openWindow(url);
  }));
});
