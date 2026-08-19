// ═════════════════════════════════════════════════════════════════
// CACHE VERSIONADO — ¡INCREMENTAR EN CADA DESPLIEGUE!
// Formato: trvzst-vYYYY.MM.DD (o trvzst-build-XXXXX en un CI/CD).
// Al cambiar el nombre, el activate() borra automáticamente las cachés
// antiguas (ver abajo), así los usuarios no se quedan con recursos viejos.
// ═════════════════════════════════════════════════════════════════
const CACHE_NAME = 'trvzst-v2026.08.07';

const ASSETS = [
  '/',
  '/index.html',
  '/css/trvzst-style.css',
  '/css/tokens.css',
  '/css/subtitles.css',
  '/css/enhancements.css',
  '/css/comments-enhanced.css',
  '/js/ai-features.js',
  '/js/audio-advanced.js',
  '/js/cine-nocturno.js',
  '/js/comments-enhanced.js',
  '/js/i18n.js',
  '/js/player-cleanup-manager.js',
  '/js/player-controls.js',
  '/js/player-core.js',
  '/js/player-features.js',
  '/js/player-init.js',
  '/js/player-logger.js',
  '/js/player-navbar.js',
  '/js/player-overlays.js',
  '/js/player-storage.js',
  '/js/player-supabase.js',
  '/js/player-video-manager.js',
  '/js/snapshot-editor.js',
  '/js/speed-pitch-sync.js',
  '/js/stats-ui.js',
  '/js/subtitle-parser.js',
  '/js/subtitle-system.js',
  '/js/testing-playground.js',
  '/js/theme-init.js',
  '/js/trvszt-config.js',
  '/js/video-effects.js',
  '/images/icon-192.png',
  '/images/icon-512.png',
  '/images/icon-maskable-512.png',
  '/images/iconowebxd.ico',
  '/offline.html',
  '/Locales/en.json',
  '/Locales/es.json',
  '/css/advanced-settings.css',
  '/css/modal-optimizations.css',
  '/css/trvzst-style-perf.css',
  '/css/smart.css',
  '/js/trvzst-smart.js'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('message', event => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(cacheNames => {
      return Promise.all(
        cacheNames.filter(name => name !== CACHE_NAME)
                  .map(name => caches.delete(name))
      );
    })
    .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  // Navigation requests: try network, fallback to offline page
  if (event.request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request)
        .catch(() => caches.match('/offline.html'))
    );
    return;
  }

  // Other requests: cache-first
  event.respondWith(
    caches.match(event.request)
      .then(cached => cached || fetch(event.request).then(response => {
        // Put response in cache
        return caches.open(CACHE_NAME).then(cache => {
          cache.put(event.request, response.clone());
          return response;
        });
      }))
  );
});