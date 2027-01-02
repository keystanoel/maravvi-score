// Match alerts, plus the last scores when there is no signal.
const C = 'score-v6';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname === '/api/live') return;
  const keep = e.request.mode === 'navigate' ? '/' : /^\/(api\/(pl\/)?(home|stats)$|app\.js|loading\.js|share\.js|vendor\/|match\.js|player\.js|styles\.css|fonts\/|img\/)/.test(u.pathname) ? e.request : null;
  if (!keep) return;
  e.respondWith(fetch(e.request).then((r) => {
    // Any page address loads the same app, so the home page stands in for all of them offline
    if (r.ok && (keep !== '/' || u.pathname === '/')) { const copy = r.clone(); e.waitUntil(caches.open(C).then((c) => c.put(keep, copy))); }
    return r;
  }).catch(async (err) => { const hit = await caches.match(keep, { ignoreSearch: true }); if (hit) return hit; throw err; }));
});
self.addEventListener('push', (e) => {
  const d = e.data ? e.data.json() : {};
  e.waitUntil(self.registration.showNotification(d.title || 'Maravvi Score', { body: d.body, tag: d.tag, icon: '/img/icon-192.png', badge: '/img/badge.png', data: { url: d.url || '/' } }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL(e.notification.data.url, location.origin).href;
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then(async (all) => {
    for (const c of all) { try { await c.focus(); return await c.navigate(url); } catch { /* try the next one */ } }
    return self.clients.openWindow(url);
  }));
});
