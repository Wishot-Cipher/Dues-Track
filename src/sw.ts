/// <reference lib="webworker" />
import { clientsClaim } from 'workbox-core';
import { precacheAndRoute, cleanupOutdatedCaches } from 'workbox-precaching';
import { registerRoute } from 'workbox-routing';
import { CacheFirst } from 'workbox-strategies';
import { ExpirationPlugin } from 'workbox-expiration';
import { CacheableResponsePlugin } from 'workbox-cacheable-response';

declare let self: ServiceWorkerGlobalScope;

// Self claim to take control immediately
self.skipWaiting();
clientsClaim();

// Cleanup old caches
cleanupOutdatedCaches();

// Precache the app shell only (see shellOnly in vite.config.ts)
precacheAndRoute(self.__WB_MANIFEST);

// Page chunks, styles and fonts that are NOT part of the precached shell. Filenames are content-hashed,
// so CacheFirst is safe: a changed file has a new name. Old entries expire; a tab opened before a deploy
// keeps working from this cache while the app reloads onto the new build.
registerRoute(
  ({ url }) =>
    url.origin === self.location.origin &&
    url.pathname.startsWith('/assets/') &&
    /\.(?:js|mjs|css|woff2?)$/.test(url.pathname),
  new CacheFirst({
    cacheName: 'app-chunks',
    plugins: [
      new CacheableResponsePlugin({ statuses: [200] }),
      new ExpirationPlugin({ maxEntries: 150, maxAgeSeconds: 60 * 60 * 24 * 30, purgeOnQuotaError: true }),
    ],
  })
);

// Cache Google Fonts
registerRoute(
  /^https:\/\/fonts\.googleapis\.com\/.*/i,
  new CacheFirst({
    cacheName: 'google-fonts-cache',
    plugins: [
      new CacheableResponsePlugin({ statuses: [0, 200] }),
      new ExpirationPlugin({ maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365 })
    ]
  })
);

// Cache only Supabase Storage (public assets) — NEVER cache auth/RPC/data endpoints
// Sensitive data (payments, student info) must not persist in Cache Storage
registerRoute(
  /^https:\/\/.*\.supabase\.co\/storage\/.*/i,
  new CacheFirst({
    cacheName: 'supabase-storage-cache',
    plugins: [
      new CacheableResponsePlugin({ statuses: [0, 200] }),
      new ExpirationPlugin({ maxEntries: 30, maxAgeSeconds: 60 * 60 * 24 * 7 })
    ],
  })
);

// Cache images
registerRoute(
  /\.(?:png|jpg|jpeg|svg|gif|webp)$/,
  new CacheFirst({
    cacheName: 'images-cache',
    plugins: [
      new ExpirationPlugin({ maxEntries: 60, maxAgeSeconds: 60 * 60 * 24 * 30 })
    ]
  })
);

// ========================================
// PUSH NOTIFICATION HANDLERS
// ========================================

// Push event - when a push notification is received from server
self.addEventListener('push', (event) => {
  console.log('[SW] Push event received:', event);
  
  let data: {
    title: string;
    body: string;
    icon: string;
    badge: string;
    tag: string;
    url?: string;
    data?: Record<string, unknown>;
    requireInteraction?: boolean;
  } = {
    title: 'Payvexo',
    body: 'You have a new notification',
    icon: '/payvexo-p-icon-192-v2.png',
    badge: '/payvexo-p-icon-192-v2.png',
    tag: 'general',
    data: {
      url: '/'
    }
  };
  
  // Parse push payload
  if (event.data) {
    try {
      const payload = event.data.json();
      data = { ...data, ...payload };
    } catch (e) {
      console.error('[SW] Error parsing push data:', e);
      data.body = event.data.text();
    }
  }
  
  const options: NotificationOptions = {
    body: data.body,
    icon: data.icon || '/payvexo-p-icon-192-v2.png',
    badge: data.badge || '/payvexo-p-icon-192-v2.png',
    tag: data.tag || 'general',
    // vibrate is supported in service workers but not in TS NotificationOptions
    data: {
      ...(data.data || {}),
      url: data.url || (typeof data.data?.url === 'string' ? data.data.url : '/'),
    },
    requireInteraction: data.requireInteraction || false,
  };
  
  event.waitUntil(
    self.registration.showNotification(data.title, options)
  );
});

// Notification click - when user clicks on a notification
self.addEventListener('notificationclick', (event) => {
  console.log('[SW] Notification clicked:', event);

  event.notification.close();

  const rawUrl = event.notification.data?.url;

  // Handle action clicks
  if (event.action === 'dismiss') {
    return;
  }

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (clientList) => {
      // Multi-tenant prefix: payment/claim notifications are sent with
      // bare paths like /payment/abc or /dashboard. Those 404 inside an
      // org because the actual route is /<orgSlug>/payment/abc. If we
      // have an open window already, lift its org slug from the URL
      // and prefix unprefixed paths. /<orgSlug>/ wins over a bare /.
      try {
        const orgSlug = (() => {
          for (const c of clientList) {
            try {
              const u = new URL(c.url);
              const seg = u.pathname.split('/').filter(Boolean)[0];
              // First path segment is the org slug when it's not a
              // top-level marketing route. Treat known top-level
              // segments as "no org slug".
              if (seg && !['login', 'signup', 'platform', 'create-organization', 'reset-password'].includes(seg)) {
                return seg;
              }
            } catch { /* ignore malformed client URL */ }
          }
          return null;
        })();

        let targetUrl: URL;
        try {
          targetUrl = new URL(typeof rawUrl === 'string' ? rawUrl : '/', self.location.origin);
          if (targetUrl.origin !== self.location.origin) targetUrl = new URL('/', self.location.origin);
        } catch {
          targetUrl = new URL('/', self.location.origin);
        }

        const rootPaths = new Set([
          'dashboard', 'events', 'claim', 'payments', 'notifications', 'groups', 'tickets',
          'payment', 'receipt', 'profile', 'settings', 'change-password', 'complete-profile',
          'verify-email', 'confirm-delete', 'admin', 'overview', 'add-faculty', 'f', 'd', 'g',
          'contribute', 'donate', 'join', 'ticket', 'results', 'forgot-password', 'reset-password',
          'login',
        ]);
        const firstSegment = targetUrl.pathname.split('/').filter(Boolean)[0];
        if (
          orgSlug &&
          firstSegment &&
          firstSegment !== encodeURIComponent(orgSlug) &&
          rootPaths.has(firstSegment)
        ) {
          targetUrl.pathname = `/${encodeURIComponent(orgSlug)}${targetUrl.pathname}`;
        }

        const urlToOpen = targetUrl.href;

        for (const client of clientList) {
          try {
            if (new URL(client.url).origin !== self.location.origin) continue;
            await client.focus();
            await client.navigate(urlToOpen);
            return;
          } catch {
            continue;
          }
        }
        if (self.clients.openWindow) return self.clients.openWindow(urlToOpen);
      } catch (e) {
        console.warn('[SW] Failed to apply org prefix to notification URL', e);
      }
    })
  );
});

// Notification close event
self.addEventListener('notificationclose', (event) => {
  console.log('[SW] Notification closed:', event.notification.tag);
});

// Message event - for communication with the main app
self.addEventListener('message', (event) => {
  console.log('[SW] Message received:', event.data);
  
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

console.log('[SW] Custom service worker with push notifications loaded');
