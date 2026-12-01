# Runivo app map

One diagram of the whole app: who uses it, every screen group, what runs on the phone, how data moves to the database, which edge function does what, and which outside services are involved.

**To zoom and explore, open [app-map.html](app-map.html) in a browser.** Scroll or pinch to zoom, drag to move, and use the search box to find a node (it dims everything else). The same diagram is below for GitHub and editors that render Mermaid. The raw source is [app-map.mmd](app-map.mmd).

Last checked against the code on 1 December 2026 (branch `android-v1`). The diagram has 154 nodes, 16 groups and about 200 arrows, and it was rendered in Chrome with no syntax errors. The detail behind each node is in [APP_FEATURES.md](APP_FEATURES.md).

## How to read it

- **Colour** shows the layer: grey screens in the mobile app, orange things on the phone, purple the sync engine, green the database, dark green the database rules, blue storage, red edge functions, indigo the website and Studio, grey-white outside services. Dashed red nodes are still open (section 36 of APP_FEATURES.md).
- **Solid arrows** are data or actions that move. **Dashed arrows** are weaker links (a relationship, or a side effect).
- Every arrow into the database passes through **row-level security**. Edge functions use the service role and check their own caller first.

## Five journeys to trace

1. **Sign up to first run.** Landing, sign-up sheet, AuthScreen (Apple, Google, phone, email, password), Supabase Auth creates the user and a profile, age gate, onboarding, Home, Run tab.
2. **A run, end to end.** Run tab, countdown, active run (GPS watcher, filter, trail), Finish. The run is saved on the phone, uploaded, and `process-run-territory` recomputes distance, claims or steals zones and credits PACE. The phone replaces its guess with the server's answer, then the feed post, plan tick-off and AI debrief follow.
3. **A notification.** A trigger or a cron job writes a row in `notifications`. A database trigger calls `send-push-notification`, which checks the runner's switches and quiet hours, and hands it to Expo and then APNs or FCM. Plan and event reminders are scheduled on the phone itself.
4. **A reward.** PACE Store, reward detail, `redeem-reward`, the `redeem_reward` function (gates, code, debit). If the fraud check holds it, it appears in Studio under Redemptions; approving releases the code and tells the runner.
5. **Deleting an account.** Settings, Delete account, `delete-account` removes files, disconnects Apple and watch providers, deletes the PostHog person and the waitlist row, and cascades through every table.

## The diagram

