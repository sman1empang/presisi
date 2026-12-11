// PRESISI - service worker: menyimpan kerangka aplikasi di ponsel agar bisa dibuka tanpa sinyal.
// Data PRESISI (jadwal, siswa, antrian presensi) disimpan oleh app.js, bukan di sini.
const CACHE = "presisi-app-v4";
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

// Tahap 28: notifikasi ponsel dari server PRESISI.
self.addEventListener("push", function(e) {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (x) { d = {isi: e.data ? e.data.text() : ""}; }
  const judul = d.judul || "PRESISI";
  e.waitUntil(self.registration.showNotification(judul, {
    body: d.isi || "",
    icon: "icon-192.png",
    tag: d.tag || undefined,
    renotify: !!d.tag,
    vibrate: [200, 100, 200],
    data: {url: d.url || "./"}
  }));
});

self.addEventListener("notificationclick", function(e) {
  e.notification.close();
  const tujuan = new URL((e.notification.data && e.notification.data.url) || "./", self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({type: "window", includeUncontrolled: true}).then(function(daftar) {
    for (const c of daftar) {
      if (c.url.indexOf(self.registration.scope) === 0 && "focus" in c) return c.focus();
    }
    return self.clients.openWindow(tujuan);
  }));
});
