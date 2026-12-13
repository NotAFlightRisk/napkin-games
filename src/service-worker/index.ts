import { version } from '$app/env';
import { assets, immutable, prerendered } from '$app/manifest';
import { self } from '$app/service-worker';

const CACHE = `napkin-${version}`;
const SHELL = [
  ...immutable.map(({ path }) => path),
  ...assets
    .map(({ path }) => path)
    .filter(
      (path) => !path.startsWith('_') && !path.startsWith('screenshots/') && path !== 'og.png'
    ),
  ...prerendered.map(({ path }) => path)
].map((path) => `/${path}`);
const owned = new Set(SHELL);

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)))
      )
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'skip') void self.skipWaiting();
});

/** Join links all share one page, and the game page takes its id from the query */
function shellFor(url: URL) {
  if (url.pathname.startsWith('/join/')) return '/join';
  return url.pathname.replace(/(.)\/$/, '$1');
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;

  const path = shellFor(url);
  if (!owned.has(path)) return;

  // the cache holds one whole version, so pages and code never mix across a deploy
  event.respondWith(
    caches.match(path, { cacheName: CACHE }).then((cached) => cached ?? fetch(request))
  );
});
