# Vandy Pinboard: Officer Handbook

This is for whoever runs the Vanderbilt Pin Collecting Club's app. You don't need to know how to code. Everything here is free.

---

## 1. How the app works (one minute)

- The app is a website that members add to their iPhone Home Screen. It lives in this GitHub repository and is served free by **GitHub Pages**.
- **Members have real accounts** (email + password) on the club's free **Cloudflare** server: the leaderboard, Find trades, profiles, messages and swap requests all work between members, and people can sign in on any phone.
- **Club content** (pins, seasons, awards, drops, announcements) lives in `club.json`, changed from the **Control Center** in the app.
- **Lock-screen alerts** come from the same Cloudflare server (section 6).
- **Points:** each pin is worth 1–8 points by live rarity (Common to Legendary). Rank follows points (Silver at 20% of all available points, Gold 50%, Platinum 70%, Diamond 85%, Pin Warrior 95%). Both people must tap Confirm swap after meeting; a swap only one side confirmed expires after 14 days (members can ask an officer for help). Each completed swap or gift a member gives adds 1 point, counted by the server with anti-farming rules (no passing pins back and forth, one point per pin per person, at most one trade point between the same two people per week). Members can read this by tapping Points on their profile.
- Everything is free. Nothing needs a credit card.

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
3. Make your access key (once a year): open <https://github.com/settings/tokens/new?scopes=public_repo&description=Pinboard%20officer> (or tap **Get a key on GitHub** in the app's Admin tools). It pre-fills the note and the **public_repo** box. Choose an expiration (e.g. 1 year), tap **Generate token**, and copy the key (starts with `ghp_`).
4. In Pinboard: **Profile → Settings → Admin tools →** paste the key → **Sign in** → **Open Control Center**.

Treat the key like a password. If a phone is lost, delete the key on github.com (same page) and make a new one. Signing out of the app also removes it from that phone.

---

## 4. Using the Control Center

Changes go live for everyone within a few minutes. Members see them the next time they open the app. Your own phone shows them right away.

| Tab | What you can do |
|---|---|
| **News** | Post, edit or remove announcements. They show in every member's notifications. |
| **Drops** | Schedule a drop: pin, date, start and end time (**Nashville time**), place, note. Members see *Upcoming*, then *Happening now*, and can add it to their calendar with a 1-hour alert. Edit or remove anytime. |
| **Pins** | Each pin shows how many members own it, want it and have extras. Add a pin: choose a photo (cropped and shrunk automatically), name, season, an optional starting rarity for official pins (Common, Rare, Very rare or Not sure), Official or Secret. Rarity then updates by itself from how many members own each pin (Common, Uncommon, Rare, Epic, Legendary, worth 1, 2, 3, 5 and 8 points). Secret pins need no rarity: they start out Rare and settle the same way. Edit or replace photos later. Removing a pin also removes its drops and takes it out of awards. |
| **More** | Start the next season (do this each fall before adding that year's pins). Add, edit or remove awards: own N pins, own N% of pins, find N secret pins, complete a season, own specific pins, complete N swaps, or trade with other groups. Write your own description, or leave it blank and the app writes one from the rule (shown in gray). The badge preview updates as you go: its shape and color come from the rule. Pick a different icon if you like, or tap **Upload art** to use a designed badge instead (square PNG with a transparent background works best; members who haven't earned it see it grayed out). |
| **Team** | (Owner only) Invite officers, cancel invites, remove officers. |
| **Members** | **Overview** at the top: total members, new and active this week, swaps done, messages, phones with alerts on, plus anything waiting on you, and pin popularity (most wanted, rarest in collections, most extras up for trade). Then every account: search, **Reset code** for a member who forgot their password (send it to them privately; it works 48 hours), **Verify** (for a member whose email code never arrived, usually because Vanderbilt's spam filter quarantined it), **Admin badge** (shows a navy *Admin* tag next to that member's name everywhere in the app; tap again to take it off; give it to each officer's own account), **Remove** an account, **Export emails (.csv)**. |
| **Reports** | Conversations members reported, with the last messages. **Dismiss**, or **Remove member**. |
| **Help** | Questions sent from Profile → Settings → Questions & help. **Reply**: it shows in the member's notifications (and lock screen if alerts are on). |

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
- messages, swap requests, accepted swaps and officer replies, just for them
- **match alerts**: when someone lists an extra of a pin on their looking-for list, or starts looking for a pin they have spare (at most once a week per pin)
- a **Sunday 6 PM reminder** if they haven't opened the app in a week and have trades waiting ("3 collectors have pins you're looking for")

The app icon shows a red number for unread messages, swap requests and news.

It runs on a free Cloudflare Worker (code in `push-worker/`). Nothing to do day to day. If alerts ever stop, check the worker's status page (its URL is the `push` value in `club.json`, plus `/status`).
iPhones need iOS 16.4+ and Pinboard opened from the Home Screen.

## 7. The members server (Cloudflare, free)

Accounts, boards, messages, swaps, reports and the help inbox run on the same free Cloudflare Worker as alerts (`push-worker/worker.js`, a SQLite "Durable Object"). Free limits (5 million reads and 100,000 writes a day) are far above a club's needs.
- **Email codes:** new members confirm their @vanderbilt.edu email with a 6-digit code, and "Forgot your password?" can email a code. Codes are sent from a Gmail account through a free Google Apps Script (`push-worker/email-sender.gs`, up to 100 emails a day). Accounts that haven't verified are invisible to other members and can't message or swap. Officers can still give reset codes from **Control Center → Members**.
- **Vanderbilt quarantines these emails.** Members should check their email quarantine and release the message (and allow the sender). To fix it for everyone, ask Vanderbilt IT to allowlist the club Gmail address. Until then, admins can tap **Verify** on a member in Control Center → Members.
- **A member's pins disappeared?** Admin tools → Members → find them → **Board history**. It lists earlier versions of their board (date and pin count). Tap **Restore** twice. Their app picks it up the next time they open it. A restore can itself be undone from the same list.
- **Backups.** A full copy of all accounts, boards, swaps and messages is saved every night around 3 AM and kept for 30 days. The overview at the top of Members shows the last backup date. Restoring from a nightly backup is done by whoever maintains the server, not from the app.
- When handing over, the Apps Script lives in the sending Gmail's Google Drive. Moving to a new Gmail means pasting the script there, deploying it, and updating the worker's `EMAIL_URL`.
- The Cloudflare account belongs to whoever created it. When handing over, add the next president to it (Cloudflare → Manage account → Members) or move it to the club Gmail.

## 8. If something goes wrong

- **App shows "Can't reach Pinboard":** no connection on the first open. After one successful open, it works offline.
- **A change didn't show up:** wait 2 to 3 minutes and reopen the app. GitHub Pages takes a moment to publish.
- **Control Center says the key was rejected:** it expired. Make a new one (section 3) and sign in again.
- **Something looks broken after an edit:** on github.com, open `club.json` → **History** → pick the last good version → view the file and copy its contents back, or ask a technical member to revert the commit. Every change is saved, so nothing is ever truly lost.
- **Member forgot their password:** Control Center → Members → search them → **Reset code**. They tap Sign in → **Forgot your password?** and enter it with a new password.
- **Member lost their phone:** they just sign in on the new phone. Their board, lists and messages come back.
- **Member lost their phone (older backups):** if they saved a backup code, they add the app on the new phone, tap **Already have an account? Sign in → Restore from a backup code**, paste the code and choose a password.
