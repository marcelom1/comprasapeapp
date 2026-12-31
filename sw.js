// Cache das telas para abrir sem internet. Aumente a versão ao publicar mudanças nas telas.
const CACHE = 'compras-v29';
const TELAS = ['./', './index.html', './css/app.css', './js/app.js', './js/store.js', './js/precos.js', './js/lojas.js', './js/ia.js', './js/plano.js', './js/exportar.js', './js/config.js', './js/demo.js', './vendor/firebase.js', './vendor/fonte.woff2', './manifest.json', './icon.svg', './icon-192.png', './icon-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(TELAS.map(u => new Request(u, { cache: 'reload' })))).catch(() => {})); self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('compras-') && k !== CACHE).map(k => caches.delete(k))))); self.clients.claim(); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (u.origin !== location.origin || e.request.method !== 'GET') return;
  // Rede primeiro, para pegar atualizações; se demorar mais de 3 s, abre com a cópia guardada
  e.respondWith((async () => {
    const copia = await caches.match(e.request, { ignoreSearch: true }) || (e.request.mode === 'navigate' ? await caches.match('./index.html') : null);
    const rede = fetch(e.request, { cache: 'no-cache' }).then(r => { if (r?.ok) { const k = r.clone(); caches.open(CACHE).then(c => c.put(e.request, k)); } return r; });
    if (!copia) return rede;
    return Promise.race([rede.catch(() => copia), new Promise(ok => setTimeout(() => ok(copia), 3000))]);
  })());
});
