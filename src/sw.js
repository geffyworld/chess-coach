/* Keeps the app working without a connection. The build fills in the versions and lists: see vite.config.ts. */
const APP = 'app-' + 'VERSION';
// The engine is large and rarely changes, so a new version of the app doesn't download it again.
const ENGINE = 'engine-stockfish-19-lite';
const FILES = ['FILES'];
// So does the art.
const ART = 'art-' + 'ART_VERSION';
const ART_FILES = ['ART_FILES'];
const ENGINE_FILES = ['engine/stockfish-19-lite-single.js', 'engine/stockfish-19-lite-single.wasm'];

self.addEventListener('install', event => {
  event.waitUntil(
    (async () => {
      const app = await caches.open(APP);
      await app.addAll(FILES.map(file => new Request(file, { cache: 'reload' })));
      const art = await caches.open(ART);
      if ((await art.keys()).length < ART_FILES.length) await art.addAll(ART_FILES);
      const engine = await caches.open(ENGINE);
      for (const file of ENGINE_FILES) if (!(await engine.match(file))) await engine.add(file);
      await self.skipWaiting();
    })()
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys())
        if (/^(app|art|engine)-/.test(name) && ![APP, ART, ENGINE].includes(name)) await caches.delete(name);
      await self.clients.claim();
    })()
  );
});

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) return;
  event.respondWith(request.mode === 'navigate' ? page(request) : file(request));
});

/** The saved page, so that it always matches the saved files. A new version is fetched behind it and used next time. */
async function page(request) {
  const app = await caches.open(APP);
  return (await app.match('./', { ignoreVary: true })) ?? fetch(request);
}

async function file(request) {
  return (await (await caches.open(APP)).match(request, { ignoreSearch: true, ignoreVary: true })) ?? (await caches.match(request, { ignoreSearch: true, ignoreVary: true })) ?? fetch(request);
}
