// Bei jeder Veröffentlichung erhöhen, damit alle Dateien gemeinsam aktualisiert werden.
const CACHE = 'kraft-app-20';
const FILES = ['./', 'index.html', 'cycling.html', 'cycling.css', 'cycling-core.js', 'cycling-ui.js', 'styles.css', 'app.js', 'arrange.js', 'routes.js', 'body.js', 'body3d.js', 'body.bin', 'body.json', 'stage.js', 'charts.js', 'coros.js', 'coros-data.js', 'coros-sync.js', 'demo.js', 'dom.js', 'garmin-files.js', 'view-garmin.js', 'exercises.js', 'model.js', 'store.js', 'activities.js', 'analysis.js', 'coach.js', 'coros-import.js', 'load.js', 'month.js', 'progress.js', 'muscle-map.js', 'readiness.js', 'status.js',
  'view-today.js', 'view-recovery.js', 'view-load.js', 'view-strength.js', 'view-settings.js', 'view-parts.js', 'manifest.webmanifest', 'torq-180.png', 'torq-512.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))));
});
// Erst übernehmen, wenn die App verlassen wird. Sonst mischen sich beim Laden alte und neue Dateien.
self.addEventListener('message', (event) => { if (event.data === 'update') self.skipWaiting(); });
self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('kraft-app-') && k !== CACHE).map((k) => caches.delete(k)))));
});
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  event.respondWith(caches.open(CACHE).then(async (cache) => (await cache.match(request, { ignoreSearch: request.mode === 'navigate' })) ?? fetch(request)));
});
