# Tideline — Dynamic Water Intake Tracker

An installable, offline-first Android-first PWA. You log the **estimated water in anything you drink or eat** (mL only, no categories); the **daily target adapts** to logged exercise and heat, and always shows *why*. All data stays on the device (IndexedDB). No accounts, servers, ads, analytics or paid services.

Stack: React 18 · Vite · Chart.js · IndexedDB (hand-rolled wrapper) · Workbox service worker · Web App Manifest. Everything is free/open source.

## Run it

```bash
npm install
npm run dev        # development
npm test           # 29 unit tests (science engine, analytics, backup validation, notification rules)
npm run build      # production build in dist/ (static files)
npm run preview    # serve the production build (service worker only runs in the build)
```

## Deploy free on GitHub Pages

1. Push this folder to a GitHub repository (branch `main`).
2. Repo → **Settings → Pages → Source: GitHub Actions**.
3. The included workflow (`.github/workflows/deploy.yml`) tests, builds and publishes on every push. The build uses relative paths, so it works under `https://<user>.github.io/<repo>/` with no config. Any other static host (Netlify, Cloudflare Pages, a folder on a web server over HTTPS) works too — upload `dist/`.

## Install on Android

Open the published HTTPS URL in Chrome → menu → **Install app** (or **Add to Home screen**). It then opens full-screen and works with no connection. The home-screen icon has a long-press shortcut, **Add 250 mL**.

## What maps to your spec

| Spec section | Where |
|---|---|
| 1 Platform/architecture | `vite.config.js`, `src/sw.js`, `src/lib/db.js`; modular `lib/science`, `lib/repo.js`, `screens/`, `components/` |
| 2 Profile | `components/ProfileForm.jsx` (age, sex for reference, weight, height, activity, sessions/week, indoor/outdoor); no medical data collected |
| 3 Intake logging | Home quick-add buttons (1 tap + Undo), Other sheet (amount, back-dating, edit, delete); customizable amounts in Settings |
| 4 Baseline | `lib/science/baseline.js` — total-water reference (see below) |
| 5 Dynamic target | `lib/science/sweat.js`, `target.js`; activity + outdoor-exposure logging; per-change log with timestamps |
| 6 Remaining/progress | Home glass/ring; remaining clamps at 0; completed state |
| 7 Dashboard | `screens/Home.jsx`, light/dark/system themes |
| 8 Analytics | `screens/Analytics.jsx`: Hourly/Daily/Weekly/Monthly/Yearly; Intake/Target/Remaining/Completion; calendar heatmaps; data-table view |
| 9 History | `screens/History.jsx`: filter by type and date range, edit/delete, target changes |
| 10 Notifications | `lib/notifyRules.js` (pure rules), `lib/notifyRunner.js`, `lib/notifier.js`, `src/sw.js` |
| 11 Science/safety | `lib/science/constants.js` (every assumption tagged), in-app "How it works", guards on large entries |
| 12 Privacy/backup | JSON export/import with validation, merge-or-replace, confirmations (`lib/exportImport.js`) |
| 13 Navigation | Home · History · Analytics · Activity · Settings bottom bar |

## How the target is calculated

**Baseline (total water: drinks + food, matching what is logged).** EFSA adequate intake for adults: 2,000 mL (women) / 2,500 mL (men), average if sex is not specified. Then, all editable or disable-able:
- body-size scaling `(weight / reference weight)^0.75`, capped at ±15 % *(assumption)*;
- +150 / +300 mL for "active" / "very active" days *(derived: (PAL−1.6) × ~1,500 kcal × ~1 mL/kcal × 0.5, conservative)*;
- extra for exercise habits above the ~250 mL/day of exercise sweat the reference already assumes *(assumption)*.

