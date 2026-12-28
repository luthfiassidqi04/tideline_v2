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

## Android app (Capacitor, free)

The same React build also ships as a native Android app wrapped with **Capacitor 6**. It keeps the web UI, IndexedDB data and science/rules code, but replaces browser reminders with **Android local notifications** scheduled by the OS, so reminders arrive even when the app is closed — offline, with no server, accounts or paid services.

How reminders work in the app:
- `src/lib/notifySchedule.js` simulates the pure rules in `src/lib/notifyRules.js` minute by minute over the rest of today (assuming no new intake while the app is closed) and schedules exact local notifications for the remaining idle / pace / summary reminders, plus next day's daily summary using the baseline target.
- Any change (logging water, activity, profile, settings, day rollover, app resume) cancels pending reminders and reschedules from real data. "Target reached" still fires immediately when you log.
- Android 12+ asks separately for **Alarms & reminders** (exact alarms). Without it alarms still fire, just not exactly on time. Some phone brands (Xiaomi/Oppo/Huawei etc.) also delay alarms unless battery optimisation is disabled for Tideline; Settings → Reminders shows the exact-alarm and next-reminder status.
- The service worker / PWA update prompt is skipped inside the native shell; the web build on GitHub Pages is unchanged.

### Build and install locally (Windows)

Prerequisites: Node 18+, **JDK 17**, and the Android SDK (Android Studio is the easiest way to get it). Set `ANDROID_HOME` or create `android/local.properties` with `sdk.dir=...` if needed.

```bash
npm install
npm run android:sync        # build web assets and copy them into android/
cd android && gradlew.bat assembleDebug
# APK: android/app/build/outputs/apk/debug/app-debug.apk
```

For a release APK signed with your own key:

```bash
keytool -genkeypair -v -keystore android/release.keystore -alias tideline -keyalg RSA -keysize 2048 -validity 10000
```

Create `android/keystore.properties` (gitignored — never commit it, and back it up; losing the key means future APKs can't update an installed app):

```properties
storeFile=release.keystore
storePassword=your-password
keyAlias=tideline
keyPassword=your-password
```

```bash
npm run android:apk        # android/app/build/outputs/apk/release/app-release.apk
```

Copy the APK to the phone (or `adb install`) and allow installing unknown apps. A newer APK signed with the same key updates in place; your data stays.

### Build for free with GitHub Actions

Push a tag like `v1.0.0` (or run the **Build Android APK** workflow manually). The workflow runs tests, builds the APK and attaches `tideline-android.apk` to a GitHub Release; no Play Store account or paid service is needed. Add these repository secrets first:

- `ANDROID_KEYSTORE_BASE64` — base64 of `android/release.keystore` (`base64 -w0 android/release.keystore` on Linux/macOS; in PowerShell: `[Convert]::ToBase64String([IO.File]::ReadAllBytes('android\release.keystore'))`)
- `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`

### Moving from the PWA to the app

The PWA and the native app have different storage origins, so records don't transfer automatically. In the PWA: **Settings → Export backup**; in the Android app: **Settings → Import backup** (Add to what's here or Replace everything). Export in the app writes the JSON to the cache folder and opens Android's share sheet so you can save it to Files/Drive.

### Android app checklist (physical device/emulator)

1. Install the APK; open Settings → Reminders, switch on a reminder and allow notifications; tap **Send a test notification**.
2. Allow exact alarms when Settings shows *not allowed*.
3. Set Daily summary 2–3 minutes ahead, swipe the app away from recents, lock the screen; it should arrive on time (try airplane mode too).
4. Log water; Settings should show the shifted next reminder; verify *Target reached* fires immediately when you reach the target.
5. Swipe the app away and wait for an idle or pace reminder; no duplicate notifications should appear while the app is open.
6. Reboot the phone; pending reminders should still fire.
7. Check quiet hours suppress reminders.
8. Export a backup via the share sheet, delete all data, import it; history should be intact.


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

In practice background wake-ups are rare (often many hours apart), so idle, pace and summary reminders are not dependable while the app is closed. Battery settings do not change this. **The native Android app (above)** uses OS-scheduled local notifications instead, which fire while the app is closed with no server; the PWA remains available as the browser version.

So: **target-reached** is instant (fires when you log). **Summary / idle / pace** are best-effort. Settings shows whether background checks are active. Duplicate prevention: bookkeeping in IndexedDB updated with compare-and-set, so the page and service worker never both send the same notice; limits of 3 idle / 2 pace / 1 summary / 1–2 completion per day; quiet hours; wording never suggests catching up quickly.

## Backup

Settings → Export backup (JSON, includes everything). Import validates structure and ranges, rejects damaged files without touching data, and offers **Add to what's here** (existing records win) or **Replace everything** (with a confirmation). Clearing browser data or losing the phone deletes records without a backup; the app says so and shows the last backup date.

## Honest limitations and things to do before publishing

- **PWA**: tested in desktop Chromium emulating a phone (offline reload, persistence, install manifest, import/export, all flows). **Not yet tested on a physical Android device** — please run the checklist below.
- **Android app**: the APK build is wired for local Gradle and GitHub Actions; run the Android app checklist above on a physical device. Capacitor project files live in `android/` (generated by `npx cap add android`; committed).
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
