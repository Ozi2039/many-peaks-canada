self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

// The fetch listener is needed by Chrome to treat the site as an installable
// app. Page navigations always go to the network so an update loads the newest
// HTML instead of a cached copy.
self.addEventListener('fetch', (event) => {
  if (event.request.mode !== 'navigate') return;
  event.respondWith(
    fetch(event.request.url, {
      cache: 'no-store',
      credentials: 'same-origin',
      redirect: 'follow',
    }).catch(() => fetch(event.request)),
  );
});
