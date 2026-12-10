// PRESISI - service worker: menyimpan kerangka aplikasi di ponsel agar bisa dibuka tanpa sinyal.
// Data PRESISI (jadwal, siswa, antrian presensi) disimpan oleh app.js, bukan di sini.
const CACHE = "presisi-app-v3";
const BERKAS = ["./", "./index.html", "./app.js", "./app.css", "./manifest.webmanifest",
  "./icon-192.png", "./icon-512.png", "./apple-touch-icon.png", "./favicon.png"];

self.addEventListener("install", function(e) {
  e.waitUntil(caches.open(CACHE).then(function(c) { return c.addAll(BERKAS); }).then(function() { return self.skipWaiting(); }));
});

self.addEventListener("activate", function(e) {
  e.waitUntil(caches.keys().then(function(k) {
    return Promise.all(k.filter(function(n) { return n !== CACHE; }).map(function(n) { return caches.delete(n); }));
  }).then(function() { return self.clients.claim(); }));
});

// Ambil dari simpanan dulu (cepat, tetap jalan tanpa sinyal), lalu perbarui di latar belakang.
self.addEventListener("fetch", function(e) {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith(caches.open(CACHE).then(function(c) {
    return c.match(req, {ignoreSearch: true}).then(function(lama) {
      const baru = fetch(req).then(function(res) {
        if (res && res.ok) c.put(req, res.clone());
        return res;
      }).catch(function() { return lama || c.match("./index.html"); });
      return lama || baru;
    });
  }));
});
