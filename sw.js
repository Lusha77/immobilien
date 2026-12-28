// Bei jeder Änderung an der App VERSION erhöhen, sonst sieht er die neue Fassung nicht.
const VERSION = 'immobilien-33';
const OCR = 'immo-ocr-1';
const DATEIEN = ['./', 'index.html', 'stil.css', 'rechnen.js', 'auslesen.js', 'mieten.js', 'app.js', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(VERSION).then(c => c.addAll(DATEIEN.map(d => new Request(d, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('immobilien-') && n !== VERSION).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  // Die Texterkennung (5 MB) kommt beim ersten Bild und bleibt über Updates hinweg gespeichert
  if (new URL(e.request.url).pathname.includes('/ocr/')) {
    e.respondWith(caches.open(OCR).then(async c => {
      const da = await c.match(e.request, { ignoreSearch: true }); if (da) return da;
      const neu = await fetch(e.request); if (neu.ok) e.waitUntil(c.put(e.request, neu.clone()).catch(() => {})); return neu;
    }));
    return;
  }
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(r => r || fetch(e.request)));
});
