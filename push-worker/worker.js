// Vandy Pinboard push alerts: a free Cloudflare Worker.
//
// What it does
//   - Members tap "Turn on alerts" in the app; their phone's push address is saved here (KV).
//   - Every minute (cron) it reads the club's club.json and queues alerts for:
//       * drops: 1 hour before, and when they start ("Happening now")
//       * announcements marked "push": true
//   - It sends each queued alert to up to 40 phones per minute (free-plan friendly).
//     Pushes carry no data; the phone asks this worker for the message (/latest) and shows it.
//
// Free-plan budget (per day): requests 100k, KV reads 100k, KV writes 1k, KV lists 1k.
// Each minute costs ~2 KV reads; KV writes happen only when something is queued or sent.
//
// Bindings (set in Cloudflare dashboard or wrangler.toml):
//   KV namespace  -> PUSH
//   Variable      -> SITE   e.g. "https://leosilver6.github.io/vandy-pinboard/"  (where club.json lives)

const BATCH = 40;                       // phones per minute (free plan allows 50 outgoing requests)
const CLUB_TZ = "America/Chicago";
const ALLOWED_PUSH_HOSTS = [/\.push\.apple\.com$/, /^fcm\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /\.notify\.windows\.com$/, /^web\.push\.apple\.com$/];

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Cache-Control": "no-store"
};
const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: Object.assign({ "Content-Type": "application/json" }, cors) });

// ---------- helpers ----------
const enc = new TextEncoder();
function b64u(bytes) { let s = ""; const a = new Uint8Array(bytes); for (let i = 0; i < a.length; i++) s += String.fromCharCode(a[i]); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); }
async function sha(text) { return b64u(await crypto.subtle.digest("SHA-256", enc.encode(text))).slice(0, 32); }

async function vapidKeys(env) {
  let k = await env.PUSH.get("vapid", "json");
  if (!k) {
    const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
    const priv = await crypto.subtle.exportKey("jwk", pair.privateKey);
    const pub = b64u(await crypto.subtle.exportKey("raw", pair.publicKey));
    k = { priv, pub };
    await env.PUSH.put("vapid", JSON.stringify(k));
  }
  return k;
}
async function vapidHeader(env, endpoint, keys) {
  const aud = new URL(endpoint).origin;
  const header = b64u(enc.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const claims = b64u(enc.encode(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: (env.SITE || "https://github.com").replace(/\/+$/, "") })));
  const key = await crypto.subtle.importKey("jwk", keys.priv, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, enc.encode(header + "." + claims));
  return "vapid t=" + header + "." + claims + "." + b64u(sig) + ", k=" + keys.pub;
}
function validEndpoint(ep) {
  try { const u = new URL(ep); return u.protocol === "https:" && ALLOWED_PUSH_HOSTS.some(r => r.test(u.hostname)); } catch (e) { return false; }
}