The EFSA value is an *adequate intake for a population*, not an individual requirement; the app says so. You can replace the baseline with your own number. Under-18s get no reference value (adult values don't apply) and must set their own.

**Exercise sweat loss**, best source wins, each labelled in the UI:
1. *Measured*: (pre kg − post kg) × 1000 + fluid drunk − urine, 1 kg ≈ 1 L.
2. *Your estimate* (total mL or L/h).
3. *Population model*: heat balance — evaporative requirement = metabolic heat (MET × mass) × (1 − mechanical efficiency) − dry heat exchange (skin 35 °C vs air, body surface by Du Bois) − respiratory loss; sweat = requirement ÷ 2,426 kJ/L. Capped at 2 L/h. Humidity does **not** inflate the number; it sets the maximum evaporative capacity, and when that is exceeded the app flags the estimate as a lower bound. Swimming uses low fixed rates (water cools the body).

**Adding to the target (no double counting):**
exercise sweat − allowance already in baseline → temperature effect counted only above a 22 °C reference → outdoor-exposure time that overlaps a logged outdoor activity is removed, effects under 50 mL/h ignored → only **75 %** of the extra is added (voluntary drinking replaces losses across the day) → all adjustments together capped at **2,000 mL**. Sleep and naps never change the target.

**History is stable:** every day stores a snapshot of the profile/settings used (`snapshots.inputs`). Changing your profile affects only today onward; completion % for any day always uses *that day's* final target. Editing an old entry recalculates only that day, with that day's stored inputs.

## Notifications — what Android can and cannot do

Web apps cannot schedule exact background alarms, and the Notification Triggers API is not available in stable Chrome, so Tideline does **not** pretend to. It evaluates the same rules in three places:
1. every minute while the app is open (system notification, plus an in-app message if it is on screen);
2. whenever the app is opened or brought to the foreground;
3. when Chrome wakes the installed app via **Periodic Background Sync** (installed PWA only; the browser decides timing from how much you use the app; battery saver can delay or skip it).

In practice background wake-ups are rare (often many hours apart), so idle, pace and summary reminders are not dependable while the app is closed. Battery settings do not change this. Reliable closed-app reminders need a native wrapper (for example Capacitor with local notifications) or a push server.

So: **target-reached** is instant (fires when you log). **Summary / idle / pace** are best-effort. Settings shows whether background checks are active. Duplicate prevention: bookkeeping in IndexedDB updated with compare-and-set, so the page and service worker never both send the same notice; limits of 3 idle / 2 pace / 1 summary / 1–2 completion per day; quiet hours; wording never suggests catching up quickly.

## Backup

Settings → Export backup (JSON, includes everything). Import validates structure and ranges, rejects damaged files without touching data, and offers **Add to what's here** (existing records win) or **Replace everything** (with a confirmation). Clearing browser data or losing the phone deletes records without a backup; the app says so and shows the last backup date.

## Honest limitations and things to do before publishing

- **Tested** in desktop Chromium emulating a phone (offline reload, persistence, install manifest, import/export, all flows). **Not yet tested on a physical Android device** — please run the checklist below.
- **Verify the references** in `src/lib/science/constants.js` against the originals before you publish them; they were compiled with web lookups of EFSA/IOM/ACSM/NATA/Periodic Sync documentation plus background knowledge for the rest.
- Sweat model numbers are population estimates (moderate-to-low confidence); the app labels them as such. Constants marked *assumption* are judgement calls you may want to review with a qualified professional.
- This is a personal tracking/education tool, **not a medical device**; it does not diagnose dehydration or any condition.

### Android device checklist
1. Open the HTTPS URL in Chrome, wait a few seconds, then **Install app**.
2. Switch on airplane mode → open from the home screen → log water, log an activity.
3. Settings → Reminders → turn on *Target reached*, allow notifications → **Send a test notification**.
4. Turn on *Daily summary* a few minutes ahead; close the app; see whether it arrives (depends on Chrome's background schedule).
5. Export a backup, clear site data, import it, confirm history and targets are intact.

## Tools

`scripts/make-icons.py` regenerates icons (Pillow). `scripts/make-demo-backup.mjs [days] [file]` writes a realistic demo backup you can import to preview the analytics.
