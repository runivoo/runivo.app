# Runivo: every feature, how it works, how it is secured

**What this is.** A feature-by-feature reference for the Runivo app, in the order a runner meets it: sign-up, identity, onboarding, home, profile, running, social, store, coach, notifications, sports. Each section says what the feature is, how it is built, what the database holds, what it connects to, what the UI does state by state, and how it is secured.

**State described.** Working tree of 2026-12-01 on branch `android-v1` (not `main`). It includes uncommitted work from this session and other sessions: the PaceX plan-change cards (`packages/shared/src/engine/planChanges.ts`, `apps/mobile/src/features/coach/components/PlanChangeCard.tsx`), the weekly target (`packages/shared/src/engine/weeklyTarget.ts`), Health Connect (`supabase/migrations/017_health_connect.sql`). Anything on local `main` only (for example the `/delete-account` web page) is called out as such.

## 0. How to read this file

- **Evidence rule.** Every claim carries a `file:line` pointing at the code. "Not found" means I searched and found nothing, not that it cannot exist.
- **Tags on gaps.**
  - **[confirmed in code]** I read the code and the conclusion follows from it.
  - **[needs a live test]** it depends on runtime behaviour, the hosted Supabase project, the app stores or a device. The test to run is stated.
  - **[doc mismatch]** a document or comment disagrees with the code.
- **What I could not see.** The hosted Supabase dashboard (auth settings, secrets, which providers are on), Vercel, Resend, PostHog and RevenueCat dashboards, App Store Connect, Play Console, and any real device. Section 32 lists every setting that must be checked there.
- **General knowledge.** A few statements come from general knowledge, not the repo (for example "Supabase hashes passwords with bcrypt"). They are marked **[general knowledge]**.
- **Migrations.** There are 17 files, `001_base.sql` to `017_health_connect.sql`. The older timestamped migrations were squashed into these (mainly `014_launch_fixes.sql`, which holds the old 014 to 029, and `015_studio.sql`, which holds the old 015 to 019). Many comments and docs still cite the old names, so a grep for a name like `20261115000015` finds nothing.
- **Paths.** All paths are from the repo root. Mobile code lives under `apps/mobile/src/`. Shared code is under `packages/shared/src/`.

---

## 1. Architecture map

### 1.1 The pieces

| Piece | What it is | Where |
|---|---|---|
| Mobile app | Expo SDK 55 / React Native 0.83, iOS and Android | `apps/mobile` (`app.config.ts`, `eas.json`) |
| Website and Studio | Next.js 15 on Vercel at `https://www.runivo.in`. The public site, plus the admin console "Studio" at `/admin` | `apps/web` |
| Shared engine | Game rules (scoring, zones, PACE, plans) used by the app, the website tests and the edge functions | `packages/shared/src/engine` |
| Database and auth | Supabase (Postgres + PostGIS, Auth, Storage, Realtime). Project region Singapore (`ap-southeast-1`) | `supabase/migrations/*.sql` |
| Edge functions | 12 Deno functions: `ai-coach`, `delete-account`, `device-oauth`, `device-webhook`, `export-workout`, `foot-scan`, `process-run-territory`, `rc-webhook`, `redeem-reward`, `safety-share`, `send-push-notification`, `weekly-digest` | `supabase/functions/*` |
| Third parties | Anthropic (PaceX, Studio AI helpers), Resend (email), PostHog (analytics), Sentry (crashes), RevenueCat (purchases, not yet on), CARTO and OpenStreetMap (map tiles), Expo push, Garmin/COROS/Polar (watch, off), Apple Health / Health Connect | see section 31 |

`supabase/config.toml` marks all 12 edge functions `verify_jwt = false`, so each function checks the caller itself (section 29).

### 1.2 Navigation: every screen

The root is a native stack (`apps/mobile/src/navigation/AppNavigator.tsx:259, 303-383`). Signed out it shows `Landing`, `Login` and `SignUp` (`:311-317`). Signed in it shows `Main` (the tabs) and `Onboarding`, with whichever is needed first (`:322-333`). Tabs: Home (`Dashboard`), Map, Run, Groups, You (`Profile`) (`:220-224`, `apps/mobile/src/navigation/CustomTabBar.tsx:23-29`). Deep links use `runivo://` and `https://runivo.in` (`apps/mobile/src/navigation/linkingConfig.ts:15`).

| Route | Reached from | Deep link | Flag |
|---|---|---|---|
| Landing, Login, SignUp | Signed-out stack | `landing`, `login`, `signup` | none |
| Onboarding | Automatic when needed | `onboarding` (ignored while onboarding is open) | none |
| Main (tabs) | Default | none | none |
| ActiveRun | Run tab, events, club runs | none | none |
| RunSummary | After finishing, History, Profile | `run/summary/:runId` | none |
| Coach (PaceX) | Home orb, plan card | none | `AI_COACH` |
| Missions | Home tile | `missions` | `DAILY_MISSIONS` |
| Events, CreateEvent | Groups tab, Home card | `events` | `EVENTS` |
| Club, ClubDetail | Groups tab, feed | `clubs`, `club/:clubId` | `CLUBS` |
| Challenges, ChallengeDetail | Groups tab | `challenges`, `challenges/:id` | none |
| Leaderboard | **No in-app entry point** | `leaderboard` | none |
| History | Profile, Home | `history` | none |
| Settings, ConnectedDevices, MapVisibility, BlockedRunners, Privacy | Profile gear, Settings | `settings`, `settings/devices`, `settings/map-visibility`, `settings/blocked`, `settings/privacy` | none |
| TrainingPlan, PlanBuilder, PlanSession | Home plan card, events, onboarding | `training`, `training/new`, `training/session/:sessionId` | none |
| Gear, GearAdd, FootScan | Profile | none | `GEAR_TRACKING` |
| TerritoryMap | Home, Profile, notifications | none (notifications reach it) | none |
| Notifications | Groups header, Home bell | `notifications` | none |
| Subscription | Locked PaceX screen, plan builder | none while subscriptions are off | `SUBSCRIPTIONS_ENABLED` |
| UserProfile, Followers, Following | Feed, club, search | `runner/:userId` (alias `r/:userId`) | none |
| AwardDetail | Awards tab | `award/:awardId` | none |
| PACEStore, RewardDetail, MyRewards | Home, Profile | `store`, `store/mine` | none |
| YearInRunivo, ProfileStats, TrainingLog, Strength | Profile | `year`, `profile/stats`, `profile/log`, `training/strength` | none |
| ShareProfile, MyFeed, LogTreadmill | Profile, Run tab | none | none |
| RunReplay | Share menu | none | none |
| FriendLive | Home, map | none | none |
| Feed | Home, Groups | `feed` (with `?post=`) | `SOCIAL_FEED` |

Source: `apps/mobile/src/navigation/AppNavigator.tsx`, `apps/mobile/src/navigation/linkingConfig.ts:17-54`.

### 1.3 Feature flags (`apps/mobile/src/config/features.ts`)

| Flag | Value | Effect |
|---|---|---|
| `DASHBOARD`, `RUN_TRACKING`, `PROFILE` | true | Tab bar only |
| `SOCIAL_FEED` | true | Feed route |
| `CLUBS` | true | Club routes. The file comment says it was switched on "for the closed-club pilot" and to revert before a public launch |
| `EVENTS` | true | Event routes and the Home card |
| `DAILY_MISSIONS` | true | Missions route |
| `GEAR_TRACKING` | true | Gear screens and Profile row |
| `AI_COACH` | true | PaceX route, Home card, and the automatic post-run debrief |
| `NUTRITION_TRACKER` | false | Hides the "nutrition coach" chip. The 23-file module lives in `apps/mobile/src/features/_archived/nutrition` and is not bundled |
| `WATCH_OAUTH` | false | Hides Garmin, COROS and Polar rows in `ConnectedDevicesScreen` |

`SUBSCRIPTIONS_ENABLED` is a separate switch in three places (section 25).

### 1.4 Navigation problems found

- The iOS Live Activity opens `runivo://run` (`apps/mobile/src/features/run/live/runLiveActivity.ts:26`), but `linkingConfig.ts` has no `run` path. A tap lands on the default tab. **[confirmed in code]**
- Universal links do not work. There is no `associatedDomains` in `apps/mobile/app.config.ts`, no Android `intentFilters`, and no `apple-app-site-association` or `assetlinks.json` in `apps/web/public`. Only the `runivo://` scheme opens the app. QR codes encode `https://runivo.in/r/<uuid>`, which opens the web page instead. **[confirmed in code]** (a device test confirms the user-visible effect)
- `Leaderboard` is registered but nothing in the app navigates to it. **[confirmed in code]**

---

## 2. Sign-up, sign-in and forgot password

### 2.1 What exists

| Method | How it works | Code |
|---|---|---|
| Sign in with Apple (iOS only) | Native Apple credential. A random nonce is kept, its SHA-256 goes to Apple, the raw nonce goes to Supabase with `signInWithIdToken`. The full name is saved best-effort | `apps/mobile/src/features/auth/services/socialAuth.ts:76-124` |
| Google | Browser flow with PKCE. The redirect origin is checked, then the single-use code is exchanged for a session. Redirect `runivo://auth/callback` | `socialAuth.ts:31-68` |
| Phone (SMS code) | `signInWithOtp` with `channel: 'sms'`, then `verifyOtp` | `apps/mobile/src/features/auth/services/authService.ts:28-36` |
| Email link or 6-digit code | `signInWithOtp` with `emailRedirectTo: runivo://auth/magic`, then `verifyOtp` | `authService.ts:38-49` |
| Email and password | `signUp` and `signInWithPassword`. A secondary screen in release builds, the default screen in development builds | `packages/shared/src/services/auth.ts:18-45`, `apps/mobile/src/features/auth/hooks/usePasswordlessAuth.ts:41-45` |

Apple and Google are **wired in the app** but depend on being enabled in the hosted Supabase project, which I cannot see. The local `supabase/config.toml` has Apple disabled (`:330`) and Google enabled with `skip_nonce_check = true` (`:352`). Facebook is not implemented anywhere.

### 2.2 The screens, step by step

**Landing** (`apps/mobile/src/features/auth/screens/LandingScreen.tsx`): "Get started" opens the sign-up sheet. "Sign in" and "I already have an account" open Login. A "N running in &lt;city&gt;" chip shows only if a count loads. Errors are swallowed (`:36-46`). The screen never asks for location.

**Sign-up sheet** (`apps/mobile/src/features/auth/components/SignUpSheet.tsx:43-61`): Apple (iOS), Google, and "Continue with email". There is no phone option here, but the next screen offers it. Failure copy: "That didn't work. Please try again." (`:26`).

**AuthScreen stages** (`apps/mobile/src/features/auth/screens/AuthScreen.tsx`, `apps/mobile/src/features/auth/hooks/usePasswordlessAuth.ts`):

| Stage | What the user sees | Notes |
|---|---|---|
| choose | "Welcome back." or "Let's get you running." Apple (iOS), Google, phone, email, and "use a password instead" | Terms and Privacy line at `AuthScreen.tsx:145-149` |
| phone | Number field, "Outside India? Start with your country code", "Send code" | Disabled until the number is valid. The dial code comes from the device locale (`usePasswordlessAuth.ts:67`) |
| email | Email field, "Send link" | Error: "Enter a valid email address." |
| emailSent | "Check your inbox", "Open email app", "Enter the 6-digit code instead", resend countdown | Resend label counts down or reads "New codes in N min" when out of resends (`:92-94`) |
| code | Six boxes, SMS autofill, "Verify" | Auto-submits at 6 digits (`apps/mobile/src/features/auth/components/CodeInput.tsx:22`) |
| password | Email, password, show/hide, "Forgot password?", "Sign in", Apple and Google buttons | Default screen only in development builds |
| passwordSignup | Username, email, password, strength bar, "Continue" | |
| reset | "Reset your password", email field, "Send reset link" | |

Back walks the stages. On the first stage it leaves the screen (`AuthScreen.tsx:57-63, 87-90`).

### 2.3 Errors the user sees

| Case | Message | Code |
|---|---|---|
| Too many codes (client) | "Too many codes. Try again in N min." / "Wait Ns before asking again." | `usePasswordlessAuth.ts:77-79` |
| Expired or wrong code | "That code has expired or is wrong. Ask for a new one." | `authService.ts:52-60` |
| Server rate limit | "Too many attempts. Wait a minute and try again." | same |
| No network | "No connection. Check your internet and try again." | same |
| Expired magic link | "That link has expired. Ask for a new one." | `apps/mobile/src/features/auth/services/magicLink.ts:43` |
| Magic link that cannot finish on this phone | "That link didn't work on this phone. Enter the 6-digit code from the email instead." | `magicLink.ts:63` |
| Wrong password | "That email and password don't match an account. New to Runivo? Create an account below." | `apps/mobile/src/features/auth/hooks/useLogin.ts:81-83` |
| Password sign-up, email already used | "That email is already registered" plus a "Sign in instead?" link | `useSignUp.ts:73-74`, `SignUpForm.tsx:218-224` |
| Sign-ups switched off | "New sign-ups are paused right now." | `authService.ts:57` |
| Phone sign-in off in Supabase | "Phone sign-in isn't available yet. Use email instead." | `authService.ts:56` |
| Google or Apple fails or is not enabled | One generic alert "Sign in failed / Please try again, or use your phone or email." | `AuthScreen.tsx:49-51` |

If Apple or Google are **not enabled** in the hosted project, the user sees only that generic alert. Cancelling the browser or the Apple sheet is silent (`socialAuth.ts:34, 90`). Any unmatched Supabase error is shown with its raw message (`authService.ts:59`). **[confirmed in code]**

### 2.4 Throttling

| Where | Rule | Code |
|---|---|---|
| Client, codes | First send, then 3 resends per 10 minutes, 30 s cooldown. In memory only, so reinstalling resets it | `packages/shared/src/engine/onboarding.ts:267-285` |
| Client, password | After 3 free failures, wait 5 s doubling up to 300 s. Reset email cooldown 60 s. Off in development | `useLogin.ts:16-22` |
| Server (local `config.toml`) | `email_sent = 2` per hour, `sms_sent = 30`, `sign_in_sign_ups = 30` per 5 min per IP, `token_verifications = 30`, `token_refresh = 150`, `max_frequency = 1s` | `supabase/config.toml:178-192, 211` |

The client brakes are comfort only. The hosted project's real limits are not visible from the repo (section 32).

### 2.5 Forgot password, end to end

1. On the password screen, "Forgot password?" opens the reset stage (`LoginForm.tsx:199-200`).
2. The user enters an email. The app calls `resetPassword`, which uses a **separate implicit-flow client** with its own storage key `runivo-auth-email` and no persisted session (`packages/shared/src/services/supabase.native.ts:57-65`). The reason (code comment): a PKCE reset link can only be completed on the phone that asked for it, and people open mail on a laptop.
3. The email links to `https://runivo.in/reset-password` (`packages/shared/src/services/auth.ts:101-112`). Note the host is `runivo.in`, while the site's main host is `www.runivo.in` (apex redirects with a 308).
4. The page `apps/web/app/reset-password/page.tsx` waits for the `PASSWORD_RECOVERY` event or an existing session (`:25-35`), requires 8 or more characters (`:44`), then calls `updateUser({password})`. PostHog does not run on this page and strips URL fragments so the recovery token never reaches analytics (`apps/web/components/layout/PostHogProvider.tsx`).
5. The user then signs in on the phone with the new password.
6. In the app, Settings has a "Change Password" row that sends the same email. It appears only when the account has an email (`apps/mobile/src/features/settings/screens/SettingsScreen.tsx:106-120`).
7. Supabase sends "password changed" and "email changed" notification emails (`supabase/config.toml:254-262`).

**There is no screen in the app that sets a new password.** The whole reset happens in a browser.

**Problems with this flow.**
- The redirect `https://runivo.in/reset-password` and the app redirects `runivo://auth/magic`, `runivo://auth/callback` must be on the hosted project's redirect allow-list. The local file lists only `https://127.0.0.1:3000` (`supabase/config.toml:154`). If the hosted list is missing them, resets and magic links silently fail. **[needs a live test]** (request a reset on a production build and open the link).
- The reset page trusts any existing session (`page.tsx:32-35`). A browser already signed in (an admin, for example) can set a password without the recovery step or the current password. `secure_password_change = false` (`config.toml:209`). **[confirmed in code]**
- The reset page rule (8 characters) is stronger than the server minimum (6) (section 3.3).

### 2.6 Boot sequence and gates (`apps/mobile/App.tsx`)

1. At load: Sentry, sync-error forwarding, analytics (`:45-53`). Production installs a global JS error handler (`:60-66`).
2. Splash held while fonts and auth load (`:69`).
3. When a user exists (`:106-157`): clear local data if it belongs to a different account (`localOwner.ts`), read `onboarding_completed_at` and `age_confirmed_at` from `profiles`.
4. Gate order: **Landing, sign-in, age gate, onboarding, Main** (`:219-229`).
5. If the profile read fails (offline), the age gate is skipped and onboarding falls back to local state (`:146-154`). The code comment says this avoids locking a returning runner out. It means an offline new account can bypass the age question once. **[confirmed in code]**
6. `initialSync()` runs once per user, then analytics `identify(user.id)` (`:169-174`).

### 2.7 Session storage

- Client config: PKCE, `persistSession`, `autoRefreshToken`, storage key `runivo-auth` (`packages/shared/src/services/supabase.native.ts:22-40`). A foreground hook starts and stops auto-refresh (`:72-78`).
- The session sits in AsyncStorage, encrypted with AES-256-CTR. The 32-byte key lives in the iOS Keychain / Android Keystore with `AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY` (`packages/shared/src/services/secureSessionStorage.ts:26-27`, `sessionCrypto.ts`). There is no authentication tag (a documented trade-off, `sessionCrypto.ts:12-14`). If the key store fails, the session stays in memory only and is never written in plain text (`:11-16, 55-56, 78`).
- JWT expiry 3600 s, refresh-token rotation on, reuse window 10 s (`supabase/config.toml:156, 162, 165`). No session time-box or inactivity timeout is set (`:279-283`).
- Android `allowBackup: false` (`apps/mobile/app.config.ts:148`).
- Sign-out uses `scope: 'global'`, with a local fallback when only the network is down (`settingsService.ts:90-107`).

### 2.8 Linking more sign-in methods

Settings, "Sign-in methods" (`apps/mobile/src/features/settings/components/SignInMethodsSection.tsx`) links Google, links Apple (iOS), adds a phone with `updateUser({phone})` plus `verifyOtp` of type `phone_change`, and unlinks while keeping at least one method. This needs `enable_manual_linking = true`, which the local config has as **false** (`supabase/config.toml:171`). **[needs a live test]** on the hosted project.

### 2.9 Gaps

- **Email change has no UI.** I found no `updateUser({email})`. The templates and `double_confirm_changes = true` exist, but the flow is unreachable. **[confirmed in code]**
- **The wrong-code box never turns red.** The error style requires 6 characters, but the code is cleared first (`CodeInput.tsx:32` vs `usePasswordlessAuth.ts:127-130`). **[confirmed in code]**
- **Password strength message contradicts the rule.** It says "Weak, use 12 characters or more" for passwords the form accepts at 8 (`SignUpForm.tsx:200-208`, `useSignUp.ts:55`). **[confirmed in code]**
- **Username has no inline "taken" check** at sign-up. A clash only appears later in onboarding (`onboardingService.ts:53`).
- **Sign-up reveals existing emails** ("That email is already registered"). With email confirmations off in the local config (`supabase/config.toml:207`), this is an account-enumeration oracle. **[needs a live test]** against the hosted setting.
- **Terms and Privacy** appear on the first screen, the sign-up sheet and the password sign-up form, but not on the phone, email and code stages. Sign-in is covered by the first screen's line.
- **Hosted dashboard values are unknown**: providers on or off, redirect list, confirmations, captcha, password minimum, SMS provider. Section 32 lists each one to check before launch.

---

## 3. Identity: the user ID, passwords, deletion

### 3.1 How a user ID is created

- Supabase Auth creates a row in `auth.users` with a random v4 UUID.
- An AFTER INSERT trigger `on_auth_user_created` (`supabase/migrations/002_accounts.sql:765`) runs `handle_new_user()` (`:473-513`, SECURITY DEFINER, fixed `search_path`) and inserts `profiles(id, username)`. `profiles.id` is a foreign key to `auth.users(id) ON DELETE CASCADE` (`:749`).
- **Username**: from the sign-up metadata, else the email local part, stripped to `[a-zA-Z0-9_]`, first 20 characters, default `runner`. On a clash it adds `_` plus 4 random md5 characters, and after 10 tries uses `_` plus the first 6 characters of the UUID (`:482-509`). Phone sign-ups get `runner_xxxx` and choose a name in onboarding.
- **Uniqueness is case-sensitive** (`UNIQUE(username)`, `:192`; no `lower()` index found). `Runner` and `runner` can both exist. The client lower-cases and validates 3 to 20 characters starting with a letter, with reserved names (`packages/shared/src/engine/onboarding.ts:184-195`), but the sign-up form sends the raw value (`packages/shared/src/services/auth.ts:19-25`). Impersonation risk. **[confirmed in code]**
- A username with a blocked word is replaced by `runner_<md5>` on insert (`014_launch_fixes.sql:245-247`).

### 3.2 What is attached to the ID

About 70 tables reference `profiles(id)` or `auth.users(id)` with `ON DELETE CASCADE`. The main groups:

| Group | Tables (examples) |
|---|---|
| Profile and settings | `profiles`, `privacy_places`, `device_connections` |
| Runs | `runs`, `run_processing`, `live_run_positions`, `safety_shares`, `saved_routes`, `shoes`, `personal_records`, `weekly_consistency` |
| Territory and PACE | `territory_polygons`, `run_territory_contests`, `pace_awards`, `mission_claims`, `user_awards`, `referrals` |
| Store | `pace_redemptions`, `sponsored_challenge_entries` |
| Social | `feed_posts`, `feed_post_comments`, `feed_post_likes`, `followers`, `follow_requests`, `notifications`, `expo_push_tokens` |
| Clubs, events | `club_members`, `club_join_requests`, `lobby_messages`, `event_participants`, `group_challenges` |
| Coach and plans | `coach_messages`, `ai_cache`, `ai_usage_log`, `training_plans`, `race_entries` |

