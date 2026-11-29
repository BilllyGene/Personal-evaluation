/*
 * sw.js — lets the app open even with no internet.  (29 Nov 2026, -d)
 *
 * INTERNET FIRST. The page is fetched fresh each time you open the app, so
 * you always get the latest version and a stored copy can never get stuck.
 * The copy kept on the phone is used only when the internet is off or takes
 * more than 4 seconds. (A "phone's copy first" setup is what left the Ahavah
 * app on a blank screen; this one avoids that.)
 *
 * Your data never passes through here: calls to your sheet go straight out.
 */
var CACHE = 'pe-2026-11-29-d';
var CORE = ['./', 'index.html', 'manifest.json', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png', 'icon-maskable-512.png'];
var WAIT = 4000;

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(CORE); }).catch(function () {}).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener('fetch', function (e) {
  var req = e.request, url = new URL(req.url);
  if (req.method !== 'GET') return;                                     // saves and data: never touched
  var mine = url.origin === self.location.origin;
  var fonts = /fonts\.(googleapis|gstatic)\.com$/.test(url.hostname);
  if (!mine && !fonts) return;                                          // Google Apps Script: never touched

  // Fonts and icons hardly change: the stored copy is fine.
  if (fonts || /\.(png|json)$/.test(url.pathname)) {
    e.respondWith(caches.open(CACHE).then(function (c) {
      return c.match(req).then(function (kept) {
        return kept || fetch(req).then(function (res) { if (res && (res.ok || res.type === 'opaque')) c.put(req, res.clone()); return res; });
      });
    }));
    return;
  }

  // The page itself: internet first, the phone's copy only if the internet is off or slow.
  e.respondWith(new Promise(function (resolve) {
    var settled = false;
    function give(r) { if (!settled && r) { settled = true; resolve(r); } }
    function fromPhone() {
      return caches.open(CACHE).then(function (c) {
        return c.match(req, { ignoreSearch: true }).then(function (r) { return r || c.match('index.html'); });
      });
    }
    var net = fetch(req, { cache: 'no-store' }).then(function (res) {
      if (res && res.ok) { var copy = res.clone(); caches.open(CACHE).then(function (c) { c.put(req, copy); }); }
      give(res);
      return res;
    }).catch(function () {
      return fromPhone().then(function (r) { give(r || new Response('You are offline and this phone has no stored copy yet. Connect to the internet and open the app again.', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } })); });
    });
    setTimeout(function () { fromPhone().then(function (r) { give(r); }); }, WAIT);   // slow internet: show the stored copy
  }));
});
