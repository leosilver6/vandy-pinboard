// Vandy Pinboard offline support.
// Pages, code and styles: network first (so updates arrive right away), cached copy when offline.
// Pin art, icons and fonts: cached after first view, served instantly.
const CACHE = "pinboard-v2";
const CORE = [
  "./", "index.html", "privacy.html", "manifest.webmanifest", "club.json",
  "app/support.js", "app/ds-bundle.js", "app/styles.css", "app/ios-frame.js",
  "app/vendor/react.production.min.js", "app/vendor/react-dom.production.min.js",
  "app/vendor/qrcode.js", "app/vendor/jsQR.js",
  "icons/icon-192.png", "icons/icon-512.png", "icons/apple-touch-icon.png"
];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

function cacheFirst(req) {
  return caches.match(req).then(hit => hit || fetch(req).then(res => {
    if (res.ok || res.type === "opaque") { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
    return res;
  }));
}

function networkFirst(req) {
  return fetch(req).then(res => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
    return res;
  }).catch(() => caches.match(req, { ignoreSearch: req.mode === "navigate" })
    .then(hit => hit || (req.mode === "navigate" ? caches.match("index.html") : Response.error())));
}

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  const fonts = url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com";
  if (url.origin !== self.location.origin && !fonts) return;
  if (fonts || /\.(webp|png|jpg|jpeg|gif|svg)$/i.test(url.pathname)) e.respondWith(cacheFirst(req));
  else e.respondWith(networkFirst(req));
});
