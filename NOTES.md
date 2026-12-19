# Vandy Pinboard: working notes

## After the Dec 17 meeting: roadmap and what's built

**Built Dec 17:**
- **Seasons.** 2025–26 was one season; from Fall 2026 each semester is its own ("Fall 2026 Season", "Spring 2027 Season"; summer counts toward fall). A season's board counts the pins *released* that season plus trades made during it (Leo's pick). The leaderboard opens on the current season; the picker has past seasons and All time. Ranks, place and points on Home and Profile reset each season (in the tour). Member profiles have a season / All time switch (opened from a season board, they show that season). Pins that were "2026-27" are now "Fall 2026"; new pins in January go under "Spring 2027" (already in club.json).
- **Season challenges.** 20 auto-checked challenges in `CHALLENGE_LIB` (index.html). Officers turn on up to 2 for the current season in Control Center → More; they show on Home with progress. Finishing one gives a challenge badge on Profile and bonus season points. Removing a challenge takes it away for everyone (no mid-season rotation yet).
- **Crew Builder award** (replaced I Heart VU): invite 3 friends who join and log a pin. Invite link carries your id (`?ref=`); sign-up also has an optional "Invited by @handle" field, since the Home Screen app doesn't keep the link.
- **Notifications:** opening a chat clears its message alerts in the bell; opening Trade → Requests clears swap-request alerts. Fixed: tapping a swap-request alert went to a Trade tab that didn't exist.