Rows that survive deletion with the user reference set to NULL: `reward_codes.assigned_to`, `zone_events.prev_owner_id`, `club_bans.banned_by`, `events.created_by`, `races.created_by`, `feed_posts.stolen_from_user_id`. Because `reward_codes.assigned_to` becomes NULL, a code the deleted user already held returns to the free pool (`007_store.sql`, **[confirmed in code]**).

### 3.3 Where the ID shows up, and what others can learn

| Place | Form | Code |
|---|---|---|
| Profile QR and share link | `https://runivo.in/r/<uuid>?u=<username>` | `apps/mobile/src/features/profile/services/profileCard.ts:8, 11-18` |
| In-app link | `runivo://runner/<uuid>` | `linkingConfig.ts:48` |
| Push taps | `/profile/<uuid>`, `/club/<uuid>`, `/run/<uuid>` (validated by a strict allow-list) | `apps/mobile/src/features/notifications/services/notificationRoutes.ts:38-71` |
| Third parties | RevenueCat `app_user_id` (not yet on), PostHog `distinct_id` | `purchaseService.ts:82, 104`, `App.tsx:173` |
| Sentry | No user id is set | `sentry.ts` (`setUser` not found) |
| Leaderboards, feed, comments | The id is in row data returned to the app | |

Anyone with the public anon key can read `profiles_public` only when signed in (anonymous access is revoked, `008_social.sql:1051-1053`). It returns username, display name, avatar URL and colour, level, rank, territory score, total PACE, country and join date for **every** profile, even restricted ones (`014_launch_fixes.sql:1660-1678`). Other fields (bio, location, totals, streak, follower counts, pinned run) show only if the viewer is allowed (`i_can_view_profile_vis`). UUIDs are random v4, so they cannot be guessed, but they are public in leaderboards, feed rows and QR codes.

### 3.4 How passwords are stored

- **Runivo never handles a password itself.** The app and the website call only Supabase Auth (`signUp`, `signInWithPassword`, `updateUser`) in `packages/shared/src/services/auth.ts` and `apps/web/app/reset-password/page.tsx`. I found no custom hashing or any password column in `supabase/migrations`.
- Supabase's auth service stores a bcrypt hash in `auth.users` **[general knowledge]**. The hash is not readable through the app's API or any Runivo table.
- In release builds the first screen is passwordless: Apple, Google, phone code or email link. Password is a secondary option (`usePasswordlessAuth.ts:41-45`). Many users will therefore never have a password.
- **Password rules are inconsistent**:

| Where | Rule | Code |
|---|---|---|
| Server (local config) | minimum 6, no complexity | `supabase/config.toml:173, 176` |
| Mobile sign-up | 8 or more | `useSignUp.ts:55` |
| Mobile login gate | 6 or more | `useLogin.ts:64` |
| Web reset page | 8 or more | `apps/web/app/reset-password/page.tsx:44` |

A modified client or a direct call to the auth API with the public key can create a 6-character password. Leaked-password protection and captcha are not configured in the repo (`supabase/config.toml:194-198` has captcha commented out). **[confirmed in code]**; the hosted values need a live check.

### 3.5 Deleting an account

Settings, "Delete account" (`SettingsScreen.tsx:264-268`): two destructive confirmations (`SettingsContext.tsx:178-200`). Apple users re-authenticate to get a fresh authorization code. Then `supabase/functions/delete-account/index.ts`:

1. Verifies the caller's token (`:55-56`).
2. Deletes files in four storage buckets: `avatars`, `feed`, `stories`, `user-media` (`:12-35`). Errors are swallowed per bucket (`:30-33`), so a storage outage does not stop the deletion.
3. Disconnects watch providers (`:66-72`).
4. Revokes the Sign in with Apple token, if the user signed in with Apple and the secrets exist (`:79-96`).
5. Deletes the PostHog person if `POSTHOG_*` secrets are set (`:94-107`).
6. Hands each owned club to the longest-standing admin or member, or deletes it if empty (`release_owned_clubs`, `014_launch_fixes.sql:254-276`).
7. `auth.admin.deleteUser`, which cascades through the foreign keys (`:121`).
8. The phone wipes its local data and signs out.

**Not cleaned**: `club-media` files, `studio-media`, RevenueCat customer records, Resend contacts and the website waitlist (a separate table). The privacy policy says posts and files are deleted. **[confirmed in code]**, **[doc mismatch]**.

---

## 4. Onboarding and the age gate

### 4.1 Age gate (`apps/mobile/src/features/auth/screens/AgeGateScreen.tsx`)

Shown to every signed-in account without `age_confirmed_at`, before onboarding (`App.tsx:225`).

| Input | Result | Code |
|---|---|---|
| Birth month and year, 13 or older | Saves `age_confirmed_at` only. The birth date is never stored | `:38-42` |
| 13 to 17 | Also `age_range='under_18'`, `profile_visibility='followers'`, `live_run_sharing_enabled=false`. Nothing tells the teen | `:38-42` |
| Under 13 | Block screen with only "Delete this account". The block is remembered on that phone for 24 hours (`ageGateBlock.ts:12-33`) | `:57-66` |
| Save fails | "Couldn't save that. Check your connection and try again." | `:45` |

The server enforces the teen rules even if the app is modified: trigger `guard_minor_profile` forces followers-only visibility and live sharing off and refuses changes (`014_launch_fixes.sql:775-815`). New activities default to followers-only for under-18 (`:1190-1197`). Age is self-declared.

**Gaps.**
- Under-13 is a soft gate. The block lasts 24 hours on one phone. A new phone or a later retry gets through, and deletion needs a tap. **[confirmed in code]**
- Teens are not private. They start at "followers", the code comment says "not findable by strangers" (`AgeGateScreen.tsx:40`), yet `search_runners` hides only `private` profiles (`014_launch_fixes.sql:1118-1136`) and leaderboards ignore both visibility and age (`005_territory.sql:535-542`). `docs/APP_STORE_CHECKLIST.md:17` says teens start "private". **[doc mismatch]**
- The age gate is skipped offline (section 2.6).

### 4.2 Onboarding steps (`apps/mobile/src/features/auth/screens/OnboardingScreen.tsx`, `apps/mobile/src/features/auth/hooks/useOnboarding.ts`, `apps/mobile/src/features/auth/types.ts:9-23`)

| # | Step | Skippable | Notes |
|---|---|---|---|
| 1 | Location | no | Primes, then asks. Denied shows "Location is off" with an Open Settings chip (`CityMapPreviewStep.tsx:118-131`) |
| 2 | Goal | no | |
| 3 | Running (5K time) | no | Blank is valid, though the label says optional |
| 4 | Week (run days) | yes | At least 1 day |
| 5 | Body (niggles, returning) | yes | Skip clears them |
| 6 | PaceX voice | yes | |
| 7 | Health | yes | Dropped on the short variant and on phones with no health store |
| 8 | Watch | yes | Shows Garmin, COROS, Polar although `WATCH_OAUTH` is off (`WatchStep.tsx:13-17`) |
| 9 | About you (age, gender, height, weight) | yes | Dropped on the short variant |
| 10 | Name (username) | no | Saved here; "That name is taken. Try another." |
| 11 | People (clubs, invite) | yes | A failed join silently resets |
| 12 | Alerts (notifications) | yes | Copy promises "Never between 10 pm and 7 am" |
| 13 | First run | no | "Start my first run" or "Find my race" |

- Half of installs get the short variant, chosen once and kept in `runivo.onboardingVariant` (`useOnboarding.ts:50-58`).
- The draft (answers and step) is saved per account in `runivo.onboardingDraft.<uid>` and restored on relaunch (`:61-92`). It is cleared on submit. **It is not cleared on sign-out**, and it holds age range and body data in plain text (section 26).
- No step sets the distance unit. It defaults to km (`useOnboarding.ts:18`).
- Finish: race goals open the plan builder with prefilled answers (`OnboardingScreen.tsx:79-89`), everyone else goes to the Run tab.

---

## 5. Home (dashboard)

`apps/mobile/src/features/dashboard/screens/DashboardScreen.tsx`.

- **Header**: search (opens Feed in search mode), PaceX orb (when `AI_COACH`), bell with unread dot (`:129-148`).
- **Loading** is a blank page with no spinner (`:103`). A failed first load shows "Couldn't load Home" with "Try again" (`:96-101`). A later sync failure shows a red chip "Sync failed. Tap to retry" (`:157-162`).

| Card | Tap | New user |
|---|---|---|
| Territory (`:165-191`) | Map tab. "Defend" opens the map filtered to stale zones when any fade | Score 0, "0 zones" |
| Happening now (`apps/mobile/src/features/dashboard/components/HappeningNow.tsx`) | "Cheer" opens the cheer sheet. "Watch live" opens the friend live view. An event opens the Events screen, not that event | Hidden when empty |
| Today (plan) (`apps/mobile/src/features/training/components/TodayCard.tsx`) | With no plan: "Make my plan". With a plan: week strip and today's session with a play button, or "Rest day · Next:" | "No plan yet" |
| Missions (`:201-217`) | Missions screen. "Claim +N PACE" when claimable, else "Resets at midnight" | 0 of N |
| PACE (`:218-230`) | PACE Store | 0 / cap |
| Your feed (`:234-248`) | Up to 3 posts with optimistic kudos | "Nothing from friends yet" |
| Rival alert | Appears only if a `territory_lost` notification exists in the last 24 hours | Hidden |

**Gaps.**
- The weekly goal sheet is mounted but nothing opens it (`:48, 252`). **[confirmed in code]**
- The rival alert can never show, because no code creates `territory_lost` (section 21). **[confirmed in code]**
- There is no Start Run button on Home. Starting is via the tab bar or the plan card.
- A feed error looks like "Nothing from friends yet" (`FriendsActivityCard.tsx:35`).
- The mission reset time reads "midnight" here but "6 AM" in the notification primer (`apps/mobile/src/features/run/components/NotificationPrimeSheet.tsx:13`).

---

## 6. Profile and profile picture

### 6.1 Profile data (`supabase/migrations/002_accounts.sql:36-127`)

**Editable by the user** (`apps/mobile/src/features/profile/components/EditProfileSheet.tsx`):

| Field | Editor limit | Database limit |
|---|---|---|
| `display_name` | 40 | CHECK 40 (`:133`) |
| `bio` | 150 | CHECK 150 (`:131`) |
| `location` ("City") | 60 | CHECK 60 (`:140`) |
| `instagram`, `strava` | 100 | CHECK 100 / 200 |
| `gender`, `age`, `height_cm`, `weight_kg` | age 10-120, height 100-250, weight 20-500 | wider CHECKs |
| `avatar_color`, `avatar_url` | swatches, photo | |

`username` is read-only in the editor. The editor labels gender, age, height and weight "Private, never shown on your profile". `instagram` and `strava` are saved and exposed but **no screen shows them** (dead fields).

**Server-owned** (a trigger silently reverts any client write, `protect_profile_columns`, `002_accounts.sql:568-596` and `014_launch_fixes.sql:1160-1210`): subscription fields, PACE fields, rank, territory score, follower and following counts, streak, totals, level, XP, coins, energy.

### 6.2 Profile picture: options and storage

| Option | What happens | Code |
|---|---|---|
| Take photo | Camera permission, then square crop (`allowsEditing`, aspect 1:1, quality 0.85) | `EditProfileSheet.tsx:101-113` |
| Choose from library | Photo permission, same crop | same |
| Remove photo | Clears `avatar_url` and deletes the stored files in the background | `apps/mobile/src/features/profile/hooks/useProfile.ts:148-153` |
| No photo | An illustrated face (`RunnerFace`) seeded by user id, tinted by `avatar_color`. Swatches appear only when there is no photo | `apps/mobile/src/shared/components/Avatar.tsx`, `EditProfileSheet.tsx:155-172` |
| Onboarding | Library only, no camera | `IdentityStep.tsx:25-35` |

**Pipeline.** There is no resize. `expo-image-manipulator` is not a dependency. The only processing is metadata stripping: JPEG, PNG and WebP drop EXIF, XMP and comment blocks (keeping a minimal orientation tag); any other format fails with `unsupported_image` (`apps/mobile/src/shared/lib/stripImageMetadata.ts`, `cleanImageUpload.ts`). Upload goes to bucket `avatars`, path `<userId>/avatar.<jpg|png|webp>`, `upsert: true`, then stale other-extension files are removed (`apps/mobile/src/features/profile/services/profileService.ts:107-123`). The public URL gets `?v=<timestamp>` to bypass caches (`useProfile.ts:147`).

**Bucket.** `avatars` is **public**: 5 MB limit, jpeg, png, webp or gif allowed (`002_accounts.sql:919-922`). Only the owner can list, upload, update or delete in their folder (`:807-813`). Reading needs no policy because the bucket is public.

**Server guard.** The `avatar_url` can only point at `…/storage/v1/object/public/avatars/<own uid>/…`, otherwise the change is reverted (`014_launch_fixes.sql:1199-1207`).

**Cache on the phone.** There is no cache layer of its own: the app uses React Native's `Image` with the platform's HTTP cache (`Avatar.tsx:55`). `useMyIdentity` keeps the name and photo in memory and clears it on auth change. The profile share card downloads the avatar into the cache directory and never deletes it (`ShareProfileScreen.tsx:28-45`).

**Limits.**
- A very large crop above 5 MB fails with the generic "Couldn't upload your photo. Try again, or save without it." (`useProfile.ts:146`).
- GIF is allowed by the bucket but the stripper rejects it.
- A denied camera or photo permission shows an alert "You can allow it in Settings." with no button to open Settings (`EditProfileSheet.tsx:105-107`).

### 6.3 Where the photo (or face) appears

- **Photo**: feed cards, comments, kudos stack, feed suggestions, leaderboards, club members, club chat, club activity, join requests, follow lists, other profiles, the tab bar, run summary, "Happening now", friend live marker, profile share card.
- **Face or initials only**: blocked list, incoming cheers, challenges, event participants, the "attack" feed card, the run share card.
- **Not shown at all**: the public web pages. `/r/[id]` and `/club/[id]` show only a title and an "Open in app" button. `/invite` shows a sanitised username. The safety-share page shows only the username.

### 6.4 During a run

- Your own marker on the live map is a position arrow, not your photo (`apps/mobile/src/features/run/components/ActiveRunMapView.tsx:181`).
- **Friends** you share live with appear as a 24 px coloured dot containing their avatar at 20 px, moving smoothly between 6-second updates (`apps/mobile/src/features/run/components/LiveFriendMarker.tsx:14-51`).
- Bug: the first fetch of friends builds runners **without** their photo, so photos appear only after the first realtime update (`apps/mobile/src/features/run/hooks/useLiveFriendRuns.ts:85-93` vs `:64`). **[confirmed in code]**
- Details of live sharing are in section 9.

### 6.5 Visibility, search and other people's profiles

- `profile_visibility` is `public`, `followers` or `private` (`002_accounts.sql:150`), labelled Everyone, Followers, Only me. Default public.
- **Other runner's profile** (`apps/mobile/src/features/profile/screens/UserProfileScreen.tsx`): the follow button has states Follow, Requested (tap cancels), Following (tap unfollows with no confirmation), and for a private runner "Profile is private. This runner has set their profile to Only me, so they can't be followed right now." (`:137`). A pending request to you shows Accept and Decline (`:229-239`). Blocked shows "You blocked X. Neither of you sees the other." with Unblock (`:216-228`). A restricted profile shows only name and avatar (`:262-268`). Failures of follow and unblock are silent (`:142-144, 221`).
- **More menu** (`apps/mobile/src/features/social/components/RunnerSafetySheet.tsx`): Mute, Block (confirmation), Report (reason list, 5 reports per day).
- **Followers and Following lists** (`FollowListScreen.tsx`): search box, optimistic Follow pills, "Remove" on your own followers with a confirmation. Rows are not tappable, so you cannot open a profile from the list, and there is no paging (`:170-205`). **[confirmed in code]**
- Profile load has no error state or retry (`useProfile.ts:115`). **[confirmed in code]**

### 6.6 Privacy gaps for profile photos and teens

- Private and teen profile photos are fetchable by anyone who knows the user id, because the bucket is public and `profiles_public` returns `avatar_url` regardless of visibility (`014_launch_fixes.sql:1660-1678`, and the restricted branch of `get_user_profile_for_viewer`, `002_accounts.sql:463-467`). UUIDs appear in `/r/<id>` links. **[confirmed in code]**
- `search_runners` returns followers-only profiles, including minors, to every signed-in user, with no rate limit (`014_launch_fixes.sql:1118-1136`). **[confirmed in code]**


---

## 7. Starting a run

Screens: `apps/mobile/src/features/run/screens/RunScreen.tsx`, `apps/mobile/src/features/run/hooks/useRunSetup.ts`, `apps/mobile/src/features/run/components/RunSetupSheet.tsx`.

