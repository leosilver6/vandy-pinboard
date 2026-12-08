# Pinboard alerts worker (Cloudflare, free)

Sends lock-screen alerts to members who turned them on in the app:
- pin drops: 1 hour before and when they start (from `club.json` drops)
- announcements posted with "Also send as alert" (`"push": true`)

It checks `club.json` every minute and sends to 40 phones per minute (free-plan friendly).
Pushes carry no data; the phone asks this worker for the message (`/latest`).

## Endpoints
- `GET /vapid`: public key the app subscribes with (generated on first use, stored in KV)
- `POST /subscribe`, `POST /unsubscribe`: `{ "subscription": {...} }` or `{ "endpoint": "..." }`
- `POST /test`: one test alert to that phone
- `GET /latest`: the message phones show
- `GET /status`: is a send in progress

## Setup
1. Cloudflare dashboard → Workers & Pages → KV → create namespace `pinboard-push`.
2. Workers & Pages → Create → Worker `pinboard-push` → Edit code → paste `worker.js` → Deploy.
3. Worker → Settings → Bindings → add KV namespace binding `PUSH`; Variables → `SITE` = the app's URL.
4. Worker → Settings → Triggers → Cron: `* * * * *`.
5. Put the worker URL in `club.json` as `"push": "https://pinboard-push.<you>.workers.dev"`. The app then shows "Lock-screen alerts".