// Nashville wall time -> timestamp (same rules as the app)
function clubInstant(dateISO, hm) {
  const [y, mo, da] = dateISO.split("-").map(Number); const [h, mi] = String(hm).split(":").map(Number);
  const guess = Date.UTC(y, mo - 1, da, h, mi);
  const offsetAt = t => {
    const p = {}; new Intl.DateTimeFormat("en-US", { timeZone: CLUB_TZ, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
      .formatToParts(new Date(t)).forEach(x => { p[x.type] = x.value; });
    return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute) - t;
  };
  let t = guess - offsetAt(guess); t = guess - offsetAt(t);
  if (t + offsetAt(t) !== guess) t += 3600000;
  return t;
}
function fmtTime(hm) { const m = /^(\d{1,2}):(\d{2})$/.exec(String(hm || "")); if (!m || +m[1] > 23) return ""; let h = +m[1]; const ap = h >= 12 ? "PM" : "AM"; h = h % 12 || 12; return h + ":" + m[2] + " " + ap; }
const okDate = d => /^\d{4}-\d{2}-\d{2}$/.test(d || "");
const okTime = t => /^\d{1,2}:\d{2}$/.test(t || "") && fmtTime(t) !== "";

// ---------- deciding what to send ----------
function dueAlerts(club, sent, now) {
  const out = [];
  const pinName = id => ((club.pins || []).find(p => p.id === id) || { name: "A new pin" }).name;
  for (const d of club.drops || []) {
    if (!d || !okDate(d.date) || !okTime(d.start)) continue;
    const start = clubInstant(d.date, d.start);
    const end = okTime(d.end) ? clubInstant(d.date, d.end) + (d.end <= d.start ? 864e5 : 0) : start + 2 * 3600e3;
    const id = d.pin + "-" + d.date + "-" + d.start;
    const where = d.place ? " · " + d.place : "";
    if (now >= start - 60 * 60e3 && now < start - 5 * 60e3 && !sent["soon:" + id])
      out.push({ key: "soon:" + id, msg: { title: "Pin drop in 1 hour", body: pinName(d.pin) + " · " + fmtTime(d.start) + where, tag: "drop-" + id, url: "./" } });
    if (now >= start && now < end && !sent["live:" + id])
      out.push({ key: "live:" + id, msg: { title: "Drop is live: " + pinName(d.pin), body: (d.place || "Happening now") + (d.note ? " · " + d.note : ""), tag: "drop-" + id, url: "./" } });
  }
  for (const n of club.announcements || []) {
    if (!n || !n.push || !n.id || sent["news:" + n.id]) continue;
    if (okDate(n.date) && now - clubInstant(n.date, "00:00") > 3 * 864e5) continue; // don't send old news
    out.push({ key: "news:" + n.id, msg: { title: n.title || "Club news", body: n.body || "", tag: "news-" + n.id, url: "./" } });
  }
  return out;
}

async function sendBatch(env) {
  const job = await env.PUSH.get("job", "json");
  if (!job) return { sent: 0 };
  const keys = await vapidKeys(env);
  const slice = job.subs.slice(job.cursor, job.cursor + BATCH);
  let ok = 0, gone = 0;
  const headerCache = {};
  await Promise.all(slice.map(async k => {
    const sub = await env.PUSH.get(k, "json");
    if (!sub) return;
    const origin = new URL(sub.endpoint).origin;
    headerCache[origin] = headerCache[origin] || await vapidHeader(env, sub.endpoint, keys);
    try {
      const r = await fetch(sub.endpoint, { method: "POST", headers: { Authorization: headerCache[origin], TTL: "3600", Urgency: "high", "Content-Length": "0" } });
      if (r.status === 404 || r.status === 410) { await env.PUSH.delete(k); gone++; } else if (r.ok) ok++;
    } catch (e) {}
  }));
  job.cursor += slice.length;
  if (job.cursor >= job.subs.length) {
    const next = (job.queue || []).shift();
    if (next) { await env.PUSH.put("latest", JSON.stringify(Object.assign({ at: Date.now() }, next))); await env.PUSH.put("job", JSON.stringify({ msg: next, subs: job.subs, cursor: 0, queue: job.queue })); }
    else await env.PUSH.delete("job");
  } else await env.PUSH.put("job", JSON.stringify(job));
  return { sent: ok, removed: gone };
}

async function tick(env) {
  const site = (env.SITE || "").replace(/\/?$/, "/");
  let club = null;
  try { const r = await fetch(site + "club.json?t=" + Math.floor(Date.now() / 60000), { cf: { cacheTtl: 0 } }); if (r.ok) club = await r.json(); } catch (e) {}
  if (club) {
    const sent = (await env.PUSH.get("sent", "json")) || {};
    const due = dueAlerts(club, sent, Date.now());
    if (due.length) {
      due.forEach(a => { sent[a.key] = Date.now(); });
      for (const k of Object.keys(sent)) if (Date.now() - sent[k] > 30 * 864e5) delete sent[k];
      await env.PUSH.put("sent", JSON.stringify(sent));
      const msgs = due.map(a => a.msg);
      const job = await env.PUSH.get("job", "json");
      if (job) { job.queue = (job.queue || []).concat(msgs); await env.PUSH.put("job", JSON.stringify(job)); }
      else {
        const subs = []; let cursor;
        do { const l = await env.PUSH.list({ prefix: "sub:", cursor }); l.keys.forEach(k => subs.push(k.name)); cursor = l.list_complete ? null : l.cursor; } while (cursor);
        const first = msgs.shift();
        await env.PUSH.put("latest", JSON.stringify(Object.assign({ at: Date.now() }, first)));
        if (subs.length) await env.PUSH.put("job", JSON.stringify({ msg: first, subs, cursor: 0, queue: msgs }));
      }
    }
  }
  return sendBatch(env);
}

// ---------- HTTP ----------
export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (req.method === "OPTIONS") return new Response(null, { headers: cors });
    if (url.pathname === "/vapid") return json({ key: (await vapidKeys(env)).pub });
    if (url.pathname === "/latest") {
      const me = url.searchParams.get("me");
      if (me) { const t = await env.PUSH.get("test:" + me, "json"); if (t) { await env.PUSH.delete("test:" + me); return json(t); } }
      return json((await env.PUSH.get("latest", "json")) || { title: "Vandy Pinboard", body: "Open Pinboard for the latest club news.", url: "./" });
    }
    if (req.method === "POST" && (url.pathname === "/subscribe" || url.pathname === "/unsubscribe" || url.pathname === "/test")) {
      let body; try { body = await req.json(); } catch (e) { return json({ error: "bad json" }, 400); }
      const ep = body && (body.endpoint || (body.subscription && body.subscription.endpoint));
      if (!validEndpoint(ep)) return json({ error: "not a push address" }, 400);
      const k = "sub:" + await sha(ep);
      if (url.pathname === "/subscribe") { await env.PUSH.put(k, JSON.stringify({ endpoint: ep, at: Date.now() })); return json({ ok: true, id: k.slice(4) }); }
      if (url.pathname === "/unsubscribe") { await env.PUSH.delete(k); return json({ ok: true }); }
      // /test: one alert to this phone only
      const sub = await env.PUSH.get(k, "json");
      if (!sub) return json({ error: "not subscribed" }, 404);
      await env.PUSH.put("test:" + k.slice(4), JSON.stringify({ title: "Alerts are on ✓", body: "You'll get pin drops and club news on your lock screen.", tag: "test", url: "./" }), { expirationTtl: 600 });
      const keys = await vapidKeys(env);
      const r = await fetch(ep, { method: "POST", headers: { Authorization: await vapidHeader(env, ep, keys), TTL: "600", Urgency: "high", "Content-Length": "0" } });
      if (r.status === 404 || r.status === 410) { await env.PUSH.delete(k); return json({ error: "expired" }, 410); }
      return json({ ok: r.ok, status: r.status });
    }
    if (url.pathname === "/" || url.pathname === "/status") {
      const job = await env.PUSH.get("job", "json");
      return json({ ok: true, service: "Vandy Pinboard alerts", sending: job ? { title: job.msg.title, done: job.cursor, of: job.subs.length, queued: (job.queue || []).length } : null });
    }
    return json({ error: "not found" }, 404);
  },
  async scheduled(event, env, ctx) { ctx.waitUntil(tick(env)); }
};

// exported for tests
export { dueAlerts, clubInstant, vapidHeader, validEndpoint, tick, sendBatch };
