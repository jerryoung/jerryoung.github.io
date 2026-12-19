'use strict';

// Replace the previous blog's root-scoped service worker on returning browsers.
self.addEventListener('install', event => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    await caches.delete(`sw-precache-v3--${self.registration.scope}`);
    await self.clients.claim();
    await self.registration.unregister();
  })());
});
