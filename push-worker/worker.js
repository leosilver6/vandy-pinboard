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
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-GitHub-Token",
  "Access-Control-Max-Age": "86400",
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
  // seasons: a heads-up on the last day, and "Season N is live" on day one (dates from club.json seasonDates)
  const seasons = Object.keys(club.seasonDates || {}).map(k => [k].concat(club.seasonDates[k] || [])).filter(x => okDate(x[1]) && okDate(x[2])).sort((a, b) => (a[1] < b[1] ? -1 : 1));
  seasons.forEach(([name, a, b], i) => {
    const live = clubInstant(a, "09:00"), last = clubInstant(b, "10:00");
    if (now >= live && now < live + 2 * 864e5 && !sent["season:" + name])
      out.push({ key: "season:" + name, msg: { title: "Season " + (i + 1) + " is live", body: name + " starts today. Ranks just reset, so everyone starts even.", tag: "season-" + name, url: "./" } });
    if (now >= last && now < last + 12 * 3600e3 && !sent["seasonend:" + name])
      out.push({ key: "seasonend:" + name, msg: { title: "Last day of " + name, body: "Final standings lock at midnight. Get your last trades in!", tag: "seasonend-" + name, url: "./" } });
  });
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
  await weekly(env);
  try { await nightlyBackup(env); } catch (e) {}
  try { await env.CLUB.get(env.CLUB.idFromName("club")).fetch("https://club/internal/season"); } catch (e) {}
  return sendBatch(env);
}

// Sundays at 6 PM Nashville time, once: nudge quiet members who have trades waiting.
// Nightly backup: once a day around 3 AM Nashville time, keep a full copy for 30 days.
async function nightlyBackup(env, force) {
  const now = new Date(), ct = new Date(now.toLocaleString("en-US", { timeZone: "America/Chicago" }));
  const day = ct.getFullYear() + "-" + String(ct.getMonth() + 1).padStart(2, "0") + "-" + String(ct.getDate()).padStart(2, "0");
  if (!force && (ct.getHours() < 3 || (await env.PUSH.get("backup:last")) === day)) return null;
  const stub = env.CLUB.get(env.CLUB.idFromName("club"));
  const dump = await (await stub.fetch("https://club/internal/backup")).text();
  await env.PUSH.put("backup:" + day, dump, { expirationTtl: 31 * 86400 });
  await env.PUSH.put("backup:last", day);
  return { day, bytes: dump.length };
}

async function weekly(env, force) {
  if (!env.CLUB) return null;
  const p = {}; new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", weekday: "short", hour: "numeric", hour12: false, year: "numeric", month: "2-digit", day: "2-digit" })
    .formatToParts(new Date()).forEach(x => { p[x.type] = x.value; });
  if (!force && (p.weekday !== "Sun" || Number(p.hour) !== 18)) return null;
  const key = "weekly:" + p.year + "-" + p.month + "-" + p.day;
  if (!force && await env.PUSH.get(key)) return null;
  await env.PUSH.put(key, "1", { expirationTtl: 3 * 86400 });
  const stub = env.CLUB.get(env.CLUB.idFromName("club"));
  try { return await (await stub.fetch("https://club/internal/weekly")).json(); } catch (e) { return null; }
}

// ---------- HTTP ----------
export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (req.method === "OPTIONS") return new Response(null, { headers: cors });
    if (url.pathname.startsWith("/api/")) {
      if (!env.CLUB) return json({ error: "Members server not set up" }, 503);
      const stub = env.CLUB.get(env.CLUB.idFromName("club"));
      const h = new Headers(req.headers); h.set("X-IP", req.headers.get("CF-Connecting-IP") || "local");
      return stub.fetch(new Request(req.url, { method: req.method, headers: h, body: ["GET", "HEAD"].includes(req.method) ? undefined : await req.arrayBuffer() }));
    }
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

// =====================================================================================
// Members server: one SQLite Durable Object holds accounts, boards, messages and swaps.
// Free plan: 5M rows read / 100k rows written per day. Passwords arrive already stretched
// on the phone (PBKDF2) and are stored as salted SHA-256 here, which stays under the
// free plan's CPU limit.
// =====================================================================================
const HOUR = 3600e3;
const RESERVED = ["admin", "administrator", "moderator", "mod", "vpcc", "vpccofficial", "vanderbilt", "vanderbiltpinclub", "official", "support", "staff", "officer", "help"];
const str = (v, max) => String(v == null ? "" : v).replace(/[\u0000-\u001f]/g, " ").trim().slice(0, max);
const idList = (v, max = 400) => Array.isArray(v) ? v.slice(0, max).map(x => str(x, 64)).filter(Boolean) : [];
const parse = (t, fb) => { try { const v = JSON.parse(t); return v == null ? fb : v; } catch (e) { return fb; } };
function rand(n) { const a = new Uint8Array(n); crypto.getRandomValues(a); return b64u(a); }
async function sha256(text) { return b64u(await crypto.subtle.digest("SHA-256", enc.encode(text))); }
class HttpError extends Error { constructor(status, msg, extra) { super(msg); this.status = status; this.extra = extra; } }
const fail = (status, msg, extra) => { throw new HttpError(status, msg, extra); };

export class Club {
  constructor(ctx, env) {
    this.ctx = ctx; this.env = env; this.sql = ctx.storage.sql;
    ctx.blockConcurrencyWhile(async () => this.migrate());
  }
  migrate() {
    const q = s => this.sql.exec(s);
    q(`CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, pw TEXT NOT NULL, salt TEXT NOT NULL,
        name TEXT, handle TEXT UNIQUE, class_year INTEGER, instagram TEXT, fav TEXT,
        owned TEXT, wants TEXT, extras TEXT, counts TEXT, history TEXT,
        created INTEGER, updated INTEGER, seen INTEGER, deleted INTEGER DEFAULT 0)`);
    q(`CREATE INDEX IF NOT EXISTS users_updated ON users(updated)`);
    q(`CREATE TABLE IF NOT EXISTS sessions (th TEXT PRIMARY KEY, uid TEXT NOT NULL, created INTEGER, seen INTEGER)`);
    q(`CREATE INDEX IF NOT EXISTS sessions_uid ON sessions(uid)`);
    q(`CREATE TABLE IF NOT EXISTS messages (id INTEGER PRIMARY KEY AUTOINCREMENT, from_id TEXT, to_id TEXT, pin TEXT, body TEXT, created INTEGER)`);
    q(`CREATE INDEX IF NOT EXISTS messages_to ON messages(to_id, created)`);
    q(`CREATE INDEX IF NOT EXISTS messages_from ON messages(from_id, created)`);
    q(`CREATE TABLE IF NOT EXISTS swaps (id INTEGER PRIMARY KEY AUTOINCREMENT, from_id TEXT, to_id TEXT, give TEXT, get TEXT, note TEXT, status TEXT, created INTEGER, updated INTEGER)`);
    q(`CREATE INDEX IF NOT EXISTS swaps_to ON swaps(to_id, updated)`);
    q(`CREATE INDEX IF NOT EXISTS swaps_from ON swaps(from_id, updated)`);
    q(`CREATE TABLE IF NOT EXISTS topics (a TEXT, b TEXT, pin TEXT, updated INTEGER, PRIMARY KEY (a, b))`);  // the pin a chat is about, shared by both people
    q(`CREATE TABLE IF NOT EXISTS reports (id INTEGER PRIMARY KEY AUTOINCREMENT, by_id TEXT, about_id TEXT, reason TEXT, note TEXT, context TEXT, status TEXT DEFAULT 'open', created INTEGER)`);
    q(`CREATE TABLE IF NOT EXISTS help (id INTEGER PRIMARY KEY AUTOINCREMENT, by_id TEXT, kind TEXT, body TEXT, reply TEXT, created INTEGER, replied INTEGER)`);
    q(`CREATE TABLE IF NOT EXISTS blocks (uid TEXT, bid TEXT, PRIMARY KEY (uid, bid))`);
    q(`CREATE TABLE IF NOT EXISTS mutes (uid TEXT, mid TEXT, PRIMARY KEY (uid, mid))`);
    q(`CREATE TABLE IF NOT EXISTS pushlinks (sub TEXT PRIMARY KEY, uid TEXT)`);
    q(`CREATE TABLE IF NOT EXISTS resets (uid TEXT PRIMARY KEY, code TEXT, expires INTEGER)`);
    q(`CREATE TABLE IF NOT EXISTS hits (k TEXT, t INTEGER)`);
    q(`CREATE TABLE IF NOT EXISTS board_history (uid TEXT, at INTEGER, owned TEXT, wants TEXT, extras TEXT, counts TEXT)`);  // earlier versions of each board, for restores
    q(`CREATE TABLE IF NOT EXISTS skipcode (email TEXT PRIMARY KEY, added INTEGER)`);
    q(`CREATE TABLE IF NOT EXISTS codes (email TEXT, purpose TEXT, code TEXT, expires INTEGER, tries INTEGER DEFAULT 0, PRIMARY KEY (email, purpose))`);
    try { q(`ALTER TABLE users ADD COLUMN verified INTEGER DEFAULT 0`); } catch (e) {}
    try { q(`ALTER TABLE messages ADD COLUMN deleted INTEGER DEFAULT 0`); } catch (e) {}
    try { q(`ALTER TABLE messages ADD COLUMN updated INTEGER`); } catch (e) {}
    try { q(`ALTER TABLE swaps ADD COLUMN from_ok INTEGER DEFAULT 0`); } catch (e) {}   // both people confirm a swap
    try { q(`ALTER TABLE swaps ADD COLUMN to_ok INTEGER DEFAULT 0`); } catch (e) {}
    try { q(`ALTER TABLE users ADD COLUMN officer INTEGER DEFAULT 0`); } catch (e) {}
    try { q(`ALTER TABLE users ADD COLUMN ref TEXT`); } catch (e) {}  // who invited them (their invite link)
    // membership number: given once at sign-up and never reused (accounts from before this get numbers in the order they joined)
    try { q(`ALTER TABLE users ADD COLUMN member_no INTEGER`); } catch (e) {}
    try { q(`ALTER TABLE users ADD COLUMN hidden TEXT`); } catch (e) {}    // suggested trades they hid (member ids)
    try { q(`ALTER TABLE users ADD COLUMN award_at TEXT`); } catch (e) {}  // when each award was first earned: { awardId: time } (0 = earned before dates were kept)
    { const todo = [...q(`SELECT id FROM users WHERE member_no IS NULL AND deleted = 0 ORDER BY created, id`)];
      let n = ([...q(`SELECT MAX(member_no) AS n FROM users`)][0] || {}).n || 0;
      todo.forEach(r => this.sql.exec(`UPDATE users SET member_no = ? WHERE id = ?`, ++n, r.id)); }
    q(`CREATE TABLE IF NOT EXISTS chdone (uid TEXT, ch TEXT, at INTEGER, PRIMARY KEY (uid, ch))`);  // season challenges finished
    // pins someone got that were on their want list, recorded when a swap completes (gift = nothing came back)
    // everyone's board at the moment a season ended, so its final standings stay fixed
    q(`CREATE TABLE IF NOT EXISTS season_final (season TEXT, uid TEXT, owned TEXT, at INTEGER, PRIMARY KEY (season, uid))`);
    q(`CREATE TABLE IF NOT EXISTS wishes (id INTEGER PRIMARY KEY AUTOINCREMENT, giver TEXT, taker TEXT, pin TEXT, gift INTEGER, at INTEGER)`);
    q(`CREATE INDEX IF NOT EXISTS hits_k ON hits(k, t)`);
  }
  rows(query, ...args) { return this.sql.exec(query, ...args).toArray(); }
  row(query, ...args) { return this.rows(query, ...args)[0] || null; }
  run(query, ...args) { this.sql.exec(query, ...args); }
  now() { const t = Date.now(); this._last = Math.max(t, (this._last || 0) + 1); return this._last; }

