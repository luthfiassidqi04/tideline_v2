/// <reference lib="webworker" />
import { precacheAndRoute, cleanupOutdatedCaches, createHandlerBoundToURL } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { checkAndNotify, PERIODIC_TAG } from './lib/notifyRunner.js';
import { setMeta } from './lib/db.js';

// App shell + all built assets are precached, so the app opens and works with no connection.
precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();
registerRoute(new NavigationRoute(createHandlerBoundToURL('index.html')));

self.addEventListener('message', e => { if (e.data?.type === 'SKIP_WAITING') self.skipWaiting(); });
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

const show = n => self.registration.showNotification(n.title, {
  body: n.body, tag: n.tag, icon: 'icons/icon-192.png', badge: 'icons/badge-96.png', data: { type: n.type }, renotify: false, silent: false
});

// Android Chrome may run this a few times a day for an installed app. Timing is decided by the browser.
self.addEventListener('periodicsync', e => {
  if (e.tag !== PERIODIC_TAG) return;
  e.waitUntil((async () => {
    await setMeta('lastBackgroundCheck', Date.now());   // shown in Settings, so you can see whether Chrome ever wakes the app
    await checkAndNotify({ events: ['tick'], deliver: show });
  })());
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (all.length) return all[0].focus();
    return self.clients.openWindow('./');
  })());
});
