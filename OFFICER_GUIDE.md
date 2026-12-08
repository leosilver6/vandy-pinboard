# Vandy Pinboard: Officer Handbook

This is for whoever runs the Vanderbilt Pin Collecting Club's app. You don't need to know how to code. Everything here is free.

---

## 1. How the app works (one minute)

- The app is a website that members add to their iPhone Home Screen. It lives in this GitHub repository and is served free by **GitHub Pages**.
- **Each member's board, lists and password are saved on their own phone.** Nothing personal is sent anywhere. Members can save a **backup code** (Profile → Settings → Account) to move to a new phone.
- **Club content is shared by everyone:** pins, seasons, awards, drops and announcements. It lives in one file, `club.json`. Officers change it from the **Control Center** inside the app.
- Not live yet, because they need a free cloud database (Firebase, see section 6): a shared leaderboard with real members, messages, online swap requests, reports, the help inbox and push alerts. Members already trade in person with **Trade → Swap in person** (QR codes, works offline).

---

## 2. First-time setup (once, by the president)

1. **Club accounts (recommended).** Make a free Gmail for the club (e.g. `vandypinclub@gmail.com`). Use it to make a free GitHub account, then a free **GitHub organization** (github.com → + → New organization → Free).
2. **Move the app into the organization.** Repo → Settings → General → Danger Zone → Transfer ownership → pick the organization. Optionally rename the repo to `<org-name>.github.io` so the link becomes `https://<org-name>.github.io/`.
3. **Turn on the website.** Repo → Settings → Pages → *Deploy from a branch* → `main` → `/ (root)` → Save. Wait about a minute; the page shows the live link.
4. **Keep the repo public.** Free GitHub Pages requires it, and nothing secret is in it.
5. Share the link in the GroupMe with: *Open in Safari → Share → Add to Home Screen.*

---

## 3. Becoming an officer in the app

1. Make a free GitHub account if you don't have one.
2. The owner invites you: **Control Center → Team → Add an officer** (your GitHub username). Accept the email from GitHub.
3. Make your access key (once a year): open <https://github.com/settings/tokens/new?scopes=public_repo&description=Pinboard%20officer> (or tap **Get a key on GitHub** in the app's Officer tools). It pre-fills the note and the **public_repo** box. Choose an expiration (e.g. 1 year), tap **Generate token**, and copy the key (starts with `ghp_`).
4. In Pinboard: **Profile → Settings → Officer tools →** paste the key → **Sign in** → **Open Control Center**.

Treat the key like a password. If a phone is lost, delete the key on github.com (same page) and make a new one. Signing out of the app also removes it from that phone.

---

## 4. Using the Control Center

Changes go live for everyone within a few minutes. Members see them the next time they open the app. Your own phone shows them right away.

| Tab | What you can do |
|---|---|
| **News** | Post, edit or remove announcements. They show in every member's notifications. |
| **Drops** | Schedule a drop: pin, date, start and end time (**Nashville time**), place, note. Members see *Upcoming*, then *Happening now*, and can add it to their calendar with a 1-hour alert. Edit or remove anytime. |
| **Pins** | Add a pin: choose a photo (cropped and shrunk automatically), name, season, rarity (✪ 1 common, 1.5 rare, 2 very rare, or TBD), Official or Secret. Edit or replace photos later. Removing a pin also removes its drops and takes it out of awards. |
| **More** | Start the next season (do this each fall before adding that year's pins). Add, edit or remove awards: own N pins, own N% of pins, find N secret pins, complete a season, own specific pins, or complete N swaps. |
| **Team** | (Owner only) Invite officers, cancel invites, remove officers. |

**Tips**
- Secret pins never count toward completion or rank. They are a bonus tally.
- Drop times are always Nashville time. Members traveling elsewhere see "CT" after the time.
- If two officers save at the same moment, the app retries automatically and nothing is lost.

---

## 5. Yearly handover checklist (each spring)

- [ ] New officers make GitHub accounts and send their usernames to the current owner.
- [ ] Owner invites them (**Control Center → Team**) and checks they can sign in.
- [ ] Hand the **club Gmail password** and **GitHub organization owner role** to the new president (organization → People → change role to Owner).
- [ ] Remove graduating officers (**Team → Remove**).
- [ ] In the fall: **More → Start season**, then add the year's pins.
- [ ] Update the GroupMe link in the app if it changes (ask whoever maintains the code, or edit `index.html`: search for `groupme.com`).

---

## 6. Lock-screen alerts (Cloudflare, free)

Members can turn on alerts (Home card or **Settings → Lock-screen alerts**). They then get:
- every drop **1 hour before** and **when it starts** (automatic from the Drops tab)
- announcements posted with **Also send as alert** (News tab; on by default)

It runs on a free Cloudflare Worker (code in `push-worker/`). Nothing to do day to day. If alerts ever stop, check the worker's status page (its URL is the `push` value in `club.json`, plus `/status`).
iPhones need iOS 16.4+ and Pinboard opened from the Home Screen.

## 7. Later: turning on the shared features (Firebase, free)

When the club wants a real shared leaderboard, messaging, online swap requests, reports and a help inbox:

1. Sign in to <https://console.firebase.google.com> with the **club Gmail** → **Add project** (skip Analytics). Stay on the free **Spark** plan and never add a card. Then it can never charge anything; at worst a feature pauses for the day.
2. **Build → Authentication →** enable **Email/Password** (with email verification).
3. **Build → Firestore Database →** create (production mode, region `nam5`).
4. **Project settings → Your apps → Web (</>)** → register an app → copy the `firebaseConfig` block.
5. Give that config to whoever builds the next version. It is safe to share; it is not a password. Pin photos stay on GitHub, so no paid storage is needed.

Free limits are far above a club's needs (tens of thousands of reads and writes per day). The app is designed to stay under them with hundreds of members.

---

## 8. If something goes wrong

- **App shows "Can't reach Pinboard":** no connection on the first open. After one successful open, it works offline.
- **A change didn't show up:** wait 2 to 3 minutes and reopen the app. GitHub Pages takes a moment to publish.
- **Control Center says the key was rejected:** it expired. Make a new one (section 3) and sign in again.
- **Something looks broken after an edit:** on github.com, open `club.json` → **History** → pick the last good version → view the file and copy its contents back, or ask a technical member to revert the commit. Every change is saved, so nothing is ever truly lost.
- **Member lost their phone:** if they saved a backup code, they add the app on the new phone, tap **Already have an account? Sign in → Restore from a backup code**, paste the code and choose a password.