  limit(key, max, windowMs) {
    const since = Date.now() - windowMs;
    this.run("DELETE FROM hits WHERE t < ?", Date.now() - 24 * HOUR);
    const n = this.row("SELECT COUNT(*) AS n FROM hits WHERE k = ? AND t > ?", key, since).n;
    if (n >= max) fail(429, "Too many tries. Wait a few minutes and try again.");
    this.run("INSERT INTO hits (k, t) VALUES (?, ?)", key, Date.now());
  }

  publicUser(u) {
    if (u.deleted) return { id: u.id, deleted: true, updated: u.updated };
    const verified = !!u.verified;
    return { id: u.id, name: u.name, handle: u.handle, classYear: u.class_year, instagram: u.instagram || "", favoritePin: u.fav || null,
      owned: parse(u.owned, []), wants: parse(u.wants, []), extras: parse(u.extras, []), extraCounts: parse(u.counts, {}), verified, officer: !!u.officer, updated: u.updated,
      joined: u.created, memberNo: u.member_no || 0, awardAt: parse(u.award_at, {}) };
  }
  privateUser(u) { return Object.assign(this.publicUser(u), { email: u.email, history: parse(u.history, []), traded: (this.tradeCounts()[u.id] || 0), tradeTimes: this._tcTimes[u.id] || [], invites: this.inviteCounts()[u.id] || 0, chDone: this.chDoneFor(u.id), sugHidden: parse(u.hidden, []) }); }
  // Trade points: each completed swap or gift earns 1 point for every person who gave at least one pin in it.
  // Anti-farming: a swap only counts for a giver if it moves a pin they haven't already earned a point for
  // giving to that same person, that isn't a pin they got from that person (no passing pins back and forth),
  // and the same two people earn at most one counted trade with each other per week.
  // A swap one person confirmed but the other never did expires after 14 days (an officer can help instead).
  expireSwaps() {
    if (this._expAt && Date.now() - this._expAt < 3600e3) return; this._expAt = Date.now();
    this.run("UPDATE swaps SET status = 'expired', updated = ? WHERE status = 'accepted' AND (from_ok = 1 OR to_ok = 1) AND updated < ?", this.now(), Date.now() - 14 * 864e5);
  }
  tradeCounts() {
    if (this._tc && Date.now() - this._tcAt < 15000) return this._tc;
    const WEEK = 7 * 24 * 3600 * 1000, counts = {}, earned = {}, gotFrom = {}, pairLast = {}, times = {};
    const rows = this.rows("SELECT from_id, to_id, give, get, updated FROM swaps WHERE status = 'completed' ORDER BY updated ASC, id ASC");
    for (const w of rows) {
      const legs = [[w.from_id, w.to_id, parse(w.give, [])], [w.to_id, w.from_id, parse(w.get, [])]];
      for (const [giver, taker, pins] of legs) {
        if (!pins.length) continue;
        const mine = earned[giver] = earned[giver] || new Set();
        const bounced = gotFrom[giver + ">" + taker] || new Set();
        const fresh = pins.filter(p => !mine.has(p + ">" + taker) && !bounced.has(p));
        const pair = [giver, taker].sort().join("|") + ":" + giver;
        if (fresh.length && !(pairLast[pair] && w.updated - pairLast[pair] < WEEK)) {
          counts[giver] = (counts[giver] || 0) + 1; pairLast[pair] = w.updated;
          (times[giver] = times[giver] || []).push(w.updated);  // when each counted trade happened (for seasons and challenges) fresh.forEach(p => mine.add(p + ">" + taker));
        }
        const g = gotFrom[taker + ">" + giver] = gotFrom[taker + ">" + giver] || new Set(); pins.forEach(p => g.add(p));
      }
    }
    this._tc = counts; this._tcTimes = times; this._tcAt = Date.now(); return counts;
  }

  // For showing a member's awards: completed swaps, and how many groups other than their own they've traded with.
  // Only counts go out, never who someone traded with.
  // Friends who signed up from someone's invite link and have logged at least one pin (so empty accounts don't count).
  inviteCounts() {
    const out = {};
    for (const r of this.rows("SELECT ref, owned FROM users WHERE deleted = 0 AND ref IS NOT NULL AND ref != ''")) if (parse(r.owned, []).length) out[r.ref] = (out[r.ref] || 0) + 1;
    return out;
  }
  awardStats() {
    if (this._as && Date.now() - this._asAt < 15000) return this._as;
    const grp = v => (typeof v === "number" || /^\d{4}$/.test(String(v || ""))) ? "undergrad" : (["grad", "postdoc", "faculty", "staff"].indexOf(v) > -1 ? v : "");
    const g = {}; this.rows("SELECT id, class_year FROM users").forEach(r => { g[r.id] = grp(r.class_year); });
    const swaps = {}, seen = {};
    for (const w of this.rows("SELECT from_id, to_id FROM swaps WHERE status = 'completed'")) {
      for (const [a, b] of [[w.from_id, w.to_id], [w.to_id, w.from_id]]) {
        swaps[a] = (swaps[a] || 0) + 1;
        if (g[b] && g[b] !== g[a]) (seen[a] = seen[a] || new Set()).add(g[b]);
      }
    }
    const out = {}; Object.keys(swaps).forEach(id => { out[id] = { swaps: swaps[id], groups: seen[id] ? seen[id].size : 0 }; });
    this._as = out; this._asAt = Date.now(); return out;
  }

