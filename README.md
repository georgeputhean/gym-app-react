# IRONFORGE — Gym Tracker

A gym tracker served as plain static files. The website has no build step: React and Babel load from a CDN. The iPhone app is the same code in a native wrapper, see below.

## Features

- **Train**: daily plan, set logging, rest timer, personal bests, plates per side
- **Daily**: bodyweight, waist, protein, water, sleep, steps
- **Stats**
  - *Week*: records, sets, volume, strength/hypertrophy split, sets per muscle against your target
  - *Graphs*: estimated 1RM, max weight, volume and reps per exercise; body stats with a moving average; training calendar
  - *Muscles*: body map for the last 7 days, the whole plan or one day
  - *Settings*: rest notifications, bar weights and plates, weekly set targets (saved per device)
- **Accounts**: email or Google sign-in, coach codes, sync across devices, account deletion
- **Admin** (`/admin/`): create profiles, send coach codes and edit plans, including each exercise's bar and muscles

## Files

- `static/index.html`: the app
- `static/insights.js`: training maths, no UI
- `static/plan-template.js`: the default plan
- `static/sync.js`, `static/cloud.js`: accounts and sync, see below
- `static/sw.js`: shows rest notifications (no caching)

## Run

```bash
npx serve static -p 5500
```

## Test

```bash
npm test
```

## Accounts

People can train without an account. Signing up moves the workouts on that device into the account and backs them up. Signing in to an existing account loads its workouts and leaves the device's own ones separate until you add them.

- `static/cloud.js`: Firebase sign-in and storage
- `static/sync.js`: how changes from several devices are combined, no UI
- `firestore.rules`: who may read and write what. Admins can see names, emails and plans, but not workouts or body stats

### Firebase setup

1. **Authentication → Sign-in method**: turn on Email/Password and Google. Sign in with Apple needs a paid Apple Developer account; once it is on, set `apple: true` in `static/cloud.js`.
2. **Authentication → Settings → Authorized domains**: add the domain the app is served from.
3. Publish the site and `firestore.rules` at the same time. The old app stops syncing under the new rules, and new accounts can't be saved under the old ones. Keep a copy of the current rules first.
4. Open `/admin/`, log in, and add the ID it shows to the `admins` collection in Firestore.
5. For each existing user, open their profile in `/admin/` and create a code. It carries over their plan and earlier workouts.
6. When everyone has moved, delete the `gymAppSync` collection. It holds the old copies of everyone's history, which deleting an account doesn't remove.

### Local Firebase

```bash
npm run emulators
```

This needs Java. Then run `localStorage.cz_emulator = "1"` in the browser console on localhost and reload.

## iPhone app

[Capacitor](https://capacitorjs.com) wraps the same `static/` code. `scripts/build-app.mjs` copies it to `www/` with the libraries and fonts bundled, so the app opens without a connection. `native/bridge.js` adds what a web page can't do: rest alerts with the phone locked, vibration, and the share sheet for exports.

On a Mac with Xcode 26 and Node 22 or newer:

```bash
npm install
```

```bash
npm run ios
```

Xcode opens. Under **App → Signing & Capabilities** choose your team, pick your iPhone at the top and press Run. Run `npm run ios` again after changing anything in `static/`.

- The app ID is `com.georgeputhean.trainingapp`. It can't change after the first App Store upload. To change it, edit both `capacitor.config.json` and the bundle identifier in Xcode.
- The app offers email sign-in only. Google needs a native plugin, and Apple then requires Sign in with Apple as well.
- The **iOS** workflow builds the app on GitHub, runs checks in a simulator and saves screenshots.
