# Vandy Pinboard

The Vanderbilt Pin Collecting Club app, as a web app you can add to your iPhone Home Screen.

**Open it:** https://leosilver6.github.io/vandy-pinboard/
On iPhone: open the link in Safari → Share → **Add to Home Screen**, then open **Pinboard** from the Home Screen.
In a normal browser tab the link shows install instructions; the app itself only runs from the Home Screen.
For testing on a computer, add `?app=1` to the link to open the app in the browser.

## What's in here
```
index.html            the app
privacy.html          privacy policy + community rules
manifest.webmanifest  Home Screen name and icon
app/                  runtime, styles, phone-frame helper (ios-frame.js is compiled from JSX)
app/vendor/           React, QR code maker and reader, served locally (no CDN needed)
sw.js                 offline support (caches the app and pin art on the phone)
icons/                app icons
pins/                 pin artwork (one .webp per pin)
```

## Notes
- Collections and profiles save on the phone only. There is no cloud backend yet, so other members, rankings, messaging and officer tools are not live.
- Sign-in is required, but the email is not verified yet (that needs the backend).
- Drops are announced in the club GroupMe for now. Notification settings and the in-app help form are hidden until the backend is connected (`backendLive` in index.html).
- To update the app, upload the changed file over the old one. Code and pages update on next open.
- If you replace a pin image with the same filename, bump `CACHE` in sw.js (e.g. pinboard-v2) so phones fetch the new art.
