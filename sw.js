// JVG Attendance – keeps the app's own files on the phone so it opens instantly.
// 26-Dec-26: the app's files are served from the phone first and refreshed in the background (a new version shows on the next open).
// Attendance data is never cached here: it always comes live from the attendance sheet.
var CACHE = 'jvg-att-v15', SHELL = ['./', './index.html', './app.js', './app.css', './config.js', './manifest.webmanifest', './icon-192.png', './icon-512.png', './apple-touch-icon.png'];
self.addEventListener('install', function (e) { e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(SHELL); })); self.skipWaiting(); });
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (k) { return Promise.all(k.filter(function (x) { return x !== CACHE; }).map(function (x) { return caches.delete(x); })); }));
  self.clients.claim();
});
self.addEventListener('fetch', function (e) {
  var u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  var net = fetch(e.request).then(function (r) {
    if (r && r.ok) { var c = r.clone(); caches.open(CACHE).then(function (x) { x.put(e.request, c); }); }
    return r;
  });
  e.waitUntil(net.catch(function () { }));
  e.respondWith(caches.match(e.request).then(function (m) {
    return m || net.catch(function () { return caches.match('./index.html'); });
  }));
});