  async newSession(uid) {
    const token = rand(32);
    this.run("INSERT INTO sessions (th, uid, created, seen) VALUES (?, ?, ?, ?)", await sha256(token), uid, Date.now(), Date.now());
    return token;
  }
  async auth(req) {
    const m = /^Bearer\s+(.+)$/.exec(req.headers.get("Authorization") || "");
    if (!m) fail(401, "Sign in again.");
    const th = await sha256(m[1]);
    const s = this.row("SELECT uid FROM sessions WHERE th = ?", th);
    if (!s) fail(401, "Sign in again.");
    const u = this.row("SELECT * FROM users WHERE id = ? AND deleted = 0", s.uid);
    if (!u) fail(401, "This account was removed.");
    if (!this._seen || this._seen[u.id] !== new Date().toDateString()) {
      this._seen = this._seen || {}; this._seen[u.id] = new Date().toDateString();
      this.run("UPDATE sessions SET seen = ? WHERE th = ?", Date.now(), th);
      this.run("UPDATE users SET seen = ? WHERE id = ?", Date.now(), u.id);
    }
    return u;
  }
  async officer(req) {
    const token = req.headers.get("X-GitHub-Token") || "";
    if (!token || !this.env.REPO) fail(403, "Officers only.");
    const key = "gh:" + (await sha256(token)).slice(0, 24);
    const cached = await this.env.PUSH.get(key, "json");
    if (cached && cached.until > Date.now()) { if (!cached.ok) fail(403, "Officers only."); return cached; }
    const r = await fetch("https://api.github.com/repos/" + this.env.REPO, { headers: { Authorization: "Bearer " + token, Accept: "application/vnd.github+json", "User-Agent": "vandy-pinboard" } });
    const info = r.ok ? await r.json() : null;
    const res = { ok: !!(info && info.permissions && info.permissions.push), admin: !!(info && info.permissions && info.permissions.admin), until: Date.now() + 10 * 60e3 };
    await this.env.PUSH.put(key, JSON.stringify(res), { expirationTtl: 900 });
    if (!res.ok) fail(403, "Officers only.");
    return res;
  }

  checkProfile(b, selfId) {
    const name = str(b.name, 30);
    let handle = str(b.handle, 21).toLowerCase(); if (handle && handle[0] !== "@") handle = "@" + handle;
    if (!name) fail(400, "Add a display name.");
    if (!/^@[a-z0-9_.]{2,20}$/.test(handle)) fail(400, "Handles use 2–20 letters, numbers, dots or underscores.");
    if (RESERVED.indexOf(handle.slice(1)) > -1 || RESERVED.indexOf(name.toLowerCase().replace(/[^a-z]/g, "")) > -1) fail(400, "That name is reserved for club officers.");
    const taken = this.row("SELECT id FROM users WHERE handle = ? AND deleted = 0 AND id != ?", handle, selfId || "");
    if (taken) fail(409, "That handle is taken. Try another.", { field: "handle" });
    const cy = Number(b.classYear), role = ["grad", "postdoc", "faculty", "staff"].indexOf(b.classYear) > -1 ? b.classYear : null;
    return { name, handle, classYear: role || (cy >= 2020 && cy <= 2050 ? cy : null) };
  }
  boardFields(b) {
    const counts = {}; if (b.extraCounts && typeof b.extraCounts === "object") for (const k of Object.keys(b.extraCounts).slice(0, 400)) { const n = Math.round(Number(b.extraCounts[k])); if (n >= 1 && n <= 9) counts[str(k, 64)] = n; }
    return { owned: JSON.stringify(idList(b.owned)), wants: JSON.stringify(idList(b.wants)), extras: JSON.stringify(idList(b.extras)), counts: JSON.stringify(counts),
      history: JSON.stringify(Array.isArray(b.history) ? b.history.slice(0, 200) : []), instagram: str(b.instagram, 31), fav: b.favoritePin ? str(b.favoritePin, 64) : null };
  }
  async hashPw(pwKey, salt) { return sha256(salt + ":" + pwKey); }
  checkPwKey(k) { if (typeof k !== "string" || !/^[A-Za-z0-9_-]{40,64}$/.test(k)) fail(400, "Bad password data. Update Pinboard and try again."); return k; }
  checkEmail(e) {
    let v = str(e, 80).toLowerCase().replace(/\s+/g, "");
    if (!/^[^@\s]{1,64}@vanderbilt\.edu$/.test(v)) fail(400, "Use your @vanderbilt.edu address.");
    // name+anything@vanderbilt.edu reaches the same inbox: treat it as the same email (one account per inbox)
    const [local, domain] = v.split("@"); v = local.split("+")[0] + "@" + domain;
    if (!/^[^@\s]{1,64}@vanderbilt\.edu$/.test(v)) fail(400, "Use your @vanderbilt.edu address.");
    return v;
  }

