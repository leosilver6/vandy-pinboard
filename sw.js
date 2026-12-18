// Vandy Pinboard offline support.
// Pages, code and styles: network first (so updates arrive right away), cached copy when offline.
// Pin art, icons and fonts: cached after first view, served instantly.
const CACHE = "pinboard-v8";
const CORE = [
  "./", "index.html", "privacy.html", "manifest.webmanifest", "club.json",
  "app/support.js", "app/ds-bundle.js", "app/styles.css", "app/ios-frame.js",
  "app/vendor/react.production.min.js", "app/vendor/react-dom.production.min.js",
  "app/vendor/qrcode.js", "app/vendor/jsQR.js",
  "app/sounds/award.mp3", "app/sounds/notify.mp3", "app/sounds/pin.mp3",
  "icons/icon-192.png", "icons/icon-512.png", "icons/apple-touch-icon.png"
];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE && k !== "pinboard-badge").map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

function cacheFirst(req) {
  return caches.match(req).then(hit => hit || fetch(req).then(res => {
    if (res.ok || res.type === "opaque") { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
    return res;
  }));
}

// Network first, but never hang on a weak signal: if the network hasn't answered in 3.5 s and we have a saved
// copy, open that copy now (the network answer still refreshes the cache for next time).
const NET_WAIT = 3500;
let slowUntil = 0;   // after one timeout, don't make every other file wait too: use saved copies for 30 s
function networkFirst(req) {
  const saved = () => caches.match(req, { ignoreSearch: req.mode === "navigate" })
    .then(hit => hit || (req.mode === "navigate" ? caches.match("index.html") : undefined));
  return new Promise(resolve => {
    let done = false;
    const finish = r => { if (!done && r) { done = true; clearTimeout(timer); resolve(r); } };
    const wait = Date.now() < slowUntil ? 0 : NET_WAIT;
    const timer = setTimeout(() => saved().then(hit => { if (hit && !done) slowUntil = Date.now() + 30000; finish(hit); }), wait);
    // Ask the server every time (no-cache): the phone's own web cache can otherwise keep an old copy for 10 minutes.
    fetch(new Request(req.url, { cache: "no-cache", credentials: "same-origin" })).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
      finish(res);
    }).catch(() => saved().then(hit => { if (!done) { done = true; clearTimeout(timer); resolve(hit || Response.error()); } }));
  });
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

// ---- Lock-screen alerts ----
// Pushes carry no data; ask the club's alert worker (club.json "push") for the message, then always show something.
function pushBase() {
  return fetch("club.json", { cache: "no-cache" }).then(r => r.json()).catch(() => caches.match("club.json").then(r => r ? r.json() : {}))
    .then(c => (c && c.push ? String(c.push).replace(/\/+$/, "") : ""));
}
async function myId() {
  try {
    const sub = await self.registration.pushManager.getSubscription(); if (!sub) return "";
    const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(sub.endpoint));
    let s = ""; new Uint8Array(d).forEach(b => { s += String.fromCharCode(b); });
    return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "").slice(0, 32);
  } catch (e) { return ""; }
}
self.addEventListener("push", e => {
  const fallback = { title: "Vandy Pinboard", body: "Open Pinboard for the latest club news.", url: "./" };
  e.waitUntil((async () => {
    let msg = fallback;
    try { if (e.data) msg = Object.assign({}, fallback, e.data.json()); } catch (x) {}
    if (msg === fallback) {
      try {
        const base = await pushBase(); const me = await myId();
        if (base) { const r = await fetch(base + "/latest" + (me ? "?me=" + me : ""), { cache: "no-store" }); if (r.ok) msg = Object.assign({}, fallback, await r.json()); }
      } catch (x) {}
    }
    await self.registration.showNotification(msg.title, { body: msg.body, tag: msg.tag || undefined, icon: "icons/icon-192.png", badge: "icons/icon-192.png", data: { url: msg.url || "./" } });
    await bumpBadge();
  })());
});
self.addEventListener("notificationclick", e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(list => {
    for (const c of list) if ("focus" in c) return c.focus();
    return self.clients.openWindow((e.notification.data && e.notification.data.url) || "./");
  }));
});

// App icon badge: +1 for each alert while Pinboard is closed; the app sets the exact number when it opens.
async function bumpBadge() {
  try {
    if (!self.navigator.setAppBadge) return;
    const c = await caches.open("pinboard-badge");
    const r = await c.match("count"); const n = (r ? parseInt(await r.text(), 10) || 0 : 0) + 1;
    await c.put("count", new Response(String(n)));
    await self.navigator.setAppBadge(n);
  } catch (e) {}
}