```mermaid
flowchart LR
  classDef user fill:#fff7d6,stroke:#c79a00,color:#4a3800
  classDef screen fill:#f6f5f2,stroke:#9a9a9a,color:#141414
  classDef device fill:#fff0dc,stroke:#d98a00,color:#5a3b00
  classDef sync fill:#efe6ff,stroke:#7a4fd6,color:#2a1260
  classDef db fill:#e3f6ec,stroke:#1f9d62,color:#0b3d27
  classDef rule fill:#d4f0e1,stroke:#127a48,color:#073b22
  classDef store fill:#e0f1ff,stroke:#2d86d6,color:#0a2f54
  classDef fn fill:#ffe6e6,stroke:#d64545,color:#5c1111
  classDef web fill:#e8eeff,stroke:#4b63d6,color:#10206b
  classDef ext fill:#eeeeee,stroke:#707070,color:#222222
  classDef open fill:#fff0f0,stroke:#d64545,color:#7a0000,stroke-dasharray:5 3

  %% ───────────── People ─────────────
  RUNNER(["Runner<br/>iOS or Android"]):::user
  FRIEND(["Friend or follower"]):::user
  VISITOR(["Website visitor"]):::user
  VIEWER(["Anyone with a<br/>safety link"]):::user
  ADMIN(["Admin"]):::user
  PARTNER(["Brand partner"]):::user

  %% ───────────── Mobile app: getting in ─────────────
  subgraph ENTRY["Mobile app 1: getting in"]
    LAND["Landing"]:::screen
    SIGNUP["Sign-up sheet<br/>Apple, Google, email"]:::screen
    AUTHS["AuthScreen<br/>Apple, Google, phone code,<br/>email link or code, password"]:::screen
    RESET["Forgot password<br/>send reset link"]:::screen
    AGEG["Age gate<br/>13+, teen defaults,<br/>under 13 refused"]:::screen
    ONB["Onboarding, 13 steps<br/>location, goal, week, body,<br/>health, watch, name, alerts"]:::screen
  end

  %% ───────────── Mobile app: home ─────────────
  subgraph HOMEG["Mobile app 2: Home"]
    HOME["Home dashboard"]:::screen
    TODAY["Today plan card"]:::screen
    WGOAL["This week card<br/>opens goal sheet"]:::screen
    MISS["Missions<br/>claim PACE"]:::screen
    PACET["PACE tile"]:::screen
    HAPN["Happening now<br/>live friends, challenges"]:::screen
    FEEDCARD["Friends feed card"]:::screen
    RIVAL["Rival alert"]:::screen
  end

  %% ───────────── Mobile app: running ─────────────
  subgraph RUNG["Mobile app 3: running"]
    RUNTAB["Run tab<br/>sport, GPS pill, permissions"]:::screen
    COUNT["Countdown 0, 3 or 5 s"]:::screen
    ACTIVE["Active run<br/>live map, trail, HUD, banners"]:::screen
    PAUSE["Pause or auto-pause"]:::screen
    FINISH["Finish or discard"]:::screen
    SUMMARY["Run summary<br/>stats, zones, PACE, verdict"]:::screen
    EDITACT["Edit or delete activity<br/>title, photos, audience"]:::screen
    SHARE["Share: card, route sticker<br/>no background, replay"]:::screen
    RECOVER["Interrupted-run recovery"]:::screen
    TREAD["Treadmill log, by hand"]:::screen
  end

  %% ───────────── Mobile app: profile ─────────────
  subgraph PROFG["Mobile app 4: profile"]
    PROFILE["Your profile<br/>tabs, menu, awards"]:::screen
    EDITP["Edit profile<br/>photo: camera, library, remove"]:::screen
    OTHERP["Other runner's profile<br/>follow, mute, block, report"]:::screen
    FOLL["Followers and following"]:::screen
    GEAR["Gear and foot scan"]:::screen
    SHAREP["Share profile, QR link"]:::screen
    STATS["Stats, training log, year"]:::screen
  end

  %% ───────────── Mobile app: game and social ─────────────
  subgraph GAMEG["Mobile app 5: game, store, social"]
    TMAP["Territory map<br/>zones, freshness, loops"]:::screen
    STORE["PACE Store"]:::screen
    RDETAIL["Reward detail and redeem"]:::screen
    MYREW["My rewards<br/>codes, being checked"]:::screen
    BRANDCH["Brand challenges"]:::screen
    LB["Leaderboards"]:::screen
    FEEDS["Feed, kudos, comments"]:::screen
    CLUBS["Clubs: list, detail,<br/>chat, admin tab"]:::screen
    EVENTS["Events: list, RSVP,<br/>check-in, create"]:::screen
    CHALL["Group challenges"]:::screen
    NOTIFS["Notifications inbox"]:::screen
    SEARCH["Runner search"]:::screen
  end

  %% ───────────── Mobile app: coach and plan ─────────────
  subgraph COACHG["Mobile app 6: PaceX and training"]
    COACH["PaceX chat"]:::screen
    CONSENT["AI consent<br/>names Anthropic"]:::screen
    SCARD["Session card<br/>Add to my plan"]:::screen
    PCARD["Plan-change card<br/>Apply or Undo"]:::screen
    DEBRIEF["Post-run debrief"]:::screen
    WBRIEF["Weekly brief"]:::screen
    PBUILD["Plan builder"]:::screen
    PLAN["Training plan<br/>move, skip, ease, rest"]:::screen
    PSESS["Plan session"]:::screen
    CHECKIN["Week check-in"]:::screen
  end

  %% ───────────── Mobile app: settings ─────────────
  subgraph SETG["Mobile app 7: settings and privacy"]
    SET["Settings"]:::screen
    PRIV["Privacy: private places,<br/>hide zones, leaderboards,<br/>live sharing"]:::screen
    BLOCKED["Blocked and muted"]:::screen
    MAPVIS["Map visibility"]:::screen
    EXPORT["Export my data<br/>GPX, CSV, GeoJSON"]:::screen
    DELACC["Delete account"]:::screen
    DEVICES["Connected devices<br/>Garmin, COROS, Polar off"]:::screen
    SUBS["Subscription and paywall<br/>switched off"]:::screen
  end

  %% ───────────── On the phone ─────────────
  subgraph DEVICE["On the phone"]
    GPSFG["GPS foreground watcher<br/>1 s or 3 m"]:::device
    GPSBG["Background location task<br/>screen off"]:::device
    GPSF["GPS filter<br/>accuracy 30 m, outliers,<br/>drift, mock check"]:::device
    CKPT["Crash checkpoint<br/>every 30 s"]:::device
    BGBUF["bg_gps_buffer"]:::device
    SQLITE["SQLite runivo.db<br/>runs, player, zones, shoes,<br/>missions, routes<br/>not encrypted"]:::device
    ASYNC["AsyncStorage<br/>drafts, plan cache, flags"]:::device
    SECST["Keychain or Keystore<br/>session key"]:::device
    SESS["Encrypted session<br/>AES-256-CTR"]:::device
    LIVEACT["Live Activity or<br/>ongoing notification"]:::device
    VOICE["Voice cues, haptics"]:::device
    LOCALN["Local reminders<br/>plan day-before, event"]:::device
    HEALTHW["Apple Health or<br/>Health Connect"]:::device
  end

  %% ───────────── Sync engine ─────────────
  subgraph SYNC["Sync engine, local first"]
    POSTRUN["postRunSync"]:::sync
    PUSHRUNS["pushUnsyncedRuns<br/>retry x3, idempotent"]:::sync
    PUSHPROF["push and pull profile"]:::sync
    PULL["pull runs and zones"]:::sync
    FEEDPOST["createFeedPost<br/>once, not retried"]:::sync
    PLANTICK["tick plan session"]:::sync
  end

  %% ───────────── Supabase: auth ─────────────
  subgraph AUTHSVC["Supabase Auth"]
    AUTHUSERS["auth.users<br/>UUID, bcrypt hash,<br/>OTP, providers"]:::db
    TRIG["on_auth_user_created<br/>makes the profile"]:::db
    JWT["JWT 1 hour<br/>refresh rotation"]:::db
  end

  %% ───────────── Supabase: database ─────────────
  subgraph PG["Postgres and PostGIS, 19 migrations"]
    T_PROF["profiles<br/>protected columns"]:::db
    T_RUNS["runs<br/>integrity and speed triggers"]:::db
    T_TERR["territory_polygons<br/>zone_events"]:::db
    T_PACE["PACE ledger, mission_claims,<br/>referrals, user_awards"]:::db
    T_STORE["rewards, reward_codes,<br/>redemptions, partners"]:::db
    T_SOC["feed_posts, comments, likes,<br/>followers, requests,<br/>blocks, reports"]:::db
    T_CLUB["clubs, members, lobbies,<br/>lobby_messages, join requests"]:::db
    T_EVT["events, participants,<br/>group challenges, races"]:::db
    T_TRAIN["training_plans, coach_messages,<br/>ai_cache, ai_usage_log"]:::db
    T_NOTIF["notifications<br/>expo_push_tokens"]:::db
    T_LIVE["live_run_positions,<br/>safety_shares, run_cheers"]:::db
    T_ADM["waitlist, broadcasts,<br/>admin_actions, rate_events"]:::db
    RLS["Row-level security<br/>on every table"]:::rule
    RPCS["SECURITY DEFINER RPCs<br/>set_follow, send_cheer, toggle_like,<br/>redeem_reward, claim_mission_reward"]:::rule
    TRIGS["Triggers<br/>protect columns, speed gate,<br/>word filter, rate limits, notify"]:::rule
    CRONS["pg_cron<br/>hourly notifications, scores,<br/>subscriptions, plan week, purge"]:::rule
    REALT["Realtime<br/>positions, cheers, club chat"]:::rule
  end

  %% ───────────── Supabase: storage ─────────────
  subgraph STOR["Storage buckets"]
    B_AV["avatars<br/>public by URL"]:::open
    B_UM["user-media<br/>owner read only"]:::store
    B_FEED["feed<br/>private, per post"]:::store
    B_ST["stories<br/>empty, unused"]:::open
    B_CLUB["club-media<br/>public by URL"]:::store
    B_STUDIO["studio-media<br/>server writes"]:::store
  end

  %% ───────────── Edge functions ─────────────
  subgraph FUNCS["Edge functions, each checks its own caller"]
    F_PROC["process-run-territory<br/>verify, claim, steal, PACE"]:::fn
    F_COACH["ai-coach<br/>consent, caps, red flags"]:::fn
    F_REDEEM["redeem-reward"]:::fn
    F_DEL["delete-account"]:::fn
    F_PUSH["send-push-notification<br/>toggles, quiet hours"]:::fn
    F_SAFE["safety-share<br/>public by token"]:::fn
    F_RC["rc-webhook"]:::fn
    F_FOOT["foot-scan"]:::fn
    F_DEVW["device-webhook<br/>Garmin only"]:::fn
    F_DEVO["device-oauth"]:::fn
    F_EXPORT["export-workout"]:::fn
    F_DIGEST["weekly-digest<br/>no scheduler yet"]:::open
  end

  %% ───────────── Website ─────────────
  subgraph WEBG["Website runivo.in, Next.js on Vercel"]
    W_HOME["Home, features, guides,<br/>cities, tools"]:::web
    W_WAIT["api/waitlist<br/>honeypot, rate limit"]:::web
    W_PART["partners and<br/>api/partners/apply"]:::web
    W_LEGAL["privacy, terms,<br/>security, support"]:::web
    W_LIVE["live<br/>safety page proxy"]:::web
    W_RESET["reset-password"]:::web
    W_DEEP["invite, club, r<br/>deep-link pages"]:::web
    W_SEO["sitemap, robots,<br/>security.txt"]:::web
  end

  %% ───────────── Studio ─────────────
  subgraph STUDIOG["Studio admin at /admin"]
    S_API["adminRoute<br/>bearer token, admin tier,<br/>audit log"]:::web
    S_OVER["Overview, Website,<br/>People, Activity"]:::web
    S_MOD["Moderation"]:::web
    S_RED["Redemptions on hold<br/>approve or reject"]:::web
    S_STORE["Partners, PACE Store,<br/>Challenges, Reports, Campaigns"]:::web
    S_CONT["Races, Events,<br/>Waitlist, Broadcasts"]:::web
  end

  %% ───────────── Outside services ─────────────
  subgraph EXT["Outside services"]
    X_ANTH["Anthropic<br/>Claude"]:::ext
    X_RESEND["Resend<br/>email"]:::ext
    X_PH["PostHog<br/>analytics"]:::ext
    X_SENTRY["Sentry<br/>crashes"]:::ext
    X_RC["RevenueCat<br/>purchases, not on yet"]:::ext
    X_EXPO["Expo push"]:::ext
    X_APNS["APNs and FCM"]:::ext
    X_APPLE["Sign in with Apple"]:::ext
    X_GOOGLE["Google sign-in"]:::ext
    X_TWILIO["SMS codes"]:::ext
    X_CARTO["CARTO map tiles"]:::ext
    X_OSM["OpenStreetMap tiles"]:::ext
    X_ORS["Routing and weather"]:::ext
    X_GARMIN["Garmin"]:::ext
    X_VERCEL["Vercel hosting<br/>and cron"]:::ext
    X_CI["GitHub CI<br/>types, lint, tests, SQL"]:::ext
  end

  %% ═════════════ Getting in ═════════════
  RUNNER --> LAND
  LAND --> SIGNUP --> AUTHS
  AUTHS -->|"native credential"| X_APPLE
  AUTHS -->|"PKCE browser"| X_GOOGLE
  AUTHS -->|"SMS code"| X_TWILIO
  AUTHS -->|"signUp, OTP, password"| AUTHUSERS
  X_APPLE -->|"id token"| AUTHUSERS
  X_GOOGLE -->|"code"| AUTHUSERS
  X_TWILIO -->|"code"| AUTHUSERS
  AUTHS -->|"Forgot password"| RESET
  RESET -->|"email link"| W_RESET
  W_RESET -->|"set new password"| AUTHUSERS
  AUTHUSERS --> TRIG --> T_PROF
  AUTHUSERS --> JWT --> SESS
  SESS --> SECST
  AUTHS --> AGEG
  AGEG -->|"age_confirmed_at,<br/>teen defaults"| T_PROF
  AGEG --> ONB
  ONB -->|"goal, days, body,<br/>consent, name"| T_PROF
  ONB -->|"race goal"| PBUILD
  ONB --> HOME

  %% ═════════════ Home ═════════════
  HOME --> TODAY & WGOAL & MISS & PACET & HAPN & FEEDCARD & RIVAL
  TODAY --> PSESS
  PSESS --> RUNTAB
  WGOAL -->|"weekly target<br/>follows the plan"| PLAN
  MISS -->|"claim_mission_reward"| RPCS
  PACET --> STORE
  RIVAL -->|"reads zone_attacked"| T_NOTIF
  HAPN -->|"live friends"| REALT
  FEEDCARD --> FEEDS

  %% ═════════════ Running ═════════════
  HOME --> RUNTAB
  RUNTAB --> COUNT --> ACTIVE
  RUNTAB -.-> TREAD
  ACTIVE --> GPSFG --> GPSF --> ACTIVE
  GPSBG --> BGBUF --> GPSF
  ACTIVE --> CKPT
  RECOVER --> CKPT
  ACTIVE <--> PAUSE
  ACTIVE --> LIVEACT
  ACTIVE --> VOICE
  ACTIVE -->|"every 6 s if sharing"| T_LIVE
  ACTIVE -->|"safety link<br/>every 15 s"| T_LIVE
  T_LIVE --> REALT
  REALT -->|"friend markers,<br/>cheers"| ACTIVE
  FRIEND -->|"send_cheer<br/>mutual follow, live"| RPCS
  ACTIVE --> FINISH
  FINISH --> SQLITE
  FINISH --> SUMMARY
  SUMMARY --> EDITACT
  SUMMARY --> SHARE
  SUMMARY -->|"write workout"| HEALTHW
  EDITACT -->|"photos"| B_FEED
  RECOVER --> POSTRUN
  TREAD --> SQLITE

  %% ═════════════ Sync ═════════════
  FINISH --> POSTRUN
  POSTRUN --> PUSHRUNS
  PUSHRUNS -->|"upsert run"| T_RUNS
  PUSHRUNS -->|"full GPS trace"| F_PROC
  F_PROC -->|"verified distance,<br/>zones, PACE"| T_RUNS
  F_PROC --> T_TERR
  F_PROC --> T_PACE
  F_PROC -->|"zone attacked push<br/>conquest and attack posts"| T_NOTIF
  F_PROC --> T_SOC
  POSTRUN --> PUSHPROF --> T_PROF
  POSTRUN --> PULL
  PULL --> SQLITE
  POSTRUN --> FEEDPOST --> T_SOC
  POSTRUN --> PLANTICK --> T_TRAIN
  POSTRUN -->|"Plus and consent"| DEBRIEF
  SQLITE -.- ASYNC

  %% ═════════════ PaceX and plan ═════════════
  HOME --> COACH
  COACH --> CONSENT -->|"ai_consent_at"| T_PROF
  COACH -->|"message, local date"| F_COACH
  DEBRIEF --> F_COACH
  WBRIEF --> F_COACH
  F_COACH -->|"runs, plan, zones,<br/>profile, shoes"| X_ANTH
  F_COACH --> T_TRAIN
  F_COACH --> SCARD
  F_COACH --> PCARD
  SCARD -->|"Add to my plan"| PLAN
  PCARD -->|"Apply or Undo<br/>validated on phone"| PLAN
  PBUILD --> T_TRAIN
  PLAN --> T_TRAIN
  PLAN --> LOCALN
  PLAN --> CHECKIN
  CHECKIN --> PLAN
  PLAN --> PSESS
  PLAN -->|"watch workout"| F_EXPORT

  %% ═════════════ Profile ═════════════
  HOME --> PROFILE
  PROFILE --> EDITP & FOLL & GEAR & SHAREP & STATS & LB & SET
  EDITP -->|"photo, cleaned of EXIF"| B_AV
  EDITP --> T_PROF
  GEAR -->|"shoe photos"| B_UM
  GEAR --> F_FOOT --> X_ANTH
  OTHERP -->|"set_follow, block,<br/>mute, report"| RPCS
  FOLL --> OTHERP
  SEARCH --> OTHERP
  SHAREP -->|"runivo.in/r/uuid"| W_DEEP

  %% ═════════════ Game and store ═════════════
  HOME --> TMAP
  TMAP --> T_TERR
  STORE --> RDETAIL
  STORE --> BRANDCH --> T_STORE
  RDETAIL --> F_REDEEM
  F_REDEEM -->|"redeem_reward"| RPCS
  RPCS --> T_STORE
  RPCS --> T_PACE
  MYREW --> T_STORE
  STORE --> MYREW
  T_STORE -->|"held by fraud check"| S_RED
  S_RED -->|"review_redemption"| T_STORE
  S_RED -->|"code ready or PACE back"| T_NOTIF
  LB --> RPCS
  FEEDS --> T_SOC
  FEEDS --> B_FEED
  CLUBS --> T_CLUB
  CLUBS --> B_CLUB
  CLUBS -->|"chat"| REALT
  EVENTS --> T_EVT
  CHALL --> T_EVT
  NOTIFS --> T_NOTIF

  %% ═════════════ Database rules ═════════════
  RPCS --> T_PROF & T_SOC & T_CLUB & T_EVT & T_LIVE
  TRIGS --> T_NOTIF
  TRIGS -.-> T_RUNS
  RLS -.- T_PROF
  RLS -.- T_SOC
  CRONS --> T_NOTIF
  CRONS -->|"purge stale positions"| T_LIVE

  %% ═════════════ Notifications ═════════════
  T_NOTIF -->|"AFTER INSERT + pg_net"| F_PUSH
  F_PUSH -->|"toggles, quiet hours"| T_PROF
  F_PUSH --> X_EXPO --> X_APNS --> RUNNER
  LOCALN --> RUNNER
  F_DIGEST -->|"email digest"| X_RESEND

  %% ═════════════ Settings and account ═════════════
  SET --> PRIV & BLOCKED & MAPVIS & EXPORT & DELACC & DEVICES & SUBS
  PRIV --> T_PROF
  BLOCKED --> RPCS
  MAPVIS --> T_PROF
  EXPORT --> SQLITE
  DELACC --> F_DEL
  F_DEL -->|"files"| B_AV & B_FEED & B_UM & B_CLUB
  F_DEL -->|"revoke token"| X_APPLE
  F_DEL -->|"delete person"| X_PH
  F_DEL -->|"waitlist row, then<br/>cascade delete"| AUTHUSERS
  F_DEL --> T_ADM
  DEVICES --> F_DEVO --> X_GARMIN
  X_GARMIN -->|"signed webhook"| F_DEVW
  F_DEVW --> T_RUNS
  F_DEVW --> F_PROC
  SUBS --> X_RC
  X_RC -->|"bearer secret"| F_RC
  F_RC -->|"subscription_tier"| T_PROF

  %% ═════════════ Safety link ═════════════
  VIEWER --> W_LIVE --> F_SAFE
  F_SAFE --> T_LIVE
  W_LIVE --> X_OSM

  %% ═════════════ Website ═════════════
  VISITOR --> W_HOME
  W_HOME --> W_WAIT
  W_HOME --> W_LEGAL
  W_HOME --> W_SEO
  W_WAIT -->|"join_waitlist"| T_ADM
  W_WAIT -->|"welcome email"| X_RESEND
  PARTNER --> W_PART
  W_PART -->|"application"| T_STORE
  W_HOME --> X_PH
  W_HOME --> X_SENTRY
  X_VERCEL -.- WEBG
  X_VERCEL -->|"daily digest cron"| S_API

  %% ═════════════ Studio ═════════════
  ADMIN -->|"password sign-in<br/>no MFA"| S_API
  S_API --> S_OVER & S_MOD & S_STORE & S_CONT
  S_API -->|"service role"| T_ADM
  S_MOD -->|"reported text only"| X_ANTH
  S_STORE --> T_STORE
  S_CONT -->|"broadcasts"| X_RESEND
  S_CONT --> T_EVT
  S_OVER --> X_PH
  S_API --> S_RED

  %% ═════════════ Maps, analytics, CI ═════════════
  RUNTAB --> X_CARTO
  TMAP --> X_CARTO
  ACTIVE --> X_CARTO
  TMAP --> X_ORS
  HOME --> X_ORS
  RUNNER -.->|"events, no coordinates"| X_PH
  RUNNER -.->|"scrubbed crashes"| X_SENTRY
  X_CI -.->|"checks every push"| FUNCS
```
