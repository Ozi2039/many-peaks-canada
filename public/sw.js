self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

// Let the browser handle every request normally. The fetch listener is needed
// by Chrome to treat the site as an installable app.
self.addEventListener('fetch', () => {});
