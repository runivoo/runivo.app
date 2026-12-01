# Google Play submission checklist

Everything Play Console asks for before Runivo for Android can ship, with the answer to give and where it stands. The Android counterpart of [APP_STORE_CHECKLIST.md](APP_STORE_CHECKLIST.md); the plan is the "Runivo for Android: 1-week launch PRD".

Status: **Done** = in the repo. **You** = needs Play Console, Firebase, EAS or a decision. **Open** = not done.

## 1. Account and app

| Step | Answer | Status |
|---|---|---|
| Developer account | Personal, runivo.official@gmail.com, $25 once, identity verified. An organisation account (needs a D-U-N-S number) later avoids the closed-test rule for future apps | **You** |
| Create app | Name "Runivo", default language English (India) or English (US), App, Free | **You** |
| Package name | `com.mehtabafsar.runivo` (permanent after the first upload) | Done (`app.config.ts`) |
| App signing | Play App Signing on; EAS holds the upload key (`eas credentials`) | **You** (first build creates it) |
| First upload | The first AAB must be uploaded by hand in Play Console; `eas submit` handles every later one | **You** |
| Upload service account | Google Cloud service account with Play access; JSON at `apps/mobile/google-services-key.json` (gitignored) | **You** |

## 2. Closed test (new personal accounts)

| Step | Answer | Status |
|---|---|---|
| Track | Closed testing → "alpha" (`eas.json` submit track) | Done |
| Testers | 20 runners with Gmail addresses (Play needs at least 12 opted in for 14 days in a row) | **You** |
| Opt-in | Send the opt-in link; testers install from Play, not an APK | **You** |
| Keep them active | Message testers on days 3, 7 and 12; avoid new store builds during the 14 days (JS fixes go over the air) | **You** |
| Production access | Apply on day 15 with specific answers on what testers found and what was fixed | **You** |

## 3. Store listing

| Field | Source | Status |
|---|---|---|
| Title (30) | `apps/mobile/store-metadata/android/en-US/title.txt` (29) | Done |
| Short description (80) | `short_description.txt` (79) | Done |
| Full description (4,000) | `full_description.txt` (matches iOS; Health Connect in place of Apple Health) | Done |
| App icon 512 x 512 | `apps/mobile/assets/icon.png` resized | **You** |
| Feature graphic 1024 x 500 | `store-metadata/android/en-US/images/featureGraphic.png` (Android-style phones) | Done |
| Phone screenshots (2-8) | From the Android build: run, PaceX, plan, zones, PACE Store | **Open** |
| Category | Health & Fitness | **You** |
| Contact | runivo.official@gmail.com, website https://www.runivo.in | **You** |
| Privacy policy URL | https://www.runivo.in/privacy | Done |

## 4. App content

| Section | Answer | Status |
|---|---|---|
| App access | "All or some functionality is restricted": give the review demo account (same as `APP_REVIEW_NOTES.md`) | **You** |
| Ads | No ads | Done |
| Advertising ID | No. The AD_ID permission is blocked in `app.config.ts` | **You** (answer the form) |
| AI-generated content | PaceX replies can be reported in the app: long-press a reply (chat, run debrief) → reason. Reports land in `ai_reports` | Done |
| Content rating | IARC questionnaire: users interact (feed, comments, club chat), share location with friends only when they turn it on, no violence, no gambling | **You** |
| Target audience | 13 and over (age screen refuses under 13) | **You** |
| News app | No | **You** |
| Health apps declaration | Fitness tracking; not a medical device | **You** |
| Health Connect permissions | Declare each in App content → Health apps. Read exercise, read distance: "Imports the runner's past runs, only after they turn it on, to set their starting fitness baseline." Write exercise, write distance, write active calories: "Saves each run the runner records to Health Connect, only while they keep it connected." No other types, no background read, no history read. Privacy policy link: https://www.runivo.in/privacy | **You** |
| Foreground service | Type `location`: "Records the runner's GPS route, distance and pace during a run the runner started, with the screen off. Stops when the run ends." Video: start a run, lock the phone, show the notification, unlock, run continues | **You** (video) |
| Account deletion | In app: Profile → Settings → Delete account. Web: https://www.runivo.in/delete-account | Done |
| Government app / financial features | No | **You** |

## 5. Data safety

Must match [the privacy policy](../apps/web/app/privacy/page.tsx). Data is encrypted in transit. Users can request deletion (in app and on the web).

| Data type | Collected | Shared | Optional | Purpose |
|---|---|---|---|---|
| Precise and approximate location | Yes | No | No (core feature) | App functionality |
| Name | Yes | No | Yes | App functionality, account management |
| Email address | Yes | No | Yes (one sign-in method needed) | Account management, developer communications |
| Phone number | Yes | No | Yes | Account management |
| User IDs | Yes | No | No | App functionality, analytics |
| Health and fitness (workouts, Health Connect runs if turned on, optional age range, height, weight) | Yes | No | Partly | App functionality, personalisation |
| Photos | Yes | No | Yes | App functionality |
| Messages (club chat), other user content (posts, comments) | Yes | No | Yes | App functionality |
| App interactions | Yes | No | Yes (can be turned off) | Analytics |
| Crash logs, diagnostics | Yes | No | No | App functionality |
| Device or other IDs (push token) | Yes | No | Yes | App functionality |

"Shared" is No because Supabase, PostHog, Sentry, Resend, Expo and Firebase act as service providers, and Anthropic receives run data only when the runner turns PaceX on (Play treats a user-initiated transfer to a service provider as not sharing).

## 6. Technical

| Check | How to verify | Status |
|---|---|---|
| Target API level | The built AAB targets the level Play currently requires (Expo SDK 55 default) | **You** (check in Play after upload) |
| Permissions | Fine/coarse location, foreground service (location), camera, notifications, calendar, vibrate, boot completed, Health Connect (read/write exercise and distance, write active calories). Blocked: background location, media, storage reads, microphone, draw over apps, advertising ID (`app.config.ts`) | Done |
| Push | Firebase Android app + `GOOGLE_SERVICES_JSON` EAS file variable + FCM v1 key in EAS | **You** |
| Maps | `EXPO_PUBLIC_MAP_TILE_KEY` set for the store build (same as iOS) | **You** |
| Pre-launch report | No crashes, no blocking accessibility issues | **Open** |
| Health Connect | On Android 14+: Settings → Connected devices → Health Connect → allow; finish a run; it shows in Health Connect. On Android 13: the app sends you to Play to install Health Connect first. Min SDK is 26 (Android 8) | **Open** |
| Battery savers | 10 km screen-off run on a Xiaomi/Redmi/Realme and a Samsung, no gap over 30 s | **Open** |
