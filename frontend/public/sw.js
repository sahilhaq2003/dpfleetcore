// DP FleetCore Resilient PWA Service Worker (v6 — Android WebAPK Installable + Zero White-Screen + Web Push)
const SHELL_CACHE = 'dpfleetcore-shell-v7';
const PRECACHE_URLS = ['/', '/login', '/manifest.webmanifest', '/manifest-admin.webmanifest', '/manifest-fleet.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => Promise.allSettled(PRECACHE_URLS.map((u) => cache.add(u))))
      .finally(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k !== SHELL_CACHE).map((k) => caches.delete(k)));
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'CLEAR_AND_UPDATE') {
    event.waitUntil(
      (async () => {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
        await self.skipWaiting();
      })(),
    );
  }
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  // Never intercept API, Socket.IO, cross-origin requests, or version check
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/socket.io/') || url.pathname === '/version.json') {
    return;
  }

  // Hashed static assets (/assets/*): cache-first so an open old app session NEVER hits a 404 white screen after a new deploy
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.open(SHELL_CACHE).then(async (cache) => {
        const cached = await cache.match(req);
        if (cached) return cached;
        const fresh = await fetch(req);
        if (fresh && fresh.ok) {
          cache.put(req, fresh.clone()).catch(() => undefined);
        }
        return fresh;
      }),
    );
    return;
  }

  // HTML navigations: network-first with cached shell fallback so waking the mobile app never shows a blank white screen
  if (req.mode === 'navigate') {
    event.respondWith(
      caches.open(SHELL_CACHE).then(async (cache) => {
        try {
          const fresh = await fetch(req);
          if (fresh && fresh.ok) {
            cache.put('/', fresh.clone()).catch(() => undefined);
          }
          return fresh;
        } catch {
          const fallback = (await cache.match(req)) || (await cache.match('/'));
          if (fallback) return fallback;
          throw new Error('Offline');
        }
      }),
    );
  }
});

// Background Web Push handler (wakes mobile device even when screen is off or app is closed)
self.addEventListener('push', (event) => {
  let data = { title: 'DP FleetCore', body: 'New fleet alert received.', priority: 'normal', url: '/', tag: 'dpfleetcore-alert', actions: [] };
  if (event.data) {
    try {
      const parsed = event.data.json();
      data = { ...data, ...parsed };
    } catch {
      const txt = event.data.text();
      if (txt) data.body = txt;
    }
  }
  const options = {
    body: data.body,
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    tag: data.tag || 'dpfleetcore-alert',
    renotify: false,
    vibrate: data.priority === 'urgent' ? [300, 100, 300, 100, 300] : [200, 100, 200],
    requireInteraction: data.priority === 'urgent',
    // Buttons (e.g. Accept on a new job): each opens the app at its own URL.
    actions: (Array.isArray(data.actions) ? data.actions : []).slice(0, 2).map((a) => ({ action: a.action, title: a.title })),
    data: { url: data.url || '/', actionUrls: Object.fromEntries((Array.isArray(data.actions) ? data.actions : []).map((a) => [a.action, a.url])) },
  };
  event.waitUntil(self.registration.showNotification(data.title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const nd = event.notification.data || {};
  const targetUrl = (event.action && nd.actionUrls && nd.actionUrls[event.action]) || nd.url || '/';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ('focus' in client) {
          client.focus();
          if ('navigate' in client && targetUrl && targetUrl !== '/') {
            return client.navigate(targetUrl).catch(() => client);
          }
          return client;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    }),
  );
});
