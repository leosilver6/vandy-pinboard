# Vandy Pinboard

The Vanderbilt Pin Collecting Club app, as a web app you can add to your iPhone Home Screen.

**Open it:** https://leosilver6.github.io/vandy-pinboard/
On iPhone: open the link in Safari → Share → **Add to Home Screen**, then open **Pinboard** from the Home Screen.
In a normal browser tab the link shows install instructions; the app itself only runs from the Home Screen.
For testing on a computer, add `?app=1` to the link to open the app in the browser.

**Officers:** start with [OFFICER_GUIDE.md](OFFICER_GUIDE.md): setup, the Control Center, yearly handover.

## What's in here
```
index.html            the app
OFFICER_GUIDE.md      handbook for club officers
club.json             club content: seasons, pins, awards, drops, announcements (officers edit this)
privacy.html          privacy policy + community rules
manifest.webmanifest  Home Screen name and icon
app/                  runtime, styles, phone-frame helper (ios-frame.js is compiled from JSX)
app/vendor/           React, QR code maker and reader, served locally (no CDN needed)
sw.js                 offline support (caches the app and pin art on the phone)
icons/                app icons
pins/                 pin artwork (one .webp per pin)
```

## Notes
- Accounts, boards, messages and swaps live on the club's free Cloudflare server (`push-worker/`); the app keeps a copy on the phone and works offline.
- Emails are not verified yet; officers remove fake accounts in Control Center → Members.
- Drops and announcements come from club.json (see below). Notification settings and the in-app help form are hidden until the backend is connected (`backendLive` in index.html).
- To update the app, upload the changed file over the old one. Code and pages update on next open.
- If you replace a pin image with the same filename, bump `CACHE` in sw.js (e.g. pinboard-v2) so phones fetch the new art.

## Updating club content (for officers)

**Easiest: the Control Center in the app.** Profile → Settings → **Admin tools** → sign in once with a GitHub access key (open https://github.com/settings/tokens/new?scopes=public_repo&description=Pinboard%20officer, or tap **Get a key on GitHub** in Admin tools). Your GitHub account must be an owner or collaborator on this repo. Then **Open Control Center** to post and edit announcements, schedule drops, add or edit pins (with photo upload), start a new season, add and edit awards, and (owner only) invite or remove officers in the **Team** tab. Each save updates `club.json` here and goes live for everyone within a few minutes. Reports, the help inbox, the collector list and push alerts need the cloud backend and aren't in it yet.

**By hand:** everything that changes over the years lives in **`club.json`**. Edit it on github.com and every member's app picks it up the next time they open it. No code changes needed.

**How to edit:** open the repo on github.com → click `club.json` → pencil icon (Edit) → make your change → **Commit changes**. Copy an existing line and change it; keep the commas and quotes exactly like the lines around it. GitHub shows a red mark if the file is broken; if the app ever looks empty after an edit, undo the last change (History → revert).

### Add a new pin
1. Get the pin photo, square if possible, saved as `.webp` (any free converter works; keep it under ~150 KB).
2. Name the file with lowercase words and dashes, e.g. `spring-fling.webp`, and upload it to the `pins/` folder (open `pins/` → **Add file → Upload files**).
3. In `club.json`, add a line to `"pins"` (newest at the bottom):
   ```
   {"id": "spring-fling", "name": "Spring Fling", "season": "Spring 2027", "secret": false, "rarity": 1.5},
   ```
   - `id` must match the image filename (without `.webp`).
   - `rarity`: 1 = common, 1.5 = rare, 2 = very rare. Use `null` if not decided yet.
   - No photo yet? Add `"image": null` and the app shows "Image coming soon".

### Start a new season
Add it to the front of `"seasons"`, e.g. `"seasons": ["Fall 2027", "Spring 2027", "Fall 2026", "Spring 2026", "Fall 2025"]`. New pins use that season name.
Season dates come from the registrar's undergraduate calendar: a season starts on the first day of classes; fall ends on the
last exam day and spring on Commencement. Between them is a break (Ranks counts down to the next season).
Put the dates in `"seasonDates"`, e.g. `"Fall 2029": ["2029-08-22", "2029-12-15"]`. Without them, the app guesses Aug 24–Dec 17 / Jan 10–May 12.

### Post a pin drop
Add to `"drops"` (date is YEAR-MONTH-DAY, times are 24-hour):
```
{"pin": "spring-fling", "date": "2026-09-11", "start": "16:00", "end": "18:00", "place": "Alumni Lawn", "note": "First 200 people"},
```
The app shows it as Upcoming, then **Happening now** during those hours, and hides it two weeks after. It also appears in everyone's notifications.

### Send an announcement
Add to `"announcements"` (newest at the bottom):
```
{"id": "fall-meeting", "date": "2026-09-01", "title": "General meeting Thursday", "body": "7 PM in Sarratt 189. New pin reveal!"},
```
Give each announcement a different `id`; members see it once as unread.

### Add an award
Easiest from the Control Center (More → New award), which shows a live preview of the badge. By hand: add to `"awards"`. The badge is drawn automatically from the rule (shape and color by kind, a number for pin-count awards, an icon otherwise). Optional: `"icon"` picks a different icon (`star`, `heart`, `book`, `music`, `medal`, `flag`, `camera`, `globe`, `food`, `bridge`, `compass`, `swaps`, `secrets`, `season`, `pins`), and `"image": "awards/<id>.png"` replaces the drawn badge with your own art (square, transparent background; locked awards show it grayed out). `mark` is a short fallback label. `description` is the line members see; set `"customDescription": true` if you wrote it yourself so the Control Center keeps it when editing. Pick one rule:
- `{"type": "percent", "value": 50}`: owns 50% of official pins
- `{"type": "count", "value": 10}`: owns 10 official pins
- `{"type": "secrets", "value": 3}`: found 3 secret pins
- `{"type": "season", "season": "Fall 2026"}`: completed that season's official pins
- `{"type": "pins", "pins": ["rand-cookie", "randwich"]}`: owns every pin listed
- `{"type": "swaps", "value": 3}`: completed 3 swaps (counts once the backend is live)
- `{"type": "groups", "value": 1}`: completed a swap with someone outside their own group (undergrad, grad, postdoc, faculty, staff). `3` means swaps with 3 other groups.
```
{"id": "a13", "mark": "10", "name": "Double Digits", "description": "Own 10 official pins", "rule": {"type": "count", "value": 10}},
```
To retire an award, delete its line.

### Who can edit
The repo owner adds officers under **Settings → Collaborators** (each officer needs a free GitHub account). Remove them there when they graduate.
