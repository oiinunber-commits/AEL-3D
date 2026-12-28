/* Service worker do AEL 3D — instalável e rápido, sem travar em versão velha.
   - Navegação (HTML): rede primeiro; cache só como reserva offline.
   - Assets com hash no nome (/assets/index-XXXX.js): cache com atualização
     em segundo plano — o nome muda a cada versão, nunca fica velho.
   - Arquivos de nome FIXO (modelo 3D, ícones, manifest): rede primeiro.
     Antes eram stale-while-revalidate e a primeira abertura após publicar
     servia o modelo/ícone antigo (usuário via a versão anterior e achava
     que a correção não tinha sido feita).
   - Nada de outro domínio entra no cache (Supabase, fotos externas etc.).
   - skipWaiting + clients.claim: versão nova assume na hora, sem o usuário
     limpar dados. O nome do cache muda a cada mudança deste arquivo. */
const CACHE = 'ael3d-v2';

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

  const networkFirst = () => fetch(request)
    .then((response) => {
      if (response.ok) {
        const copy = response.clone();
        caches.open(CACHE).then((cache) => cache.put(request, copy)).catch(() => undefined);
      }
      return response;
    })
    .catch(() => caches.match(request).then((cached) => cached || caches.match('./')));

  if (request.mode === 'navigate') {
    event.respondWith(networkFirst());
    return;
  }

  // Só assets com hash (nome muda por versão) podem vir do cache primeiro.
  if (url.pathname.includes('/assets/')) {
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
    return;
  }

  event.respondWith(networkFirst());
});
