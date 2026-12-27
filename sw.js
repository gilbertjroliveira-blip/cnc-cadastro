/* App da CNC Church: abre rápido e sempre busca a versão nova primeiro.
   Só guarda os arquivos do próprio site (nunca os dados da planilha). */
const CACHE = 'cnc-app-2';
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.addAll(['./', 'img/logo-cnc.png', 'img/app/icone-192.png']).catch(() => {}))); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(l => Promise.all(l.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin) return; // planilha, Drive, WhatsApp etc.: direto na internet
  e.respondWith(fetch(r).then(resp => {
    if (resp.ok && resp.type === 'basic') { const c = resp.clone(); caches.open(CACHE).then(k => k.put(r, c)); }
    return resp;
  }).catch(() => caches.match(r, {ignoreSearch: r.mode === 'navigate'}).then(x => x || caches.match('./'))));
});