- **Map**: your zones, nearby friends who are live, a GPS pill, a close X, and a map-style picker. The picker lists only Standard, Dark and Light (CARTO styles, `apps/mobile/src/theme/maps.ts:54-58`, `apps/mobile/src/features/run/components/RunMapView.tsx:93-109`). Terrain and Satellite were removed for v1 because their providers' terms do not allow production use without a key (`maps.ts:21-24`), and the set of Plus-only styles is empty (`PLUS_MAP_STYLE_IDS`), so no lock shows. **[doc mismatch]**: the paywall still says "Terrain and satellite maps come with Plus." (`apps/mobile/src/features/subscription/types.ts:47`), and `RunScreen.tsx:57-65` and `RunMapView.tsx:27` still describe locked styles.
- **GPS pill states** (`RunScreen.tsx:28-39`): "Finding GPS…", "GPS strong" (under 20 m), "GPS OK" (under 50 m), "GPS weak", "GPS error". A pulsing "Acquiring GPS" overlay shows ±accuracy while searching.
- **Permission**: the foreground location request fires when the Run tab opens (`useRunSetup.ts:78`). Denied shows an explanation and an "Allow location in Settings" button (`RunSetupSheet.tsx:161-171`). Returning from Settings retries.
- **Android, once**: a "Keep Runivo running" sheet about battery optimisation (`KeepRunningSheet.tsx:20-35`). The Play checklist marks the 10 km screen-off test on Xiaomi, Redmi, Realme and Samsung as open (`docs/PLAY_CHECKLIST.md:87`).
- **Sheet** (v1 layout; the activity, route and beat-pacer pickers are hidden behind `RUN_OPTIONS = false`, `RunSetupSheet.tsx:15`): a follow row (today's planned session or a saved route), chips "Claims zones" / "N PACE / km" or "Tracked only", streak chip, countdown (0, 3, 5 s), auto-pause, "Watch or HR strap", the sport picker, and the START button.
- **START** is disabled and labelled "FINDING GPS" until GPS is ready. `startRun` returns silently if GPS is not ready (`useRunSetup.ts:134`). **[confirmed in code]**
- **Sport picker** (`SportSheet.tsx:21-62`): grouped "Claims zones" and "Tracked only", plus "Treadmill · logged by hand". The last sport is remembered (`lastSport.ts`). The full sport table is in section 23.
- **Countdown** (`ActiveRunScreen.tsx:145-164`, `CountdownOverlay.tsx`): big number, light haptic per tick, then "GO". 0 means immediate start with a heavy haptic.
- A GPS start failure shows "Couldn't start GPS. Check that Location Services are on, then try again." (`apps/mobile/src/features/run/hooks/useActiveRun.ts:87`).

---

## 8. The run itself: GPS, trail, finish

### 8.1 How GPS connects

| Layer | What it does | Code |
|---|---|---|
| Permission | While-using location only. There is **no "Always" prompt**. `NSLocationAlways*` strings are off. iOS background modes are `location` and `audio` | `apps/mobile/app.config.ts:116-121`, `apps/mobile/src/features/run/hooks/active-run/startup.ts:23-25` |
| Foreground watcher | `watchPositionAsync` every 1 s or 3 m. Accuracy: Balanced-high ("standard") or best-for-navigation ("high") | `apps/mobile/src/features/run/hooks/active-run/useRunGps.ts:72-75`, `gpsConfig.ts:18-20` |
| Background task | Task `runivo-background-location`: 2 s or 3 m, fitness activity type, blue indicator on. Fixes are buffered only when the app is not active, so nothing is counted twice | `apps/mobile/src/features/run/services/locationTask.ts:152-247` |
| Accuracy gate | Live fixes worse than 30 m are dropped. The server's gate is 50 m | `packages/shared/src/services/config.ts:11`, `packages/shared/src/engine/runEngine.ts:23` |
| GPS lock | 3 consecutive good fixes. A watchdog drops lock after 10 s without a fix and the pill returns to "Finding GPS" | `apps/mobile/src/features/run/hooks/active-run/types.ts:106-108`, `autoPause.ts:21-29` |
| Outliers and drift | A jump faster than the sport's ceiling is an outlier. Three in a row re-base the track. A step shorter than the fix's own error (clamped to 2-8 m) is treated as drift and held | `apps/mobile/src/features/run/services/gpsFilter.ts:27-41` |
| Spoof checks | Android reads the `mocked` flag. iOS asks the native module `isLocationSimulated` at 20 s and every 2 minutes. The server runs its own `looksSimulated` | `useRunGps.ts:22, 40-46`, `runEngine.ts:354` |
| Auto-pause | Below 0.5 m/s for 8 s. Auto-resume when movement returns | `apps/mobile/src/features/run/hooks/active-run/types.ts:110-112`, `autoPause.ts:65-73` |
| Android service | Foreground service with the "Run in progress" notification | `app.config.ts:201-215` |
| iOS Live Activity | Distance, time, pace; updated at most every 5 s. `expo-widgets` has `widgets: []`, so there are no home-screen widgets | `apps/mobile/src/features/run/live/runLiveActivity.ts:15-47` |

If the background task cannot start, a banner says "Screen-off tracking couldn't start. Keep Runivo open until you finish." and tapping opens Settings (`useRunGps.ts:86`, `ActiveRunScreen.tsx:622-631`).

### 8.2 How the trail is drawn

- Live: the filtered fix list is drawn as a GeoJSON line with a faint glow layer and a solid line, split into separate pieces at pause gaps (`apps/mobile/src/features/run/components/ActiveRunMapView.tsx:148-160`). A start dot, an optional ghost route and a position arrow sit above your zones. The camera follows the latest point.
- After the run: the summary hero draws the route and claimed ground (`RunSummaryHero.tsx`). The saved trace for upload is simplified (Ramer-Douglas-Peucker, at least one point per 100 m, pause points kept) (`packages/shared/src/services/sync/syncPush.ts`).
- **Does the screen show the "right" GPS?** The map shows the filtered track, not raw fixes. It rejects poor fixes, so a weak signal produces gaps, not wild jumps. A "GPS locked" haptic and sound play on lock (`ActiveRunScreen.tsx:227-229`). **There is no haptic or sound when GPS is lost.** **[confirmed in code]**

### 8.3 Banners and HUD during the run (`ActiveRunScreen.tsx:473-480`)

Priority order: "Too fast. This stretch won't earn territory"; "Loop closing. Keep going to fill the zone"; "Rival territory ahead"; "Off route. Head back to the dashed line"; "Almost there. N m to go". The loop row says "Run 200 m to start claiming", "Close the loop to claim", "Loop closed" or "Strip only". Tapping the pace tile cycles average, current and climb (`RunHUD.tsx:58, 83`). There is a pill that creates a safety-share link (`:581-592`). Incoming cheers show a toast with Thank and Mute (`:594-599`).

### 8.4 Pause, finish, discard

- Pause (manual or auto) opens the same card "Paused" with Resume and "Finish run" (`:719-754`). Auto-pause is not labelled as automatic.
- Finish: under the engine minimums, "End run? You haven't gone far enough to save it. End anyway?" Otherwise "Finish run?" with distance and time (`FinishConfirmSheet.tsx:34-40`). A save failure offers Retry.
- Discard is only the X (top left) with "Discard this run?" (`:404-417`), also on Android back (`:419-423`). The pause card has no discard.
- There is **no in-app screen lock or touch lock**.
- The summary opens **before** the server confirms. A toast "Sync failed. Run saved locally, will retry when online" appears later on failure (`:315-318`).

### 8.5 If the app is killed mid-run

A checkpoint of the trace is written to AsyncStorage every 30 seconds (`apps/mobile/src/features/run/hooks/active-run/useRunCheckpoint.ts:14-42`, `runCheckpoint.ts`). On the next launch `useInterruptedRunRecovery` (mounted in the tabs, `AppNavigator.tsx:210`) offers Recover or Discard (`:105-132`). Recover saves the run locally, syncs in the background and opens the summary. It skips local streak, mission and award processing and creates no feed post. The recovery distance uses a simple 1 to 100 m per-step rule, not the live GPS filter (`:51-54`). With two interrupted runs, recovering or discarding one deletes the other's checkpoint (`recovery.ts:16, 36-38`). The checkpoint stores raw points in plain AsyncStorage under a key without the `runivo.` prefix. **[confirmed in code]**

### 8.6 Summary screen (`apps/mobile/src/features/run/screens/RunSummaryScreen.tsx`)

- **States**: spinner while loading; a failed load of a run not on this phone shows an error with retry.
- **Server confirmation**: polls the stored run every 2 s up to 15 times (about 30 s). "Confirming your ground…", then "Can't reach Runivo right now. Your ground is confirmed as soon as you're back online." A "No new ground this time" card explains zero results. Rides show "Tracked ride" (`apps/mobile/src/features/run/hooks/runSummary/useRunServerVerdict.ts:20-42`, `apps/mobile/src/features/run/components/runSummary/RunVerdictNotices.tsx:25-46`).
- **Content**: hero map and stats, name and notes row, share actions, territory tiles, splits, PACE card, charts, shoe, PaceX card (consent and Plus aware), rank card, map-visibility switch, Done.
- **Share menu** (`apps/mobile/src/features/run/hooks/runSummary/useRunShare.ts:100-111`): "Share card", "Route sticker (transparent)" and "Play the replay". Shared routes go through the map-visibility rules (`:54`).
- **Edit activity** (`apps/mobile/src/features/run/components/EditActivitySheet.tsx`): title (80), description (2000), photos, effort, private notes, audience. "Delete this activity?" removes it from history and the feed, but zones and PACE it earned stay (`:109-125`). A flagged run can be appealed ("Ask for a review") on iOS only (`:76-88`).
- **Gaps**: "Save route" is disabled (`RunSummaryScreen.tsx:247` passes `canSave={false}`) although Profile says "Save one from any activity" (`ProfileScreen.tsx:110`). The kudos count on the summary is not a button (`RunShareActions.tsx:23-26`). Calories use a speed-based formula only when a weight is on file, and the weight comes from a table nothing fills (section 24). Distances in several run messages are hard-coded kilometres.

---

## 9. Live sharing, cheers, safety link

### 9.1 Live sharing with friends

- **Default off.** `live_run_sharing_enabled` defaults to false (`002_accounts.sql:79`). Read once at run start (`startup.ts:34`). Teens cannot turn it on (`guard_minor_profile`, `014_launch_fixes.sql:775-815`), yet the toggle still shows for teens and the server rejects the write (`PrivacyScreen.tsx:180`).
- **Transport**: no realtime broadcast channels. The runner upserts one row in `live_run_positions` every 6 s (`LIVE_SHARE_INTERVAL_MS`, `apps/mobile/src/features/run/hooks/active-run/types.ts:114`). Friends subscribe to Postgres changes on that table (`packages/shared/src/services/liveRunSharing.ts:96-114`).
- **Row** (one per user): `run_id, lat, lng, updated_at, started_at, distance_m, elapsed_sec` (`004_runs.sql:86-97`).
- **Who can read it** (policy, `014_launch_fixes.sql:1646-1650`): the row is under 30 seconds old, the runner has sharing on, the two follow each other, and neither blocked the other.
- **Privacy places**: a trigger refuses to write a point inside any of the runner's private places (`014:1335-1350`).
- **After the run**: the app sets `updated_at` to 1970 on pause, finish and unmount instead of deleting the row (`liveRunSharing.ts:44-46`), so a realtime DELETE does not announce the stop. **The last latitude and longitude stay in the database** until the next run or account deletion. No scheduled job clears it. **[confirmed in code]**

### 9.2 Cheers

`send_cheer` (`004_runs.sql:626-678`) lets a friend send one of five fixed messages (go, pace, home, zone, clap) to a runner who is live.

- Checks, in one query: signed in, valid message, not yourself, the target has a position under 60 s old with sharing on, **mutual follow**, no block either way. Any failure returns `not_live`, which does not reveal which check failed.
- Limits: 30 per hour per sender, one per sender per run (`UNIQUE (run_id, from_user)`, `:218`).
- The runner receives a notification row and a push, and a realtime event on channel `run-cheers-<uid>` filtered to `to_user` (`apps/mobile/src/features/cheers/cheerService.ts:62-85`). RLS limits the row to the two people (`004:1122`). The app speaks "&lt;name&gt; cheered you on" and shows a card for 9 s (`useIncomingCheers.ts:20-44`).
- Tested: stranger cannot cheer, one per run, self-cheer, block, stale position, no direct inserts (`supabase/tests/run_cheers.test.sql`). Not tested: the 30 per hour cap, sharing off, mute.
- **Gaps**: mute is ignored, and the in-run "Mute" button is local only, so the push and banner still arrive. `cheer` has no category toggle, only the master switch. `thank_cheer` only sets a column nothing reads. **[confirmed in code]**

### 9.3 Safety link (the public `/live` page)

- `start_safety_share` (`004:714-731`): ends open shares, limits 20 per day, makes a token from two UUIDs (about 244 random bits), default expiry 12 hours.
- The app pushes a position every 15 s (`apps/mobile/src/features/run/services/safetyShare.ts:35-46`). `update_safety_share` has **no private-place check** (`004:829-845`).
- Viewing: the `safety-share` edge function (no login) calls `view_safety_share` (`002:705-720`). It returns username, sport, status, position, distance, time. No avatar. Location is hidden 30 minutes after the end.
- The page `apps/web/app/live/route.ts` proxies the function's HTML so it is served from `runivo.in`, with `no-store`, `noindex`, `no-referrer`.
- **Gaps**: `safety_shares` rows keep the last position forever (no purge). The page loads Leaflet from `unpkg.com` without an integrity hash and tiles from OpenStreetMap (`supabase/functions/safety-share/page.ts:37, 44, 46`), while the site's security policy allows neither (`apps/web/next.config.mjs:20-24`). The live map is therefore likely blocked in browsers. **[needs a live test]**: open a real `/live?t=…` link in Chrome and Safari and check the console.

---

## 10. Scoring and anti-cheat

### 10.1 What happens after you finish

```
Finish → local save (run + optimistic zone + optimistic PACE) → summary opens
       → postRunSync: upload run row (idempotent) → edge function process-run-territory
       → server verifies distance, claims/steals/defends zones, credits PACE once
       → app replaces the optimistic numbers with the server's
       → feed post, AI debrief (Plus + consent), plan tick-off, health write
```

Full step list is in section 26.

### 10.2 The edge function `supabase/functions/process-run-territory/index.ts`

- **Who can call it**: a signed-in runner (token checked with `getUser`, `:96-105`), or the Garmin webhook with the service key plus header `x-runivo-internal: device-webhook` (`:90`).
- **Input checks**: invalid points rejected (422), oversized traces (413), the run must already exist for this user and match the stored row (`consistency.ts`), `activityType` must be a string of 40 characters or fewer (`:118`).
- **Idempotent**: the `run_processing` row is the claim. A replay returns the stored result and a dead claim is taken over after 3 minutes (`:149-173`).
- **Simulation**: a phone-reported mock flag, or `looksSimulated` (60 or more points with near-constant speed, `runEngine.ts:37-38, 354`), gives a run that earns and claims nothing (`index.ts:181-201`).
- **Distance**: `verifiedDistance` walks the raw trace, drops bad fixes and teleports, and caps the total at what is possible in the recorded time. It writes `runs.verified_distance_m`, which leaderboards, missions and awards use.
- **Territory** writes happen in one transaction (`apply_run_territory`, `014:596`). PACE is credited through the ledger (section 12).
- A mismatch of more than 2 PACE between phone and server is logged in `pace_discrepancy_log` (write-only, nobody reads it).

### 10.3 Database guards on `runs`

| Guard | Rule | Code |
|---|---|---|
| `validate_run_distance` (skipped for the service role) | Cycle: distance at most duration × 22 m/s × 1.1. Foot types and treadmill: × 5.5 m/s (wheelchair 9, treadmill 6.5) × 1.1. No overlapping runs. More than 1000 m needs a trace of at least 10 points and at most 2.5 × the polyline length (treadmill exempt). **Any other activity type passes with no speed check** | `004_runs.sql:846-935` |
| `flag_run_integrity` | **teleport**: a jump of at least 250 m at 15 m/s or more (or 1000 m with no time gap). **vehicle**: more than 8 m/s over a cumulative 1 km, only for run, trail_run, trail, walk, hike (wheelchair and stroller excluded). Pause breaks are skipped. Staff decisions (`cleared`, `appealed`) stand unless the GPS changes | `014:2041-2068` |
| Protected columns | Clients cannot write `integrity_status`, `integrity_reason`, `integrity_appeal`, `verified_distance_m` | `004:517` |
| Profile stats | `protect_profile_columns` reverts client writes to totals, streak, PACE, rank, tier | `002:568-596`, `014:1160-1210` |

**Gaps.** `runs.activity_type` has no CHECK, so a client can insert `swim` with any distance (owner INSERT policy). Today that only affects profile filters and `active_days`, because leaderboards filter by type, but it is an open door if sports are added. **[confirmed in code]** The trigger `sync_profile_run_stats` (`004:733-785`) looks redundant with `increment_run_stats` and is probably neutralised by `protect_profile_columns`. **[needs a live test]**.

---

## 11. Territory

Rules live in `packages/shared/src/engine/runEngine.ts`, mirrored into `supabase/functions/_shared/runEngine.ts` by `npm run engine:sync` (CI checks it).

| Rule | Value | Code |
|---|---|---|
| Corridor strip | 12 m each side, a 24 m wide strip along the route | `runEngine.ts:43` |
| Loop fill | Closing within 100 m with a perimeter of at least 300 m fills the loop, capped at 500,000 m² | `:45-48` |
| Minimums | 200 m, 100 m², 20 clean GPS points | `:39, 49-50` |
| Speed for claiming | Stretches faster than 5.5 m/s do not claim | `:29, 469` |
| Zone sports | run, trail_run, trail, walk, hike, wheelchair, stroller. Rides do not claim | `:56` |
| Tiers | patch under 5,000 m², block under 50,000, district under 200,000, quarter under 500,000, domain above | `claim_unclaimed_area`, `014:392` |
| Freshness | Starts at 100, loses 10 per day, stale below 40 | `:59-60` |
| Steal rule | A fresh rival zone needs more than 30% overlap, a stale one any overlap. Stolen part under 50 m² is skipped | `index.ts:28`, `steal_territory_portion` `014:453` |
| Defend | Running through your own zone resets freshness to 100 | `defend_own_territories`, `014:581` |
| After a steal | The rival's remaining piece loses 20 freshness | `014:453` |
| Free account | 10 zones; at the cap you can defend but not expand | `index.ts:47` |
| Score | Sum of area × (0.5 + decayed freshness/200), recomputed nightly at 00:05 UTC | `get_territory_score`, `005_territory.sql:444`, cron `005:1035` |
| Writes | All territory writes take a global advisory lock `runivo_territory`, so territory writes are serialised across the whole platform | `014:392-614` |

**What other runners see on the map.** `get_map_polygons` returns the 500 largest zones in the view with stored (not decayed) freshness (`014:671`). Visibility is by policy `tp_read` through `zone_visible_to` (`002:731`): you always see your own; others' zones are hidden if the owner set "hide my zones from the map" or the zone lies near the owner's private place. It does not consult profile visibility or blocks beyond the join to `profiles_public`.

**Gaps.** `get_club_territory` (`002_accounts.sql:301`) has **no membership check**: any signed-in user can pass any club id and get member zone ids, areas and freshness (polygon coordinates are hidden only where `zone_visible_to` says so). **[confirmed in code]** Attack pushes are randomly suppressed for about 50% of steals as a pilot (`index.ts:389-395`); the docs promise otherwise. The friend-zone alert ignores private places (`005_territory.sql:625-653`). **[confirmed in code]**

---

## 12. PACE, ranks, missions, awards

### 12.1 Earning

Single ledger path: `credit_pace_capped(user, amount, source, key)` (`006_pace.sql:233-288`). A unique `(source, key)` makes replays pay nothing. It locks the profile, applies the weekly cap, updates balance, lifetime total, weekly total and rank.

| Source | Amount | Code |
|---|---|---|
| Distance | 2 per whole km, verified, on foot | `runEngine.ts:69` |
| New zone | 5 (one per run) | `:70` |
| Steal | 10 per rival zone with ground actually taken | `:71` |
| Streak bonus | 3, only on streak days that are multiples of 7 | `:72-73` |
| Territory event | zone PACE × (multiplier − 1), 2× in a live territory-war event | `index.ts:364-382`, `011_events.sql:423` |
| Missions | 4 to 40 each (below) | `006:360` |
| Referral | 50 each, after the invitee's first verified run of 1 km or more | `006:149-179` |

- **Weekly cap**: 100 free, 150 Plus (admin counts as Plus). Resets Monday 00:00 UTC (`runEngine.ts:74-75`).
- **Ranks** by lifetime PACE: pacer 0, strider 200, chaser 600, hunter 1,500, sovereign 4,000 (`:76`).
- Spending PACE never lowers rank or lifetime total.
- The Store is the only place PACE is spent.

### 12.2 Missions

Missions are generated on the phone each day (`packages/shared/src/services/missions.ts`, `missionStore.ts`), and the server only checks a claim by title (`claim_mission_reward`, `006:193-231`): `mission_pace_reward(title)` gives the amount, `mission_completed_today(user, title)` checks verified data for the UTC day, and the ledger key is `uid:title:UTC-date`.

- Verifiable: Morning Miles (1 km), Steady State (1.5), Calorie Crusher (2), Push Further (3), Fat Burn Zone (4), Endurance Test (5), Long Haul (8), Land Grab (1 zone), Territorial (3), Empire Builder (5), Fuel Right (5-day nutrition streak).
- Not verifiable and excluded from generation: capture_enemy, speed_run, defend_zone, steal_rival (`missions.ts:~75`).
- **"New Route" and "Chart New Ground" have a reward but no completion rule**, so they can be generated and never claimed. **[confirmed in code]**
- A claim is not tied to the three missions the app showed that day, so a runner who ran 8 km can claim every distance title once (the weekly cap is the only brake). The app builds the day in local time and the server uses UTC. **[confirmed in code]**

### 12.3 Referrals

`redeem_referral` (`006:468-487`): the redeemer's account must be under 14 days old, have no referral yet, no block, not your own code. The reward is paid after the referred runner's first 1 km verified run. The notification always says "You both got 50 PACE", even when the cap trims it (`006:172`).

### 12.4 Awards (`sync_user_awards`, `006:543-559`)

| Award | Rule |
|---|---|
| first_claim | Owns any zone |
| district_owner, quarter_owner, domain_lord | Owns a zone of that tier or higher |
| park_capture | Owns a loop-fill zone |
| city_builder | Owns at least 500,000 m² in total |
| sovereign_rank | Rank sovereign or 4,000 PACE |
| first_5k, first_10k, first_halfmarathon | A single **run-type** activity of at least 5, 10, 21 km verified |
| km_100, km_500, km_1000 | Lifetime verified km, **`run` type only** |
| monthly_100 | 100 verified km in one calendar month, `run` only |
| streak_7, streak_30 | Streak days |
| early_bird | 5 runs started before 06:00 UTC |
| first_blood, defender | Granted by the edge function after a steal or defending a stale zone (`index.ts:459-466`) |
| event_finisher | `claim_event_finish` (`006:181`) |
| sub_5, sub_4_30 | Defined but never granted by any code |

Awards count only `activity_type = 'run'`, so trail, walk and hike distance does not count, and flagged or excluded runs are not filtered (`006:510-526`). Early bird uses UTC hours. **[confirmed in code]**

### 12.5 Where PACE is shown

Store header and detail, Home (claim pill and tile), Profile (balance and rank), run summary cards, the live claim toast, missions, the weekly-PACE leaderboard tab, feed posts, awards and invite rows.

---

## 13. PACE Store

### 13.1 Screens (`apps/mobile/src/features/store/`)

- **Browse** (`apps/mobile/src/features/store/screens/PACEStoreScreen.tsx`): balance card ("To spend", weekly progress "N of cap this week · resets Monday", "Saving for…"), brand challenges strip, category chips (shown only when more than one category exists), a "Featured" first reward (just list order), tiles. There is no search or sort.
- **Detail** (`RewardDetailScreen.tsx`): offer hero, lock banner when blocked, cost vs "You have", description, expiry, "You need N more PACE" with "Save for this", then "Redeem for N PACE" with an alert "This can't be undone." (`:101-110`).
- **After redeeming**: a haptic, the balance updates, "Your code" in large type with a button labelled Copy that **opens the share sheet** (`:94-98, 206-216`), "How to use it" (max 4 steps), Directions, "Mark as used".
- **My rewards** (`MyRewardsScreen.tsx`): status pills: Ready to use, "Code on its way" (email within 24 hours), "Being checked" ("up to 48 hours"), Used, Expired, "Refunded".
- **Lock reasons** (`lockState.ts:22-51`): Runivo Plus, "Reach &lt;rank&gt; to unlock", "Unlocks after 3 runs and 14 days", sold out, ended, coming soon, "Starts &lt;date&gt;", "Run in this city to unlock".
- **Empty state**: "No rewards in your area yet". Only one reward is seeded and it is hidden (`007_store.sql:965`). Nothing shows until Studio creates rewards.

### 13.2 Redeem flow

```
Reward detail → redeemReward (rewardService.ts:20) → edge function redeem-reward
 → RPC redeem_reward (service role only, 007_store.sql:467-540)
     lock reward row → lock profile row → reward_block_reason(...)
     take a code (pool: oldest free reward_codes row, FOR UPDATE SKIP LOCKED; static: static_code)
     stock −1 → debit pace_balance (lifetime and weekly totals untouched)
     insert pace_redemptions → trigger may hold it → insert reward_events (no user id)
 → function reads review_status; if held, withholds the code ("within 48 hours")
```

`reward_block_reason` checks in order (`014:1792-1858`): reward exists and available, partner live, start and end dates, country, **city** (a scored run starting in a store city in the last 30 days, `runner_recent_cities`, `004:607-624`), already redeemed (also `UNIQUE(user_id, reward_id)`), Plus-only, minimum rank, **new account** (under 14 days or under 3 runs), stock, empty pool, balance.

**Held redemptions.** `trg_hold_risky_redemption` holds a redemption when the user has a flagged or appealed run in the last 30 days (`redemption_risk_reason`, `007:542`). `review_redemption(id, approve)` releases the code or refunds PACE; `fraud_review_queue()` lists them. **No Studio screen or API calls either of them** (grep of `apps`, `packages`, `supabase/functions`, `docs`: only the SQL test and a comment). The app promises a decision "within 48 hours". **[confirmed in code]**

### 13.3 Partners and Studio

- Public form `/partners` posts to `apps/web/app/api/partners/apply/route.ts`, which calls `submit_partner_application` (service role only; 3 per email per day, `014:2008-2011`).
- Studio tabs: Partners (approve, reject, AI fit screening), PACE Store (rewards and CSV code pools, max 20,000 codes per upload), Challenges, Reports (`partner_monthly_report`), Campaigns. Every change is logged in `admin_actions` except reward reordering (section 28).
- `partner_monthly_report` counts raw redeem events, including ones later held or refunded. The correct count function `billable_redemptions` is used only in a test, so the "fee per redeemed code" can be over-counted. **[confirmed in code]**

### 13.4 What the Store is connected to

Runs (PACE source, 14-day/3-run gate, city eligibility, risk hold) → missions and referrals (PACE) → territory (zone PACE; sponsored-challenge metric "zones") → profile (rank gates, `last_known_location` fallback for city) → notifications (hourly 18:00 reward nudges, cap and rank-up pushes, Studio campaigns) → subscriptions (Plus-only rewards, 100 vs 150 cap) → Studio (rewards, partners, reports) → website (partner form).

### 13.5 Store problems

- **`static_code` is readable.** The reward row includes `static_code`, and the policy `rewards_public_read` lets any signed-in or anonymous caller select non-hidden rows of live partners (`007:896`, `014:1904`). No column revoke exists, and the app's fallback runs `select('*')` on the table (`apps/mobile/src/features/store/hooks/usePACEStore.ts:62-67`). **[confirmed in code]**; confirm with a live query. Pool codes are safe (`reward_codes` shows only your own assigned code, `007:886`).
- **My rewards card tap opens a blank page**: it navigates with only `rewardId` (`MyRewardsScreen.tsx:75`) while the detail screen needs the full reward (`RewardDetailScreen.tsx:45, 56-64`). **[confirmed in code]**
- **A failed load looks like "no rewards"** (`usePACEStore.ts:98-99`).
- The sponsored-challenge reward path skips the new-account gate, risk hold, stock and event logging (`claim_sponsored_reward`).
- City reward visibility and redeemability differ: the catalogue uses your device point, redeem needs a recent run there (`007:739` vs `014:1825`). The reward-nudge job ignores cities and partner status (`007:648`).
- Reward codes held by a deleted user return to the pool (section 3.2).
- Dead objects: `promotions` table, `events.pace_bonus`, `pace_discrepancy_log`, `apply_pace_adjustment`, `mission_progress`, `reward_view_keys` (grows with no cleanup).

---

## 14. Leaderboards

- **Screen**: `apps/mobile/src/features/leaderboard/screens/LeaderboardScreen.tsx`. Metric tabs Territory, Distance, PACE; a filter sheet with timeframe (week, month, all time) and scope (Global, National, Following, My clubs, Near you, Neighbourhood). Podium for the top 3, a sticky "You" bar below rank 3.
- **How a user reaches it: nobody can.** No `navigate('Leaderboard')` exists. Only the deep link and a notification route reach it (`linkingConfig.ts:27`, `notificationRoutes.ts:30`). **[confirmed in code]**
- **Data**: `get_leaderboard`, `get_local_leaderboard`, `get_circle_leaderboard`, `get_my_leaderboard_rank` (`005_territory.sql`). Distance uses verified distance of on-foot runs with integrity `ok` or `cleared` and not excluded (`:545-560`). PACE uses the ledger. Territory uses area claimed in the period or the stored score for all time.
- **Privacy**: respects `hide_from_leaderboards`. It ignores profile visibility and age, and blocks (only the circle board removes blocked users), so a teen appears on boards unless they opt out (`005:535-542`). **[confirmed in code]**
- Tested: `supabase/tests/leaderboards.test.sql`, `local_boards.test.sql`, `my_rewards_circle_boards.test.sql`.


---

## 15. Clubs

### 15.1 Data (`supabase/migrations/010_clubs.sql`)

| Table | Purpose |
|---|---|
| `clubs` | `name` unique, `join_policy` `open` or `invite_only`, `member_count`, `total_km`, https-only avatar and banner URLs (`:87-100`) |
| `club_members` | Role `owner`, `admin` or `member`; primary key (club, user) (`:57-62`) |
| `club_join_requests` | `UNIQUE(club_id, user_id)`, so one row per runner per club (`:39, 135`) |
| `club_bans`, `club_locations`, `club_activity`, `club_invites` | Bans, home point, activity feed (only `joined` is ever written), invite codes |
| `lobbies`, `lobby_messages` | The real club chat. One lobby per club (unique index `:714`) |
| `club_message_reports`, `club_messages` | Chat reports; `club_messages` is a legacy chat table no client uses |

Storage bucket `club-media` is public for reading, 5 MB, jpeg, png, webp. Only club owners and admins can write or list (`can_edit_club_media`, `010:200, 833-839`). Files are stored as `<clubId>/avatar.<ext>` or `banner.<ext>` (`apps/mobile/src/features/clubs/services/clubService.ts:49-58`).

### 15.2 Create, join, request

- **Create**: any signed-in user, no cap, no Plus gate, no rate limit (`010:819`; `a_rate_limit` is not on `clubs`, `014:1724-1729`). The trigger forces `member_count` to 0 and copies the owner's approximate home point, and a word filter checks name and description (`010:229, 353, 733`). The app inserts the creator with role **admin**, not owner (`clubService.ts:175-179`). Limits: name 3 to 30, description 100 on the create form but 280 on the admin tab; the database has no length checks.
- **Join an open club**: the app inserts a member row. The policy requires role `member` and `join_policy = 'open'` (`014:1553-1556`). Banned users are refused by a trigger (`010:739`). No member cap exists.
- **Request to join an invite-only club**: inserts a request (10 per hour, `014:1726`). The club **owner** (not admins) gets a push (`014:1264-1281`). A moderator accepts through `accept_club_join_request` (`010:170`) or rejects by a direct update. **Neither accepting nor rejecting notifies the requester.**
- **Duplicate request** after a past rejection violates the unique key. The app treats it as success and shows "Request sent", while nobody sees a new request (`clubService.ts:117-126`). **[confirmed in code]**
- **Invite links**: `get_club_invite` gives **any member** the club's single code (`014:1225`); `join_club_with_invite` (`:1244`) joins and clears a pending request. There is no rotation, expiry or revoke. Links: `runivo://club/<id>?invite=<code>` and `https://runivo.in/club/<id>?invite=<code>` (`clubService.ts:500-503`).

### 15.3 Roles and moderation

- Only `release_owned_clubs` ever writes role `owner` (`014:271`). There is no promote, demote or ownership transfer (the comment on `prevent_orphaned_club`, `010:844`, says "transfer isn't built"). In practice the creator is the only admin. If they delete their account, the longest-standing member becomes `owner`, but the Admin tab shows only for `admin` (`apps/mobile/src/features/clubs/utils/clubDetailFormatters.ts:44-52`), so the heir cannot reach it. **[confirmed in code]**
- `remove_club_member` (`010:527`): moderators remove members and ban them. The owner cannot be removed; only the owner can remove an admin. `unban_club_member` exists but no screen calls it.
- Chat messages can be reported (`report_club_message`, `010:558`: members only, 10 per day, reasons spam, harassment, inappropriate, other) and deleted by the author or a moderator (`:396`). There is no automatic hide for chat (comments auto-hide at 3 reports).
- An owner can leave by deleting their own member row through the direct policy (`010:811`), because the creator's row has role `admin` and `prevent_orphaned_club` only guards role `owner`. **[confirmed in code]**

### 15.4 Chat

See section 20.4.

### 15.5 Screens and states (`apps/mobile/src/features/clubs/`)

- **List** (`apps/mobile/src/features/clubs/screens/ClubScreen.tsx`): "My clubs" and "Rankings". Empty: "No pack to run with yet. Join a club below, find more in Rankings, or create your own." Rankings: podium, search toggle, "Nobody's claimed the board yet." The hook has a search state the screen never sets (`useClubs.ts:17, 125-131`).
- **Join button wording differs by place**: "Join" / "Request" / "Requested" (list), "Join" / "Ask" / "Asked" (onboarding), "Join &lt;name&gt;" / "Ask to join" (detail banner). On the detail page a requested user sees only an alert, with no pending state (`useClubJoin.ts:47-49`). A banned user gets the specific message only via invite links (`:46`). The "Joined" pill on Rankings **leaves the club** when tapped, after a confirmation (`ClubRankRow.tsx:67-74`).
- **Detail tabs**: Home, Chat, Members, Board, plus Admin for admins (the Activity tab exists in code but is not in the tab list). Non-members still see the Chat tab and input.
- **Admin tab** (`ClubAdminTab.tsx`): picture and cover, description (280), reported messages, join requests, and "Delete club" for owners. It cannot rename the club, change the join policy, change roles, or show bans.
- **Near you and war**: `clubs_near` clamps radius to 1 to 50 km, rounds points to about 110 m (`010:314`). `club_war` compares this week's area (Monday to Monday UTC) with the most contested rival club; there is no cron, result row, reward or notification (`010:245`).
- Club `total_km` is never updated by any code, so club cards always show 0 km and the club tier ladder is stuck on "Local". **[confirmed in code]**

### 15.6 Visibility and security

| Who | Can read |
|---|---|
| **Anyone, including signed-out callers** | All `clubs`, **all `club_members` rows with roles for every club including invite-only**, all `lobbies` (`010:801, 815, 823`: `USING (true)`) **[confirmed in code]** |
| Any signed-in user | Club events (`get_club_events` has no membership check) and club zones (`get_club_territory`, section 11) |
| Members only | Chat, activity, club posts |
| Moderators | Bans, reports, join requests |

`delete_club` (`010:366`) notifies members, deletes upcoming events, the lobby, and the club; members, messages, requests and bans cascade. Neither it nor account deletion removes `club-media` files.

---

## 16. Events and group challenges

### 16.1 How events work (`supabase/migrations/011_events.sql`, `apps/mobile/src/features/events/`)

- **Who can host**: the insert policy allows hosting when `effective_tier` is premium or admin (`011:535-539`). While subscriptions are off, every signed-in user counts as Plus, so **everyone can host**. The policy restricts only `source = 'hosted'`. It does **not** restrict event type, club, radius, end time, participant count, `pace_bonus` or `xp_multiplier`. There is no rate limit.
- **Types**: territory-war, king-of-hill, survival, brand-challenge, community, race, community-run, challenge (`:51`). Only `territory-war` has behaviour (double zone PACE). The rest are labels. King of the Hill shows a "Coming Soon" alert (`useEvents.ts:75-78`).
- **Self-hosted double PACE** **[confirmed in code]**: any user can insert a `territory-war` event with no club, any location, a radius up to 5,000 m and any end time. `territory_event_multiplier` (`011:423`) then doubles zone PACE for everyone whose first GPS point and client-supplied timestamp fall inside it. Only the weekly cap limits the effect.
- **Territory hour** (`create_territory_event`, `011:241`): club moderators only, 30 to 180 minutes, radius 200 to 5,000 m. The text promises double PACE for zones claimed in the area, but the code tests only the run's first GPS point and timestamp.

### 16.2 UI states (the part users ask about: booking)

There are **two different Events layouts**.

| | Embedded in the Groups tab (what a normal user sees) | Standalone Events route |
|---|---|---|
| Sections | "Club runs this week" (up to 8) and "Races near you" (up to 6) | Segments Upcoming, Going, Past |
| Filters | None | "Near me" (50 km), Host chip |
| Past events | Not reachable | Yes |

Source: `apps/mobile/src/features/events/screens/EventsScreen.tsx:359-450`.

| Event kind | Card button | Detail sheet button |
|---|---|---|
| Hosted | "RSVP" / "Going" (`EventCard.tsx:68`) | "Join Event" / "Joined"; tapping Joined asks "Leave this event? You can join again any time." (`EventsScreen.tsx:236-238`) |
| Curated race | "Register on organiser site" | "Register" with an external-link icon |
| King of the Hill | RSVP | Alert "Coming Soon" |

**What changes when you RSVP.** The pill flips and the participant count moves immediately (optimistic). A failure reverts both **silently** (`useEvents.ts:80-102`). The sheet closes (`EventsScreen.tsx:228, 231`). There is **no toast, no confirmation, no automatic reminder, no capacity, no waitlist**. "Remind me the evening before" is a manual button that schedules a local notification at 19:00 the evening before or 2 hours before (`eventCalendar.ts:36-68`); if permission is denied or the event is too close it shows "No reminder set". "Add to calendar" opens the system sheet. The only server event notification is the cancellation message (`011:156`).

**Other detail actions** (`apps/mobile/src/features/events/components/EventExtras.tsx`): pace-group chips (joined users only; a failure is ignored, `:93`), attendee faces and "N here · M going" while live, "I'm here" check-in from 1 hour before to the end within 300 m (`check_in_event`, `011:168`; denied permission or offline fails silently, `:62, 67`), results after the event and "Get your finisher badge". Cancel is for the poster or club admin before the start, with a confirmation that everyone going is told.

**Create an event** (`CreateEventScreen.tsx`, `apps/mobile/src/features/events/hooks/useCreateEvent.ts`): name (3+), kind, day (next 21 days), start time, meeting point (2+), "use where I am now" (on by default), distance, optional sport and pace groups, details (500). On success the screen only goes back. **The event list does not refetch**, and no confirmation is shown (`CreateEventScreen.tsx:26`, `useEvents.ts:51`).

### 16.3 Results and finishers

`event_result` (`011:284`) includes a run if it started between 45 minutes before the start and the end, began within 1,000 m, is not excluded, and the viewer can see it. It does **not** filter by integrity status, sport or a minimum distance. `claim_event_finish` grants the `event_finisher` award but no PACE.

### 16.4 Group challenges

- Created with `create_group_challenge` (`011:208`): 1 to 19 invitees the creator **follows** (not mutual), no block. Title 1 to 60 characters, metric distance, zones or active days, target up to 10,000, window up to 92 days. Limit 5 per hour (`014:1729`). Each invitee gets an **urgent** push that bypasses quiet hours and the daily limit.
- **The title is not run through the word filter** (the filter triggers are listed at `003:337`, `008:893`, `010:731-733`, `011:493`, `014:228-247`; none covers `group_challenges`), yet it appears in other people's push text. **[confirmed in code]**
- Progress is computed live (`group_challenge_progress`, `011:332`). Distance counts every non-excluded run in the window, including rides and flagged runs. There is no winner, no completion notification and no reward. Invited (not yet accepted) members' progress is visible to the group.
- UI (`apps/mobile/src/features/challenges/`): an invited user on the detail page sees only "Join challenge", with no decline there (`ChallengeDetailScreen.tsx:46-50`); a failed join is silent; if the challenge is not in the loaded list the detail shows a spinner forever (`:24-28`). There is no leave, cancel or invite-more action.

---

## 17. Races and training plans

### 17.1 Races (`supabase/migrations/013_races.sql`)

Tables `races` (approved, pending, rejected, cancelled; curated or runner), `race_distances`, `race_entries`. 18 curated Indian races are seeded (`:320-356`), and three of them (29 Nov 2026) are already past. `search_races` shows approved races and your own pending ones. `add_runner_race` needs a name of 3 to 80 characters, a future date within 730 days, 1 to 100 km, an https URL, 5 per day, and creates a pending race (no word filter on the name). `enter_race` stores a `visibility` that nothing reads. `review_runner_race` checks admin inside but no Studio path calls it (the Races tab approves via the Studio API instead, `apps/web/app/api/admin/races`).

### 17.2 Plan engine and storage

- Plans are built by pure code, not by the AI (`packages/shared/src/engine/training.ts`). Plan data v2 is stored in `training_plans.plan_data` (owner-only row-level security, `012_training.sql:96-107, 401`), with a copy on the phone (`runivo.activePlan.v2`).
- `buildPlan` needs 3 to 5 run days including the long-run day, a 5K time of 12 to 60 minutes, and a minimum number of weeks (5K 4, 10K 6, half 8, marathon 12). Weekly growth is capped at 10% (6% when cautious), every fourth week is lighter, then a taper. Goal times are capped at 95% of the predicted time (`training.ts:263-390`).
- Edits: move a session within its week, skip, "Not feeling 100%?" (ease the week, or rest 3 or 7 days), race-date change (rebuild), end the plan, and the weekly check-in (`planReview.ts`, proposes ease or keep). PaceX can propose a single session or a plan change; the runner taps Apply and can Undo (section 18.5).
- Sessions are ticked off automatically when a run covers at least half the planned distance on the same or adjacent day (`matchRun`). A faster run speeds up later paces by 2 to 5% (`updatePacesFromRun`).
- Targets: today's planned session is the daily target. This week's planned distance is the weekly target while a plan runs (`packages/shared/src/engine/weeklyTarget.ts`); your own weekly goal is used without a plan. The weekly goal is not shown on Home (the sheet is unreachable, section 5), only in Profile and Settings.
- Gaps: `advance_training_plan_week` only handles old-format plans, so v2 completion happens on the phone (`planService.ts:92-96`). Plan edits made offline are not retried (`savePlan` ignores the server response, `planService.ts:90-97`), though the UI says "we'll sync the change". `createPlan` is not atomic, and nothing prevents two active plans. **[confirmed in code]**

---

## 18. PaceX (the AI coach)

### 18.1 Request pipeline (`supabase/functions/ai-coach/index.ts`)

1. Authenticate the bearer token with `getUser` (`:38`, `supabase/functions/ai-coach/lib/authAndRateLimit.ts:16-23`).
2. Validate the body: allowed feature names, message at most 4,000 characters, goal 500, run id 64 (`supabase/functions/ai-coach/lib/requestValidation.ts:9-16`).
3. For `coach_chat` only, a **fixed red-flag check** runs first (chest pain, breathing, faints, "severe or sharp pain", numbness, eating-disorder phrases). On a match the user's message and a fixed safe reply are stored and returned with no AI call and no charge (`:51-55`, `supabase/functions/ai-coach/lib/redFlags.ts:10-25`). It has no self-harm patterns, is English only and is not applied to other features.
4. Gates: Plus (402) and AI consent (403) (`authAndRateLimit.ts:34-40`). While subscriptions are off everyone counts as Plus.
5. Spend: `ai_reserve_spend` takes a per-user lock and reserves $0.02. Daily cap $0.60 and chat cap $0.45 over a rolling 24 hours (`012_training.sql:173-202`, `authAndRateLimit.ts:49-54`). If the limit check errors it fails closed (503).
6. Build context, call Anthropic, store the result, release the reservation in a `finally`.

Model: `claude-sonnet-4-6` by default (`ANTHROPIC_MODEL`), Haiku 4.5 only for `food_scan` (`supabase/functions/ai-coach/lib/anthropicClient.ts:9-10`). 45-second timeout, one retry. Cost is logged at Sonnet rates even for Haiku.

### 18.2 What PaceX knows (`supabase/functions/ai-coach/lib/contextBuilder.ts:31-88`, read with the service role)

Runs from the last 90 days (distance, time, pace, heart rate, cadence, elevation, calories), territory zones (area, freshness), profile fields (rank, PACE, subscription tier, goal, experience level, weekly frequency, usual distance, recent 5K, tone, age range, race, run days, long-run day, niggles, "returning from a break", health baseline only with health consent), nutrition profile and the last 14 days of logs, the nearest joined event, up to 5 shoes, the active plan and last 8 weeks of consistency. GPS routes, name and email are not read. HRV is selected but never put in a prompt.

### 18.3 Features

| Feature | Trigger in the app | Output | Stored | Notes |
|---|---|---|---|---|
| `coach_chat` | Coach screen | Text, may end with a session card or plan-change card | `coach_messages` | Last 12 messages as history, 800 tokens |
| `post_run` | Automatic after sync, the run summary card, a capability chip | Praise, analysis, suggestion, recovery | `ai_cache` (one slot per user), plus an automatic chat message | Skips runs under 500 m; retried up to 4 times if the run is not uploaded yet |
| `weekly_brief` | Fetched on every Coach screen open, shown on tap | Headline, 3 insights, tip | `ai_cache` | Cache key ignores upcoming-session changes |
| `habit_tracking` | Capability chip | 4 labelled sections | `coach_messages` | |
| `nutrition_insights`, `food_scan` | None reachable (nutrition tracker is off) | | | The client parser for nutrition is broken (`coachService.ts:139-146`) |
| `pace_intelligence`, `territory_strategy` | **No caller** | | | `territory_strategy` is never metered |
| `quick_prompts` | Coach screen | Up to 4 chips from ranked signals (no AI call) | | Still runs gates and the full context build |
| `training_plan`, `adapt_plan` | Retired | HTTP 410 | | They used to overwrite a runner's real plan |

A model reply that is not valid JSON is cached as the real answer with the generic fallback text, so it sticks until the inputs change (`postRun.ts:107-118`, `weeklyBrief.ts:92-103`).

### 18.4 Consent, safety, privacy

- **Consent**: stored server-side in `profiles.ai_consent_at`, with a local copy. The server refuses AI calls without it. The card names Anthropic and lists run stats, goal, experience, age range, weight if added, imported health data if on, typed messages, and foot photos. It does **not** list injury niggles, nutrition data, race name and city, plan, territory and PACE stats, shoe names or cadence and elevation, all of which are sent (`AiConsentCard.tsx:34-52` vs `contextFormat.ts`). There is no version column, so a copy change cannot force re-consent. Withdrawal sets the column to null and does not delete `coach_messages` or `ai_cache`; there is no way to clear chat history.
- **Minors**: no gate. A user who chose "under 18" can consent and use PaceX, and `age_range` is sent to Anthropic.
- **Safety text**: every prompt carries guardrails (no diagnosis, no extreme diets, refer to a doctor or physio for pain). The "not medical advice" note shows on the Coach start dock and the plan screen only.
- **Dates**: the server's "today" is UTC (`planCompliance.ts:52`, `prompts.ts:147`). For India between midnight and 05:30 IST the coach thinks it is the previous day.
- **Chat history bug**: the app loads the **oldest** 50 messages (`apps/mobile/src/features/coach/services/coachService.ts:175-182`), so after 50 messages new replies disappear on reload. **[confirmed in code]**

### 18.5 Session and plan-change cards

- A reply may end with `<session>{…}</session>` (one run for one day) or `<plan_change>{…}</plan_change>`. Both are parsed and strictly validated on the phone, and malformed blocks are dropped (`packages/shared/src/engine/coachSession.ts`, `planChanges.ts`). The AI cannot edit the plan: it can only name one of four actions (ease the week, rest 1 to 14 days, skip one session, move one session) and the app previews exactly what would change.
- "Add to my plan" replaces a planned session on that date and keeps done or skipped ones (`planService.ts:171-187`). Apply and Undo of plan changes record the previous state and restore only sessions that are still in the changed state (`planChanges.ts:190-201`).
- Server context lists upcoming sessions with ids and this week's planned km so the AI can reference them (`planCompliance.ts`).

### 18.6 How PaceX is reflected across the app

Home plan card, run setup ("follow today's session"), live run (step following, pace band, voice cues, haptics), run summary ("planned vs actual", automatic tick-off, AI debrief), notifications (day-before local reminders), Profile and Settings (weekly target from the plan), watch export (Apple Watch and Garmin), and the territory loop suggestion. PaceX does **not** send push notifications and has no deep link (`notificationRoutes.ts` has no `/coach`).

---

## 19. Feed, posts, kudos, comments

### 19.1 Posts

- **Types**: `run`, `conquest`, `attack`, `milestone` (`apps/mobile/src/features/social/types.ts:1`). There is **no photo-only post and no manual composer.**
  - Run posts are created automatically after every finished activity (`apps/mobile/src/features/run/hooks/activeRunScreen/finishRunSync.ts` is unused; the live copy is inline in `ActiveRunScreen.tsx:296-365`, which calls `createFeedPost`, `packages/shared/src/services/sync/syncFeed.ts`). A trigger overwrites distance, duration, pace, sport, PACE and zones with the server's stored values (`008_social.sql:262-310`).
  - Milestone posts come from `postTierMilestone`; conquest and attack posts are inserted by `process-run-territory` (`index.ts:397-425`). Clients cannot insert those (`008:269`).
- **Table `feed_posts`** (`008:21-50`): stats, counters (`likes`, `comment_count`), zone fields, `title`, `content`, `photo_paths text[]`, `visibility`, `map_hidden`, `route_points jsonb`.
- **Visibility**: the author's `default_activity_visibility`, changeable per activity (`update_activity`). Reading goes through `i_can_view_post` (`014:1637`), which combines the post's visibility, the author's profile visibility and blocks.
- **Route privacy on the server**: `blur_feed_post_route` trims points within 200 to 1,600 m of the start and end, rounds to 4 decimals, drops points in private places, and empties the route for "hide all" (`004:548-557`).
- **Photos**: private `feed` bucket, 10 MB, path `<uid>/<runId>/<random>.<ext>`, at most 6 per activity (`008:605-630`). Readable by the owner or anyone who can see the post (`014:1653-1658`). Links are signed for one hour and cached. **Deleting a post or an activity does not delete the files**; they remain until account deletion (`feedService.deletePost`, `delete_activity` `008:233-243`). **[confirmed in code]**
- **Failure offline**: the post insert is attempted once, right after the sync. An offline finish loses it, nothing retries, and there is no unique key on the run to make a retry safe (`syncFeed.ts:41`, grep of `008` indexes). **[confirmed in code]**

### 19.2 What a post shows, and what a tap does

- **The card** (`apps/mobile/src/features/social/components/FeedPostCard.tsx`): header with avatar, name, time, sport, visibility chip, "with X" and rank chip; title and description; photo strip; stat blocks (distance, pace, time, PACE or zones); route hero; "Start and end hidden" chip; kudos, comment and share buttons; a liker stack. Steal cards show area and "Take it back". Milestones show a tier chip.
- **There is no post detail screen.** The card body is not tappable. Avatar and name open the profile. The comment icon opens the comments sheet. The kebab opens the actions sheet (share, delete your own, report, mute, block). Splits, a live map, and a photo viewer exist only on the run summary, not on the feed. **[confirmed in code]**
- The "Start and end hidden" chip is hard-coded on every post with a route, whatever the author's setting (`FeedPostCard.tsx:~345`), and stats are hard-coded in km and "/km" (`:346-347`).

### 19.3 Kudos

- Kudos is `feed_post_likes` (primary key `(post_id, user_id)`), toggled through `toggle_like` (`008:704-730`), which also adjusts `feed_posts.likes` by hand. Direct inserts are revoked (`014:1327`). The old `kudos` table is unused.
- Only people who can see the post and are not blocked can like (`refuse_blocked_interaction`, `003:176-187`). Suspended users are **not** blocked from liking and there is no rate limit.
- UI: a heart with the label "Kudos", optimistic toggle, count turns red, a failure silently restores. A stack of up to 3 likers shows. There is no full likers list (`get_post_likers` returns up to 3 by default).
- The author's notification groups likes within 24 hours while unread ("X and N others gave kudos"). After reading, a new like starts a new push. Like-and-unlike cycling re-pushes each time (no limiter).
- **`feed_post_likes` is readable by anyone** (`008:939`, `USING (true)`), including likes on followers-only posts and by minors. **[confirmed in code]**

### 19.4 Comments

`add_comment` (`014:936-948`), 1 to 500 characters in the database, 280 in the app sheet. Rate limit 60 per hour. Word filter, ban check and block check apply. Three distinct reporters auto-hide a comment (`003:220-262`). A **post owner cannot delete or hide others' comments** on their own post (only the author's delete policy exists, `008:927`). There is no edit and no replies. The sheet has no retry on load failure (`CommentSheet.tsx:147`). The owner gets a push with the first 140 characters.