**Changed later Dec 17 (Leo's feedback):**
- Season dates follow Vanderbilt's registrar undergraduate calendar (club.json `seasonDates`, through Spring 2029): a season starts on the first day of classes; fall ends on the last exam day, spring on Commencement. Fall 2026: Aug 26–Dec 19; Spring 2027: Jan 11–May 14. Between seasons is a break: Ranks shows the final standings ("You finished #3") and counts down to the next season; during the season it shows "Ends in …" (gold in the last 3 days). Trades during a break count only toward All time. Challenges turned on during a break start on the next season's first day.
- Challenges run for the time each is designed for (1 week, 2 weeks or the whole season). The server records who finished while it ran (table `chdone`), so finishing can't be faked and badges stay after it ends. Officers can end one early; badges already earned stay.
- Challenge badges are red pennants in the Awards grid, shown only to people who earned them (with the award celebration).
- Server sends trade times (`tradeTimes`) instead of per-season counts, so seasons and challenge windows use the same data.
- Wanted board option A is live: one card per pin, "I have extras" first, search, show all. Trading card: don't ship yet, Leo wants to tweak it. Corkboard: needs a workshop.

**Added Dec 17 (evening):**
- 2025–26 split into **Fall 2025** (Season 1, ended with the Turkey Toss pin) and **Spring 2026** (Season 2, MLK Legacy through 2026 Graduation). Pins re-tagged; "2025–26 Collector" became "Fall 2025 Collector" + "Spring 2026 Collector". Seasons are numbered from Fall 2025 (Fall 2026 = 3, Spring 2027 = 4).
- Final standings freeze: when a season ends, the server keeps a copy of every board (table `season_final`, taken by the minute tick within 2 weeks of the end) so that season's leaderboard never changes afterward. Ended seasons with a frozen board give each member who scored a finish badge in Awards ("Fall 2026 · Gold", "#1"–"#3" on top-3 badges).
- Season reveal: full screen once per season the first time someone opens the app in it (not for brand-new members). Day-one push "Season N is live" and a last-day push ("Last day of Fall 2026"), both automatic from club.json seasonDates. A "Season N is live" note sits in the bell for 2 weeks.
- New challenges: Pay It Forward (gift a pin on someone's want list), Wish Granted (get a pin off your want list this week), Bring a Buddy (a friend joins from your invite and logs a pin this week). Server records want-list pins at swap completion (table `wishes`).
- Home (Dec 18): the navy card is all-time only (ring, "My collection", % collected, secret pins). The cream card is the season tracker: "Season 3 · Fall 2026" + countdown chip (navy; gold in the last 3 days), your place, your season points (big, gold) and the metal rank pill, the person just ahead and by how much (in first place: who's right behind you), and a thin bar for how far through the season. The ring shows "8 pins" (no "of 48"). During a break: "Season 3 · Final", "You finished 2nd in Fall 2026", the top 3, "Spring in 24d". Nothing repeats on Home. Ranks header leads with your points. Profile shows 12 awards with "Show all" (member profiles unchanged).

**Live Dec 18:**
- Sound effects (made by a friend of Leo's): `app/sounds/award.mp3` (award earned or rank up, with a "Rank up!" message), `notify.mp3` (the bell count goes up while the app is open), `pin.mp3` (adding a pin). Settings → Notifications → Sound effects turns them off (saved on the phone, `vp-sfx`).
- Settings is a tile menu like Control Center: You (Appearance, Notifications, Blocked), Club (GroupMe, Help, App tour), More (Privacy & about, Admin tools, Account); each opens on its own with "← Settings".
- Home: rank name in the ring sizes to fit ("Pin Warrior" on two lines). No drop announced → a blank ticket ("Date ? TBA", links to GroupMe). Challenge reward is just "+2". Newest pins show no status text; secret pins have the Secret badge. Profile shows 9 awards: newest earned first, in-progress after. Member profiles no longer preview awards.
- Pin-set awards can ask for "N of these pins" (Control Center → Awards, "How many", blank = all). New: Acorn Down (3 of 9 squirrel pins), Aw Nuts! (6), Squirrel King (all), True Love (heart pins), Tree Hugger (plant pins, incl. the Basic Sciences microbiology pin), Sightseer (travel and places). Pins picked by Claude; Leo edits them in Control Center. New squirrel/heart/plant/places pins must be added to these awards by hand.
- Member numbers: stored at sign-up (`users.member_no`), never reused; existing accounts numbered in join order (Leo is no. 1). Sent as `memberNo` and `joined`.

**In design (Dec 18):** membership card on Profile (and the same size card on member profiles). Leo didn't like the first version (stretched, not card-like; Instagram and "Since" lines felt off), so it's back to mockups. The ring markers (start tick, end knob) were turned down too; ring is back to the plain metal ring while new options are mocked.

**Ranks (draft, Dec 18):** fixed season-point goals: Silver 5, Gold 12, Platinum 22, Diamond 35, Pin Warrior 50 (club.json "rankPoints" overrides). With 11 members, every Fall 2026 pin is worth about 39 points. **Re-check these with Leo next semester once ~30 members have logged their boards.**

**Next:** Wanted board redesign (mocks first); mocks of trading cards, pin encyclopedia and the 2.5D corkboard (art and org info coming from the admin team).

## Meeting prep (Dec 17) — start here
- **Slide deck:** "Vandy Pinboard: Comms meeting". Live link, PowerPoint and PDF are all 34 slides: the "Who owns what" slide and the minute estimates were removed on Dec 17. Opens with a QR code to the app. Part 1 highlights (Collect, Trade, Compete, Earn, tour) reveal on click with numbered gold rings; Part 2 questions (art and spec sheet, colors, glass, design direction, ranking, posting, launch plan, Vanderbilt email); Part 3 ideas; then a feedback slide. Files made Dec 17: PowerPoint (fade transitions, click animations, speaker notes), a still PDF to share beforehand, and a fonts zip (Caprasimo, Figtree) for the PowerPoint. Live numbers used: 10 members, 9 active this week, 4 new this week, 123 pins logged this week, 1 swap completed.
- **The questions, in order:**
  1. Art and branding: official art for every pin, the logo and an app icon (and by when)? Will they design the 15 award badges?
  2. Look and feel: today's navy/gold colors vs colors pulled from the pins, or an official palette? Keep Liquid Glass on iPhone, or one clean look for every phone?
  3. Ranking: rank by points or by pin count? Progress bar: pins collected or points to the next rank? Do the rank names fit?
  4. Posting and promoting: who posts new pins, drops and announcements, app or GroupMe first? How to promote the launch; will they design a share frame and launch poster?
  5. Ideas: semester seasons with a fresh leaderboard? Seasonal challenges, and who writes them?
  - Smaller: drop announcement graphic, who sends new art each semester (format), rank emblems, redesigning the app's icons (tab bar and award icons), and accessibility standards.
  - Also asked on Dec 17: a launch date and plan; how to make the design feel less generic and more Vanderbilt; and a Vanderbilt-hosted club email address, or getting our sending Gmail recognized so sign-in codes skip quarantine.
- **How ranking works today (for explaining it in the room):** both come from points (each pin 1–8 by rarity, +1 per trade or gift you give).
  - *Leaderboard place* (#1, #2…) compares you with the other members, so it can drop when someone else collects.
  - *Rank tier* (Bronze → Pin Warrior) is your points as a share of all the points you'd have if you owned every pin: Silver 20%, Gold 50%, Platinum 70%, Diamond 85%, Pin Warrior 95%. Other people don't change it, though values drift a little as rarity updates.
  - So you can be #1 and only Silver (nobody has much yet), or five people can all be Diamond. Question for comms: is having both too much? Options: keep both, keep only the leaderboard, or only tiers.
- **Not raising yet:** rights and credit for the art.
- **Last slide:** owner / by-when table to fill in live.

### On hold until after the meeting (Leo's call, Dec 16)
- Ranking and rank cutoffs: no rule changes until comms weighs in. (Dec 16, Leo's call: the profile bar now shows progress to the next rank.)
- Busy screens: Profile and My Collection feel busy; revisit layout after the meeting.
- iPhone Liquid Glass: kept, but toned down (calm glide, no stretch/bounce, no edge-light outlines). Open cards dim the background with no blur. Dec 16: one rule, glass only on floating controls (frosted tab bar, back and share buttons, switch pill); everything on the page is flat with a thin edge and a tiny shadow.

## Thursday, Dec 17: what to say

### What's new since last Thursday (read-off list)
**Looks and feel**
1. New welcome screen with drifting rows of pins, and a launch screen while the app loads.
2. Award badges redesigned to look like enamel pins: shapes by type, bronze/silver/gold rims for tiers, a color for each season.
3. Tap any award to see what's left: which pins you still need, or which groups you still need to trade with.
4. A celebration plays the first time you earn an award.
5. Top three on the leaderboard get gold, silver and bronze coins.
6. Pin tiles have rarity-colored borders and show ×2, ×3 for spares.
7. Your favorite pin is your profile picture everywhere: leaderboard, Home, profiles, messages and trades.
8. Easier-to-read text, cleaner screens with less helper text, and an iPad layout.

**Collecting and trading**
9. 15 new 2026–27 pins added (temporary photos until official art).
10. Sort your collection by date, A–Z or rarity.
11. Share a single pin as a picture.
12. Member profiles show their full board (missing pins in gray), Instagram, and trade lists.
13. Sign-up supports undergrads (class year), grad students, postdocs, faculty and staff.
14. 15 awards, including new themed sets (Game Day, Bookworm, Snack Pack, I Heart VU) and Across Campus.

**Reliability**
15. Opens fast on weak signal, and updates reach phones right away.
16. Every board is backed up nightly and can be restored by an officer.
17. Fixed a button that could clear a board by mistake.

**Trading and points**
18. Trading now counts toward your score: every completed swap or gift you give is worth 1 point.
19. Gift a pin: the swap screen has a Swap / Gift switch.
20. Both people confirm a swap before it counts, so the leaderboard is fair. Unconfirmed swaps expire after 14 days.
21. Built-in limits stop point farming (passing the same pin back and forth doesn't count).
22. Rank now follows points, so rank and leaderboard always agree. The leaderboard shows points and pins.
23. Tap your Points on your profile to see how scoring works.

**Home and navigation**
24. Home shows Missing, Traded and Awards at a glance, each one tappable.
25. Points shown on Home, Collection and every member profile.
26. iPhone users get an Apple-style "Liquid Glass" look (floating tab bar, a highlight that glides calmly between tabs). Android keeps a clean flat look.
27. Smoother motion everywhere: pages slide in and out, cards drop away when swiped, tabs dissolve, and everything presses in when tapped.
28. Simpler Settings and shorter wording across the whole app.
29. One ranking: the leaderboard ranks by points and shows each person's pin count (the separate "Most pins" view is gone).
30. Cleaner profile and Collection cards: secret pins get a lock icon, points sit next to them.
31. Smoother animations (GPU-only, no blurry double titles when switching tabs).
32. How points work shows your rank and how many points until the next one.
33. Feels like a real app: every button and card presses in when tapped (never while scrolling), and no text highlighting or saving images by holding.

**For officers (Control Center)**
34. New award form: live badge preview, choose an icon, upload badge art, write your own description.
35. Cleaner drop scheduling.
36. Weekly activity at a glance: members active, pins logged and swaps this week.

**Added Dec 16**
37. Calmer iPhone tab bar: frosted glass with a thin edge and a flat gold highlight (no shine or heavy shadow).
38. One consistent look on iPhone: glass only on the parts that float (tab bar, back and share buttons, switch highlight). Cards, rows, buttons and badges on the page are flat with the same thin edge and a tiny shadow.
39. New pull to refresh: a Vandy anchor inside a ring that fills as you pull, then a spinner and a check (smoother, no stray dot).
40. Ranks renamed: Bronze, Silver, Gold, Platinum, Diamond, Pin Warrior ("Master" is gone).
41. Rank pills look like polished metal; Pin Warrior is dark with a gold rim.
42. Your profile bar shows progress from your rank to the next one (e.g. Silver → Gold), and the navy card no longer fades when you scroll.
43. How points work is much shorter: your points, what each rarity is worth, and +1 per trade or gift.
44. Rarity markers are round enamel dots instead of plain squares.
45. Leaderboard header just says "You're #4"; the top three see a gold, silver or bronze coin there, matching the coins next to names.
46. My Collection reads "10/48 official pins".
47. Much less wording: Trade tabs (Messages, Requests, Find trades), chat options (just Mute, Archive, Report, Block), Home welcome card, Settings and scanning. The "Keep it kind" sign can be closed.
48. New app tour: 7 short steps that ring the real button and point to it with a gold arrow; Next stays in the same bottom-right spot.
49. Member profiles show the awards that person has earned: a strip of small badges in their stats card; tap it to see them all with names.

**Added Dec 17**
49. Tap a pin picture on its card to see it full screen (tap anywhere or the X to close).

**Added Dec 19**
50. Commodore look: Vanderbilt brand colors (Flat Gold #CFAE70, Black #1C1C1C, Cream, Sand, grays; Sky, Sage, Oak and Highlight for awards and rarity), Oswald headings in caps with Inter for text, and a matching dark mode. The membership card stays metallic gold and the Liquid Glass tab bar stays.
51. Trade opens on Find trades. Suggested trades replaces Perfect swaps and Has extras you need: one fair swap per member, with up to 3 pins each way. Swipe a suggestion left to hide it on this phone; Show again brings them back.
52. Looking for and Up for trade on profiles show just the pin pictures. Member profile stats read You need, They want, Trades.
53. Dark cards are Vanderbilt black instead of navy (a touch lighter with a thin edge in dark mode). The season dates on Home sit on one line around a thin bar with a dot for today. No star badges on Suggested trades pins.
54. Progress bars on the leaderboard, My Collection and member profiles match the Home date bar: a thin line with a dot. People with no favorite pin show a letter in a Sky circle on the leaderboard.
55. Dark mode: the Leaderboard, My Collection, profile stats and member progress cards turn cream with dark text; the Home season card does too. Rarity rings use classic game colors (gray, green, blue, purple, gold) so they read at a glance. Awards use brighter brand colors: blue secrets, green trading, copper pin sets, gold challenges, so copper and gold never look alike.
56. Color sweep: every leftover old gold, navy and warm gray (badges, coins, ranks, share images, launch screen, privacy page) now uses the Vanderbilt palette. Hidden suggested trades are saved to the account, and the server keeps the date each award was first earned so profiles show the truly most recent ones (awards from before this keep the estimated order). Needs the updated push-worker/worker.js deployed.
57. Season recap: when a season ends, members see their final place, points, rank, new pins, trades and awards once (before the new-season welcome), with Share (an Instagram image). Past seasons on the Leaderboard have a "Your … recap" button.

### Ask the comms / marketing team
- Would they like to **redesign the award badges**? (We can upload their art straight into the app.)
- Would they like to **redesign the app icon** (the picture on the phone's Home Screen)?
- Would they like to **redesign the in-app icons** (tab bar, award icons) to match the new art?
- **How should ranking and the leaderboard work?** Get their input before we lock it in. Today: the leaderboard ranks by points (rarer pins are worth more, plus 1 point per trade), and rank (Bronze → Pin Warrior) is your share of all points on offer. Options to discuss:
  - Keep points (rewards rare pins and trading), or rank by pin count (simplest to explain).
  - One all-time leaderboard, or one that resets each semester (ties into the "semester seasons" idea).
  - Whether rank names and cutoffs (Silver 20%, Gold 50%, Platinum 70%, Diamond 85%, Pin Warrior 95%) feel right, and whether comms wants to brand them.

### Ideas to pitch (not built yet)
1. **Semester seasons (like Fortnite seasons).** Each semester is a new season with its own leaderboard that resets, so freshmen and veterans start even. Season names and launch dates double as marketing moments.
2. **Seasonal challenges.** Officers post limited-time challenges in the app (e.g., "Trade with a staff member before spring break"). Like Chipotle rewards: you either get that season's badge or you don't, with no partial credit.

## Upcoming
- **Thu, Dec 17, 2026: meeting with the pin marketing team.** Offer them the chance to redesign the art for the
  award badges (Profile → Awards). The current badges are app-drawn placeholders in an enamel-pin style:
  - Collecting (Double Digits, Quarter Century, Half Century): black and gold hexagon
  - Secret pins (Secret Keeper, Secret Society): navy shield
  - Season sets (2025–26 Collector, 2026–27 Collector): starburst, a new color each year, with the year on it
  - Tiers in the same line get bronze, silver and gold rims
  - Trading (Bridge Builder, Dealmaker, Trade Pro, Across Campus): blue scalloped coin
  - Pin sets (Snack Pack, Bookworm, I Heart VU, Game Day): purple diamond

  What we'd need from them: one image per award (square, transparent background, ideally 600×600 PNG or SVG),
  plus a style for "locked" (not yet earned) if they want one. Otherwise the app can gray out their art.

  Other things to go over with them:
  1. **Official pin art for every pin.** Clean cut-outs, same size and framing, transparent background
     (square PNG, at least 600×600), named to match each pin. The 15 newest pins use temporary photos.
  2. **Club logo and color palette.** Used for the app icon, loading screen, welcome screen and share images.
     Ask for the logo as SVG (or a large transparent PNG) and exact color codes.
  3. **App icon.** A square version of the logo that reads well at tiny sizes on a phone's Home Screen.
  4. **Rank emblems.** Bronze, Silver, Gold, Platinum, Diamond and Pin Warrior could get their own badge art
     (like the awards) instead of plain colored labels. (Two app-drawn tries were turned down, so this is theirs.)
  5. **Share image templates.** The pictures members post when they share a pin or their board: ask for
     a branded frame/background so shares look official on Instagram and in texts.
  6. **Drop announcements.** A reusable graphic template for new pin drops (used in the app and the GroupMe).
  7. **Launch materials.** A poster/flyer with a QR code to the app for the launch and tabling events.
  8. **Who owns updates.** Who sends new art when new pins come out, and in what format (so new pins can be
     added the same week they drop).
  9. **Rights and credit.** Confirm the club can use the art in the app and in shared images; how they want
     to be credited (e.g., on the About screen).

## Later (don't build yet)
- **Live pin board (corkboard).** Still being designed; open questions for Leo first.
- **Trading cards.** On hold until Leo sends his changes.
- **Home Screen widgets** (needs a real App Store app; the Home Screen web app can't do widgets). Ideas: countdown to the next drop, your rank and points, season countdown.
- **Membership card in Apple Wallet.** Needs an Apple Developer account ($99/year), so it waits for the App Store. The card already has what a pass needs: name, member number, "Since" season, QR code.

## Waiting on
- Official pin art for all pins (the 15 newest pins use temporary photos).
- Club logo and official color palette (to replace the placeholder app icon, loading screen and share cards).
- Move to the club's own GitHub account (removes the personal name from the web address).
- Club email for sign-in codes, plus asking Vanderbilt IT to allowlist it (codes land in quarantine).

## Before launch
- Clear test accounts, messages and swaps from the live server (confirm with Leo first).

## Design decisions (keep consistent)
- Fonts: Caprasimo (headings) + Figtree (text). Don't change fonts.
- Everything free; everything in the app. Sign-in is Vanderbilt email only (no Google/Apple). One account per email.
- iPhone layout is the reference; iPad gets a centered column (don't change iPhone when adjusting iPad).
- Show screenshots/mockups before changing the look; push only after approval.
- No "Join anyway" option for sign-up codes.
- Profile pictures: favorite pin (or initial) everywhere a member appears (leaderboard, profiles, messages, trades, requests, pin owner lists). No uploaded photos.
- Ranking: "Top score" is the default. Rank names: Bronze, Silver, Gold, Platinum, Diamond, Pin Warrior (no "Master" anywhere). Officer badge says "Admin".
- Secret pins: bonus points, not part of completion %; rarity is live (not set by admins).
- No read receipts; typing indicator yes. Settings sections have no subheadings. Grid size lives only in Settings → Appearance.
- Avoid a "Claude-made" look: fewer pills/badges/generic icons, less helper text, real collector conventions.
- Not wanted: Home widgets, trade ratings, meetup board, set badges, first-to-own credit, activity feed.
- Award badges: shape and color stay automatic by rule kind so badges match. Officers may only pick the icon or upload art.
- Liquid Glass look on iPhone/iPad only (html.vp-ios); Android and computers keep the flat look. Test with ?look=glass or ?look=flat.
- Member profiles show only earned awards (strip in the stats card, tap for all); never their locked awards or progress. Group awards use a count from the server, never who someone traded with.
- One surface rule on iPhone: glass (frosted, thin edge, small shadow) only on floating controls; page content flat with a thin edge and tiny shadow. Shadows come from --sh-card/--sh-row/--sh-tile/--sh-badge/--sh-hero/--sh-float, set only under .vp-ios, so Android is untouched.
- Rank follows points; rarity stays live (not locked per semester). Swaps need both people to confirm.
- One leaderboard ranking (points). No "Most pins" view; pin counts show on each row.
- Feels like an app, not a website: no text highlighting or long-press image saving (inputs still work); nothing presses while scrolling.
- Keep the app tour up to date whenever features change.
- Turned down: app-drawn rank emblems, rarity bars, metal rank rings, card rarity symbols, foil.
- Palette mockup (not live): drawn pins boil down to black #0A0A0A, gold #D4AE62, sage blue #A3B5B5, brown #6E5238, cream #F5EFE0. App with warm-black cards, softer gold and sage blues was mocked up and held until the official club palette arrives.
