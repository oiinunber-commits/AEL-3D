/* Service worker do AEL 3D — instalável e rápido, sem travar em versão velha.
   - Navegação (HTML): rede primeiro; cache só como reserva offline.
   - Arquivos do próprio site (JS/CSS/ícones/modelo 3D): cache com
     atualização em segundo plano (stale-while-revalidate).
   - Nada de outro domínio entra no cache (Supabase, fotos externas etc.).
   O escopo é a pasta onde este arquivo está (ex.: /AEL-3D/ no GitHub Pages). */
const CACHE = 'ael3d-v1';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(['./', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png']))
      .catch(() => undefined)
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put('./', copy)).catch(() => undefined);
          return response;
        })
        .catch(() => caches.match('./')),
    );
    return;
  }

  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const cached = await cache.match(request);
      const network = fetch(request)
        .then((response) => {
          if (response.ok) cache.put(request, response.clone()).catch(() => undefined);
          return response;
        })
        .catch(() => cached);
      return cached || network;
    }),
  );
});