  // Before a board changes, keep the previous version: at most one per 15 minutes, but always before a big drop in pins.
  keepBoardVersion(u, bf) {
    const before = parse(u.owned, []), after = parse(bf.owned, []);
    if (u.owned === bf.owned && u.wants === bf.wants && u.extras === bf.extras && u.counts === bf.counts) return;
    if (!before.length && !parse(u.wants, []).length) return;
    const last = this.row("SELECT at FROM board_history WHERE uid = ? ORDER BY at DESC LIMIT 1", u.id);
    const bigDrop = after.length < before.length - 2;
    if (!bigDrop && last && Date.now() - last.at < 15 * 60e3) return;
    this.run("INSERT INTO board_history (uid, at, owned, wants, extras, counts) VALUES (?, ?, ?, ?, ?, ?)", u.id, Date.now(), u.owned || "[]", u.wants || "[]", u.extras || "[]", u.counts || "{}");
    this.run("DELETE FROM board_history WHERE uid = ? AND at NOT IN (SELECT at FROM board_history WHERE uid = ? ORDER BY at DESC LIMIT 20)", u.id, u.id);
  }
  // Everything needed to rebuild the club, for the nightly backup (no sessions, codes or push addresses).
  backupDump() {
    const t = name => this.rows("SELECT * FROM " + name);
    return { at: Date.now(), users: t("users"), messages: t("messages"), swaps: t("swaps"), topics: t("topics"), reports: t("reports"),
      help: t("help"), blocks: t("blocks"), mutes: t("mutes"), board_history: t("board_history") };
  }
  setTopic(x, y, pin, t) {
    const [a, b] = x < y ? [x, y] : [y, x];
    this.run("INSERT OR REPLACE INTO topics (a, b, pin, updated) VALUES (?, ?, ?, ?)", a, b, pin, t);
  }
  emailOn() { return !!(this.env.EMAIL_URL && this.env.EMAIL_SECRET); }
  async sendCode(email, purpose) {
    const a = new Uint32Array(1); crypto.getRandomValues(a);
    const code = String(a[0] % 1000000).padStart(6, "0");
    this.run("INSERT OR REPLACE INTO codes (email, purpose, code, expires, tries) VALUES (?, ?, ?, ?, 0)", email, purpose, await sha256(purpose + ":" + code), Date.now() + 15 * 60e3);
    let r;
    try {
      r = await fetch(this.env.EMAIL_URL, { method: "POST", headers: { "Content-Type": "text/plain" }, redirect: "follow",
        body: JSON.stringify({ secret: this.env.EMAIL_SECRET, to: email, code, purpose }) });
    } catch (e) { fail(502, "Couldn't send the email. Try again in a minute."); }
    const out = r.ok ? await r.json().catch(() => null) : null;
    if (!out || !out.ok) fail(502, "Couldn't send the email. Try again in a minute.");
  }
  async checkCode(email, purpose, code, consume) {
    const row = this.row("SELECT * FROM codes WHERE email = ? AND purpose = ?", email, purpose);
    if (!row || row.expires < Date.now()) fail(400, "That code expired. Tap Resend code.", { field: "code" });
    if (row.tries >= 6) fail(429, "Too many wrong codes. Tap Resend code.", { field: "code" });
    if (row.code !== await sha256(purpose + ":" + str(code, 12).replace(/\D/g, ""))) {
      this.run("UPDATE codes SET tries = tries + 1 WHERE email = ? AND purpose = ?", email, purpose);
      fail(400, "That code isn't right. Check the email and try again.", { field: "code" });
    }
    if (consume) this.run("DELETE FROM codes WHERE email = ? AND purpose = ?", email, purpose);
  }
  // The club's content file (pins, seasons, challenges), cached for 10 minutes.
  async club() {
    if (this._club && this._club.until > Date.now()) return this._club.data;
    let data = { pins: [], challenges: [] };
    try { const r = await fetch((this.env.SITE || "").replace(/\/?$/, "/") + "club.json", { cf: { cacheTtl: 60 } }); if (r.ok) data = await r.json(); } catch (e) {}
    this._club = { data, until: Date.now() + 10 * 60e3 }; return data;
  }
  async pinNames() {
    const names = {}; ((await this.club()).pins || []).forEach(p => { names[p.id] = p.name; }); return names;
  }
  chDoneFor(uid) { const o = {}; this.rows("SELECT ch, at FROM chdone WHERE uid = ?", uid).forEach(r => { o[r.ch] = r.at; }); return o; }
  chDoneAll() { const o = {}; this.rows("SELECT uid, ch, at FROM chdone").forEach(r => { (o[r.uid] = o[r.uid] || {})[r.ch] = r.at; }); return o; }
  // When a season ends, keep a copy of every board (only seasons that ended in the last 2 weeks: older ones predate this).
  async freezeSeasons() {
    const club = await this.club(), now = Date.now(), done = [];
    for (const [name, d] of Object.entries(club.seasonDates || {})) {
      if (!okDate((d || [])[1])) continue;
      const end = clubInstant(d[1], "00:00") + 864e5;  // end of the last day, Nashville
      if (now < end || now - end > 14 * 864e5) continue;
      if (this.row("SELECT COUNT(*) AS n FROM season_final WHERE season = ?", name).n) continue;
      for (const u of this.rows("SELECT id, owned FROM users WHERE deleted = 0")) this.run("INSERT OR IGNORE INTO season_final (season, uid, owned, at) VALUES (?, ?, ?, ?)", name, u.id, u.owned || "[]", now);
      done.push(name);
    }
    return { frozen: done };
  }
  // Season challenges: while one is running, record when a member finishes it. Finished stays finished after it ends.
  // Same rules as challengeProgress() in the app.
  async checkChallenges(uid) {
    const club = await this.club(), now = Date.now();
    const live = (club.challenges || []).filter(c => c && c.id && c.type && (Number(c.start) || 0) <= now && now < (Number(c.end) || 0));
    if (!live.length) return;
    const u = this.row("SELECT * FROM users WHERE id = ? AND deleted = 0", uid); if (!u) return;
    const done = this.chDoneFor(uid), owned = new Set(parse(u.owned, [])), pins = club.pins || [];
    this.tradeCounts(); const times = this._tcTimes[uid] || [];
    for (const c of live) {
      if (done[c.id]) continue;
      const pool = pins.filter(p => p.season === c.season), n = Number(c.n) || 1, inWin = t => t >= Number(c.start) && t < Number(c.end);
      let ok = false;
      if (c.type === "trades") ok = times.filter(inWin).length >= n;
      else if (c.type === "newPins") ok = pool.filter(p => owned.has(p.id)).length >= n;
      else if (c.type === "newAll") { const o = pool.filter(p => !p.secret); ok = o.length > 0 && o.every(p => owned.has(p.id)); }
      else if (c.type === "newSecrets") ok = pool.filter(p => p.secret && owned.has(p.id)).length >= n;
      else if (c.type === "pin") ok = !!c.pin && owned.has(c.pin);
      else if (c.type === "extras") ok = parse(u.extras, []).length >= n;
      else if (c.type === "wants") ok = parse(u.wants, []).length >= n;
      else if (c.type === "fav") ok = !!u.fav && owned.has(u.fav);
      else if (c.type === "insta") ok = !!String(u.instagram || "").replace(/^@/, "").trim();
      else if (c.type === "total") ok = pins.filter(p => owned.has(p.id)).length >= n;
      else if (c.type === "groups") {
        const grp = v => (typeof v === "number" || /^\d{4}$/.test(String(v || ""))) ? "undergrad" : String(v || "");
        const mine = grp(u.class_year);
        ok = this.rows("SELECT s.updated, x.class_year FROM swaps s JOIN users x ON x.id = (CASE WHEN s.from_id = ? THEN s.to_id ELSE s.from_id END) WHERE s.status = 'completed' AND (s.from_id = ? OR s.to_id = ?)", uid, uid, uid)
          .some(r => inWin(r.updated) && grp(r.class_year) && grp(r.class_year) !== mine);
      }
      else if (c.type === "wishGift") ok = this.rows("SELECT at FROM wishes WHERE giver = ? AND gift = 1", uid).filter(r => inWin(r.at)).length >= n;
      else if (c.type === "wishGot") ok = this.rows("SELECT at FROM wishes WHERE taker = ?", uid).filter(r => inWin(r.at)).length >= n;
      else if (c.type === "buddy") ok = this.rows("SELECT created, owned FROM users WHERE ref = ? AND deleted = 0", uid).filter(r => inWin(r.created) && parse(r.owned, []).length).length >= n;
      if (ok) this.run("INSERT OR IGNORE INTO chdone (uid, ch, at) VALUES (?, ?, ?)", uid, c.id, now);
    }
  }
  // When someone lists a new extra or starts looking for a pin, tell the members on the other side of that match.
  async matchAlerts(u, before, after) {
    const added = (k) => after[k].filter(id => before[k].indexOf(id) === -1);
    const newExtras = added("extras"), newWants = added("wants");
    if (!newExtras.length && !newWants.length) return;
    const names = await this.pinNames(), pn = id => names[id] || id.replace(/-/g, " ");
    const others = this.rows("SELECT id, owned, wants, extras, verified FROM users WHERE deleted = 0 AND id != ?", u.id)
      .filter(x => !(this.emailOn() && !x.verified) && !this.blockedEither(u.id, x.id));
    const sent = new Set(); let count = 0;
    const once = (key) => { const n = this.row("SELECT COUNT(*) AS n FROM hits WHERE k = ? AND t > ?", key, Date.now() - 7 * 864e5).n; if (n) return false; this.run("INSERT INTO hits (k, t) VALUES (?, ?)", key, Date.now()); return true; };
    for (const x of others) {
      if (count >= 25) break;
      const wants = parse(x.wants, []), extras = parse(x.extras, []), owned = parse(x.owned, []);
      const forThem = newExtras.find(id => wants.indexOf(id) > -1 && owned.indexOf(id) === -1);
      if (forThem && !sent.has(x.id) && once("match:e:" + x.id + ":" + forThem)) {
        sent.add(x.id); count++;
        await this.pushTo(x.id, { title: u.name + " has an extra " + pn(forThem), body: "It's on your looking-for list. Open Trade → Find trades to swap.", tag: "match-" + forThem, url: "./" });
        continue;
      }
      const theyHave = newWants.find(id => extras.indexOf(id) > -1);
      if (theyHave && !sent.has(x.id) && once("match:w:" + x.id + ":" + theyHave)) {
        sent.add(x.id); count++;
        await this.pushTo(x.id, { title: u.name + " is looking for " + pn(theyHave), body: "You have an extra. Open Trade → Find trades to offer it.", tag: "match-" + theyHave, url: "./" });
      }
    }
  }
  // Sunday-evening nudge for members who haven't opened the app in a week but have trades waiting.
  async weeklyDigest() {
    const now = Date.now(), week = 7 * 864e5;
    const all = this.rows("SELECT id, owned, wants, extras, verified, seen, created FROM users WHERE deleted = 0")
      .filter(x => !(this.emailOn() && !x.verified))
      .map(x => ({ id: x.id, seen: x.seen || x.created || 0, owned: new Set(parse(x.owned, [])), wants: parse(x.wants, []), extras: parse(x.extras, []) }));
    const linked = new Set(this.rows("SELECT DISTINCT uid FROM pushlinks").map(r => r.uid));
    const blocks = this.rows("SELECT uid, bid FROM blocks"), blocked = (a, b) => blocks.some(r => (r.uid === a && r.bid === b) || (r.uid === b && r.bid === a));
    const quiet = all.filter(x => linked.has(x.id) && x.seen < now - week && (x.wants.length || x.extras.length));
    let sent = 0; const log = [];
    for (const me of quiet) {
      if (sent >= 300) break;
      if (this.row("SELECT COUNT(*) AS n FROM hits WHERE k = ? AND t > ?", "weekly:" + me.id, now - 6 * 864e5).n) continue;
      let have = 0, want = 0;
      for (const x of all) {
        if (x.id === me.id || blocked(me.id, x.id)) continue;
        if (x.extras.some(id => me.wants.indexOf(id) > -1 && !me.owned.has(id))) have++;
        else if (me.extras.some(id => x.wants.indexOf(id) > -1 && !x.owned.has(id))) want++;
      }
      const n = have + want; if (!n) continue;
      this.run("INSERT INTO hits (k, t) VALUES (?, ?)", "weekly:" + me.id, now);
      const title = have ? have + (have === 1 ? " collector has" : " collectors have") + " pins you're looking for"
                         : want + (want === 1 ? " collector is" : " collectors are") + " looking for your extras";
      const body = have && want ? "And " + want + " " + (want === 1 ? "wants" : "want") + " your extras. Open Trade → Find trades." : "Open Trade → Find trades to set up a swap.";
      await this.pushTo(me.id, { title, body, tag: "weekly", url: "./" });
      sent++; log.push(me.id + ": " + title);
    }
    return { quiet: quiet.length, sent, log: log.slice(0, 20) };
  }
  async pushTo(uid, msg) {
    const links = this.rows("SELECT sub FROM pushlinks WHERE uid = ?", uid);
    if (!links.length) return;
    const keys = await vapidKeys(this.env);
    await Promise.all(links.slice(0, 5).map(async l => {
      const sub = await this.env.PUSH.get("sub:" + l.sub, "json");
      if (!sub) { this.run("DELETE FROM pushlinks WHERE sub = ?", l.sub); return; }
      await this.env.PUSH.put("test:" + l.sub, JSON.stringify(msg), { expirationTtl: 3600 });
      try {
        const r = await fetch(sub.endpoint, { method: "POST", headers: { Authorization: await vapidHeader(this.env, sub.endpoint, keys), TTL: "3600", Urgency: "high", "Content-Length": "0" } });
        if (r.status === 404 || r.status === 410) { await this.env.PUSH.delete("sub:" + l.sub); this.run("DELETE FROM pushlinks WHERE sub = ?", l.sub); }
      } catch (e) {}
    }));
  }
  blockedEither(a, b) { return !!this.row("SELECT 1 AS x FROM blocks WHERE (uid = ? AND bid = ?) OR (uid = ? AND bid = ?)", a, b, b, a); }
  removeUser(uid) {
    const t = this.now();
    this.run(`UPDATE users SET deleted = 1, email = ?, pw = '', name = NULL, handle = NULL, instagram = NULL, fav = NULL, owned = '[]', wants = '[]', extras = '[]', counts = '{}', history = '[]', updated = ? WHERE id = ?`, "deleted:" + uid, t, uid);
    this.run("DELETE FROM sessions WHERE uid = ?", uid);
    this.run("DELETE FROM messages WHERE from_id = ? OR to_id = ?", uid, uid);
    this.run("UPDATE swaps SET status = 'cancelled', updated = ? WHERE (from_id = ? OR to_id = ?) AND status IN ('pending','accepted')", t, uid, uid);
    this.run("DELETE FROM blocks WHERE uid = ? OR bid = ?", uid, uid);
    this.run("DELETE FROM pushlinks WHERE uid = ?", uid);
    this.run("DELETE FROM help WHERE by_id = ?", uid);
  }

