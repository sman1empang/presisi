// PRESISI - service worker sederhana: menyimpan kerangka aplikasi agar bisa dipasang
// dan tetap menampilkan pesan bila tidak ada internet. Data PRESISI tidak disimpan di sini.
const CACHE = "presisi-app-v2";
const BERKAS = ["./", "./index.html", "./manifest.webmanifest", "./icon-192.png", "./icon-512.png", "./apple-touch-icon.png", "./favicon.png"];

self.addEventListener("install", function(e) {
  e.waitUntil(caches.open(CACHE).then(function(c) { return c.addAll(BERKAS); }).then(function() { return self.skipWaiting(); }));
});

self.addEventListener("activate", function(e) {
  e.waitUntil(caches.keys().then(function(k) {
    return Promise.all(k.filter(function(n) { return n !== CACHE; }).map(function(n) { return caches.delete(n); }));
  }).then(function() { return self.clients.claim(); }));
});

self.addEventListener("fetch", function(e) {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith(
    fetch(req).then(function(res) {
      const salin = res.clone();
      caches.open(CACHE).then(function(c) { c.put(req, salin); });
      return res;
    }).catch(function() {
      return caches.match(req).then(function(r) { return r || caches.match("./index.html"); });
    })
  );
});