---

## 20. Follow, block, mute, friends, chat

### 20.1 Follow and unfollow

| Action | Mechanism | Result |
|---|---|---|
| Follow, unfollow | `set_follow(target, follow)` (`014:990-1043`) | Public profile: instant follow. Followers-only: a request (30 per hour). Private ("Only me"): nothing happens. Unfollow deletes the follow and any request. A block raises "blocked" |
| Accept, decline | `respond_follow_request` (`014:1062-1085`) | Accepting inserts the follower and notifies them |
| Remove follower | `remove_follower` (`014:1087-1096`) | The follower is not told |
| Counters | `sync_follow_counts` (`008:666-679`) | May be silently reverted for client follows by `protect_profile_columns` **[needs a live test]**: follow someone and check `follower_count` |

Client direct inserts into `followers` are allowed only for public profiles (`014:983-985`). The follow graph is readable only for edges where both profiles are viewable (`014:960, 1641`).

**Leaks.** `set_follow` raises "blocked" when either side blocked the other, so a blocked user can detect it. The return values 'none', 'requested' and 'following' reveal a target's visibility to anyone calling the function. `search_runners` (2 or more characters, 50 rows) has no rate limit and returns followers-only profiles including minors to every signed-in user (`014:1118-1136`). Follow-request pushes have no dedupe and no per-recipient cap, so about 30 pushes an hour can target one person (`014:1034`).

