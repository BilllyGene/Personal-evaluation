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
 *
 * (14 Dec) Two additions, both from the Ahavah app:
 *  - Blank-screen guard: a page under 500 characters (a failed GitHub publish)
 *    is never stored and never shown over the good copy already on the phone.
 *  - Phone alerts: shows each alert from your sheet (Firebase), and a tap opens
 *    the app on the right screen.
 * (14 Dec-c) The number on the app icon: each alert adds 1 (kept in a tiny store,
 *    'pebadge'); opening the app clears it. "Everything due" and "No number" are
 *    set by the app itself (More → Settings → Phone alerts).
 * (17 Dec) Cache version only: pe-2026-12-14c → pe-2026-12-17, so phones take the new screens
 * (18 Dec) Cache version only: pe-2026-12-17 → pe-2026-12-18 (light look, This app card).
 *    (phone calendar link, Apps Script and GitHub pages made the same).
 * (20 Dec) Cache version only: pe-2026-12-18 -> pe-2026-12-20 (back to the 18 Dec screens, Tomorrow card always shows).
 * (22 Dec) Cache version only: pe-2026-12-20 -> pe-2026-12-22 (draft 4 look: Home Today | My year, Q4 review).
 */
var CACHE = 'pe-2026-12-26-excel', BADGE = 'pebadge';
var CORE = ['./', 'index.html', 'manifest.json', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png', 'icon-maskable-512.png'];
var WAIT = 4000;

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(CORE); }).catch(function () {}).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE && k !== BADGE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener('fetch', function (e) {
  var req = e.request, url = new URL(req.url);
  if (req.method !== 'GET') return;                                     // saves and data: never touched
  var mine = url.origin === self.location.origin;
  var fonts = /fonts\.(googleapis|gstatic)\.com$/.test(url.hostname);
  if (/main-copy\.txt$/.test(url.pathname)) return;                     // the main-copy switch always comes fresh from GitHub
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
      if (!res || !res.ok) { give(res); return res; }
      return res.clone().text().then(function (txt) {
        if (txt.length < 500) {                                          // an empty page: keep the good copy
          return fromPhone().then(function (r) { give(r || res); return res; });
        }
        var copy = res.clone(); caches.open(CACHE).then(function (c) { c.put(req, copy); });
        give(res); return res;
      });
    }).catch(function () {
      return fromPhone().then(function (r) { give(r || new Response('You are offline and this phone has no stored copy yet. Connect to the internet and open the app again.', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } })); });
    });
    setTimeout(function () { fromPhone().then(function (r) { give(r); }); }, WAIT);   // slow internet: show the stored copy
  }));
});

// Phone alerts (14 Dec). Each alert carries a title, a text, the screen to open and its own tag,
// so several alerts stay as several alerts.
self.addEventListener('push', function (e) {
  var d = {};
  try { var j = e.data ? e.data.json() : {}; d = j.data || (j.notification ? { title: j.notification.title, body: j.notification.body } : j) || {}; } catch (x) { d = { body: e.data ? e.data.text() : '' }; }
  e.waitUntil(Promise.all([
    self.registration.showNotification(d.title || 'Personal Evaluation', { body: d.body || '', icon: './icon-192.png', badge: './icon-192.png', data: { url: d.url || './' }, tag: d.tag || ('pe-' + Date.now()) }),
    countBadge()
  ]));
});
// One more on the app icon, when the choice is "Each phone alert" (the default).
function countBadge() {
  if (!self.navigator || !self.navigator.setAppBadge) return Promise.resolve();
  return caches.open(BADGE).then(function (c) {
    return c.match('/__pe_badge').then(function (r) { return r ? r.json() : {}; }).catch(function () { return {}; }).then(function (b) {
      var mode = b.mode || 'Each phone alert';
      if (mode !== 'Each phone alert') return;
      var n = (Number(b.n) || 0) + 1;
      return c.put('/__pe_badge', new Response(JSON.stringify({ mode: mode, n: n }), { headers: { 'Content-Type': 'application/json' } }))
        .then(function () { return self.navigator.setAppBadge(n); });
    });
  }).catch(function () {});
}
self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  var url = (e.notification.data && e.notification.data.url) || './';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (cs) {
    for (var i = 0; i < cs.length; i++) { if ('focus' in cs[i]) { cs[i].postMessage({ type: 'pe-go', url: url }); return cs[i].focus(); } }
    return self.clients.openWindow ? self.clients.openWindow(url) : null;
  }));
});