  async fetch(req) {
    try {
      const url = new URL(req.url);
      // Only the scheduled tick can reach this: public requests are forwarded here only under /api/.
      if (url.pathname === "/internal/weekly") return json(await this.weeklyDigest());
      if (url.pathname === "/internal/season") return json(await this.freezeSeasons());
      if (url.pathname === "/internal/backup") return json(this.backupDump());
      const path = url.pathname.replace(/^\/api/, "");
      const m = req.method;
      const body = ["POST", "PUT", "DELETE"].includes(m) ? await req.json().catch(() => ({})) : {};
      const ip = req.headers.get("X-IP") || "?";
      let mm;

      // ---------- accounts ----------
      if (path === "/config" && m === "GET") return json({ email: this.emailOn() });
      if (path === "/verify/start" && m === "POST") {
        if (!this.emailOn()) fail(503, "Email codes aren't set up yet.");
        const email = this.checkEmail(body.email);
        const purpose = ["signup", "reset", "verify"].includes(body.purpose) ? body.purpose : "signup";
        if (purpose === "signup" && this.row("SELECT email FROM skipcode WHERE email = ?", email)) return json({ ok: true, skip: true }); // officer-approved, no email code
        this.limit("code-ip:" + ip, 120, HOUR); this.limit("code:" + email, 5, HOUR);
        const u = this.row("SELECT id, verified FROM users WHERE email = ? AND deleted = 0", email);
        if (purpose === "signup" && u) fail(409, "There's already an account for " + email + ". Sign in instead.", { field: "email" });
        if (purpose === "reset" && !u) return json({ ok: true }); // don't reveal who has an account
        if (purpose === "verify") { const me = await this.auth(req); if (me.email !== email) fail(403, "That isn't your email."); if (me.verified) return json({ ok: true, verified: true }); }
        await this.sendCode(email, purpose);
        return json({ ok: true });
      }
      if (path === "/verify/check" && m === "POST") {
        const email = this.checkEmail(body.email);
        await this.checkCode(email, body.purpose === "reset" ? "reset" : "signup", body.code, false);
        return json({ ok: true });
      }
      if (path === "/verify/confirm" && m === "POST") {
        const u = await this.auth(req);
        await this.checkCode(u.email, "verify", body.code, true);
        this.run("UPDATE users SET verified = 1, updated = ? WHERE id = ?", this.now(), u.id);
        return json({ user: this.privateUser(this.row("SELECT * FROM users WHERE id = ?", u.id)) });
      }
      if (path === "/signup" && m === "POST") {
        this.limit("signup:" + ip, 120, HOUR); // campus Wi-Fi shares addresses
        const email = this.checkEmail(body.email); const pwKey = this.checkPwKey(body.pwKey);
        const p = this.checkProfile(body);
        if (this.row("SELECT id FROM users WHERE email = ?", email)) fail(409, "There's already an account for " + email + ". Sign in instead.", { field: "email" });
        const verified = this.emailOn() && !body.migrating ? 1 : 0;
        const skip = verified && this.row("SELECT email FROM skipcode WHERE email = ?", email);
        if (skip) this.run("DELETE FROM skipcode WHERE email = ?", email); // one use
        else if (verified) await this.checkCode(email, "signup", body.code, true);
        const id = rand(9), salt = rand(12), t = this.now(), bf = this.boardFields(body);
        this.run(`INSERT INTO users (id, email, pw, salt, name, handle, class_year, instagram, fav, owned, wants, extras, counts, history, created, updated, seen)
                  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, id, email, await this.hashPw(pwKey, salt), salt, p.name, p.handle, p.classYear,
          bf.instagram, bf.fav, bf.owned, bf.wants, bf.extras, bf.counts, bf.history, t, t, t);
        if (verified) this.run("UPDATE users SET verified = 1 WHERE id = ?", id);
        this.run("UPDATE users SET member_no = (SELECT COALESCE(MAX(member_no), 0) + 1 FROM users) WHERE id = ?", id);
        // who invited them: their invite link, or the @handle they typed
        const refId = str(body.ref, 20), refH = str(body.refHandle, 40).replace(/^@?/, "@").toLowerCase();
        const inviter = (refId && this.row("SELECT id FROM users WHERE id = ? AND deleted = 0", refId)) || (refH.length > 1 && this.row("SELECT id FROM users WHERE lower(handle) = ? AND deleted = 0", refH));
        if (inviter && inviter.id !== id) this.run("UPDATE users SET ref = ? WHERE id = ?", inviter.id, id);
        return json({ token: await this.newSession(id), user: this.privateUser(this.row("SELECT * FROM users WHERE id = ?", id)) });
      }
      if (path === "/login" && m === "POST") {
        const email = this.checkEmail(body.email); const pwKey = this.checkPwKey(body.pwKey);
        this.limit("login-ip:" + ip, 300, 15 * 60e3); this.limit("login:" + email, 10, 15 * 60e3);
        const u = this.row("SELECT * FROM users WHERE email = ? AND deleted = 0", email);
        if (!u) fail(404, "There's no account for " + email + " yet.", { field: "email" });
        if (await this.hashPw(pwKey, u.salt) !== u.pw) fail(401, "That password isn't right.", { field: "password" });
        return json({ token: await this.newSession(u.id), user: this.privateUser(u) });
      }
      if (path === "/me/password" && m === "POST") {
        const u = await this.auth(req);
        const oldKey = this.checkPwKey(body.oldKey), newKey = this.checkPwKey(body.pwKey);
        this.limit("pwchange:" + u.id, 10, HOUR);
        if (await this.hashPw(oldKey, u.salt) !== u.pw) fail(401, "Your current password isn't right.", { field: "old" });
        const salt = rand(12);
        this.run("UPDATE users SET pw = ?, salt = ? WHERE id = ?", await this.hashPw(newKey, salt), salt, u.id);
        // Sign out every other phone; this one gets a fresh session.
        this.run("DELETE FROM sessions WHERE uid = ?", u.id);
        return json({ ok: true, token: await this.newSession(u.id) });
      }
      if (path === "/reset" && m === "POST") {
        const email = this.checkEmail(body.email); const pwKey = this.checkPwKey(body.pwKey);
        this.limit("reset:" + ip, 60, HOUR); this.limit("reset:" + email, 8, HOUR);
        const u = this.row("SELECT * FROM users WHERE email = ? AND deleted = 0", email);
        if (!u) fail(400, "That code isn't right or has expired.");
        const raw = str(body.code, 12).toUpperCase();
        let okCode = false;
        if (/^\d{6}$/.test(raw) && this.row("SELECT 1 AS x FROM codes WHERE email = ? AND purpose = 'reset'", email)) { await this.checkCode(email, "reset", raw, true); okCode = true; }
        if (!okCode) {
          const r = this.row("SELECT * FROM resets WHERE uid = ?", u.id);
          if (!r || r.expires < Date.now() || r.code !== await sha256(raw)) fail(400, "That code isn't right or has expired.");
        }
        this.run("UPDATE users SET verified = 1 WHERE id = ? AND ? = 1", u.id, okCode ? 1 : 0);
        const salt = rand(12);
        this.run("UPDATE users SET pw = ?, salt = ? WHERE id = ?", await this.hashPw(pwKey, salt), salt, u.id);
        this.run("DELETE FROM resets WHERE uid = ?", u.id); this.run("DELETE FROM sessions WHERE uid = ?", u.id);
        return json({ token: await this.newSession(u.id), user: this.privateUser(this.row("SELECT * FROM users WHERE id = ?", u.id)) });
      }
      if (path === "/logout" && m === "POST") {
        const mt = /^Bearer\s+(.+)$/.exec(req.headers.get("Authorization") || "");
        if (mt) { const th = await sha256(mt[1]); const s = this.row("SELECT uid FROM sessions WHERE th = ?", th); this.run("DELETE FROM sessions WHERE th = ?", th); if (s && body.endpoint) this.run("DELETE FROM pushlinks WHERE sub = ?", (await sha(body.endpoint))); }
        return json({ ok: true });
      }
      if (path === "/seasons/final" && m === "GET") {
        await this.auth(req);
        const out = {};
        this.rows("SELECT season, uid, owned FROM season_final").forEach(r => { (out[r.season] = out[r.season] || {})[r.uid] = parse(r.owned, []); });
        return json({ finals: out });
      }
      if (path === "/me" && m === "GET") { const u = await this.auth(req); await this.checkChallenges(u.id); return json({ user: this.privateUser(u) }); }
      if (path === "/me" && m === "PUT") {
        const u = await this.auth(req);
        const p = (body.name !== undefined || body.handle !== undefined) ? this.checkProfile({ name: body.name ?? u.name, handle: body.handle ?? u.handle, classYear: body.classYear ?? u.class_year }, u.id) : { name: u.name, handle: u.handle, classYear: u.class_year };
        const bf = this.boardFields(Object.assign({ owned: parse(u.owned, []), wants: parse(u.wants, []), extras: parse(u.extras, []), extraCounts: parse(u.counts, {}), history: parse(u.history, []), instagram: u.instagram, favoritePin: u.fav }, body));
        this.keepBoardVersion(u, bf);
        this.run(`UPDATE users SET name = ?, handle = ?, class_year = ?, instagram = ?, fav = ?, owned = ?, wants = ?, extras = ?, counts = ?, history = ?, updated = ? WHERE id = ?`,
          p.name, p.handle, p.classYear, bf.instagram, bf.fav, bf.owned, bf.wants, bf.extras, bf.counts, bf.history, this.now(), u.id);
        if (!(this.emailOn() && !u.verified)) {
          const before = { extras: parse(u.extras, []), wants: parse(u.wants, []) }, after = { extras: parse(bf.extras, []), wants: parse(bf.wants, []) };
          this.ctx.waitUntil(this.matchAlerts(Object.assign({}, u, { name: p.name }), before, after).catch(() => {}));
        }
        if (Array.isArray(body.sugHidden)) this.run("UPDATE users SET hidden = ? WHERE id = ?", JSON.stringify(idList(body.sugHidden).slice(0, 300)), u.id);
        if (body.awardAt && typeof body.awardAt === "object") {
          // first time an award is seen earned wins; times are never moved later
          const cur = parse(u.award_at, {}), lim = Date.now() + DAY;
          for (const k of Object.keys(body.awardAt).slice(0, 300)) { const id = str(k, 64), t = Math.round(Number(body.awardAt[k])); if (!id || !(t === 0 || (t > 1.7e12 && t < lim))) continue; if (!(id in cur)) cur[id] = t; }
          this.run("UPDATE users SET award_at = ? WHERE id = ?", JSON.stringify(cur), u.id);
        }
        await this.checkChallenges(u.id);
        if (u.ref) await this.checkChallenges(u.ref);  // their first pin may finish their inviter's Bring a Buddy
        return json({ user: this.privateUser(this.row("SELECT * FROM users WHERE id = ?", u.id)) });
      }
      if (path === "/me" && m === "DELETE") { const u = await this.auth(req); this.removeUser(u.id); return json({ ok: true }); }

      // ---------- members ----------
      if (path === "/members" && m === "GET") {
        const u = await this.auth(req);
        const since = Number(url.searchParams.get("since")) || 0;
        const hideUnverified = this.emailOn();
        const list = this.rows("SELECT * FROM users WHERE updated >= ? AND id != ? ORDER BY updated LIMIT 2000", since, u.id)
          .filter(x => (!x.deleted || since > 0))
          .map(x => (hideUnverified && !x.deleted && !x.verified) ? { id: x.id, deleted: 1, updated: x.updated } : x)  // unverified accounts stay invisible
          .filter(x => !x.deleted || since > 0);
        const blocks = this.rows("SELECT bid FROM blocks WHERE uid = ?", u.id).map(b => b.bid);
        const muted = this.rows("SELECT mid FROM mutes WHERE uid = ?", u.id).map(b => b.mid);
        const tc = this.tradeCounts(), as = this.awardStats(), ic = this.inviteCounts(), cd = this.chDoneAll();
        return json({ members: list.map(x => Object.assign(this.publicUser(x), x.deleted ? {} : { traded: tc[x.id] || 0, tradeTimes: this._tcTimes[x.id] || [], chDone: cd[x.id] || {}, invites: ic[x.id] || 0, swaps: (as[x.id] || {}).swaps || 0, groups: (as[x.id] || {}).groups || 0 })), blocked: blocks, muted, now: Date.now() });
      }
      if (path === "/handle" && m === "GET") {
        const h = "@" + str(url.searchParams.get("h"), 21).toLowerCase().replace(/^@/, "");
        return json({ taken: !!this.row("SELECT id FROM users WHERE handle = ? AND deleted = 0", h) });
      }

      // ---------- messages, swaps, inbox ----------
      if (path === "/inbox" && m === "GET") {
        const u = await this.auth(req);
        const since = Number(url.searchParams.get("since")) || 0;
        const messages = this.rows("SELECT * FROM messages WHERE (to_id = ? OR from_id = ?) AND (created >= ? OR updated >= ?) ORDER BY id LIMIT 1000", u.id, u.id, since, since)
          .map(x => ({ id: x.id, from: x.from_id, to: x.to_id, pin: x.pin, text: x.deleted ? "" : x.body, deleted: !!x.deleted, at: x.created }));
        this.expireSwaps();
        const swaps = this.rows("SELECT * FROM swaps WHERE (to_id = ? OR from_id = ?) AND updated >= ? ORDER BY id LIMIT 500", u.id, u.id, since)
          .map(x => ({ id: x.id, from: x.from_id, to: x.to_id, give: parse(x.give, []), get: parse(x.get, []), note: x.note || "", status: x.status, at: x.created, updated: x.updated, fromOk: !!x.from_ok, toOk: !!x.to_ok }));
        const help = this.rows("SELECT id, kind, body, reply, created, replied FROM help WHERE by_id = ? AND (created >= ? OR replied >= ?) ORDER BY id", u.id, since, since);
        const topics = this.rows("SELECT * FROM topics WHERE (a = ? OR b = ?) AND updated >= ?", u.id, u.id, since)
          .map(x => ({ with: x.a === u.id ? x.b : x.a, pin: x.pin || null, at: x.updated }));
        // officers also get what's waiting on them: unanswered help and open reports (gone once handled)
        let queue = null;
        if (u.officer) {
          const nm = id => { const x = this.row("SELECT name FROM users WHERE id = ?", id); return x && x.name ? x.name : "A member"; };
          queue = {
            help: this.rows("SELECT id, by_id, kind, body, created FROM help WHERE reply IS NULL ORDER BY id DESC LIMIT 50").map(h => ({ id: h.id, kind: h.kind || "Question", body: h.body, name: nm(h.by_id), at: h.created })),
            reports: this.rows("SELECT id, reason, created FROM reports WHERE status = 'open' ORDER BY id DESC LIMIT 50").map(r => ({ id: r.id, reason: r.reason || "Report", at: r.created }))
          };
        }
        return json({ messages, swaps, help, topics, queue, now: Date.now() });
      }
      if (path === "/topic" && m === "POST") {
        const u = await this.auth(req);
        this.limit("topic:" + u.id, 120, HOUR);
        const to = this.row("SELECT id FROM users WHERE id = ? AND deleted = 0", str(body.with, 32));
        if (!to || to.id === u.id) fail(404, "That collector isn't on Pinboard anymore.");
        if (this.blockedEither(u.id, to.id)) fail(403, "You can't message this collector.");
        const pin = str(body.pin, 64) || null, t = this.now();
        this.setTopic(u.id, to.id, pin, t);
        return json({ topic: { with: to.id, pin, at: t } });
      }
      if (path === "/messages" && m === "POST") {
        const u = await this.auth(req);
        if (this.emailOn() && !u.verified) fail(403, "Verify your email first (Home → Verify your email).");
        this.limit("msg:" + u.id, 60, HOUR);
        const to = this.row("SELECT * FROM users WHERE id = ? AND deleted = 0", str(body.to, 32));
        if (!to || to.id === u.id) fail(404, "That collector isn't on Pinboard anymore.");
        if (this.blockedEither(u.id, to.id)) fail(403, "You can't message this collector.");
        const text = str(body.text, 600); if (!text) fail(400, "Write a message first.");
        const t = this.now();
        this.run("INSERT INTO messages (from_id, to_id, pin, body, created) VALUES (?, ?, ?, ?, ?)", u.id, to.id, str(body.pin, 64) || null, text, t);
        const id = this.row("SELECT last_insert_rowid() AS id").id;
        this.setTopic(u.id, to.id, str(body.pin, 64) || null, t);
        if (this.typing) this.typing.delete(u.id + ">" + to.id);
        if (!this.row("SELECT 1 AS x FROM mutes WHERE uid = ? AND mid = ?", to.id, u.id))
          await this.pushTo(to.id, { title: "Message from " + u.name, body: text.slice(0, 120), tag: "msg-" + u.id, url: "./" });
        return json({ message: { id, from: u.id, to: to.id, pin: str(body.pin, 64) || null, text, at: t } });
      }
      if ((mm = /^\/messages\/(\d+)$/.exec(path)) && m === "DELETE") {
        const u = await this.auth(req);
        const msg = this.row("SELECT * FROM messages WHERE id = ?", Number(mm[1]));
        if (!msg || msg.from_id !== u.id) fail(404, "You can only delete your own messages.");
        this.run("UPDATE messages SET deleted = 1, body = '', updated = ? WHERE id = ?", this.now(), msg.id);
        return json({ ok: true, id: msg.id });
      }
      if (path === "/swaps" && m === "POST") {
        const u = await this.auth(req);
        if (this.emailOn() && !u.verified) fail(403, "Verify your email first (Home → Verify your email).");
        this.limit("swap:" + u.id, 30, HOUR);
        const to = this.row("SELECT * FROM users WHERE id = ? AND deleted = 0", str(body.to, 32));
        if (!to || to.id === u.id) fail(404, "That collector isn't on Pinboard anymore.");
        if (this.blockedEither(u.id, to.id)) fail(403, "You can't send swaps to this collector.");
        const give = idList(body.give, 20), get = idList(body.get, 20);
        if (!give.length && !get.length) fail(400, "Pick at least one pin.");
        const open = this.row("SELECT id FROM swaps WHERE from_id = ? AND to_id = ? AND status = 'pending'", u.id, to.id);
        const t = this.now();
        if (open) this.run("UPDATE swaps SET give = ?, get = ?, note = ?, updated = ? WHERE id = ?", JSON.stringify(give), JSON.stringify(get), str(body.note, 200), t, open.id);
        else this.run("INSERT INTO swaps (from_id, to_id, give, get, note, status, created, updated) VALUES (?, ?, ?, ?, ?, 'pending', ?, ?)", u.id, to.id, JSON.stringify(give), JSON.stringify(get), str(body.note, 200), t, t);
        await this.pushTo(to.id, { title: "Swap request from " + u.name, body: "Open Pinboard → Trade → Requests to accept or decline.", tag: "swap-" + u.id, url: "./" });
        return json({ ok: true });
      }
      if ((mm = /^\/swaps\/(\d+)$/.exec(path)) && m === "POST") {
        const u = await this.auth(req);
        const sw = this.row("SELECT * FROM swaps WHERE id = ?", Number(mm[1]));
        if (!sw || (sw.from_id !== u.id && sw.to_id !== u.id)) fail(404, "That swap is gone.");
        const a = body.action, mineIn = sw.to_id === u.id;
        const allowed = { accept: mineIn && sw.status === "pending", decline: mineIn && sw.status === "pending", cancel: !mineIn && ["pending", "accepted"].includes(sw.status), complete: sw.status === "accepted" };
        if (!allowed[a]) fail(409, "That swap was already updated.");
        const other = mineIn ? sw.from_id : sw.to_id;
        if (a === "complete") {
          // A swap only counts once BOTH people confirm it happened.
          const col = mineIn ? "to_ok" : "from_ok", theirs = mineIn ? sw.from_ok : sw.to_ok;
          if (theirs) {
            this.run("UPDATE swaps SET " + col + " = 1, status = 'completed', updated = ? WHERE id = ?", this.now(), sw.id); this._tc = null; this._as = null;
            const give = parse(sw.give, []), get = parse(sw.get, []), t = this.now();
            for (const [giver, taker, pins, back] of [[sw.from_id, sw.to_id, give, get], [sw.to_id, sw.from_id, get, give]]) {
              const tk = this.row("SELECT wants FROM users WHERE id = ?", taker), wants = tk ? parse(tk.wants, []) : [];
              pins.filter(p => wants.indexOf(p) > -1).forEach(p => this.run("INSERT INTO wishes (giver, taker, pin, gift, at) VALUES (?, ?, ?, ?, ?)", giver, taker, p, back.length ? 0 : 1, t));
            }
            await this.checkChallenges(u.id); await this.checkChallenges(other);
            await this.pushTo(other, { title: "Swap complete", body: u.name + " confirmed your swap. Your board is updated.", tag: "swap-" + sw.id, url: "./" });
            return json({ ok: true, status: "completed" });
          }
          this.run("UPDATE swaps SET " + col + " = 1, updated = ? WHERE id = ?", this.now(), sw.id);
          await this.pushTo(other, { title: u.name + " confirmed your swap", body: "Confirm on your side in Pinboard → Trade → Requests.", tag: "swap-" + sw.id, url: "./" });
          return json({ ok: true, status: "accepted", waiting: true });
        }
        const status = { accept: "accepted", decline: "declined", cancel: "cancelled" }[a];
        this.run("UPDATE swaps SET status = ?, updated = ? WHERE id = ?", status, this.now(), sw.id); this._tc = null; this._as = null;
        if (a === "accept") await this.pushTo(other, { title: u.name + " accepted your swap", body: "Message them in Pinboard to pick a time.", tag: "swap-" + sw.id, url: "./" });
        return json({ ok: true, status });
      }

      // ---------- safety + help ----------
      if (path === "/report" && m === "POST") {
        const u = await this.auth(req);
        this.limit("report:" + u.id, 20, 24 * HOUR);
        this.run("INSERT INTO reports (by_id, about_id, reason, note, context, created) VALUES (?, ?, ?, ?, ?, ?)", u.id, str(body.about, 32), str(body.reason, 80), str(body.note, 600), str(body.context, 1500), Date.now());
        return json({ ok: true });
      }
      // Typing indicator: kept in memory only (never stored), expires after a few seconds.
      if (path === "/typing" && m === "POST") {
        const u = await this.auth(req); const to = str(body.to, 32);
        this.typing = this.typing || new Map();
        if (to && !this.blockedEither(u.id, to)) this.typing.set(u.id + ">" + to, Date.now());
        if (this.typing.size > 5000) this.typing.clear();
        return json({ ok: true });
      }
      if (path === "/typing" && m === "GET") {
        const u = await this.auth(req); const w = str(url.searchParams.get("with"), 32);
        const at = this.typing ? this.typing.get(w + ">" + u.id) || 0 : 0;
        const r = this.row("SELECT MAX(id) AS id, MAX(COALESCE(updated, created)) AS t FROM messages WHERE (from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?)", w, u.id, u.id, w);
        return json({ typing: Date.now() - at < 7000, last: r.id || 0, sig: (r.id || 0) + ":" + (r.t || 0) });
      }
      if (path === "/mute" && m === "POST") {
        const u = await this.auth(req); const b = str(body.id, 32);
        if (body.on === false) this.run("DELETE FROM mutes WHERE uid = ? AND mid = ?", u.id, b);
        else this.run("INSERT OR IGNORE INTO mutes (uid, mid) VALUES (?, ?)", u.id, b);
        return json({ ok: true });
      }
      if (path === "/block" && m === "POST") {
        const u = await this.auth(req); const b = str(body.id, 32);
        if (body.on === false) this.run("DELETE FROM blocks WHERE uid = ? AND bid = ?", u.id, b);
        else this.run("INSERT OR IGNORE INTO blocks (uid, bid) VALUES (?, ?)", u.id, b);
        return json({ ok: true });
      }
      if (path === "/help" && m === "POST") {
        const u = await this.auth(req);
        this.limit("help:" + u.id, 10, 24 * HOUR);
        const text = str(body.text, 1000); if (!text) fail(400, "Write a message first.");
        this.run("INSERT INTO help (by_id, kind, body, created) VALUES (?, ?, ?, ?)", u.id, str(body.kind, 20) || "Question", text, Date.now());
        return json({ ok: true });
      }
      if (path === "/push/link" && m === "POST") {
        const u = await this.auth(req);
        if (!validEndpoint(body.endpoint)) fail(400, "not a push address");
        this.run("INSERT OR REPLACE INTO pushlinks (sub, uid) VALUES (?, ?)", await sha(body.endpoint), u.id);
        return json({ ok: true });
      }

      // ---------- officers ----------
      if (path.startsWith("/admin/")) {
        const off = await this.officer(req);
        if (path === "/admin/members" && m === "GET") {
          const list = this.rows("SELECT id, email, name, handle, class_year, owned, created, seen, verified, officer, member_no FROM users WHERE deleted = 0 ORDER BY created DESC");
          return json({ members: list.map(x => ({ id: x.id, email: x.email, name: x.name, handle: x.handle, classYear: x.class_year, pins: parse(x.owned, []).length, created: x.created, seen: x.seen, verified: !!x.verified, officer: !!x.officer, memberNo: x.member_no || 0 })), admin: off.admin });
        }
        if (path === "/admin/pins" && m === "GET") {
          const pins = {};
          const bump = (id, k, by) => { const p = pins[id] || (pins[id] = { owned: 0, wanted: 0, extras: 0 }); p[k] += by; };
          let members = 0;
          for (const u of this.rows("SELECT owned, wants, extras, counts FROM users WHERE deleted = 0")) {
            members++;
            const counts = parse(u.counts, {});
            new Set(parse(u.owned, [])).forEach(id => bump(id, "owned", 1));
            new Set(parse(u.wants, [])).forEach(id => bump(id, "wanted", 1));
            new Set(parse(u.extras, [])).forEach(id => bump(id, "extras", Math.max(1, Number(counts[id]) || 1)));
          }
          return json({ members, pins });
        }
        if (path === "/admin/stats" && m === "GET") {
          const now = Date.now(), day = 864e5, n = (q, ...a) => this.row(q, ...a).n;
          let alerts = 0; try { let cursor; do { const l = await this.env.PUSH.list({ prefix: "sub:", cursor }); alerts += l.keys.length; cursor = l.list_complete ? null : l.cursor; } while (cursor); } catch (e) {}
          return json({ stats: {
            members: n("SELECT COUNT(*) AS n FROM users WHERE deleted = 0"),
            verified: n("SELECT COUNT(*) AS n FROM users WHERE deleted = 0 AND verified = 1"),
            newWeek: n("SELECT COUNT(*) AS n FROM users WHERE deleted = 0 AND created > ?", now - 7 * day),
            activeWeek: n("SELECT COUNT(*) AS n FROM users WHERE deleted = 0 AND seen > ?", now - 7 * day),
            activeToday: n("SELECT COUNT(*) AS n FROM users WHERE deleted = 0 AND seen > ?", now - day),
            swapsDone: n("SELECT COUNT(*) AS n FROM swaps WHERE status = 'completed'"),
            swapsOpen: n("SELECT COUNT(*) AS n FROM swaps WHERE status IN ('pending','accepted')"),
            messagesWeek: n("SELECT COUNT(*) AS n FROM messages WHERE created > ?", now - 7 * day),
            swapsWeek: n("SELECT COUNT(*) AS n FROM swaps WHERE status = 'completed' AND updated > ?", now - 7 * day),
            pinsWeek: (() => {   // pins added to boards in the last 7 days (from each board's saved earlier versions)
              let t = 0;
              for (const u of this.rows("SELECT id, owned, created FROM users WHERE deleted = 0 AND updated > ?", now - 7 * day)) {
                const v = this.row("SELECT owned FROM board_history WHERE uid = ? AND at <= ? ORDER BY at DESC LIMIT 1", u.id, now - 7 * day);
                const before = v ? parse(v.owned, []).length : (u.created > now - 7 * day ? 0 : null);
                if (before !== null) t += Math.max(0, parse(u.owned, []).length - before);
              }
              return t;
            })(),
            openReports: n("SELECT COUNT(*) AS n FROM reports WHERE status = 'open'"),
            helpWaiting: n("SELECT COUNT(*) AS n FROM help WHERE reply IS NULL"),
            lastBackup: await this.env.PUSH.get("backup:last"),
            alerts
          } });
        }
        if (path === "/admin/skipcode" && m === "POST") { // let one Vanderbilt email sign up without the emailed code (quarantined mail)
          const email = this.checkEmail(body.email);
          this.run("INSERT OR REPLACE INTO skipcode (email, added) VALUES (?, ?)", email, this.now());
          return json({ ok: true, email });
        }
        if ((mm = /^\/admin\/members\/([\w-]+)$/.exec(path)) && m === "DELETE") { this.removeUser(mm[1]); return json({ ok: true }); }
        if ((mm = /^\/admin\/members\/([\w-]+)\/verify$/.exec(path)) && m === "POST") {
          const u = this.row("SELECT id FROM users WHERE id = ? AND deleted = 0", mm[1]); if (!u) fail(404, "Member not found.");
          this.run("UPDATE users SET verified = 1, updated = ? WHERE id = ?", this.now(), u.id);  // for codes stuck in a spam filter
          return json({ ok: true });
        }
        if ((mm = /^\/admin\/members\/([\w-]+)\/officer$/.exec(path)) && m === "POST") {
          const u = this.row("SELECT id FROM users WHERE id = ? AND deleted = 0", mm[1]); if (!u) fail(404, "Member not found.");
          this.run("UPDATE users SET officer = ?, updated = ? WHERE id = ?", body.on ? 1 : 0, this.now(), u.id);  // updated: members' apps pick it up
          return json({ ok: true, officer: !!body.on });
        }
        if ((mm = /^\/admin\/members\/([\w-]+)\/history$/.exec(path)) && m === "GET") {
          const u = this.row("SELECT * FROM users WHERE id = ? AND deleted = 0", mm[1]); if (!u) fail(404, "Member not found.");
          return json({ now: { pins: parse(u.owned, []).length, wants: parse(u.wants, []).length, extras: parse(u.extras, []).length },
            versions: this.rows("SELECT * FROM board_history WHERE uid = ? ORDER BY at DESC", u.id).map(v => ({ at: v.at, pins: parse(v.owned, []).length, wants: parse(v.wants, []).length, extras: parse(v.extras, []).length })) });
        }
        if ((mm = /^\/admin\/members\/([\w-]+)\/restore$/.exec(path)) && m === "POST") {
          const u = this.row("SELECT * FROM users WHERE id = ? AND deleted = 0", mm[1]); if (!u) fail(404, "Member not found.");
          const v = this.row("SELECT * FROM board_history WHERE uid = ? AND at = ?", u.id, Number(body.at)); if (!v) fail(404, "That version is gone.");
          this.run("INSERT INTO board_history (uid, at, owned, wants, extras, counts) VALUES (?, ?, ?, ?, ?, ?)", u.id, Date.now(), u.owned || "[]", u.wants || "[]", u.extras || "[]", u.counts || "{}");  // so a restore can be undone
          this.run("UPDATE users SET owned = ?, wants = ?, extras = ?, counts = ?, updated = ? WHERE id = ?", v.owned, v.wants, v.extras, v.counts, this.now(), u.id);
          return json({ ok: true, pins: parse(v.owned, []).length });
        }
        if ((mm = /^\/admin\/members\/([\w-]+)\/reset$/.exec(path)) && m === "POST") {
          const u = this.row("SELECT id FROM users WHERE id = ? AND deleted = 0", mm[1]); if (!u) fail(404, "Member not found.");
          const alpha = "ACDEFGHJKMNPQRTUVWXY34679"; const a = new Uint8Array(6); crypto.getRandomValues(a);
          const code = Array.from(a, b => alpha[b % alpha.length]).join("");
          this.run("INSERT OR REPLACE INTO resets (uid, code, expires) VALUES (?, ?, ?)", u.id, await sha256(code), Date.now() + 48 * HOUR);
          return json({ code, expires: Date.now() + 48 * HOUR });
        }
        if (path === "/admin/reports" && m === "GET") {
          const name = id => { const u = this.row("SELECT name, handle FROM users WHERE id = ?", id); return u && u.name ? u.name + " (" + u.handle + ")" : "Removed member"; };
          return json({ reports: this.rows("SELECT * FROM reports WHERE status = 'open' ORDER BY id DESC LIMIT 200").map(r => Object.assign(r, { byName: name(r.by_id), aboutName: name(r.about_id) })) });
        }
        if ((mm = /^\/admin\/reports\/(\d+)$/.exec(path)) && m === "POST") { this.run("UPDATE reports SET status = ? WHERE id = ?", str(body.status, 20) || "closed", Number(mm[1])); return json({ ok: true }); }
        if (path === "/admin/help" && m === "GET") {
          return json({ help: this.rows("SELECT h.*, u.name AS name, u.handle AS handle FROM help h LEFT JOIN users u ON u.id = h.by_id ORDER BY (h.reply IS NULL) DESC, h.id DESC LIMIT 200") });
        }
        if ((mm = /^\/admin\/help\/(\d+)$/.exec(path)) && m === "POST") {
          const h = this.row("SELECT * FROM help WHERE id = ?", Number(mm[1])); if (!h) fail(404, "Message not found.");
          const reply = str(body.reply, 1000); if (!reply) fail(400, "Write a reply first.");
          this.run("UPDATE help SET reply = ?, replied = ? WHERE id = ?", reply, Date.now(), h.id);
          await this.pushTo(h.by_id, { title: "An officer replied", body: reply.slice(0, 120), tag: "help-" + h.id, url: "./" });
          return json({ ok: true });
        }
      }
      fail(404, "Not found.");
    } catch (e) {
      if (e instanceof HttpError) return json(Object.assign({ error: e.message }, e.extra || {}), e.status);
      return json({ error: "Something went wrong on our side. Try again." }, 500);
    }
  }
}