### 20.2 Block and mute

- `block_user` (`003:100-115`) inserts the block, deletes follows both ways and clears pending requests. Blocks are enforced in post and profile visibility, comments, chat, live positions, cheers, referrals and follow. They are **not** applied to leaderboards or club rosters and "clubs near you".
- `mute_user` hides a runner from feed, search, suggestions, leaderboard circles and event participants (`hidden_user_ids`, `003:129-136`). It does **not** affect notifications, comments, cheers or chat.

### 20.3 Friends

There is no friends table. "Friend" means **mutual follow**, used for live sharing and cheers. Group-challenge invites need only a one-way follow by the creator.

### 20.4 Chat

**There is no friend-to-friend messaging.** The profile screen says so: "Message removed until messaging actually ships" (`apps/mobile/src/features/profile/screens/UserProfileScreen.tsx:214`). The only user chat is the club chat.

| Aspect | Behaviour |
|---|---|
| Room | One lobby per club, created on first use (`clubService.ts:213-235`) |
| Send | Insert into `lobby_messages`. Needs `auth.uid() = user_id` and current club membership (`can_use_lobby`, `010:218-231`, policy `:831`). Ex-members cannot post (`club_chat_access.test.sql`) |
| Triggers before insert | Ban check and word filter (`010:727, 731`) |
| Realtime | Postgres changes on `lobby_messages` for the lobby, channel `lobby-<id>` (`lobbyChatService.ts:58-97`) |
| History | Latest 60, no "load older" (`lobbyChatService.ts:18-24`) |
| Blocks | Hidden both ways by policy (`014:1651-1652`) and again in the app. **Mutes are not applied** |
| Report and delete | See section 15.3 |
| Media | None. Text only |
| Limits | App 500 characters. **No database length check and no rate limit** |
| Push, unread counts | None |

Gaps: any user can create unlimited club-less lobbies whose names are readable by everyone (`010:823, 825`); the legacy `club_messages` table has no ban, filter or block triggers (`010:769-783`); a stale send error stays on screen after a later success (`useLobbyChat.ts:60-61`); no timestamps are rendered (`ChatBubble.tsx:25-36`).

---

## 21. Notifications

### 21.1 How a notification is made and delivered

```
producer → INSERT notifications → (nudges first pass queue_notification: quiet hours, daily limit, dedupe)
 → AFTER INSERT trigger notify_push_on_notification (SECURITY DEFINER, 014:288-327)
     reads Vault secrets edge_function_url + service_role_key; returns silently if unset
 → pg_net HTTP POST (async, no retry) → edge function send-push-notification
     bearer must equal the service key (constant time); clamps title 120 / body 500 / url 300
     checks profiles.notifications_enabled, then one category toggle
 → Expo push (expo_push_tokens) and web push (push_subscriptions, dead code: no service worker)
 → device tap → notificationHandler → resolveNotificationRoute (strict allow-list)
```

Producers are DB triggers, SECURITY DEFINER functions, the hourly cron (`notifications-hourly`, minute 2, `009:673`, re-applied `015:82`), the edge functions with the service role, and Studio campaigns. **Clients cannot insert notifications** (policy and grant removed, `014:1731-1732`).

### 21.2 Rules that apply to all types

- 26 types are allowed (`009_notifications.sql:72`).
- `queue_notification` (`009:203-239`): non-urgent messages are **dropped, not deferred**, in quiet hours (default 22:00 to 07:00, the user's timezone) or after the daily limit (default 3); urgent ones skip both. Dedupe on `(user_id, dedupe_key)`.
- **Social notifications skip all of this**: kudos, comments, follows, follow requests, cheers, club-join requests, event cancellations and zone attacks are direct inserts. They ignore quiet hours and the daily limit, and have no category toggle, only the master switch (`supabase/functions/send-push-notification/index.ts:186-201`).
- Toggle map: `run_reminders_enabled` (run_reminder, streak_risk), `territory_alerts_enabled` (zone types), `announce_achievements_enabled` (achievement, rank_up, pace_cap, pace_cap_near), `offers_enabled` (campaign, new_event), `weekly_summary_enabled`. Defaults on except `offers_enabled` and `friend_zone_alerts` (`002:58-114`).

### 21.3 Trigger matrix

| Type | Created by | When | Recipient | Copy | Routes to |
|---|---|---|---|---|---|
| follow | Trigger on `followers` (`014:1692`) | Any new follow, including an accepted request | The followed | "&lt;name&gt; started following you" | profile |
| follow (request) | `set_follow` (`014:1034`) | Request on a followers-only profile | Target | "&lt;name&gt; asked to follow you" | profile |
| follow (accepted) | `respond_follow_request` (`014:1074`) | Owner accepts | Requester | "&lt;name&gt; accepted your follow request" | profile |
| kudos | Trigger on `feed_post_likes` (`008:511-549`) | Like by someone else | Post owner | "&lt;name&gt; gave kudos on your run" (grouped within 24 h) | feed post |
| comment | Trigger (`008:459-485`) | New comment | Post owner | "&lt;name&gt; commented on your run" + first 140 characters | feed post |
| cheer | `send_cheer` (`004:667`) | Friend cheers a live runner | The runner | "&lt;name&gt; cheered you on" | run |
| challenge | `create_group_challenge` (`011:232`) | Invited | Invitee (urgent) | "&lt;name&gt; challenged you: &lt;title&gt;" | challenge |
| club_join | Trigger (`014:1264`) | Pending request | Club owner only | "&lt;name&gt; wants to join &lt;club&gt;" | club |
| system | `delete_club` (`010:380`) | Club closed | Members | "&lt;club&gt; was closed" | clubs |
| event_reminder | `cancel_event` (`011:155`) | Cancel before start | Participants | "&lt;event&gt; is cancelled" | events |
| zone_attacked | `process-run-territory` (`:433-441`) | A rival steals your zone (push suppressed on about 50%, pilot) | Victim | "Your territory is under attack" | map |
| zone_fading | Hourly job (`009:436`) | 08:00 local, zones about to go stale | Owner | "A zone fades tomorrow" | map |
| territory_claimed (friend) | Trigger (`005:625-653`) | A followed user claims a zone within 300 m of yours | Followers with `friend_zone_alerts` | "&lt;name&gt; just claimed a zone next to yours" | map |
| streak_risk | Hourly job (`009:345-377`) | UTC hour 17 to 21 and local hour 9 to 21, streak 3 or more | Runner | "Your N-day streak ends in H hours" | run |
| run_reminder | Hourly job (`009:315`) | 18:00 local after 3 quiet days | Runner | "Your streets miss you" | run |
| weekly_summary | Hourly job (`009:404`) | Monday 08:00 local | Runner | "Your week in review" | history |
| pace_cap, pace_cap_near, rank_up | Trigger (`006:414-446`) | 100%, 80% of cap, rank rises | Runner | "Weekly PACE cap reached", "You're a &lt;rank&gt; now" | store, profile |
| achievement | `process-run-territory` (`:477-486`) | New award | Runner | "Achievement unlocked" | profile |
| referral | Trigger (`006:170`) | Referred user's first verified run | Referrer | "&lt;name&gt; finished their first run" | store |
| campaign | Studio or SQL (`009:257`), reward nudges (`007:648`) | Scheduled, or 18:00 local for expiring rewards | Users with `offers_enabled` | Campaign text | any allowed route |
| Plan reminder | **Local only** (`sessionReminders.ts:20-50`) | Day before each session, default 18:00, next 14 days | Device | "Tomorrow: &lt;session&gt;" | training |
| Event reminder | **Local only**, user-initiated (`eventCalendar.ts:36-68`) | 19:00 the evening before or 2 hours before | Device | "Tomorrow: &lt;event&gt;" | events |

**What does not trigger a notification:** the AI post-run debrief, the safety-share link (the user shares it themselves), a club join being accepted or rejected, a comment being hidden, a follow request being declined, and a new event.

**Defined but never created:** `territory_lost` (the Home rival alert reads it, so it can never show), `territory_captured`, `new_event`, `club_invite`, `mission_complete`, `streak`, and `event_reminder` except on cancellation. Accepting a follow request sends the acceptor a second "started following you". Zone fading counts a zone for 24 hours only once per day.

### 21.4 Bugs

- **`streak_risk` can never fire east of about UTC+4**, including India: the UTC 17 to 21 window is intersected with local 09 to 21 (`009:354, 363`). 17:02 UTC is 22:32 IST. The streak is also counted on UTC days. **[confirmed in code]**
- Quiet-hour and daily-limit drops are not retried, and several generators run in a single local hour, so a blocked slot is lost for that day.
- The settings copy and onboarding promise "Never between 10 pm and 7 am", but follows, kudos, comments, cheers and challenges ignore it.
- The prime sheet says "Mission resets every morning at 6 AM" and "Weekly summary every Sunday". The server sends it Monday 08:00 (`NotificationPrimeSheet.tsx:11-14` vs `009:418`).

### 21.5 Security of notifications

- **Defended**: no client insert; the edge function checks the service key in constant time (`supabase/functions/_shared/auth.ts:10-28`); tokens are owner-only (`009:576-578`); the same token can belong to only one account (`009:117-127`); token rows cascade on deletion; the sign-out path deletes the device token first (`settingsService.ts:90-91`); tap routing is a strict allow-list with UUID checks (`notificationRoutes.ts:38-71`).
- **Weak**: the push trigger silently does nothing if the Vault secrets are unset; no retry and no Expo receipts; one HTTP call per notification (a large campaign or club delete fans out one call per row); the profile lookup fails open; a failed offline sign-out leaves the old account's token active on that phone; the foreground handler always shows a banner with sound, even mid-run; no retention or purge of the inbox (the app shows the latest 50).
- **Lock-screen privacy**: push text contains other users' usernames, the first 140 characters of comments, challenge titles, club and event names, weekly totals, reward brands and "a zone next to yours". No coordinates or routes. Title and body pass through Expo's servers. There is no "hide previews" mode for minors.
- **Abuse**: follow-request flooding, like cycling and unfiltered challenge titles on urgent pushes (section 20.1, 16.4); the friend-zone alert reveals proximity and cannot be opted out of by the claimer; mute does not silence notifications.
- **Email digest**: sent to users with push off, on by default, link is a `runivo://` custom scheme, no unsubscribe header, and the function has **no scheduler** in the repo (`supabase/functions/weekly-digest/index.ts:1-6`). It excludes Apple private-relay addresses.

---

## 22. Sharing, downloads, stories

### 22.1 What exists

| Output | How | Code |
|---|---|---|
| **Run share card**, 1080 × 1920 PNG | SVG built on the phone, rendered to PNG, saved in the cache, opened in the share sheet | `apps/mobile/src/features/run/hooks/runSummary/useRunShare.ts:77-97`, `runCard.ts` |
| **Route sticker, no background**, 1080 × 1350 PNG | SVG with **no background rectangle**, white route with a dark halo, stats, start and end dots | `useRunShare.ts:57-75`, `storyCardGenerator.ts:22-63` |
| Profile card and story variant, Year in Runivo, zone card | Same pipeline | `ShareProfileScreen.tsx:97-110`, `YearInRunivoScreen.tsx:43` |
| Feed post share | Same pipeline, text fallback | `FeedPostCard.tsx:219-224` |
| **GPX, CSV and GeoJSON of your data** | Settings, Privacy, "Export my data". Local data only; bulk, not per run | `exportService.ts:39-47`, `packages/shared/src/services/exportData.ts` |
| **Replay** | On-screen animation of the route (10× speed, scrubber), no recording | `RunReplayScreen.tsx` |

The share card and sticker apply your map-visibility rules (trim radius, hide-all, private places) through `visibleRoute` (`useRunShare.ts:54`, `mapVisibility.ts:42`). The replay uses the full route because it stays on the phone.

**"Just the track we ran, no background".** The sticker is built to be transparent. Whether the PNG keeps its alpha channel on iOS and Android is not tested in the repo (no tests for `buildRouteStickerSvg`). **[needs a live test]**: share the sticker to Messages or a notes app and look for a transparent edge.

### 22.2 What is not built

- **No MP4 or video of the trail.** None of expo-video, ffmpeg, react-native-skia, view-shot, MediaLibrary or CameraRoll is in any `package.json`, and no code mentions video export. The replay is on screen only. **[confirmed in code]**
- **No FIT, TCX, or single-run GPX export.** `export-workout` sends a planned training session to Garmin, the opposite direction.
- **No "save to camera roll".** Saving relies on the iOS share sheet's "Save Image" (the photo-library-add permission string exists for that). `PostRunActions.tsx` has hidden "Save image" and "Save route" buttons (`RunSummaryScreen.tsx:244-248` passes neither). Android has no media permission and no save path.
- Share files (`route_<runId>.png`, `runivo-<year>.png`, exports) are written to the cache and never deleted. Calories on the card use a different formula from the Health write.

### 22.3 Stories

**Runivo has no stories feature.** The `stories` table was created in `008_social.sql` and dropped in `014_launch_fixes.sql:1307`. No client code reads or writes one. A private `stories` bucket (5 MB, png/jpeg/webp) and its four owner-only policies still exist (`008:1063-1066, 989-995`) only so `delete-account` can clean it (`supabase/functions/delete-account/index.ts:12`). There is no expiry job, viewers list, replies, archive or "past stories".

What the app calls a "story" is only a 9:16 share image for Instagram, produced by the "Story" and "Sticker" buttons (`RunShareActions.tsx:33-36`). To see past activity, use History, which opens any past run's summary, from which you can share again. Authors can delete an activity or a feed post.

---


## 23. Sports

### 23.1 What exists versus what a runner can pick

| List | Contents | Code |
|---|---|---|
| Mobile `ActivityType` | 21 ids: run, jog, sprint, walk, hike, trail_run, trail, cycle, interval, tempo, fartlek, race, cross_country, stair_climb, hiit, strength, swim, wheelchair, ski, long_run, stroller | `apps/mobile/src/features/run/types.ts:1-4` |
| Shared `ActivityType` | 7 ids: run, walk, cycle, hike, trail, interval, long_run | `packages/shared/src/types/game.ts:3` (the two lists disagree) |
| `ACTIVITIES` metadata | 20 entries | `apps/mobile/src/features/run/constants/activities.ts:27-51` |
| **Selectable** (`SPORTS`) | run, trail_run, walk, hike, cycle ("Ride") | `activities.ts:79-85` |
| Behind "More" (`MORE_SPORTS`) | wheelchair, stroller | `activities.ts:88-93` |
| Manual only | treadmill (`LogTreadmillScreen.tsx:46`; not in either `ActivityType` union) | |

So a runner can record **7 GPS sports plus a hand-logged treadmill run**. The website says "Seven sports, plus the treadmill" (`apps/web/content/features.ts:55`) and a test blocks claims such as "20+ sports" (`apps/web/lib/content/integrity.test.ts:98`). The other 13 defined ids (jog, sprint, trail, interval, tempo, fartlek, race, cross_country, long_run, stair_climb, hiit, strength, swim, ski) are not reachable in the app.

### 23.2 Why only these

From the code comments and docs (there is no document that says "we won't do swimming"):
- Runivo is a **running and territory game**. On-foot sports play the territory game. A ride is recorded with speed but "plays no part in the game" because "a bike covers ground 3-4x faster, which would let riders sweep the map" (`packages/shared/src/engine/runEngine.ts:51-55`, `activities.ts:60-65`).
- The database enforces speed limits only for rides and foot sports, "so that adding a cycling type later fails loudly in review rather than silently rejecting rides" (`004_runs.sql:868-873`).
- The record sheet's sport list was kept short and consistent so summaries never fall back to "Run" (`activities.ts:16-26`).
- Swimming, gym and yoga have no usable phone GPS, so the "verified distance" and anti-cheat design does not fit them.

### 23.3 How each sport behaves today

| Sport | Selectable | GPS | Zones | PACE | Distance verified | Leaderboard | km awards | Profile totals | Health write | Health or watch import |
|---|---|---|---|---|---|---|---|---|---|---|
| run | yes | yes | yes | yes | yes | yes | **yes (only type counted)** | yes | running | Apple/Android baseline; Garmin |
| trail_run | yes | yes | yes | yes | yes | yes | no | yes | **running** | Garmin "trail" |
| walk | yes | yes | yes | yes | yes | yes | no | yes | walking | Garmin |
| hike | yes | yes | yes | yes | yes | yes | no | yes | hiking | Garmin |
| wheelchair | yes (More) | yes | yes | yes | yes (DB 9 m/s, engine 7.5) | yes | no | via edge function only | **running** | none |
| stroller | yes (More) | yes | yes | yes | yes | yes | no | via edge function only | **running** | none |
| cycle | yes | yes | **no** | **no** | yes (22 m/s) | **no** | no | no | cycling | Garmin |
| treadmill | manual | no | no | no | no (6.5 m/s cap, never scored) | no | no | no | skipped | Android baseline reads it |
| swim, ski, hiit, strength, others | no | – | no | no | **DB: no speed check** | no | no | no | defaults to **running** | dropped by the watch webhook |

Sources: `runEngine.ts:56, 379-393`, `004_runs.sql:733-785, 846-935`, `005_territory.sql:427-440, 545-560`, `006_pace.sql:510-526`, `apps/mobile/src/shared/services/health/store.ios.ts:9-16`, `store.android.ts:31-38`, `supabase/functions/device-webhook/track.ts:11-19`.

**Inconsistencies found** (all **[confirmed in code]**):
- Wheelchair: DB allows 9 m/s, the engine treats it as a foot sport at 7.5 m/s, and the "vehicle" integrity test skips wheelchair and stroller.
- Profile totals and streak skip wheelchair, stroller and treadmill in the database trigger, while the edge function does count the full foot list, and the website claims the treadmill "counts towards distance and goals" (`features.ts:59`). Goals are computed locally, so that claim holds only for goals.
- Calories use one speed-based formula for every sport (`apps/mobile/src/features/run/utils/runSummaryFormatters.ts:116-121`) and two different formulas exist (the share card and the Health write).
- Profile filter groups anything that is not cycle, walk or hike under "Run" (`profileStats.ts:22-27`), so a swim would show under Run.
- Health writes default to **running** for trail run, wheelchair and stroller, which puts incorrect workout types into Apple Health and Health Connect (`store.ios.ts:14`, `store.android.ts:36`).
- Voice cues, feed card and share cards use km only; ride speed shows on the summary but not on the feed card.

### 23.4 Adding swimming, gym, yoga, rowing, skiing

**The core problem.** The code has a binary model: on foot (plays the game) versus everything else (ride ceiling of 22 m/s, no game). It has no per-sport table of limits.

**Files and objects that change for any new sport** (full list):
1. Types: `apps/mobile/src/features/run/types.ts:1-4` and `packages/shared/src/types/game.ts:3` (unify them first).
2. App constants and UI: `activities.ts`, `SportSheet.tsx`, `lastSport.ts`, `profileStats.ts`, `SportPicker.tsx`, `sportGoals.ts`, `FeedPostCard.tsx`, `runSummaryFormatters.ts` (calories), `voiceCues.ts`, plan matching (`planService.ts`), personal records (`personalRecords.ts:12`), GPX export (`exportData.ts:11`), safety-share verbs (`supabase/functions/safety-share/page.ts:17`).
3. Engine: `runEngine.ts` (replace `isOnFoot` and the 7.5/22 split with a per-sport capability record), then `npm run engine:sync` and update the tests `claimEngine.test.ts`, `runEngine.test.ts`, `integrity.test.ts`.
4. Database: a new numbered migration with `CREATE OR REPLACE` for `validate_run_distance`, `run_integrity_reason`, `sync_profile_run_stats` and each leaderboard, award and sponsored-progress function that lists sports, plus a `CHECK (activity_type IN (...))` on `runs` and `feed_posts`. Add SQL tests (`more_sports.test.sql`, `verified_distance.test.sql`, `leaderboards.test.sql`, `v1_integrity.test.sql`, `function_privileges.test.sql`).
5. Edge functions: `supabase/functions/process-run-territory/index.ts:118, 208, 255, 510`, `supabase/functions/device-webhook/track.ts`.
6. Health: explicit mappings in `store.ios.ts` and `store.android.ts`, new read and write permissions, Play Console health declarations and the App Store rule on requesting only needed types.
7. Website claims: `apps/web/app/page.tsx`, `apps/web/content/features.ts`, `docs/WEBSITE_CLAIMS.md` and the integrity test.

**GPS fit** (partly from general knowledge **[general knowledge]**): outdoor rowing and paddling work with GPS at 2 to 6 m/s; skiing peaks above the 22 m/s ride ceiling and needs its own table and lift detection; open-water swimming needs a wearable; pool swimming, gym, yoga, Pilates, HIIT and indoor cycling have no GPS and fit only the manual-log pattern of the treadmill.

**Strava** supports 50+ activity types including swim, rowing, kayaking, skiing, weights and yoga, with manual entries flagged **[general knowledge]**.

**Risks**: anti-cheat (today any unknown type passes the speed check, and a direct insert of `swim` with any distance is accepted), leaderboards (one global distance metric), territory fairness (keep new sports out of the game), health review and permissions, and honest calorie claims.

**Recommended phases.**
1. Hygiene, no new sport: one `ActivityType` union, a CHECK constraint, a per-sport capability table in the engine, make `validate_run_distance` reject unknown types, fix explicit health mappings.
2. Manual or duration-only: gym, yoga, HIIT and Pilates through the treadmill-style log with a `manual` flag, no PACE, no boards, no calories without a real weight.
3. GPS water and snow, tracked only: rowing and kayak, then ski with its own limits and separate tabs.
4. Wearable-sourced swims through the Garmin webhook and health-store swim types.
5. Optional sport-scoped boards. Keep zones and PACE on foot only.

### 23.5 The "variables" (engine and live-run constants)

| Name | Value | Meaning | Code |
|---|---|---|---|
| `GPS_ACCURACY_THRESHOLD_M` | 50 | Server accuracy cutoff | `runEngine.ts:23` |
| `GPS_LIVE_ACCURACY_THRESHOLD_M` | 30 | Stricter live cutoff | `packages/shared/src/services/config.ts:11` |
| `MAX_SEGMENT_SPEED_MS` | 7.5 | Foot jump ceiling | `runEngine.ts:25` |
| `MAX_RIDE_SEGMENT_SPEED_MS` | 22 | Ride ceiling | `:27` |
| `MAX_TERRITORY_SPEED_MS` | 5.5 | Faster stretches do not claim | `:29` |
| `PAUSE_BREAK_M` | 50 | Resume farther than this splits the trail | `:35` |
| `SIM_MIN_POINTS` / `SIM_MAX_SPEED_CV` | 60 / 0.03 | Fake-GPS heuristic | `:37-38` |
| `MIN_GPS_POINTS` | 20 | Clean fixes to claim | `:39` |
| `CORRIDOR_HALF_WIDTH_M` | 12 | 24 m strip | `:43` |
| Loop close / min perimeter / max area | 100 m / 300 m / 500,000 m² | Loop rules | `:45-48` |
| Min distance / area | 200 m / 100 m² | Zone minimums | `:49-50` |
| Freshness decay / stale at | 10 per day / 40 | Zone aging | `:59-60` |
| `PACE_PER_KM`, new zone, steal | 2, 5, 10 | PACE amounts | `:69-71` |
| Streak bonus | 3 every 7 days | | `:72-73` |
| Weekly cap | 100 free, 150 Plus | | `:74-75` |
| Rank thresholds | 0, 200, 600, 1500, 4000 | pacer to sovereign | `:76` |
| `LIVE_SHARE_INTERVAL_MS` | 6000 | Live position period | `apps/mobile/src/features/run/hooks/active-run/types.ts:114` |
| GPS lock points / stale | 3 / 10 s | Lock rules | `types.ts:106-108` |
| Auto-pause speed / delay | 0.5 m/s / 8 s | | `types.ts:110-112` |
| Outliers before re-base | 3 | | `gpsFilter.ts:29` |
| Steal overlap threshold | 0.30 | | `supabase/functions/process-run-territory/index.ts:28` |
| Stale claim timeout | 180 s | Dead worker | `index.ts:33` |
| Free zone cap | 10 | | `index.ts:47` |
| AI caps | $0.60 day, $0.45 chat, $0.02 reserve | | `supabase/functions/ai-coach/lib/authAndRateLimit.ts:49-54` |
| Safety link | 12 h expiry, location hidden 30 min after end | | `002:705-719` |

The SQL lists of "foot sports" are copies of `TERRITORY_ACTIVITIES`, and they have already drifted (`sync_profile_run_stats`, `sync_user_awards` and `run_integrity_reason` use shorter lists than the leaderboards).

---

## 24. Health, devices, nutrition

### 24.1 Apple Health and Health Connect

- **iOS**: HealthKit with workout type read and share only. Usage strings and the privacy manifest entry are in `apps/mobile/app.config.ts:130-137`. Read is `running` workouts only, used for the 90-day baseline at onboarding (`HealthStep.tsx:50`). Write sends each finished run after the Health connection row exists (`writeRunToHealth`). It writes nothing when consent cannot be confirmed, skips treadmill, and omits energy when there is no weight.
- **Android (uncommitted)**: Health Connect read and write of exercise sessions and distance, write of active calories (`apps/mobile/src/shared/services/health/store.android.ts:20-26`, `app.config.ts:166-172`). `017_health_connect.sql` allows the source `health_connect`.
- **Onboarding import** stores a summary only: runs, total km, average weekly km, runs per week, longest, average pace, days (`002_accounts.sql:855`, `onboardingService.ts:122-124`). Individual workouts are not stored. Withdrawing consent clears the summary by trigger (`002:217-227, 773`).
- The privacy page says withdrawal "deletes what we imported", while the app alert says "delete the workouts we imported". What is deleted is the 90-day summary. **[doc mismatch]**

### 24.2 Garmin, COROS, Polar

`device-oauth` (Garmin OAuth 1.0a; COROS and Polar OAuth 2) stores tokens in `device_connections.secrets`, which clients cannot read (`002:898-914`). `device-webhook` accepts Garmin only, verified by an HMAC-SHA1 of the body, and fails closed without the secret (`index.ts:258-268`). COROS and Polar return 501. `FEATURES.WATCH_OAUTH = false` hides the connect UI, but onboarding still shows the rows (`WatchStep.tsx:13-17`).

**The webhook cannot create runs.** Its insert uses columns `source` and `synced`, omits the required `avg_pace` and sends `gps_points: null` into a required column (`supabase/functions/device-webhook/index.ts:184-203` vs `004_runs.sql:50-80`), and the error is swallowed. **[confirmed in code]**

### 24.3 Nutrition and food scan

Parked (`NUTRITION_TRACKER = false`, module in `_archived/nutrition`). Server tables remain (`nutrition_logs`, `nutrition_profiles`, `weight_logs`, `012_training.sql:50-93`). **Calories on the run summary and the Health write need a weight from `nutrition_profiles`, which only the parked feature writes**, while onboarding stores weight elsewhere. So the summary calories are blank and the Home calculation falls back to 70 kg (`runSummaryService.ts:118`, `dashboardService.ts:65-72`). **[confirmed in code]** The AI `food_scan` and `nutrition_insights` features have no live caller.

---

## 25. Subscriptions and paywall

- **One switch in three places**, all currently off: the app `SUBSCRIPTIONS_ENABLED = false` (`packages/shared/src/engine/entitlements.ts:25`), the database `app_settings.subscriptions_enabled = 'false'` (`001_base.sql:94`, read by `effective_tier`, `002:249-258`), and the edge secret `SUBSCRIPTIONS_ENABLED` (`supabase/functions/_shared/subscriptions.ts:7-12`). While off, **everyone counts as Plus everywhere**: cap 150, no zone limit, Plus-only rewards, PaceX, hosting events. They must be flipped together at launch.
- **Tier** is `profiles.subscription_tier` (`free | premium | admin`), not client-writable. A nightly job at 03:17 UTC downgrades premium accounts expired for more than 3 days (`002:260-273`).
- **RevenueCat**: the app logs in with the Supabase UUID (`purchaseService.ts:82, 104`); products `runivo_plus_monthly` and `runivo_plus_annual`, entitlement `runivo_plus`. `configureRevenueCat` still runs after sign-in while subscriptions are off (`AppNavigator.tsx:289-293`). Keys are empty strings in `eas.json`.
- **Webhook** `rc-webhook`: static bearer `RC_WEBHOOK_SECRET`, constant-time check, stale-event guard, never changes `admin`. It imports an old Deno std and unpinned `esm.sh` supabase-js (`:24-25`).
- **Paywall** (`apps/mobile/src/features/subscription/screens/SubscriptionScreen.tsx`): free vs Plus table, store-provided prices only, a retry state, restore, legal links on the same screen. Paywall moments: zone limit, PACE cap, debrief (`entitlements.ts:119`).
- **Copy problems** [doc mismatch]: "Always free: … the PACE store" vs plus-only rewards; "Terrain and satellite maps come with Plus" for styles that do not exist; a 7-day trial shown regardless of the App Store product; the restore message mentions "Apple ID" on Android.
- **Apple 3.1.x**: purchases only via StoreKit through RevenueCat, price before the buy button, auto-renew text, Terms and Privacy, Restore, manage-subscription link. The privacy manifest declares purchase history even though v1 ships without purchases (an over-declaration).

---

## 26. Offline data and sync

### 26.1 What is stored on the phone

SQLite `runivo.db` via `expo-sqlite`, **not encrypted** (`useSQLCipher: false`, `app.config.ts:195-199`). Schema version in `PRAGMA user_version`, one baseline migration (`packages/shared/src/services/localDbMigrations.ts`).

| Table | Synced to the server? |
|---|---|
| `runs` (JSON, with full GPS trace) | Yes. Local-only parts: server result, shoe, mocked flag |
| `player` | Partly (profile push and pull; PACE, streak, rank are server-owned) |
| `territories` | Pulled only |
| `saved_routes` | Yes |
| `settings` (key `app`, key `player_profile`) | Ten account settings mirror to `profiles` |
| `shoes` | **Local only** (photo uploaded to `user-media/<uid>/shoes/`) |
| `missions`, `mission_runs` | **Local only** |
| `nutrition_profile`, `nutrition_log`, `weight_logs` | Code exists, nothing writes it |
| `bg_gps_buffer`, `bg_gps_meta` | Device only |
| `pending_actions` | **Dead.** Created and wiped, never used |

AsyncStorage keys include `runivo-auth` (encrypted session), `runivo.ageGate.under13At`, `runivo.onboardingVariant`, `runivo.onboardingDraft.<uid>`, `runivo.pendingInviteCode`, `runivo.activePlan.v2`, `runivo.planChanges.<planId>`, `runivo.weekCheckIn.*`, health-connected flags, and `run_checkpoint_<runId>`. The secure store holds only the session key. Cache files for shared images and exports are never deleted.

Signing out wipes runs, zones, missions, shoes, weight logs, plan cache, GPS buffer and checkpoints (`settingsService.ts:115-122`). It does **not** remove the onboarding draft, health flags or invite code, and a session that ended without sign-out does not clear the GPS buffer or checkpoints (`localOwner.ts:22-38`). Shoes and missions are lost on reinstall because they never leave the device.

### 26.2 The sync engine (`packages/shared/src/services/sync*.ts`, `sync/*.ts`)

- Local first, no queue table: what still needs sending is derived from `runs.synced` and `serverProcessed`.
- Triggers: `initialSync` at sign-in; `postRunSync` after a finish; `pushUnsyncedRuns` on foreground (throttled to once a minute) and before sign-out.
- Run upload is idempotent (`upsert … ignoreDuplicates`, skipped if already synced). Scoring is idempotent server-side (`run_processing`).
- Pulls never overwrite unsynced local state.
- Retry: 3 attempts with 1 s and 2 s backoff for run upload and profile push only. Everything else waits for the next trigger.
- Errors go to `captureHandledError` (Sentry in production, throttled and scrubbed); several paths still use only `console.warn` (saved routes, nutrition, feed post, onboarding answers).
- `initialSync` hides failures (`Promise.allSettled` with no report). `pullTerritories` is capped at 2,000 rows with no paging.

### 26.3 The post-run pipeline

```
Finish tap → useActiveRun.finishRun → stop watchers, merge buffered fixes
 → endRunSession: optimistic zone + PACE + streak + missions; saveRun synced:false; savePlayer
 → clear crash checkpoint → navigate to RunSummary (opens immediately with local numbers)
 → background: geocode last fix; postRunSync:
     pushUnsyncedRuns (retry ×3): upload trace (simplified) → upsert run → process-run-territory
        → applyServerScore (replace optimistic PACE/zone) → AI debrief (Plus + consent, fire and forget) → milestone post
     pushSavedRoutes → pushProfile (retry ×3) → pullProfile, pullRuns, pullTerritories → pushNutritionLogs
 → toast on failure; recordRunAgainstPlan; analytics; createFeedPost (once)
Summary hooks: poll for server verdict (2 s × 15); write to Health once
```

Source: `ActiveRunScreen.tsx:269-365`, `useActiveRun.ts`, `packages/shared/src/services/sync/syncFlows.ts`.

Gaps: a dead duplicate of this pipeline (`finishRunSync.ts`) is never imported; the feed post is not retried; the AI debrief may be requested twice (automatic and from the summary card) without confirmation that the function caches per run; stale comments about which code writes profile totals.

---

## 27. Safety and moderation

- **Report**: posts (one tap, no reason picker), comments (30 reports a day, auto-hide at 3 distinct reporters), club chat messages, clubs, events, runners (reasons spam, harassment, impersonation, cheating, inappropriate, other; 5 a day). Tables `post_reports`, `content_reports`, `user_reports`, `club_message_reports`.
- **Block** (two-way) and **mute** (one-way, feed only): section 20.
- **Word filter**: whole-word match with leetspeak folding on usernames, display names, bios, post titles and text, comments, chat, club and event text (`014:228-247`). The seed list is 21 words with no hate-speech terms (`supabase/seed/blocked_terms.sql`); re-running it re-adds `dick`, which a migration removed on purpose (`014:1399`). Not covered: `group_challenges.title`, `events.location_name`, `organizer`, `clubs.badge_emoji`, race names, lobby names.
- **Bans** (`user_bans`): block posting, commenting and chat only. A banned user can still run, hold zones, redeem rewards, join clubs, create clubs, events and challenges.
- **Studio moderation** (`apps/web/app/api/admin/moderation/route.ts`): queue across comments, clubs, events, posts, runners, club messages (500 rows per table, no notice if more). Actions: dismiss, remove, remove and suspend.
- **What Studio cannot do** [confirmed in code]: unban (SQL only), restore auto-hidden comments (SQL only), review photos or avatars (no image tool; `docs/MODERATION.md:34` admits no automatic image review), suspend an event author (`CONTENT.event.author` is null), review held redemptions, remove a waitlist row. Removal hard-deletes content and the cascade deletes the reports, and the audit log records only the source and id.
- **24-hour promise**: the terms say "usually within 24 hours" (`apps/web/app/terms/page.tsx:58`). It is a manual process with no on-call or SLA tooling in the repo, and the support mailbox and a second admin are manual preconditions (`docs/MODERATION.md:28-29`).
- **Studio AI triage** sends reported user text to Anthropic with no user consent (`apps/web/app/api/admin/moderation/triage/route.ts:17-33`), while the privacy policy says Anthropic is used only for PaceX and Foot scan with consent.

---

## 28. Studio (admin) and the public website

### 28.1 Studio

- **Who is admin**: `profiles.subscription_tier = 'admin'`, granted by hand in SQL (`apps/web/lib/server/adminServer.ts:36-37`, instructions in `apps/web/app/admin/page.tsx:7-15`). Every `/api/admin/*` route calls `requireAdmin`: validates the bearer token with the service client, then checks the tier (`:30-39`), returns `no-store`, and logs to `admin_actions` through `logAction` (`:57-71`).
- **Sign-in**: email and password on a public `/admin` page, with the session in the browser's localStorage. No MFA, no captcha, no step-up. The page's own gate is client-side (`apps/web/app/admin/page.tsx:68-73`); the API is the real gate.
- **Tabs (14)**: Overview, Website (PostHog numbers), People (every account's email, phone, username, tier, city, banned, confirmed, last sign-in, runs), Activity (audit log), Moderation, Races, Partners, PACE Store, Challenges, Reports, Campaigns, Events, Waitlist, Broadcasts.
- **Audit gaps**: not logged are campaign edits, reward reordering, broadcast test sends, browsing People or Waitlist, and Website reads. People export is logged.
- **AI helpers** (`apps/web/lib/admin/ai.ts`): Anthropic with a 25 s timeout for email or push drafts, moderation triage, partner screening and the daily digest note. Advisory only. No spend cap, admin-only.
- **Broadcasts** (`016_broadcasts.sql`, `apps/web/lib/email/broadcast.ts`): to the waitlist only, via Resend segments (full-access `RESEND_ADMIN_KEY`). Drafts only are editable; sending fires on the first call with no server-side confirmation, and the draft-to-syncing step is not atomic. Unsubscribe is Resend's link.
- **Daily digest**: Vercel cron `30 2 * * *` (08:00 IST) calls `/api/cron/admin-digest` with `CRON_SECRET` (`vercel.json`). It does not count held redemptions, and without `CRON_SECRET` it is permanently 401.

### 28.2 The public site (`apps/web`)

Routes: home (scroll story, FAQ with JSON-LD), 7 feature pages, 3 calculators (browser-only maths), 12 guides plus RSS, glossary, 7 city guides, partners, support, privacy, terms, `/invite`, `/club/[id]`, `/r/[id]` (these three are `noindex` landing pages for deep links), `/live` (safety-share proxy), `/reset-password`, `/admin`, sitemap, robots, one OG image per page. **There is no `/delete-account` route on this branch**, although `docs/PLAY_CHECKLIST.md:54, 59` marks it done (it exists on local `main`, commit `2ff8571`). `apps/web/app/api/waitlist` and `partners/apply` are the only public write endpoints.

- **SEO**: a single page registry drives the sitemap, OG images and metadata (`apps/web/lib/seo/pages.ts`); the sitemap and canonical use `https://www.runivo.in`; `Organization` and `WebSite` JSON-LD. `APP_LIVE = false` keeps the buttons at "Join the waitlist" and omits the app JSON-LD. No `security.txt`, no `/security` page (both return 404).
- **Waitlist**: honeypot field, same-origin check (passes when no `Origin` header), per-IP limiter held in memory per server instance (6 per 10 minutes), a database cap of 300 new rows per hour (`015_studio.sql:456`). A repeat email returns `alreadyJoined` (an email-existence oracle, accepted in the code comment). A new address triggers a welcome email to that address with no double opt-in. The plain-text email says "You can unsubscribe anytime" but the HTML has no unsubscribe link, no `List-Unsubscribe` header and no route. The waitlist table has no delete or unsubscribe path. It stores email, city, source, platform, campaign, medium, referrer host and time, and the privacy page lists only email, city and time.
- **Analytics**: PostHog starts on every non-auth page with no consent banner, no opt-out and no mention in the privacy policy, which describes only in-app PostHog. Sentry too. The attribution uses `sessionStorage` (no cookie).
- **Partners form**: stores company, contact name, email, website (website only normalised). Capped at 3 per email per day in the database.
- **Claims check**: the numbers on the site (2 PACE per km, 5/10 per zone, ranks, 24 m strip, 100 m loop, freshness) match the engine constants. The site makes no claim about Android, Garmin or nutrition, and "free at launch" wording is used (`docs/WEBSITE_CLAIMS.md`; the doc cites a test file that does not exist, `apps/web/lib/content.test.ts`). The waitlist success message says "Check your inbox for a confirmation", but the email is sent only if `RESEND_API_KEY` and `WAITLIST_FROM` are set.

---


## 29. Security model

### 29.1 Layers

| Layer | What protects it |
|---|---|
| Identity | Supabase Auth (passwords hashed by the service, one-time codes, Apple and Google). The app never sees a password hash |
| Database | Row-level security on every table; `SECURITY DEFINER` functions with a fixed `search_path`; privileged functions revoked from clients; protected columns reverted by triggers |
| Server logic | Edge functions check the caller themselves; scoring is recomputed on the server from the raw trace |
| Transport | HTTPS only; HSTS with preload on the website |
| Secrets | Service-role key and API secrets only in edge functions and Next server routes |
| Device | Session encrypted with a Keychain/Keystore key; no secrets in the bundle except public keys |

### 29.2 Database rules

- Defaults: the first migration grants all privileges on tables, sequences and functions to `anon`, `authenticated` and `service_role` (`001_base.sql:24-29`). `014_launch_fixes.sql` then revokes write, truncate, trigger and references from `anon` on all tables (`:1516-1519`), revokes execute from `PUBLIC` and `anon` on every `SECURITY DEFINER` function except `city_runner_count` (`:1750-1756`), and makes new functions private by default (`:1749`). `supabase/tests/live_db_fixes.test.sql:25-27` asserts that anonymous callers can run no `SECURITY DEFINER` function other than `city_runner_count`.
- The house rule is that privileged functions end with `REVOKE ALL … FROM PUBLIC, anon, authenticated` and grant only to the needed role. `scripts/lint-migrations.mjs` enforces `SET search_path` and a REVOKE for migrations 14 onward. `supabase/tests/function_privileges.test.sql` lists 25 server-only functions that clients must not run, and `audit_function_privileges.sql` lists what clients can run.
- Every table has row-level security on. Tables with no client policy (server only): `blocked_terms`, `content_reports`, `user_bans`, `user_reports`, `run_processing`, `zone_events`, `pace_discrepancy_log`, `partners`, `redemption_holds`, `reward_events`, `reward_view_keys`, `notification_campaigns`, `club_invites`, `rate_events`, `waitlist`, `admin_actions`, `broadcasts`, `group_challenges`, `group_challenge_members`.
- **Readable by anyone (`USING (true)`) [confirmed in code]**: `app_settings`, `clubs`, `club_members`, `lobbies`, `events`, `feed_post_likes`, `promotions`, `store_cities`, and the `user-media` storage bucket for reading and listing (`004_runs.sql:1154`). `pace_store_rewards` (including `static_code`) is readable by anyone for rows that are not hidden and whose partner is live (`007:896`, `014:1904`). Public saved routes include their GPS points (`004:1138`). The anonymous role can also call a few harmless invoker functions, among them `nearby_events`, which returns active events.
- **Protected columns**: a client write to subscription tier, PACE, rank, totals, streak, follower counts, integrity and verified distance is silently reverted (`002:568-596`, `014:1160-1210`, `004:517`). A client insert into `profiles` is reset to safe defaults (`014:2166-2203`).
- **Admin**: `subscription_tier = 'admin'` is the only admin flag, so `rewards_admin_all` and the events update policy also apply to any admin-tier account's direct API use.
- **Rate limits** in the database use `rate_events` through `limit_user_writes` (`014:1705-1729`): club join 10 per hour, follow request 30, follow 60, comment 60, report post 20, challenge creation 5. The table is never purged.

### 29.3 Edge functions

All 12 functions have `verify_jwt = false` (`supabase/config.toml:425-473`), so each one authenticates itself:

| Function | Caller proof |
|---|---|
| ai-coach, foot-scan, delete-account, redeem-reward, device-oauth, export-workout, process-run-territory | Bearer token validated with `getUser` |
| send-push-notification, weekly-digest | Exact service-role bearer, SHA-256 plus constant-time compare (`supabase/functions/_shared/auth.ts:10-28`), fails closed when the secret is empty |
| process-run-territory (internal path) | Service-role bearer plus `x-runivo-internal` header |
| rc-webhook | Static bearer `RC_WEBHOOK_SECRET`, constant-time, stale-event guard |
| device-webhook | Garmin HMAC-SHA1 of the body, fails closed without the secret; COROS and Polar return 501 |
| safety-share | Public by design, protected by a 40 to 80 character hex token |

CORS is `*` on ai-coach, process-run-territory, delete-account, device-webhook, device-oauth, foot-scan and the safety-share JSON. Authentication is by bearer header, not cookie, so this is not a request-forgery hole, but it removes origin as a second defence. `rc-webhook` imports `https://deno.land/std@0.177.0` and an unpinned `https://esm.sh/@supabase/supabase-js@2` (`:24-25`).

### 29.4 Secrets and history

- The service-role key stays on the server side: found only in edge functions and `apps/web/lib/server/adminServer.ts`, never in `apps/mobile` or `packages/shared`. `EXPO_PUBLIC_*` values: Supabase URL and publishable key, Sentry DSN, PostHog key, RevenueCat keys, `MAP_TILE_KEY`, `ORS_KEY`, `EAS_PROJECT_ID`. The last three keys carry quota and are extractable from the app bundle.
- `.env` files are git-ignored; `apps/mobile/keys/private-key.pem` (OTA signing) is ignored and untracked.
- **A service-role key is in git history.** `supabase/seed.ts` was added in commit `618bea7` with a hard-coded service-role JWT (line 12) and deleted in `3e3182b`. Its project id differs from the current one. The repo has a GitHub remote, so if that history was pushed, the key must be rotated or the old project deleted. No document mentions it. **[confirmed in code]**, and **[needs a live test]** (check the old project in the Supabase dashboard).
- CI runs a secret scan on pull requests (Gitleaks) and `npm audit` as advisory only (`.github/workflows/ci.yml:54-55`).

### 29.5 Website hardening (`apps/web/next.config.mjs:18-43`)

Headers on every route: Content-Security-Policy, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, HSTS for 2 years with preload, Permissions-Policy (camera, microphone, geolocation, payment, usb off), COOP `same-origin`. API responses and admin JSON carry `Cache-Control: no-store, private`.

Weak points:
- The CSP has `script-src 'self' 'unsafe-inline'` and `style-src 'unsafe-inline'` (`:20`), no nonces and no violation reporting. With the admin session in localStorage, any XSS could take an admin token.
- `/live` serves HTML that loads Leaflet from `unpkg.com` (no integrity hash) and OpenStreetMap tiles, neither allowed by this CSP, so the map is likely blocked. **[needs a live test]**
- The public-form limiter is in memory per server instance; `clientIp` trusts the first `x-forwarded-for` value (`apps/web/lib/server/rateLimit.ts:1-24`). The database caps are global, so a script can use up the 300-per-hour waitlist cap.
- Admin file upload trusts the client's MIME type (bucket allow-list as a backstop, 2 MB, random name) (`apps/web/app/api/admin/upload/route.ts:21`).
- No server-side fetch of a user-supplied URL was found. Partner `website` is stored only. The mobile app opens links only through `safeHttpUrl` (http or https) (`apps/mobile/src/shared/lib/safeUrl.ts`).
- **Prompt injection**: applicant text (partner screening) and reported user text (moderation triage) go into Claude prompts. Output is clipped, limited to fixed verdicts and advisory, so the risk is moderation quality, not data theft. PaceX only sees the caller's own data and has no tools.

### 29.6 Mobile hardening

| Control | Status |
|---|---|
| Certificate pinning | Not found |
| Jailbreak or root detection | Not found |
| Screenshot prevention | Not found |
| Biometric lock | Not used |
| Session at rest | AES-256-CTR, key in Keychain/Keystore (no authentication tag) |
| Local run database | **Not encrypted**; holds full GPS traces, weight, shoes |
| Backups | Android `allowBackup: false`; iOS backup of `runivo.db` not addressed |
| Deep links | `runivo://` and `https://runivo.in`. Notification taps use a strict allow-list; the magic link is PKCE-only, ignored when a session exists, and a bare token is rejected |
| Universal / App Links | Not configured (no associated domains, intent filters, or well-known files) |
| Scheme hijack | Any Android app can claim `runivo://`; PKCE protects sign-in |
| Logs | Handled errors sanitise coordinates, tokens, emails and phones; Sentry scrubs keys and patterns, but not `email`/`phone` keys; analytics opt-out is not tied to Sentry |
| OTA updates | Signed with a code-signing certificate (`app.config.ts:300-316`) |

### 29.7 Credentials and sign-in security

- No custom password code anywhere. Reset uses an implicit-flow link to the website (section 2.5).
- **Rules differ**: server minimum 6, sign-up 8, reset page 8. No complexity rule, no leaked-password check, no captcha. Captcha support is threaded in code (`packages/shared/src/services/auth.ts:33-45`) but no widget exists.
- **Sign-up reveals existing emails**; reset and sign-in do not.
- **SMS one-time codes are the primary phone flow**; with only per-IP limits and no captcha or country allow-list, SMS pumping (fraudulent premium-rate sends) is the classic abuse **[general knowledge]**.
- **No MFA** for the admin console; the local config has MFA off (`config.toml:303-324`).
- Hosted settings are unknown from the repo (section 32).

### 29.8 Abuse cases

| Abuse | Defence | Verdict |
|---|---|---|
| Forge a notification for someone | Client insert removed (`014:1731-1732`) | Defended, untested |
| Push through the edge function | Service key, constant time | Defended, untested |
| Stranger cheers a runner | Mutual follow + live + not blocked | Defended, tested |
| Follow-request spam | 30 per hour per sender | **Partial**: no dedupe, no per-recipient cap |
| Like cycling | None | **Gap** |
| Abusive challenge title on urgent push | None | **Gap** |
| Harassment in chat | Filter, report, delete, block | **Partial**: no rate limit, mute ignored |
| Post owner removes comments | No policy | **Gap** |
| Block detection | Error text on follow | **Leaks** |
| Username enumeration | `search_runners` | **No throttle** |
| Roster, likes, lobby enumeration | `USING (true)` | **Gap** |
| Self-hosted double-PACE event | Weekly cap only | **Gap** |
| Unknown sport insert | None | **Gap** |
| Spoofed GPS | Mock flag, simulation heuristic, server distance verification, DB triggers | Defended in depth; there is no hardware attestation, and the phone-reported mock flag can be forged |
| Stale push token after sign-out | Delete on sign-out, reassign on re-register | **Partial** (fails offline) |
| Cross-account local data | `ensureLocalDataBelongsTo` wipes the database but not the GPS buffer or checkpoints | **Partial** |

---

## 30. Comparison with Run On Realms (ROR)

**Scope and honesty.** Everything about ROR here was read from its public website, its response headers, its `security.txt` and its public policies on 1 December 2026. ROR's app internals, database and server code are not visible, so any statement about "how their app is built" is from their own policy text and is a claim, not a verified fact. ROR's operator is Mobinsons Ventures Private Limited (registered in 2026).

### 30.1 What ROR does on the website and API (observed)

| Item | ROR | Runivo |
|---|---|---|
| Script policy | `script-src 'self' 'wasm-unsafe-eval'` plus **one SHA-256 hash** and named hosts (Razorpay, Turnstile, Plausible, Cloudflare Insights, Google sign-in, Meta). No `unsafe-inline` for scripts | `script-src 'self' 'unsafe-inline'` |
| Clickjacking | `frame-ancestors 'none'`, `X-Frame-Options: DENY` | `frame-ancestors 'none'`, `DENY` |
| Other CSP | `object-src 'none'`, `base-uri 'self'`, `form-action 'self'` | Same |
| HSTS | `max-age=31536000; includeSubDomains; preload` on the site; no preload on the API | 2 years with preload |
| Permissions-Policy | camera, microphone, payment, usb off | adds geolocation off |
| API headers | `api.runonrealms.com` answers with CSP, COOP `same-origin`, CORP `same-origin`, `Referrer-Policy: no-referrer`, HSTS, `nosniff`, `X-Frame-Options: SAMEORIGIN`; a JSON 404 that looks like a Node API with Helmet defaults | Supabase's own API; the headers live in Supabase, not in this repo |
| Edge | Cloudflare in front of the site and API (bot cookie `__cf_bm`, Turnstile widget) | Vercel; no captcha |
| Disclosure policy | Public page `/security` with scope, safe harbour, 48-hour acknowledgement, 5-business-day triage, 14-day updates, plus `/.well-known/security.txt` (RFC 9116, expires 2027-12-31) | **None.** Both `https://www.runivo.in/security` and `/.well-known/security.txt` return 404 |
| Universal links | `apple-app-site-association` and `assetlinks.json` exist (invite, friend, club, profile and duel paths) | **None** |
| Source maps / crash tooling | Sentry named in policy | Sentry configured; source-map upload disabled in `eas.json` |

### 30.2 What ROR says about its app and accounts (their policy, not verified)

- Sign-in is a one-time email code, Google or Apple. "We do not ask you for a ROR password." No password means no password storage, reset or leak risk.
- Tokens are JWTs signed with HS256 and expire; API traffic uses TLS 1.3; database access is limited to authorised staff with role-based access. HS256 uses one shared secret for signing and checking, so a leak of that secret lets an attacker forge tokens **[general knowledge]**.
- Maps via Mapbox; road snapping via Ola Maps or Mapbox; payments via Razorpay and Stripe; AI coach by Anthropic "directly or through an API gateway"; crash reports via Sentry; Cloudflare Web Analytics and Plausible; Meta ad measurement ("your email, name, phone number and running data are never sent to Meta").
- **Teen accounts** are limited by policy: no live location sharing or nearby runners, no purchases or promotional messages, no AI coach chat and no weight or calorie figures; teen runs are left out of heatmaps and ranking signals; a parent can withdraw consent.
- Every run is "re-checked on ROR's servers from raw GPS data" (press claim), and realms are approved by hand.

### 30.3 What we can copy, and where we are ahead

**Copy:**
1. A public security page with safe harbour and response times, and `/.well-known/security.txt`.
2. A hash-based or nonce-based script policy instead of `unsafe-inline`, and a report endpoint for violations.
3. Cloudflare-style bot protection (Turnstile or hCaptcha) on sign-up, code requests and the waitlist.
4. Universal and App Links with the two well-known files.
5. A passwordless-first flow with no password at all, if you want to remove password storage and reset risk (the app is already passwordless-first in release builds).
6. Stricter teen rules: no AI coach, no live sharing, no search visibility, and leaving teens out of public boards.
7. Asymmetric JWT signing keys on the Supabase project **[general knowledge]**.

**Where Runivo is ahead (verifiable from the repo):** row-level security with tests on every table, server-side privacy functions (blocks, private places, route trimming), distance and territory verification on the server with database triggers, spend caps and consent enforced server-side for the AI coach, an audit log for Studio actions, PKCE for sign-in, an encrypted session at rest, OTA update signing, and a SQL test suite of 64 files.

---

## 31. Privacy inventory and store requirements

### 31.1 What is collected, where it lives, who sees it

| Data | Stored | Who can see it | Deleted by account deletion? |
|---|---|---|---|
| Email, phone, sign-in identities | Supabase Auth | Admins (People page: email, phone, last sign-in) | Yes |
| Name, bio, city, avatar, username | `profiles`, `avatars` bucket | Public fields visible to all signed-in users; photo public by URL | Yes (files cleaned) |
| Age range, gender, height, weight | `profiles` | Owner and server; age range goes to Anthropic | Yes |
| Full GPS route of every run | `runs.gps_points` (owner-only) and on the phone | Owner; trimmed route on posts | Yes |
| Territory zones | `territory_polygons` | Other runners via `get_map_polygons` unless hidden | Yes |
| Live position | `live_run_positions` | Mutual friends for 30 s while sharing; last point lingers | Yes |
| Safety-link position | `safety_shares` | Anyone with the link, for up to 12 h; last point lingers | Yes |
| Home area (about 1 km cell) | `profiles.last_known_location` | Server (store city eligibility, club suggestions) | Yes |
| Private places | `privacy_places` | Owner | Yes |
| Posts, comments, kudos, chat, clubs | social tables | By visibility; likes, rosters and lobbies are readable by anyone | Yes (posts, comments); events and races created by the user stay, anonymised |
| Photos | `feed` (private), `user-media` (public), `club-media` (public) | By post visibility; `user-media` listable by anyone | `feed`, `avatars`, `stories`, `user-media` yes; **`club-media` no**; orphaned feed photos only at account deletion |
| Health baseline | `profiles.health_baseline` | Owner and server; sent to Anthropic for new runners | Yes; cleared on consent withdrawal |
| Coach chats, caches, usage | `coach_messages`, `ai_cache`, `ai_usage_log` | Owner and server | Yes; no retention job; no way to clear history |
| Push tokens | `expo_push_tokens` | Server | Yes |
| Purchase history | RevenueCat (when on) | | **Not deleted by Runivo** |
| Analytics | PostHog (app, with opt-out; website, no opt-out) | | App: person deleted if secrets set |
| Crash data | Sentry (scrubbed) | | Not user-linked |
| Waitlist email, city, source, platform, campaign, referrer | `waitlist`, Resend contacts | Admins | **Not deleted by account deletion; no unsubscribe or delete path** |
| Partner contacts | `partners` | Admins | Manual |

**Third parties**: Anthropic (PaceX, Foot scan, Studio helpers), Resend, PostHog, Sentry, RevenueCat, Expo (push text passes through), CARTO and OpenStreetMap (map tiles see the viewport), Open-Meteo (weather, from the device), OpenRouteService (routing; key in the bundle), Garmin, COROS and Polar (when on), Apple Health, Health Connect, unpkg (safety page).

### 31.2 Minors

- Age gate asks for month and year and stores only the outcome. Under 13 is refused with a 24-hour per-phone block and a manual "Delete this account".
- 13 to 17: followers-only profile, live sharing off, followers-only activities by default, enforced by a database trigger (`guard_minor_profile`).
- **Not covered**: teens are searchable by every signed-in user, are on boards unless they opt out, can use PaceX and have their age range sent to Anthropic, and receive follow-request pushes from any account. The Apple wording "private" is inaccurate.

### 31.3 Apple App Store

| Guideline | Evidence | Status |
|---|---|---|
| 1.2 Reports, blocks, filter, contact | Report and block on posts, comments, chat and runners; word filter; admin queue; `runivo.official@gmail.com` | Present. Seed word list is short; no image review; 24 h is manual; club rosters show blocked runners |
| 1.4 Health and safety | "Not medical advice" on coach and plan; safe reply for red-flag chat | Partial: note shown on some screens only |
| 2.1 Complete, reviewer can sign in | Demo account is a manual step (`docs/APP_REVIEW_NOTES.md`) | **Open** |
| 2.3 Metadata | `apps/mobile/store-metadata` | Done per the checklist; not re-verified |
| 2.5.4 Background modes | `location` and `audio`, justified | Done |
| 3.1.x In-app purchase | v1 ships with switches off; paywall rules in section 25 | Open until products and keys exist |
| 4.8 Sign in with Apple | Offered beside Google | Pass (needs the hosted provider on) |
| 5.1.1 Account deletion | In-app, two confirmations, edge function | Present; `club-media` and RevenueCat not cleaned |
| 5.1.1(i) Privacy policy matches practice | Page exists | **Gaps**: website analytics, moderation text to Anthropic, Resend contacts, partner data, Health Connect, teen defaults, RevenueCat |
| 5.1.2 AI data | Consent screen, server enforcement | Consent text undersells what is sent |
| 5.1.3 Health data | Workout type only; consent versioned for health | Over-broad Health write mapping |
| Privacy manifest | `NSPrivacyTracking: false`; collected types; required-reason APIs | Declares purchase history while v1 has none |

### 31.4 Google Play

Play data-safety and health declarations need Health Connect read and write of exercise and distance, location while in use (foreground service), notifications and camera. The Play checklist marks screenshots, a pre-launch report, a Health Connect device test and a battery-saver test as open (`docs/PLAY_CHECKLIST.md`). It also marks the `/delete-account` web page as done, but the page exists only on local `main`.

---

## 32. Release readiness

### 32.1 Hosted Supabase checklist (cannot be verified from the repo)

| Setting | Local file says | Needed |
|---|---|---|
| Site URL | `http://127.0.0.1:3000` | `https://runivo.in` |
| Redirect allow-list | `https://127.0.0.1:3000` only | add `runivo://auth/magic`, `runivo://auth/callback`, `https://runivo.in/reset-password` |
| Email confirmations | off | on |
| Password minimum | 6 | 8 or more; leaked-password check if the plan allows |
| Captcha | off | on, with a widget |
| Secure password change | false | true |
| Email OTP expiry | 3600 s | 300 to 600 s |
| SMTP | none | custom sender |
| Email templates | local files | paste all six; check notification-email paths |
| Rate limits | email 2 per hour, others 30 | raise email limit with SMTP; set an SMS cap |
| Phone provider | disabled | enable with country allow-list if phone login stays |
| Apple provider | disabled | enable, bundle id, key for token revocation |
| Google provider | enabled, nonce check skipped | client id and secret; nonce check on |
| Manual identity linking | false | true |
| MFA | off | on for admin accounts |
| Edge function secrets | | `ANTHROPIC_API_KEY`, `RC_WEBHOOK_SECRET`, `SUBSCRIPTIONS_ENABLED`, `GARMIN_WEBHOOK_SECRET`, `APPLE_TEAM_ID/KEY_ID/CLIENT_ID/PRIVATE_KEY`, `POSTHOG_*`, `RESEND_*`, `AI_DAILY_CAP_USD`, `AI_CHAT_CAP_USD`, Vault URL and service key for push |
| Cron | | `weekly-digest` needs a scheduler; confirm `pg_cron` jobs exist |
| Old project | | rotate or delete the project whose service key is in git history |

### 32.2 Build and store blockers

- `apps/mobile/eas.json`: PostHog and RevenueCat keys empty; Apple `appleId`, `ascAppId`, `appleTeamId` empty; Play service-account key and the first manual bundle upload; `GOOGLE_SERVICES_JSON` for Android push; `EXPO_PUBLIC_MAP_TILE_KEY` (CARTO) not set; `SENTRY_DISABLE_AUTO_UPLOAD="true"` so crash stacks will not be readable.
- The Supabase URL and publishable key in `eas.json` point at the new project (`uneotxtbsnnhytuqsuwd`).
- Version `1.0.0`, `runtimeVersion` tied to the app version, OTA updates signed.
- Node is pinned to 20 (`.nvmrc`). CI jobs: JS (typecheck, lint, tests, engine copy check, migration lint, advisory audit), Deno type check, SQL tests on PostGIS, secret scan on pull requests (`.github/workflows/ci.yml`).

### 32.3 Test coverage gaps

792 test calls across 105 files by static count (I could not run them in the sandbox), plus 64 SQL test files. Not covered: admin API routes, moderation route, broadcast send, the cron route, six edge functions (`rc-webhook`, `redeem-reward`, `foot-scan`, `send-push-notification`, `weekly-digest`, `device-oauth`), notification copy for follows, comments, kudos and club joins, `respond_follow_request`, `remove_follower`, `search_runners`, all rate-limit triggers, the friend-zone alert, follower counts, storage bucket access, account deletion in SQL, cron wiring. The real-SQLite migration test is probably skipped on Node 20 (`packages/shared/src/services/localDbMigrations.test.ts:70`). `scripts/db-integration-tests.ts` is stale and writes test users to whichever database the environment names.

---

## 33. Appendices

### A. Migration index

| File | Purpose |
|---|---|
| `001_base.sql` | Extensions, default grants, `app_settings` |
| `002_accounts.sql` | Profiles, sign-up trigger, privacy, devices, subscriptions, `avatars` bucket |
| `003_moderation.sql` | Blocks, mutes, reports, bans, word list |
| `004_runs.sql` | Runs, processing, routes, shoes, live positions, cheers, safety shares, integrity triggers, `user-media` bucket |
| `005_territory.sql` | Zones, claims, decay, leaderboards, score cron |
| `006_pace.sql` | PACE ledger, missions, awards, referrals |
| `007_store.sql` | Rewards, partners, codes, redemptions, sponsored challenges |
| `008_social.sql` | Feed, comments, likes, follows, `feed` and `stories` buckets |
| `009_notifications.sql` | Notifications, push tokens, campaigns, hourly job |
| `010_clubs.sql` | Clubs, members, chat, `club-media` bucket |
| `011_events.sql` | Events, participants, group challenges |
| `012_training.sql` | Plans, coach tables, AI usage, nutrition, weight |
| `013_races.sql` | Race catalogue and entries |
| `014_launch_fixes.sql` | Hardening and fixes (merged old 014 to 029) |
| `015_studio.sql` | Studio admin RPCs, waitlist attribution, `studio-media` bucket (merged old 015 to 019) |
| `016_broadcasts.sql` | Email broadcasts |
| `017_health_connect.sql` | Health Connect source (uncommitted) |

### B. Storage buckets

| Bucket | Public | Limit | Write | Read |
|---|---|---|---|---|
| `avatars` | yes | 5 MB, jpeg/png/webp/gif | owner folder | anyone by URL; listing owner only |
| `user-media` | yes | 5 MB | owner folder | **anyone, including listing** |
| `feed` | no | 10 MB | owner | owner or viewer of the post |
| `stories` | no | 5 MB | owner | owner (unused) |
| `club-media` | yes | 5 MB | club moderators | anyone by URL; listing moderators |
| `studio-media` | yes | 2 MB | server only | anyone by URL |

### C. Scheduled jobs (only if `pg_cron` is installed; `015_studio.sql:77-90` re-creates them)

`expire-lapsed-subscriptions` 03:17 UTC; `refresh-territory-scores` 00:05 UTC; `notifications-hourly` minute 2 every hour; `advance-training-plan-week` Monday 06:00 UTC. Vercel cron: admin digest `30 2 * * *`. **Nothing schedules `weekly-digest`.**

### D. Edge functions and secrets

| Function | Secrets |
|---|---|
| `ai-coach` | `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL`, `ANTHROPIC_FAST_MODEL`, `AI_DAILY_CAP_USD`, `AI_CHAT_CAP_USD`, `SUBSCRIPTIONS_ENABLED` |
| `delete-account` | Supabase keys, `APPLE_*`, `POSTHOG_*`, provider keys |
| `device-oauth` | `GARMIN_CONSUMER_KEY/SECRET`, `COROS_*`, `POLAR_*`, `APP_URL` |
| `device-webhook` | `GARMIN_WEBHOOK_SECRET` |
| `export-workout` | `GARMIN_CONSUMER_KEY/SECRET` |
| `foot-scan` | `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL` |
| `process-run-territory` | Supabase keys |
| `rc-webhook` | `RC_WEBHOOK_SECRET` |
| `redeem-reward` | Supabase keys |
| `safety-share` | Supabase keys |
| `send-push-notification` | `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (optional) |
| `weekly-digest` | `RESEND_API_KEY`, `DIGEST_FROM` |

Website server environment: `SUPABASE_SERVICE_ROLE_KEY`, `RESEND_API_KEY`, `WAITLIST_FROM`, `RESEND_ADMIN_KEY`, `BROADCAST_FROM`, `ANTHROPIC_API_KEY`, `CRON_SECRET`, `POSTHOG_PERSONAL_API_KEY`, `POSTHOG_PROJECT_ID`, `LAUNCH_CITY_TARGET`; public: Supabase URL and publishable key, PostHog key and host, Sentry DSN.

### E. Docs inventory (stale ones flagged)

| File | Note |
|---|---|
| `docs/APP_REVIEW_NOTES.md` | Mostly current; demo-credential placeholders open |
| `docs/APP_STORE_CHECKLIST.md` | Cites old migration names; says 435 tests; says teens start "private" |
| `docs/MODERATION.md` | Cites removed migrations; says Moderation is the default tab (it is Overview) |
| `docs/NOTIFICATIONS.md` | Cites removed migration; says campaigns need SQL (Studio has a tab); promises zone-attack pushes without the A/B suppression |
| `docs/ONBOARDING.md` | Mentions stub files that do not exist |
| `docs/PACE_STORE_PARTNERS.md` | Cites removed migration; "49 checks" |
| `docs/PLAY_CHECKLIST.md` | Marks `/delete-account` done (page is on local `main` only) |
| `docs/SECURITY_CHECKLIST.md` | Says SQL tests are not wired in CI (they are); says all findings fixed while listing open ones; several "open" items (H4, H5, M6) are fixed in code |
| `docs/WEBSITE_CLAIMS.md` | Cites a test file that does not exist |
| `docs/AUDIT_2026-11.md`, `BACKEND_SECURITY_AUDIT_2026-11-24.md` | Deleted in commit `885ee31` |

---

## 34. Ranked risk register

No fixes were applied. Each item names its evidence section.

### A. Security and privacy (fix before launch)

1. **Service-role key in git history** (old project). Rotate or delete. (29.4)
2. **Hosted auth is unverified** and the local defaults are weak: confirmations off, minimum password 6, no captcha, no admin MFA, one-hour codes, SMS pumping. Missing redirect URLs would break resets. (2, 29.7, 32.1)
3. **Anyone can read** `static_code` rewards, `user-media` (with listing), likes, club rosters, lobbies, events. (13.5, 15.6, 19.3, 29.2)
4. **`get_club_territory` has no membership check.** (11)
5. **Self-hosted territory-war events** give double PACE to anyone. (16.1)
6. **Unknown activity types pass the speed check** and have no constraint. (10.3, 23.4)
7. **Private and teen profile photos are public by URL; teens searchable and ranked** while documents say "private". (3, 4.1, 6.6, 31.2)
8. **Admin console**: password-only, localStorage session, CSP with inline scripts, People export of emails and phones. (28.1, 29.5)
9. **Website analytics without consent or disclosure**; moderation text sent to Anthropic against the policy; policy omits waitlist attribution, Resend contacts, partner data, Health Connect, RevenueCat. (28.2, 27, 31)
10. **Live position and safety-link residue**; the `/live` map is likely blocked by the site's own CSP and loads unpinned third-party code. (9)
11. **No universal links**, no `security.txt`. (1.4, 30)
12. **Account deletion leaves** `club-media` files, RevenueCat data, waitlist rows; orphaned feed photos until then. (3.5, 19.1, 31.1)
13. **Under-13 is a soft gate; age gate fails open offline;** PaceX has no minor gate; consent card undersells the data sent. (4.1, 18.4)

### B. Broken or missing behaviour

14. My-rewards card opens a blank page; leaderboard has no entry point; Home goal sheet unreachable. (13.5, 14, 5)
15. Failures shown as empty states (store, notifications, feed, events, challenge detail) and silent failures after optimistic changes (RSVP, follow, kudos, mute, unblock, join). (UI notes in 5, 6, 16, 19, 20)
16. **Streak-risk push never fires for India**; social pushes ignore quiet hours and toggles; follow-request and like flooding; unfiltered challenge titles on urgent pushes. (21)
17. Held redemptions have no operator tool; "email in 24 to 48 hours" has no mechanism; partner fee over-counts; sponsored rewards skip the gates. (13)
18. Watch webhook cannot create runs; weekly digest has no scheduler. (24.2, 28.1)
19. Coach history shows the oldest 50; UTC "today" for India; weekly consistency never written; calorie path broken; coach nutrition parser broken. (18, 24.3)
20. Feed post lost after an offline finish; plan edits made offline not retried; shoes and missions lost on reinstall. (19.1, 17.2, 26)
21. Club problems: re-request after rejection looks sent, the heir owner cannot reach Admin, `total_km` never updates, no unban, no rate limit on chat. (15, 20.4)
22. Mission claims not bound to the day's missions; two missions unclaimable; awards count only `run`; event results ignore integrity. (12, 16.3)
23. Hard-coded kilometres in about 20 places; mixed date locales; inconsistent copy ("Join", "Ask", "Request", "RSVP"). (UI notes)

### C. Release blockers

24. Empty PostHog and RevenueCat keys, Apple IDs, Play key, CARTO map key, source maps not uploaded. (32.2)
25. `/delete-account` page missing on this branch. (28.2)
26. Stale documents, wrong migration names, test-claims that disagree with the code. (33.E)

---

## 35. Checklist of things only a live test can confirm

1. Request a password reset on a production build and open the link on the phone and on a laptop (redirect allow-list).
2. Sign in with Apple, Google and phone on the hosted project; sign up with confirmations on.
3. As a signed-in non-admin, `select static_code from pace_store_rewards` through the REST API for a live static reward.
4. As an anonymous caller, list `storage/v1/object/list/user-media` and read `club_members`, `feed_post_likes`, `lobbies`, `events`.
5. Follow a public runner and check `profiles.follower_count` changes.
6. Open a real `/live?t=…` link in Safari and Chrome and read the console (CSP, Leaflet).
7. Share the route sticker to a transparent-friendly target and check for alpha on iOS and Android.
8. Run with a device in an Indian timezone at 17:00 to 22:00 UTC and check for a streak-risk push.
9. Finish a run offline, reconnect, and check whether the feed post appears.
10. Apply an event RSVP and a club join request with the network off.
11. Delete a test account and list `club-media`, `feed`, RevenueCat and the waitlist for leftovers.
12. Run `supabase/tests/audit_function_privileges.sql` against the live database and the SQL tests in a throwaway database.
13. On Android, walk a 10 km run with the screen off on Xiaomi, Realme and Samsung.
14. Check the old Supabase project in the dashboard for the key in `supabase/seed.ts` (commit `618bea7`).
15. Check that the hosted function secrets listed in 32.1 exist and that the Vault URL and key for push are set (otherwise no pushes).


---

## 36. Fix log (1 December 2026, after this document was written)

The risk register in section 34 describes the code before these changes. What was fixed, and how each fix was checked, is below. Database fixes are in the new migration `supabase/migrations/019_security_fixes.sql` and are covered by `supabase/tests/security_fixes.test.sql` (41 checks), plus additions to `redemption_review.test.sql`. The full SQL suite ran against a PostGIS database: 65 files pass; `leaderboards.test.sql` fails with a month-boundary date problem that was already failing before these changes. App and website tests: 950 pass. Nothing was deployed. **The migration must be applied, and the changed edge functions deployed, before any of this reaches users.**

### Fixed

| # | Problem (section) | Fix | Where |
|---|---|---|---|
| 1 | Static reward codes readable by clients (13.5) | Column grant: clients can read every reward column except `static_code`. The app's fallback query names its columns | `019` §1, `apps/mobile/src/features/store/hooks/usePACEStore.ts` |
| 2 | `user-media` bucket listable by anyone (29.2) | Public-read policy replaced by an owner-only read policy (files still load by URL) | `019` §2 |
| 3 | Clubs, rosters, lobbies, events, likes readable without sign-in (15.6, 19.3) | Signed-in only. Rosters of invite-only clubs are visible to their members only. Likes follow the post's visibility. Lobbies belong to members | `019` §3 |
| 4 | `get_club_territory` worked for non-members (11) | Returns nothing unless the caller is a member | `019` §4 |
| 5 | Anyone could host a double-PACE territory war (16.1) | Hosted events cannot be `territory-war`, cannot set a participant count, PACE bonus or multiplier, and need club-moderator rights to attach to a club. End must be after start | `019` §5 |
| 6 | Unknown activity types had no check (10.3) | A CHECK on known types, and every non-foot, non-ride type now gets the 22 m/s ceiling | `019` §6 |
| 7 | Streak-risk push never fired in India (21.4) | Uses the runner's own evening (17:00 to 21:59 local) | `019` §7 |
| 8 | Friend-zone alert ignored private places (11) | Skips zones near private places and owners who hide their zones | `019` §8 |
| 9 | Follow-request flooding; club decisions silent; challenge titles unfiltered (20.1, 15.2, 16.4) | Dedupe key per day; accepted or declined requests notify the runner; title goes through the word filter | `019` §9 |
| 10 | No limits on chat and likes; post owners could not remove comments (20.4, 19.4) | 500-character chat limit, hourly rate limits for chat and likes, post owners can delete comments on their post; the unused legacy chat table is closed to inserts | `019` §10 |
| 11 | Live and safety-link positions never purged (9) | Janitor job every 30 minutes (needs pg_cron) | `019` §11 |
| 12 | Partner fee counted held and rejected redemptions (13.3) | Fee uses `billable_redemptions` | `019` §12 |
| 13 | Two missions could never be claimed (12.2) | Server rules added ("New Route" 1.5 km, "Chart New Ground" 2 zones) | `019` §13 |
| 14 | Held redemptions had no review tool, no word to the runner (13.2) | Studio "Redemptions" tab (approve or reject), API route, and the runner is notified either way | `apps/web/components/admin/sections/RedemptionsSection.tsx`, `apps/web/app/api/admin/redemptions/route.ts`, `019` §14 |
| 15 | My-rewards card opened a blank page (13.5) | The detail screen looks the reward up by id | `RewardDetailScreen.tsx` |
| 16 | A failed store load looked like "no rewards" (13.5) | Error state with retry | `PACEStoreScreen.tsx` |
| 17 | Leaderboard unreachable; Home goal sheet unreachable (14, 5) | "Leaderboards" row in Profile; a "This week" card on Home that opens the goal sheet and follows the plan | `ProfileScreen.tsx`, `DashboardScreen.tsx` |
| 18 | Wrong code box never turned red (2.9) | Fixed | `CodeInput.tsx` |
| 19 | Failures shown as empty states or silent (UI notes) | Notifications service now throws on errors (so retry and rollback work); alerts for RSVP, follow, follow list and challenge-join failures; mark-all-read alert; events reload when the screen is shown | `notificationsService.ts`, `useEvents.ts`, profile and challenge screens |
| 20 | Club re-request after a decline looked sent (15.2) | The old decision is replaced by a fresh request | `clubService.ts` |
| 21 | Home rival alert could never show (5) | Reads `zone_attacked` (the type the server really sends) | `RivalAlert.tsx` |
| 22 | PaceX history showed the oldest 50 messages (18.4) | Loads the newest 50 | `coachService.ts` |
| 23 | PaceX "today" wrong for India (18.4) | The phone sends its local date; the server validates it (within a day of UTC) and uses it everywhere | `supabase/functions/ai-coach/lib/format.ts`, `contextBuilder.ts`, `planCompliance.ts`, `prompts.ts`, client calls |
| 24 | Thin safety check; no self-harm reply (18.1) | Wider medical patterns, and a separate fixed reply for self-harm that names 112 and Tele-MANAS 14416 | `supabase/functions/ai-coach/lib/redFlags.ts` (+ tests) |
| 25 | Consent card undersold what is sent (18.4) | Lists everything the coach receives; privacy policy section 4 matches | `AiConsentCard.tsx`, `apps/web/app/privacy/page.tsx` |
| 26 | Social pushes buzzed at night (21.2) | Kudos, comments, follows, club and challenge messages respect the runner's quiet hours; the inbox row is still saved | `supabase/functions/send-push-notification/quiet.ts` (+ tests) |
| 27 | Watch webhook could not save runs (24.2) | Insert uses the real columns | `supabase/functions/device-webhook/index.ts` |
| 28 | `rc-webhook` used old unpinned imports (29.3) | Same `npm:` import and `Deno.serve` as the other functions | `supabase/functions/rc-webhook/index.ts` |
| 29 | Account deletion left club pictures and the waitlist row (3.5) | Removes pictures of clubs deleted with the owner, and the waitlist row for the same email; storage errors are now logged | `supabase/functions/delete-account/index.ts` |
| 30 | Photos stayed after deleting a post or activity (19.1) | Files are removed with the post or activity | `feedService.ts`, `activityEditService.ts` |
| 31 | Age gate skipped when offline (4.1) | New accounts still get the age question offline; only runners who finished onboarding on that phone skip it | `App.tsx` |
| 32 | Calories blank because weight was never found (24.3) | Weight falls back to the onboarding profile | `packages/shared/src/services/weight.ts` |
| 33 | `/live` page blocked by the site's own policy; unpinned third-party code (9.3) | Page-specific policy for `/live`, integrity hashes on the two Leaflet files, and a Referer policy that lets map tiles load without exposing the link's token | `apps/web/next.config.mjs`, `supabase/functions/safety-share/page.ts` |
| 34 | No security disclosure page or `security.txt` (30) | `/security` page, `/.well-known/security.txt`, footer link | `apps/web/app/security/page.tsx`, `apps/web/public/.well-known/security.txt` |
| 35 | Website analytics without any opt-out; policy gaps (28.2, 31) | Do Not Track and Global Privacy Control honoured, no cookie; privacy policy now covers website visits, waitlist attribution, Resend, Vercel, RevenueCat, partner applications, moderation triage, teen defaults | `apps/web/components/layout/PostHogProvider.tsx`, `apps/web/app/privacy/page.tsx` |
| 36 | Waitlist email promised an unsubscribe it did not have | Says to reply to be removed | `apps/web/lib/email/waitlistEmail.ts` |
| 37 | Copy that disagreed with the app | Paywall no longer promises Terrain and Satellite maps or says the whole store is free; the notification primer no longer promises a 6 AM mission reset or a Sunday summary | `apps/mobile/src/features/subscription/types.ts`, `SubscriptionScreen.tsx`, `NotificationPrimeSheet.tsx` |
| 38 | Distances in kilometres for miles users on the feed card and Profile rows | Use the runner's unit | `FeedPostCard.tsx`, `ProfileScreen.tsx` |

### Still open (needs you, a dashboard, or a product decision)

- **Rotate the service key in git history** (commit `618bea7`) or delete the old project; set the hosted Supabase auth options in section 32.1 (confirmations, captcha, password minimum, redirect URLs, Apple and Google providers, MFA for admins).
- **Apply `019_security_fixes.sql`** to the hosted project and deploy: `ai-coach`, `send-push-notification`, `delete-account`, `device-webhook`, `rc-webhook`, `safety-share`. Redeploy the website.
- **Universal and App Links** need the Apple Team ID and the Android signing fingerprints, which are not in the repo.
- **Private and teen profile photos** are still reachable by URL (the bucket is public). Closing this means private buckets and signed URLs, a larger change.
- Teens are still searchable and ranked; the under-13 block is still a soft gate; PaceX has no minor gate.
- The site's CSP still allows inline scripts (a nonce setup is a larger change); admin sign-in has no MFA; CORS is still `*` on edge functions.
- A feed post and plan edits made offline are still not retried.
- The rest of the hard-coded kilometres, mixed date formats and silent failures outside the flows above.
- `/delete-account` and the Health Connect privacy text exist on `main` only; they arrive when the branches are merged.
- Studio audit gaps (campaign edits, reward reordering, broadcast tests) and the waitlist unsubscribe or delete path.
- The `leaderboards` SQL test needs its dates fixed.
