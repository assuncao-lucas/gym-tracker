# Pump (gym tracker) — plan

A personal app for tracking weight × reps per exercise over time, used on an iPhone.

## Decisions

| Topic | Decision | Why |
|---|---|---|
| Platform | **PWA** (web app installed on the iPhone home screen) | Built and tested entirely from Windows, free, no App Store. |
| Users | Just me for now; maybe others later | Keep the core logic portable (see "Future-proofing"). |
| Devices | Phone only; data in IndexedDB on the phone. From M6, synced to Supabase (Postgres), local-first | Losing the phone must not lose data; the app keeps working offline. |
| What is tracked | Weight × reps only | No timed sets or bodyweight-only sets. Cardio: bike rides and runs by GPS (for everyone since v0.51.0). |
| Stack | Vite + React + TypeScript, `vite-plugin-pwa`, Dexie.js (IndexedDB), a small chart library, Vitest | Small, fast and widely used. |
| Location | `C:\Users\lucas\Documents\gym-tracker` | Kept separate from research code. |
| Languages | English and Portuguese (Brazil), chosen from the phone language, switchable in Settings | Built-in exercise names are translated too; names I give my own exercises are kept as typed. |
| Hosting | Public repo `assuncao-lucas/gym-tracker` on my personal GitHub, deployed to GitHub Pages | Free; the code is public, the workout data is not (on the phone, and from M6 in Supabase behind row-level security). |

## Data model

All ids are UUIDs, and every record carries `updatedAt` plus a `deletedAt` (soft delete), so sync can be added later without migrating ids.

```ts
Exercise { id, name, muscleGroup?, notes?, createdAt, updatedAt, deletedAt? }
Workout  { id, startedAt, finishedAt?, notes?, updatedAt, deletedAt? }
SetEntry { id, workoutId, exerciseId, order, weightKg, reps, createdAt, updatedAt, deletedAt? }
Settings { unit: 'kg' | 'lb', ... }
```

Weight is always stored in kg and converted for display.

Derived values (computed, never stored):
- Estimated 1RM per set: Epley, `w × (1 + reps/30)`, with `w` itself when reps = 1
- Per exercise per session: top set (heaviest weight), best estimated 1RM, volume (Σ weight × reps)
- PRs: heaviest weight, best estimated 1RM, and most reps at a given weight

## Future-proofing (for possibly sharing it later)

- `src/domain/`: plain TypeScript (types, 1RM/PR/volume calculations, unit conversion), with no React or Dexie imports. Unit-tested with Vitest.
- `src/data/`: a repository interface (`ExerciseRepo`, `WorkoutRepo`, …) plus a Dexie implementation. The UI only talks to the interface.
- If it later becomes an App Store app (Expo/React Native), `domain/` carries over unchanged, and only `data/` (to SQLite) and the UI change.

## iPhone-specific points

- Install from **Safari**: Share → Add to Home Screen. Offline support needs **HTTPS**, so every milestone is deployed and tested on the phone.
- Request `navigator.storage.persist()`. iOS may still delete storage for sites that go unused for weeks unless they are installed, which is one reason for the backup export in M4.
- Large touch targets, a +/- stepper for weight and reps, and the numeric keypad (`inputmode="decimal"`). It has to be usable between sets with sweaty hands.
- Respect safe areas (`env(safe-area-inset-*)`) and support dark mode.

## Milestones

**M0 — Setup**
1. Install Node.js LTS (`winget install OpenJS.NodeJS.LTS`).
2. Scaffold Vite + React + TS, add the PWA plugin, Dexie, Vitest, and a linter/formatter.
3. Create the git repo, push to GitHub, and deploy with a GitHub Actions workflow to GitHub Pages (or Cloudflare Pages / Netlify if the repo stays private).
4. Install the "hello" app on the iPhone and check that it opens full-screen and offline.

**M1 — Exercises**
- List, add, rename and archive exercises. Seed a few common ones (bench press, squat, deadlift, overhead press, row).

**M2 — Logging a workout** (the core screen)
- Start a workout, add an exercise, and log sets.
- Pre-fill each new set with the previous set's values, or with the last session's values for that exercise.
- "Last time: 80 kg × 8, 8, 7" shown while logging.
- Edit or delete a set, then finish the workout.
- If the app is closed mid-workout, the session resumes when it is reopened.

**M3 — History and progress**
- History list by date, with workout details.
- Per-exercise page: chart of top set / estimated 1RM / volume over time, plus a table of past sessions.
- PR badges when a set beats a record.

**M4 — Backup and settings**
- Export everything to a JSON file (and CSV), and import JSON from a backup.
- kg/lb setting.
- Show the storage-persistence status, and remind me to back up if the last export is more than N days old.

**M5 — Nice to have**
- Rest timer, workout templates/routines, and progression hints (e.g. "you hit 3×10 last time, try +2.5 kg").

**M6 — Cloud sync (Supabase)**

Goal: losing or replacing the phone never loses data, with no manual backups, and the app can later serve other people. Each user signs in once, and their data syncs to a Postgres database in Supabase, on the free plan.

*Principles*
- **Local-first stays.** The UI keeps reading and writing IndexedDB (Dexie), so the app still works offline at the gym. Sync is a background process that pushes local changes and pulls remote ones. The app never waits on the network.
- **Same rules as backup restore.** Records are matched by UUID, and the newest `updatedAt` wins per record. Deletions are soft (`deletedAt`), so they sync like any other change. Built-in exercises are matched by `builtinKey`. Records are never hard-deleted.
- **Security comes from the database, not the client.** The Supabase URL and the public ("anon"/publishable) key ship in the public bundle, which is by design. Row-level security (RLS) lets each user read and write only their own rows. The `service_role` key never goes into the repo or the app.

*Server schema* (SQL migration files in `supabase/migrations/`, applied to the project)
- One table per local table: `exercises`, `workouts`, `workout_exercises`, `sets`, `routines`. Each mirrors the record fields in snake_case and adds:
  - `user_id uuid not null references auth.users on delete cascade`
  - `id uuid` (generated by the client); the primary key is `(user_id, id)`
  - `updated_at bigint` (client epoch ms, used to decide conflicts) and `deleted_at bigint null`
  - `server_updated_at timestamptz` (set by the server, used as the pull cursor)
- `exercises` gets `unique (user_id, builtin_key)`, so there is at most one row per built-in per user. `routines.exercise_ids` is a `uuid[]`.
- Foreign keys between user tables are **not** enforced on the server. Rows may arrive in any order, and the client already handles missing references. This avoids push-ordering bugs.
- A `BEFORE INSERT OR UPDATE` trigger on each table:
  - skips the update (`RETURN NULL`) when `NEW.updated_at <= OLD.updated_at`, so an older or repeated push never overwrites newer data;
  - otherwise sets `server_updated_at = now()`.
  
  Plain `upsert` calls from the JS client are then safe.
- RLS on every table: `select`, `insert` and `update` require `user_id = auth.uid()`; `insert` checks it with `with check`. There is no `delete` policy (deletes are soft). Account deletion goes through `auth.users` cascade (see below).

*Auth*
- **For now (only me): e-mail and password.** It works directly in the installed app and needs no e-mail to be sent. "Confirm email" is turned off in both projects, so an account is active as soon as it is created. A forgotten password is reset from the Supabase dashboard.
- **Later (other users): e-mail with a 6-digit code (OTP)**, typed into the app. A magic *link* does not work for an installed PWA on iPhone: tapping it opens Safari, whose storage is separate from the home-screen app, so the session would land in the wrong place. Google/Apple sign-in has the same redirect problem in standalone mode. Supabase only lets the e-mail templates be edited (to show the code) once a custom SMTP sender is set up; see the checklist below.
- The session (refresh token) is stored by `supabase-js` in the app's own storage, so signing in happens once per device.

*Client sync engine* (`src/data/sync.ts`, with the merge decisions as pure functions in `src/domain/` and unit tests)
- **Outbox.** A Dexie middleware records `{ table, id }` in a local `outbox` table for every write made by the app. Writes made *by* sync are flagged and skipped. Pushing sends the current row for each outbox entry; entries are removed only after the server confirms.
- **Pull.** For each table, fetch rows with `server_updated_at > cursor − 1 min` (the overlap covers transactions that commit out of order; re-applying a row is harmless). Merge them with the newest-wins rule, then store the new cursor in a local `syncState` table.
- **When it runs:**
  - on app start and on `visibilitychange` to visible;
  - on the `online` event;
  - a few seconds after the last local write (debounced);
  - from a "Sync now" button.
  
  Only one run at a time; retry with backoff after errors.
- **First sync on a device** (local data is not yet linked to an account):
  1. Pull everything.
  2. Re-map local built-in exercise ids to the server's ids by `builtinKey`, rewriting references in `sets`, `workoutExercises` and `routines`. This reuses `planMerge` from backup.
  3. Push all local records.
  4. Record the account id as the owner of the local database.
- **Another account on the same phone:** if someone signs in with a different account than the one that owns the local data, ask before replacing the local data. Accounts are never mixed.
- **Signing out** stops syncing. It offers "keep the data on this phone" or "remove it" (the data stays safe in the cloud).
- **Settings and preferences** (theme, unit, rest, language) stay per device for now.
- **Known limits:**
  - Conflicts are resolved per whole record, using each phone's clock: a phone with a badly wrong clock can win a conflict it should lose. That is acceptable for one person on one or two devices.
  - There is no real-time push from the server; another device's changes appear on the next sync.

*UI* (Settings → Account)
- Signed out: e-mail field → "Send code" → code field → "Sign in".
- Signed in: e-mail, sync status ("Synced at 15:32", "3 changes waiting", or the last error), "Sync now" and "Sign out".
- A small indicator in the Workout screen header when changes are waiting and the phone is offline.
- The backup section stays (export, CSV, restore). The reminder to back up turns off while sync is working.

*Operations*
- **Project:** created by me in the Supabase dashboard (`pump` in `ca-central-1`, `pump-dev` in `us-west-2`).
  - Free plan limits: 2 active projects, 500 MB database. A set row takes a few hundred bytes, so this holds millions of sets.
  - Use two projects: `pump` (real data) and `pump-dev` (testing). The URL and key come from Vite env vars (`VITE_SUPABASE_URL`, `VITE_SUPABASE_KEY`), set as GitHub Actions variables for the deploy. Without them, the app builds with sync off.
- **Pausing:** free projects pause after 7 days of low activity. The data is kept, but the project has to be restored from the dashboard. Regular training keeps it active; the backup job below also queries it every day.
- **Backups** (the free plan has no automatic database backups): a scheduled GitHub Action runs every day.
  - It runs `pg_dump` with the connection string from a GitHub secret.
  - It **encrypts** the dump (e.g. with `age`) before saving it, because artifacts of a public repo are visible to others. It keeps the last few dumps.
  - The restore steps get written down and tested once.

*Checklist before opening it to other people* (not needed while it is only me)
- [ ] **E-mail sender.** Create a Gmail account just for the app, not my personal one. Turn on 2-step verification and create an app password. In both projects (Authentication → Emails → SMTP Settings), enable custom SMTP with these values:

  | Field | Value |
  |---|---|
  | Host | `smtp.gmail.com` |
  | Port | 465 |
  | Username | the new address |
  | Password | the app password |
  | Sender name | Pump |

  Limit: about 500 e-mails a day. If it grows, register a domain and use a transactional service (e.g. Resend, free tier 100 a day).
- [ ] **E-mail templates.** Put the code `{{ .Token }}` in the **Magic Link** and **Confirm signup** templates.
- [ ] **Site URL.** Set Authentication → URL Configuration → Site URL to `https://assuncao-lucas.github.io/gym-tracker/`.
- [ ] **Sign-in by e-mail code** in the app (OTP), replacing or alongside the password. Add "forgot password" if passwords stay.
- [ ] **Turn "Confirm email" back on**, so nobody can create an account with someone else's address.
- [ ] **Privacy page** (LGPD): what is stored, where (Supabase), why, for how long, and how to delete it.
- [ ] **"Delete my account"** in Settings: a `security definer` SQL function that deletes `auth.users` where `id = auth.uid()`; the cascade removes the user's rows. No server or service key needed.
- [ ] **Usage.** Watch the free-plan limits (database size, e-mails, auth rate limits) on the dashboard.

*Steps*
1. **M6.0 Project** (me): create the Supabase account with my personal e-mail and the `pump` and `pump-dev` projects; pass on the URL and public key.
2. **M6.1 Schema:** migrations with tables, triggers and RLS. Tests in `pump-dev` check that one user cannot read or write another user's rows, and that an older push does not overwrite a newer row.
3. **M6.2 Sign-in:** e-mail and password sign-in, account creation, session handling, sign-out (Settings → Account).
4. **M6.3 Sync engine:** outbox, push, pull and cursors. Unit tests against an in-memory fake server, covering:
   - offline edits;
   - the same record edited on two devices;
   - deletions;
   - interrupted pushes.
5. **M6.4 First sync and migration:** link the existing phone data to the account (built-in id re-mapping). Tested with a copy of my real backup in `pump-dev` before pointing the app at `pump`. (done: first sync in v0.6.0; another account and sign-out choices in v0.30.0)
6. **M6.5 Operations:** the encrypted backup Action, with a restore drill. *In the backlog (decided 2026-12-15): see "Encrypted database backups".*
7. **M6.6 Multi-user readiness:** the checklist above. Do this only when someone else is going to use it.

**M7 — Rest alarm in other apps (Web Push)**

*Status: shipped in v0.43.0 (2026-12-18), set up on pump-dev and pump; working on the iPhone since the job fix (migration 20261218130000: the first version of send_due_rest_alarms() dropped every alarm, because UPDATE … RETURNING gave back fire_at already cleared).* It was on hold from 2026-12-11, waiting for the native app (AlarmKit: offline, no server, rings in silent mode; see *Later: native iPhone app*); resumed because the native app is not coming soon. The same Web Push also covers Android.

*Spike results (iPhone, pump-dev, cron every second):* the push arrived 3 s after the alarm time (about 1 s waiting for the cron, 1 s in the function, 1 s for Apple). In silent mode it did not vibrate, and Spotify's music did not dip; I am fine with that (the notification still shows). `npm:web-push` runs in the Edge Function when its `generateRequestDetails` builds the request and Deno's `fetch` sends it (its own sender needs Node sockets).

*Changes from the plan below, as built:* one table, `push_devices` (a phone's subscription and its one pending alarm), instead of two; the cron runs **every second** (not 5) and calls `send_due_rest_alarms()`, which takes the due alarms (clearing them, so none goes twice), drops those over a minute late, and posts them to `send-rest-alarms` with a secret read from **Vault** (no secret in the migration); the function needs no database access. No 3 s grace: the alarm is at the end of the rest, and the app, if on screen 2.5 s before the end, calls it off (and sets it again if left before the end). Endpoints are limited to the push services (table check and function). Set-up: supabase/README.md.

*Goal.* When a rest ends while I am in another app (Spotify, WhatsApp) or the screen is locked, the phone tells me. Today it cannot: iOS freezes a web app as soon as it leaves the screen, so nothing in it can run, and the bell is silent. The one thing that reaches a frozen home-screen web app is a **push notification sent by a server** (iOS 16.4+). So the app tells Supabase when the rest ends, and Supabase sends the push at that time.

*What it will and will not do*
- A notification ("Rest over: next set!") with the **standard notification sound**, over the music (iOS lowers the music for a moment). Web Push cannot use a custom sound, so it is not the bell.
- It obeys the **silent switch and Focus**: in silent mode there is no sound, but the phone still vibrates, if vibration in silent mode is on in the iPhone settings. That is better than today, where a frozen app does nothing at all.
- It arrives **a few seconds late**: the server checks every few seconds, then Apple delivers the push.
- It needs internet, a signed-in account and, once, permission for notifications. A refusal is permanent: iOS never asks again, and it has to be turned on in the iPhone settings.
- While the app is on screen, the bell rings as today and no push is sent (see *Avoiding a double alarm*).

*How it works*
1. **Subscribe** (once per phone). Settings → Rest gets a switch, "Notify me in other apps". Tapping it asks iOS for permission. The request must come from that tap, never on load. It then subscribes the service worker to push with the app's public VAPID key and saves the subscription in Supabase.
2. **Schedule.** Starting a rest writes an alarm row: `fire_at = end of rest + 3 s`, plus the notification text in the current language. Changing the time (±15 s) moves the row; ending the rest early deletes it.
3. **Send.** A `pg_cron` job runs every 5 seconds. It is plain SQL: if any alarm is due and unsent, it calls an Edge Function through `pg_net`. The function reads the due alarms and their subscriptions, sends each push signed with the private VAPID key, and marks the alarms sent. It also deletes subscriptions Apple reports as gone (HTTP 404/410).
4. **Show.** The service worker's `push` handler always shows the notification. iOS revokes the permission of a site that receives a push without showing one. A tap on the notification opens or focuses the app.

*Avoiding a double alarm* (bell in the app and push on top)
- The alarm fires 3 s after the end of the rest. If the app is on screen when the rest ends, it rings the bell and deletes the alarm at once, well within those 3 s and before the next 5-second check.
- If the app is frozen, nothing deletes the alarm, so the push goes out: 3 s plus up to 5 s for the check, plus delivery.
- The alarm is written when the rest starts, inside the tap, not when the app is hidden. A request sent while iOS is freezing the app may never leave the phone.

*Server schema* (a new migration in `supabase/migrations/`, applied to `pump-dev` first)
- `push_subscriptions`: `user_id`, `device_id` (a random id kept in `localStorage`), `endpoint`, `p256dh`, `auth`, `created_at`. Primary key `(user_id, device_id)`.
- `rest_alarms`: `user_id`, `device_id`, `fire_at timestamptz`, `title`, `body`, `sent_at`. Primary key `(user_id, device_id)`, so a phone has at most one alarm; starting a rest upserts it.
- RLS as in M6: each user can read and write only their own rows, and the grants go to `authenticated` only. The Edge Function uses the service key that Supabase gives it in its environment; that key never leaves Supabase. Old sent alarms are deleted by the same cron job.
- `scripts/check-sync-schema.mjs` (or a new script) checks on `pump-dev` that one user cannot see or change another user's subscriptions or alarms.

*Edge Function* `send-rest-alarms` (TypeScript on Deno, in `supabase/functions/`)
- Web Push library: try `jsr:@negrel/webpush` (written for Deno), or `npm:web-push`. The M7.0 spike picks one.
- It is safe for anyone to call: it only sends alarms that are already due. So it needs no extra secret; the cron job calls it with the project's public key.
- Invocations: only when an alarm is due, so about one per rest. That is far below the free plan's monthly limit; a call every 5 seconds would not be (about 518,000 a month).

*Client*
- **Service worker:** add a small `public/push-sw.js` (`push` and `notificationclick` handlers), loaded through the PWA plugin's Workbox `importScripts` option. The rest of the generated service worker stays as it is.
- `src/data/push.ts`: subscribe/unsubscribe, upsert and delete the alarm. The decisions (when to schedule, move or cancel; the `fire_at` time) are pure functions with unit tests.
- The rest timer calls it on start, ±15 s, stop and finish-on-screen. Failures are silent: no network just means no push, and the bell still works on screen.
- Settings → Rest: the switch, its state (on; off; blocked in iPhone settings; needs sign-in) and a "Send a test notification" button.

*What I do* (I give the exact SQL and commands; the private key and the service key never pass through Claude)
- In both projects, enable the `pg_cron` and `pg_net` extensions (Database → Extensions).
- Generate the VAPID key pair on my computer (`npx web-push generate-vapid-keys`). The **private** key goes only into the project's Edge Function secrets. The **public** key goes into the app's `.env` files: it is public by design.
- Deploy the Edge Function, either in the dashboard's function editor or with the Supabase CLI.
- Run the cron SQL in the SQL Editor.

*Steps*
1. **M7.0 Spike** (on `pump-dev`):
   - check that a `5 seconds` cron schedule runs on our Postgres version (older Supabase versions refused sub-minute jobs; the fallback is every minute, with alarms up to a minute late);
   - check that the chosen Web Push library works in an Edge Function;
   - send one test push to my iPhone from a hand-made subscription.
2. **M7.1 Server:** the migration (tables, RLS), the Edge Function, the cron job and the schema checks, all on `pump-dev`.
3. **M7.2 Client:** the service worker handlers, the subscription switch in Settings, the alarm scheduling in the rest timer, the test button, and translations (pt-BR, en, fr). Unit tests for the scheduling decisions.
4. **M7.3 iPhone test, then production:** tested on my iPhone against `pump-dev`:
   - a rest ending in Spotify, in WhatsApp and with the screen locked;
   - with the app on screen (bell only, no push);
   - ending early, and ±15 s.

   Then the same setup on `pump` and a release.

## Next: the cats dress up for holidays (user, 2026-12-15; Christmas done in v0.31.0)

For Christmas (the coming week), every cat wears a Santa hat; the idea extends to other holidays. It is scheduled: on given dates the cats change by themselves, with no release needed then.

- **What changes:** an accessory drawn over the cat (SVG, like the cats), in every pose (face, lift, sleep) and every place (start screen, workout panel, records, summary, tour, Settings, podium). The coats stay.
- **Calendar:** a table of holidays with start and end dates (fixed dates, or computed from Easter for the moving ones: Carnival, Easter), checked against the phone's date; the latest release carries the whole year, so nothing has to be published on the day.
- **Christmas first:** Santa hat, Dec 18–26, with snow falling behind the cat (done in v0.31.0; the sleeping cat wears it over its ears).
- **New Year (done in v0.55.0):** Dec 30–Jan 2, tiara, fireworks, white flower garland, champagne in an ice bucket; the colourful garland is kept for Carnival and the party hat for a birthday.
- **Carnival (done in v0.57.0):** Easter − 50 to − 47 days, silver sequinned mask with lace and a white spray, colourful garland, confetti and streamers.
- **The other holidays (to draw):** the dates are in `domain/holidays.ts` already, each shown once its drawing exists: Easter bunny ears (Good Friday to Easter Sunday), Festa Junina straw hat (Jun 13–29), Halloween witch hat (Oct 29–31).
- Decided: no Settings switch to turn the costumes off.

## Next: feedback from the first real workout (2026-12-12)

Done in v0.12.1: Finish also at the bottom of the workout; set fields saved while typing and when the
app goes to the background; a new weight fills the planned sets below that were empty or at the old
weight. Already there: the language follows the phone's until one is picked in Settings.

To do, one release each, in this order (user's choices):

1. **Workout summary** after Finish: duration, exercises and sets done, volume, muscle groups,
   weight records, exercises whose top weight went down, against the last time. With a record, a
   celebration: the cat lifts dumbbells with an extra plate per record, and beside it, in the log
   sheet's handwriting, the old weight is struck through and the new one written, with "Record!".
   The same summary, without the celebration, opens from the history.
2. **History by calendar** (done in v0.14.0; calendar on top, latest workout below, at the user's request): the latest workout on top; below, a month calendar with a dot on each
   day trained (arrows to change month); a day opens its workout's summary.
3. **Tutorial** (done in v0.15.0, with the first impression below) for newcomers: a guided tour through each screen (pairs with the "first impression"
   idea below).
4. **Supersets and drop sets** (done in v0.16.0, as proposed and confirmed by the user):
   - superset: exercises grouped in the workout or routine; the rest timer starts only after the
     set of the group's last exercise; grouped cards joined by a bar;
   - drop set: each drop logged as a short set marked "drop", attached to the set before it and
     starting no rest (pyramids already work: each set has its own weight).

## Later: ideas for the start screen (to do)

- **Progress summary:** a short line on the start screen about recent progress, e.g. "this week: 2 records, +5 kg on the bench press", so the progress (now inside each exercise's page) is visible every day. (done in v0.33.0)
- **First impression for newcomers** (done in v0.15.0): before there is any data, say where to start: import a trainer's PDF, create a routine, or start a free workout. Matters if the app is ever shared.

Suggested 2026-12-11 and kept for later by the user.

- **"Start workout" is confusing for newcomers** (user, 2026-12-13): the big button opens an empty (free) workout, but most people train from a routine. Options discussed: (1, recommended) an adaptive main button: no routines → hide it (the "Where to start?" cards already offer a free workout); with routines → "Start ‹next routine›" plus a smaller "Free workout" (the next one in sequence needs `workouts.routineId`, a new Supabase column in both projects; without it, suggest the routine done longest ago, guessed from exercises); (2) the button opens a chooser: routines, then "Free workout"; (3) rename it "Free workout" and move it below the routines. Kept in the backlog by the user. (Settled in v0.33.0 by the Home tab: no big button; the next-step card starts today's planned routine, and without a plan it suggests none, since an old routine may be long out of use.)

## Next: workout screen feedback (user, 2026-12-14)

Being worked on, in this order:

- **Stage 2, the workout screen** (done in v0.28.0): a small fixed bottom bar, always there, with the workout time and Rest (also when the cat is hidden by the setting); the cat panel can be minimized to just that line (in "cat always" mode the cat comes back when maximized or with the next rest); exercises collapse and expand, and an exercise collapses by itself with a notice when its last set is ticked, showing a "done" check that follows the sets only (never ticked by hand; unticking a set removes it); coming back to the Workout tab returns to where the user was (the current or last exercise); exercises reorder by drag and drop, and done exercises move to the top (a setting, on by default).
- **Stage 3, supersets interleaved:** the exercises of a superset shown together, round by round (A1 under B1, then A2 under B2…), one rest and one tick per round; unlinking stays. (done in v0.29.0)
- **PDF import ("O Personal Digital"):** supersets written as "conjugado com" (done in v0.27.2).

## Later: from the same feedback (to do)

- **Swap an exercise on the spot** (the machine is taken): pick a similar exercise, a search list ranked by similar names first; the sets move over. (done in v0.32.0)
- **A workout logged without ticking anything** (a user wrote every load and never ticked a set): finishing now discards unticked sets. Options: ask "save the sets as written?" and keep those with reps (filled or prefilled), or tick them all. To decide.
- **A separate start tab**: a home tab apart from the Workout tab; some people get stuck in a started workout and can't find the way out. (done in v0.33.0)

## Later: merge identical exercises (done in v0.18.0)

Two exercises registered with names that differ by a word or a character ("Supino reto barra" and "Supino reto com barra") are often the same exercise, and should share one history. Requested 2026-12-12.

- **When creating (the safer path):** today the form only rejects an *exact* name match (ignoring case and accents, in any language). Add a similarity check against every exercise (built-in and custom, in all languages): small edit distance, the same words in another order, one word more or less. If a likely match exists, ask "Did you mean *X*?" with **Use X** (adds X instead, to the workout or routine) or **Create anyway**.
- **After creating:** a **Merge into…** action on the exercise's page. Pick the exercise to keep (search list, likely matches first), see what moves ("12 workouts, 2 routines"), and confirm. Then every workout entry, routine entry, prescription and superset of the merged exercise points to the kept one. The merged exercise is soft-deleted, so sync and other devices follow. Records and the progress chart are then computed over the joined history.
- **Edge cases:** a workout that has both exercises gets one card (sets joined in order); a routine that has both keeps the first. A built-in can be kept but never merged away. The merge must sync as ordinary updates (no hard deletes, RLS forbids them). The kept exercise's name and muscle group win, with the option to rename it first.

## Later: catalogue of routines by muscle group (to do)

A catalogue of ready-made routines, grouped by muscle group (chest, back, legs, shoulders, arms, core…), to browse and copy into one's own routines, then edit like any other. Requested 2026-12-12; details (who writes the routines, how many per group, levels) to decide when it is picked up.

## Later: gendered wording (to do)

When accounts can record the user's gender (only if they choose to give it), texts in languages with grammatical gender use the matching form: Portuguese "Pronto/Pronta", French "Prêt/Prête", Spanish "¿Listo/Lista para…?", "Bem-vindo/Bem-vinda" and the like. Without that information, keep the current wording or a neutral phrasing. Implementation idea: translation keys with optional `.f`/`.m` variants picked by a profile field, falling back to the plain key. Requested 2026-12-11.

## Performance as the history grows (user, 2026-12-16; first pass done 2026-12-17)

Measured in Edge with the CPU slowed 4× (closer to an iPhone), on a synthetic history of 4
workouts a week, 6 exercises each, 4 sets each (5 years = 25,000 sets), in ms until the screen
shows / main thread blocked:

| Screen | empty app | 5 years, before | 5 years, after | 10 years, after |
| --- | --- | --- | --- | --- |
| Home (app opening) | 270 / 0 | ~1000 / 480 | 600 / 210 | 1000 / 475 |
| History | 100 / 0 | 4130 / 1230 | 205 / 55 | 350 / 270 |
| Start a routine | 130 / 0 | 260 / 190 | 255 / 0 | 355 / 470 |
| Tick a set | 250 / 220 | 270 / 300 | 280 / 250 | 265 / 300 |
| Exercise page | 65 / 0 | 250 / 120 | 105 / 0 | 145 / 55 |

(Ticking the first set costs the same with no history: the cat waking up.) Done:

- Records before each session in one pass (`withRecordsBefore`), instead of recomputing them
  for every earlier prefix: `recordWorkoutIds`, `recentProgressions`, `weekProgress` were
  quadratic in an exercise's sessions.
- `exerciseSessions` groups the sets by workout once (it filtered all of them per workout).
- `workoutContents` for many workouts (History) reads the tables once and filters, instead of a
  Dexie `anyOf` over every workout id (most of History's 4 s).
- The start screen's week line and notebook share one read of the history.

- Start screen digests (2026-12-17): each exercise's ExerciseDigest (record dates, last 30
  sessions' top loads, latest run of records) is kept in the local-only `exerciseStats` table.
  Dexie hooks on sets, workouts and exercises mark in localStorage what each write touches
  (data/statsCache.ts), before it commits; the next read recomputes only those exercises, or all
  of them when there are no marks yet (first run, version bump, local data cleared). Home now
  opens in 170 ms at 5 years and 230 ms at 10 years (slowed 4×); the first opening after the
  update still reads everything once (600 / 1000 ms).

- History (2026-12-17): the record tags and calendar stars come from the digests too (each keeps
  its record workout ids); History reads the workouts table and only the sets of the latest day
  and of the day picked. 75 ms at 5 years, 115 ms at 10 (it was 440 / 720 ms). The dirty marks
  are read again from localStorage outside a burst of writes, so a second tab keeps its marks.
Every write still goes to the phone's IndexedDB at once (durable, survives a crash); the Supabase
sync only pushes and pulls in the background, so no "local copy synced now and then" is needed.
The measuring script is e2e/perf.mjs in the scratchpad (`node perf.mjs <label> <cpu slowdown>
<years>`), not in the repo.

## Backlog, first in line: getting to version 1.0 (user, 2026-12-20, items 1 and 2 done)

Ahead of every other backlog item. In this order:

1. **A recovery screen. Done** (`ui/CrashBoundary.tsx`). An error while drawing a tab shows "Something went wrong" in its place, with "Reload" and "Export backup"; the other tabs go on working. One around the whole app gets the same on the full screen, and `index.html` itself has a message for when the app's code does not even load. The last 10 errors stay on the phone (`errorLog.ts`), without what is typed in the app, and are never sent by themselves: the person can send them from that screen or from Settings.
2. **Permanent tests of the main paths, in a real browser. Done** (`e2e/`, `npm run test:e2e`). Every deploy waits for them, in Safari's engine (WebKit) and in Chromium: log and finish a workout, close the app halfway, edit, records, routine, trash, backup from one phone to another, sync between two phones (and with no network), the recovery screens, opening offline (Chromium only). The build under test only knows an address that does not exist, so it can never reach `pump`; `e2e/fakeServer.ts` answers for it. **A new main path, or a serious bug fixed, gets its test there.**
3. **On a real iPhone:** a bike ride of known distance with a stop of some minutes; the rest push on a slow network; the dragging gestures.
4. **Two weeks of fixes only,** with the owner and some friends training as usual. No data lost and no serious bug: call it 1.0.

Not needed for 1.0: the routine import by photo, more costumes. Later: split `WorkoutScreen.tsx` (1,500 lines) and `index.css` (5,000), once the tests of item 2 protect them.

## Backlog: usability pass (user, 2026-12-15, not started)

- **Swap exercise, even easier:** keep improving the swap flow, in a workout and in the routine
  editor (so far: swap in the editor, keyboard-aware sheets, "+ Create new exercise" above the
  search, closing the new-exercise form goes back to the list).
- **Clearer record hints in a workout:** done in v0.37.0 (records shown as the 10RM, "To beat the
  record: ↑load × reps" for each pending set's reps, "65 kg × ↑10" for a reps record, no weight
  record).
- **Consistency sweep of the whole app (done in v0.56.0):** go through every screen and flow looking for things done
  in two different ways (labels, button styles and weights, where actions sit, confirmations, how
  sheets close and go back, icons such as the pencil and the trash) and unify them.

## Encrypted database backups (M6.5, decided 2026-12-15, built 2026-12-18)

*Where it stands.* Built and tested locally with made-up data: `.github/workflows/backup.yml`, `scripts/backup/` and `docs/restore.md`. The secret is the database password alone, `PUMP_DB_PASSWORD` (host and user are in `projects.json`); each copy is loaded into an empty database before it is saved. First backup by hand on 2026-12-18. The drill on pump-dev worked the same day. The daily schedule went on with v0.44.5, whose terms of use tell about the copies. Moving `pump` from Canada to São Paulo was considered and dropped (2026-12-18).

*Why.* The data is not public: row-level security lets each signed-in account read and write only its own rows, and only I have full access (dashboard). But the free plan has no downloadable backups, so there is one copy of everyone's data. A sync bug, a wrong migration, SQL run on the wrong project, or a project left paused too long would lose it; phones keep only their own data. The backup has to be encrypted because GitHub Actions artifacts of a public repo can be downloaded by anyone signed in to GitHub. Alternatives weighed and set aside: Supabase Pro (US$ 25/month, daily backups), a private repo (Pages then needs a paid GitHub plan), a manual dump now and then (depends on remembering), the in-app export (only each person's own data).

*Design (agreed)*
- **Workflow `backup.yml`:** every day at night, and "Run workflow" by hand. It reads the server's Postgres version and runs the same version's `pg_dump` (official Docker image), so a Supabase upgrade does not break it. A failure e-mails me (GitHub).
- **Contents:** the data of every app table plus the accounts (`auth.users`, `auth.identities`: same ids, password hashes only), and the `public` schema as a safety copy (it is also in the migrations). No sessions or tokens.
- **Encryption:** `age` with a key pair. Only the **public** key (`age1…`) goes in the repo; it can only encrypt. The private key stays with me, in the password manager; Claude never sees it. Not even GitHub can read the saved backups (while a copy is being made, its machine does see the data and the database password).
- **Retention:** 30 days per artifact (about 30 copies; GitHub allows up to 90).
- **Connection:** the `postgres` user through the **Session pooler** (GitHub runners have no IPv6; the direct connection is IPv6 only), from the secret `PUMP_DB_URL`. A read-only backup user is a later hardening: it would need BYPASSRLS to see the rows.
- **Restore:** `docs/restore.md` and a script that decrypts a backup and loads it into a project with triggers off during the load (`session_replication_role = replica`, as Supabase's own restore guide does).
- **Drill:** restore the latest backup into **pump-dev** (emptied first), compare row counts, sign in with my account on the dev app; then empty pump-dev again (it would hold a copy of the real data).
- **Note:** GitHub turns off scheduled workflows of a public repo after 60 days without commits.

*Steps only I do* (no secret ever goes to Claude)
1. Install age (`winget install FiloSottile.age`) and run `age-keygen -o pump-backup.key`.
2. Keep `pump-backup.key` in the password manager; pass on only the `age1…` line.
3. In GitHub, create the secret `PUMP_DB_URL` with pump's Session pooler connection string (Supabase → Connect). It holds the database password.

## Backlog: routine import by photo or PDF, converted in the app (designed 2026-12-15, not started)

Today the user copies a prompt into their own AI and pastes the table back. Instead, the app would send a photo or PDF of the trainer's sheet to an AI model through our server and drop the result straight into the current import review.

- **Flow:** Import → "Photo or PDF of the sheet" (camera or file; photos shrunk to ~1,600 px before sending) → Supabase Edge Function `convert-routine` → a vision model with the same rules as today's prompt (one place for them) → JSON in a fixed schema (the template's columns: routine, exercise, sets, reps, weight_kg, rest, drop, superset, notes), validated → the existing review, where the user checks it before saving.
- **Server:** only signed-in, approved accounts; a daily limit per person; limits on file size and pages. The API key is a Supabase secret set by the owner (`supabase secrets set`), never in the app or the repo; a spend limit on the provider's console.
- **Kept:** the current "your own AI" path (no account needed, and the fallback when the function fails).
- **Cost (estimate, to confirm in the test):** ~5k tokens in, ~3k out per sheet: about US$ 0.08 (Claude Opus 5.5), 0.04 (Sonnet 5.5) or 0.002 (Haiku 5.5) per sheet; a few dollars a month at most for friends' use.
- **Rejected:** a model on the phone (GB downloads, iPhone memory, weak vision), a self-hosted open model (GPU cost and upkeep), on-device OCR plus rules (fragile with varied sheets).
- **Care:** the sheet (sometimes with names or a gym's logo) goes to an outside service: the terms and privacy text in the 4 languages must say so, with the existing acceptance pop-up asking again; 5–20 s per sheet, so a progress state; needs internet; malicious text in an image can only change the table, which the user reviews.
- **Steps:** (1) a test: the function and ~10 made-up sheets (good photo, crooked photo, handwritten, 2-page PDF; nothing real, the repo is public) run on the candidate models to measure accuracy and cost, then pick the model; (2) the app: the Import option, review hand-off, progress and errors in 4 languages; (3) rules: daily limit, privacy text, rollout.
- **To decide:** all approved accounts or only the owner first; the daily limit (e.g. 5); the model (by measured accuracy); the owner creates the provider account and key when the test starts.

## Later: native iPhone app (to do)
A web app cannot get the rest bell fully right on iPhone: Safari only lets a page choose the audio session *type*. "Ambient" mixes with music but the silent switch mutes it; "playback" rings in silent mode but stops other apps' music (Spotify does not resume). A native app can use "playback" with *mix with others* or *duck others*. Locked-screen alarms also need a native app.
- [ ] **Wrap the same React app with Capacitor** (no rewrite; Dexie and Supabase sync stay as they are).
- [ ] **Small native plugin for the bell:** set `AVAudioSession` to `.playback` with `.duckOthers` while it rings, so it sounds in silent mode and the music only dips for a moment.
- [ ] **Rest alarm that works offline**, with the screen locked or in another app, and no server (it would replace M7):
  - **AlarmKit** (iOS 26+): the app schedules a countdown alarm like the Clock app's. It rings through silent mode and Focus, and shows the countdown on the Lock Screen and Dynamic Island. ±15 s reschedules it and "End rest" cancels it. Needs a one-time authorization and a small Swift plugin. Check the API when starting.
  - **Fallback for older iOS:** a local notification scheduled at rest start, with the bell bundled as its sound. It obeys silent mode (vibration only there).
- [ ] **Needs:** a Mac with Xcode (I have none for now), and the Apple Developer Program (US$ 99/year) for TestFlight; with a free account the installed app expires every 7 days.
- [ ] Keep publishing the web app too (two release paths).


- **v0.1.0:** M0 setup; M1 exercises (standard list in both languages, create/rename/archive, "add to workout" from the list, and "create and add to workout" from the picker); M2 workout logging; a basic history list.
- **v0.2.0:** M3. Each exercise has a progress page (tap it in Exercises, in a workout or in History): personal records (heaviest, best estimated 1RM, best volume), a chart of estimated 1RM / top weight / volume over time with 3M/6M/1Y/All, and the list of workouts. PR badges on record sets while logging and in History. **Load estimate**: the weight for 1–15 reps from the latest, best or a typed-in 1RM (inverse Epley, rounded to 2.5 kg / 5 lb).
- **v0.3.0:** M4. Settings → Backup: save a JSON backup (share sheet on the phone: Files, iCloud Drive, mail), restore one (merged into the phone's data, newest version of each record wins, nothing deleted; built-in exercises matched by key so nothing is duplicated), and export a CSV with one row per set (`;` and decimal comma in Portuguese). The Workout screen reminds to back up when finished workouts are in no backup and the last one is over a week old.
- **v0.4.0:** M5. Sets are *planned* until ticked ✓ (unticked sets are dropped when the workout is finished, after a confirmation). **Rest timer**: a bar above the tabs with −15 s/+15 s, started by ✓ (Settings: duration 1–4 min, auto-start on/off), beeps and vibrates at the end while the app is open. **Routines**: create, edit and reorder them on the Workout screen, or save the current workout as one; starting a routine adds its exercises with the sets of last time as planned sets. **Progression hint**: under each exercise, the lowest reps at each recent weight that would beat the best estimated 1RM.
- **v0.5.0:** the app is now **Pump**. Colour themes (orange, the default, green and blue) and a light/dark/automatic appearance in Settings. Mascot: an orange tabby cat ("gato malhado") that lifts dumbbells on the Workout screen, sleeps during the rest and wakes up lifting when the bell rings. Gym-themed line icons in the tab bar, weight-plate points in the chart, new app icon. The URL, database and settings keep their `gym-tracker` names so existing data carries over.
- **v0.5.1:** app icon redrawn (the cat pressing dumbbells overhead, on light gray); chart points are the Workout tab's dumbbell.
- **v0.5.2:** M6.1 and M6.2. The Supabase schema (`supabase/migrations`, checked with `scripts/check-sync-schema.mjs`) is applied to `pump` and `pump-dev`. Settings → Account signs in with e-mail and password; nothing is synced yet.
- **v0.6.0:** M6.3, cloud sync. Signed in, the app pushes each change a couple of seconds after it is made and pulls other devices' changes on opening, coming back online and every 5 minutes (Settings → Account shows the status and has "Sync now"). The first sync of a phone sends everything already on it; built-in exercises are matched by key. A synced workout counts as backed up for the reminder.
- **v0.7.0:** design and polish. Settings → Cat picks the mascot's coat, after four real cats (orange, the default; tortoiseshell; white tabby; dilute calico); the app icon is the new orange cat, generated from the same drawing (`src/ui/Cat.tsx`). Bigger cats in the rest bar. French. The rest bell is louder, rings in silent mode (iOS 17+, by setting the audio session to "playback" only while it rings) and the screen stays on while resting; Settings has "Test the bell".
- **v0.7.1:** fix: the rest bell went mute after another app used the audio (e.g. a WhatsApp voice message). Leaving the app now marks the audio context stale, and the first tap after coming back replaces it.
- **v0.7.2:** the rest bell now sounds over music instead of stopping it: the audio session is set to "ambient" (starting a rest or ringing no longer pauses Spotify), and the app holds no audio between bells. In silent mode the bell is mute; a native app would fix that (see above).
- **v0.7.3:** design touches. The start screen line in Portuguese reads "Bora ~~treinar~~ malhar hoje?": "treinar" is struck through and "malhar" (a nod to the *gato malhado*) is handwritten over it in the theme colour, with a ":)" after it; other languages get only the ":)". The white tabby has its mustache-like patch under the nose.
- **v0.7.4:** the handwriting ("malhar", ":)") is Caveat Bold, embedded (`src/assets/fonts`, SIL OFL, subset to Latin) and precached, so it looks the same on iPhone and elsewhere. The lifting cats have a defined chest and six-pack, the app icon too.
- **v0.8.0:** routines from a trainer's PDF. "Importar PDF" reads a routine exported by O Personal Digital (pdf.js, loaded only when needed and not precached), matches each exercise to the catalogue (aliases, then the name in any language) or creates it in a guessed muscle group, and shows it for review. A routine keeps a prescription per exercise (sets, reps or method, rest, notes): the workout shows it, plans that many sets with the expected reps of each one (from the notes' "1x10 / 1x8…" scheme; "Método 3/7" = 3+4+5+6+7 in one set), and the rest timer uses the exercise's rest. Seven arm exercises were added to the built-in catalogue, and existing phones get new built-ins on start. Deleting a routine (also from a bin on its card) can delete the exercises its import created: built-ins never, ones in another routine are kept, ones with recorded sets are archived. Migration `20261211120000_routine_targets.sql` (applied to pump-dev and pump on 2026-12-11).
- **v0.8.1:** prescriptions can be edited: in the routine editor (opened from a pencil on the routine card, or the name) and in the PDF import review, each exercise's sets, rest (±15 s, or back to the default rest), reps or method, and notes.
- **v0.9.0:** Spanish added (detected from the phone's languages after Portuguese; CSV with decimal comma). The start screen's handwritten correction now appears in every language and is about adding load: "Bora ~~treinar~~ subir carga hoje?", "Ready to ~~train~~ lift heavier today?", "Prêt à ~~s'entraîner~~ monter en charge aujourd'hui ?", "¿Listo para ~~entrenar~~ subir peso hoy?".
- **v0.9.1:** long French and Spanish labels no longer get cut off: segmented choices share the row equally and wrap inside their button, the routine buttons drop to their own line when they do not fit, and the rest bar is more compact on 320 px screens.
- **v0.9.2:** the handwritten words no longer lose their last letter on iPhone: Caveat's glyphs overhang their box and Safari clipped the animated element to it, so the handwriting and the ":)" get padding.
- **v0.10.0:** the start screen shows what the app is for: a handwritten log sheet beside the cat whose loads are struck through and raised one row after another (after the "subir carga" correction), and the cat's dumbbell plates grow as it presses them up and shrink as it lowers them (not in the still icon).
- **v0.11.0:** the log sheet shows the user's own progress: up to three exercises whose top weight rose most recently, with the last weights at which it rose (an example until there are any; long names get their own line). The handwriting animation plays on the first visit of the day only; the cat always lifts.
- **v0.11.1:** the cat starts lifting at once when coming back to the start screen (SMIL animations without an explicit begin sat out their first cycle in an SVG added by script); the log sheet is drawn at once from the last data of the session.
- **v0.11.2:** the handwriting animation plays each time the app is opened (instead of once a day); coming back to the start screen shows it already written.
- **v0.12.0:** a workout started empty offers a routine dropdown ("Or load a routine"), which loads the routine into it like starting the routine would (prescriptions, last time's sets).
- **v0.12.1:** Finish also at the bottom of the workout; set fields saved while typing and when the app goes to the background; a new weight fills the planned sets below that were empty or at the old weight.
- **v0.13.0:** workout summary after Finish (stats, sets per muscle group, top weight vs last time) with a celebration on records (confetti, sound, extra plates, a "Record!" note, the cat eats a fish), also from History via "Summary"; finished workouts editable from History with explicit Save/Cancel; the exercise card shows the best set last time, the all-time record and three varied targets for a new record.
- **v0.14.0:** History opens on a compact month calendar (trained days filled, ★ on record days, arrows between the first workout's month and now, workouts per month); a day opens its workouts with Summary, edit and delete; the latest workout below. Weights never break between number and unit.
- **v0.15.0:** guided tour (spotlight on the real buttons, the cat's speech bubble, 8 steps) that opens once for someone with nothing recorded and can be replayed from Settings → Help; while nothing is recorded, the start screen shows where to start (import a trainer's PDF, build a routine, free workout).
- **v0.16.0:** supersets (neighbouring exercises joined in the workout or routine; rest only after the round) and drop sets ("+ Drop": about 20% lighter, no rest before it, planned again next time). Migration 20261212120000_supersets_drops.sql applied to pump-dev and pump by the user on 2026-12-12.
- **v0.17.0:** routine editor keeps [+ Exercises][Save] fixed at the bottom; the exercise picker ticks several at once, in the routine and in the workout. Routines prescribe drops (after the last set or after each, also read from "10+drop" in a PDF), and planned reps and loads (same for all sets or per set, with the record shown for reference) that fill the workout and stay editable. In the workout a small "+ drop?" sits under each set, and drop rows are indented on a tinted band. "Discard workout" also above Finish. Purple and pink colours; gray appearance.
- **v0.18.0:** merge identical exercises. Creating one whose name looks like an existing one (any language: word order, little words, plurals, typos, joined words; not a word more) lists the similar ones to use instead, also in the PDF import review; Edit → "Merge with another exercise…" moves workouts, sets and routines to the one that stays (a built-in always stays) and deletes the other.
- **v0.18.1:** similar names also include names with a word more or less ("Rosca" lists the existing curls, up to 8, after the near-identical ones). In the PDF import review, a new exercise that looks like existing ones is a marked conflict: use one of up to 3 similar ones or keep it as new; saving waits until every conflict is resolved.
- **v0.19.0:** bigger cat panel above the tab bar (big sleeping cat and clock while resting; at the end it gets up in the same spot, picks its dumbbells up from the floor and lifts); Settings → "Cat during the workout": always (the panel stays on the workout screen, cat lifting), while resting (default) or off (compact countdown). A set that beats a record is celebrated in that panel (cat with two extra plates eating a cookie, confetti, sound, "Record!"). The workout summary always shows two extra plates on records; the treat is now a cookie ("getting a cookie"). Sets of an exercise are ticked off, and unticked, in order. Tests: records follow deleted or corrected history.
- **v0.20.0:** History shows every workout of the latest training day. The calendar marks each workout with a dot (a star for a workout with a record), and a day with 4 or more workouts gets a ring. A dumbbell beside each exercise, in History and in the workout summary, opens that exercise's chart, with a legend explaining it.
- **v0.21.0:** in-app updates. A new version downloads in the background and waits; the app never reloads by itself. "A new version is available — Update" shows only on calm screens (the start screen with no workout running, and Settings; not while resting), and Settings → "Check for updates" looks right away. After the reload the app comes back to the same tab and says what happened. Without a service worker (no HTTPS, like the LAN preview) the button just reloads.
- **v0.22.0:** "Finish" is now "Finish workout" (it read as finishing a set), and it always asks before ending the workout; the workout header has two rows (start time and Discard; Rest and Finish workout). In an exercise's chart, workouts on the same day share one x: two values stand one above the other joined by the line, a repeated value is one dumbbell, and the tooltip lists the day's values.
- **v0.23.0:** accounts by invitation, to share Pump with close friends. A new account waits for the owner's approval ("under review"; enforced by row-level security: only approved accounts sync), and accepts the terms of use and privacy (4 languages; anonymised workout data may be used only to improve the app). Accounts from before the terms get a pop-up asking to accept them. The owner (admin) approves or rejects in Settings → Accounts, which also lists active accounts with their workouts in the last week, month and in all; an e-mail per sign-up via Resend (Edge Function notify-signup, set up by the owner). Sign-up asks for the password twice, with an eye to show it and a checklist of the rules (6+ characters, lower and upper case, a digit, a special character); a repeated e-mail says the user already exists. Settings → Delete my account (not for the admin). Migrations 20261213120000, 20261213130000 and 20261213140000, applied to both projects by the user.
- **v0.24.0:** an install guide, for friends opening Pump in a phone browser. A start-screen notice (can be hidden for good) and a Settings section open step-by-step instructions to add Pump to the home screen: iPhone (Safari; Chrome, Edge and Firefox on iOS 16.4+) and Android (Chrome, Samsung Internet, Firefox), starting with the browser in use (`src/install.ts` detects it from the user agent). Chrome on Android also gets an "Install now" button (its `beforeinstallprompt`). The iPhone tab warns that the installed app keeps its data apart from Safari: sign in or back up first. Hidden once the app runs from the icon.
- **v0.25.0:** a new look. New app icon: the orange cat lifting the double plates on a light-blue background, over an orange band with "PumP" in cut-out athletic letters (a compact maskable version for Android, `pwa-maskable.svg` + `scripts/maskable-icon.mjs`). New "Blue" appearance (background #cfe6ff, near-white cards), which is also what Auto uses when the system is light. Settings ends with an animated podium spelling "PumP" in cut-out letters in the theme accent: the orange cat lifts in 1st, the tortie lifts alternately in 2nd, the white cat lifts in 3rd and the dilute naps on the floor. `Cat` gained `alternate` and `delay` props.
- **v0.25.1:** a lighter "Bluish" appearance (was "Blue"; background #eef6ff, white cards), still Auto's light mode; the icon background follows. The appearance row sizes each option by its word, so "Azulado" no longer breaks. Fix: Gray turned black when the system was dark (since v0.25.0). The tour opens by saying Pump helps you progress your loads and, without an account, ends by asking for one in Settings → Account, so the history is always saved. The lifting cat on the start screen and in the workout panel has double plates; records keep the triple ones.
- **v0.25.2:** "Where to start?" opens with a "Create an account" card for signed-out newcomers; it opens Settings on the sign-up form, scrolled into view (a one-shot request, `requestSignUp` in accountContext). Fix: the password eye now shows the state (crossed while hidden, open while visible), in sign-in and sign-up.
- **v0.26.0:** import a workout from a spreadsheet template (one row per exercise: routine, exercise, sets, reps, weight_kg, rest, drop, superset, notes; headers in any of the 4 languages). "Import" opens a sheet: copy instructions for the user's own AI (template, rules, example) and paste its table back (CSV with ; , or tabs, or a Markdown table), or download the template (.xlsx with a "How to fill in" sheet and Text-formatted columns, so Excel keeps "12/10/8" and "1:30"; or .csv) and pick a .xlsx/.csv file. No library: `src/domain/xlsx.ts` reads and writes .xlsx with DecompressionStream (SheetJS's npm package is stale with known vulnerabilities); `src/domain/sheetImport.ts` parses the rows. The review handles several routines in turn (skip one) and keeps supersets. The PDF reader (O Personal Digital) is admin-only, inside Import. The tour mentions the spreadsheet import.
- **v0.26.1:** Settings → Backup no longer says "your workouts exist only on this phone" when signed in (they are in the account; the backup is an extra copy); "Save/Restore backup" are now "Export/Import backup", and the date shown is the last exported backup. The workout history export is its own section below Backup, with Excel (.xlsx, numbers as numbers, any region) and CSV (separator and decimal mark follow the app's language) side by side.
- **v0.27.0:** "Start a new workout" (was "Start workout") opens a chooser: free workout on top, then the routines planned for today, then the others, filtered by muscle group. Routines on the start screen filter by muscle group too (a routine shows under every group it works, "Other" included). Tapping a routine's name (catalog, today, chooser, week plan) opens its summary with Start, Edit and Delete; only Start starts it; the routine editor asks before discarding unsaved changes. Week plan: routines per weekday (Sunday first, or Monday by a tick kept on the phone), repeat every week or until a date, a draft with Clear (asked) and Save fixed at the bottom; "Planned · Today" card on the start screen. After a workout from a routine with planned loads/reps, the summary offers to raise them to what was done (never lower; per-exercise ticks). Migration 20261214120000: routines.weekdays, routines.plan_until, workout_exercises.routine_id (applied to pump-dev and pump).
- **v0.27.1:** Confirmations and alerts are in-app dialogs in the app's theme (askConfirm/showAlert + DialogHost) instead of the browser's confirm()/alert(); the confirm button is in the theme colour and names the action (Delete, Discard, Clear, Finish, Import…). "Plan the week" button moved above the Routines header. The start screen's log sheet now follows the workout summary's record rules: load records as before, and reps (estimated-1RM) records as load×reps.
- **v0.27.2:** superset rest starts when the round is complete, in any tick order (bug fix). Import review: an exercise that looks like catalogue ones offers clear choices (use one of the similar ones, create new, or pick another), and a warning at the bottom creates all of them as new at once. Trainer PDFs: "Conjugado com" pairs become supersets (reordered so partners sit together; near-zero rest dropped on the first), and "Duração" goes into the notes. The AI prompt explains how to mark supersets. Home: today's finished workouts (time, opens the summary), then only the planned routines not done yet. Week plan: at most 3 routines a day.
- **v0.28.0:** workout screen. A bar at the bottom always shows the workout's time and Rest. Exercises fold and open (round chevron buttons); ticking an exercise's last set folds it with a check and a notice, and (setting "Move finished exercises to the top", on by default) moves it up after the ones already done, the screen following it; unticking a set opens it again and moves it back below them. "Done" and "To do" titles over the two groups; joining or separating is not offered next to finished exercises. Drag an exercise (or a whole superset) by its handle or by holding a finger on its card; the new order stays in the workout only. Coming back to the Workout tab returns to the same exercise. The cat is now on/off (on by default; "always" and "rest" become on): ⌄ 🐱 minimizes it for the rest of the workout, rests included, ⌃ 🐱 brings it back; a record with it minimized gets its own line. Settings are kept with the account (in the login's user metadata, newest change wins; a phone installed again takes the account's). Import: the conflict warning lists each conflicting exercise as a link to it.
- **v0.28.1:** default rest: 30 s, 1 min, 1:30, 2 min or Other (typed as m:ss or seconds, more than zero and up to 30 min, with Save; 3 and 4 min kept for those who had them, shown as Other). The cat hint in Settings names the 🐱 button instead of chevron glyphs.
- **v0.28.2:** a superset in the workout has one stripe along all its cards (in progress, or finished and folded on top), instead of one per card.
- **v0.29.0:** a superset in the workout is one card, done round by round: its exercises (A, B…) with their past on top, then "Round n" with a row per exercise and one tick that ticks the round off and starts the rest; uneven sets leave extra rounds to the exercise with sets left; "+ Add round"; it folds and moves up as one when done. In a superset an exercise can only be taken out of it (Remove only alone). Joining goes to the top of the superset's card; taking out or splitting keeps the exercise where the superset was on the screen.
- **v0.30.0:** M6.4. Signing out offers "keep the data on this phone" or "remove it from this phone" (it stays in the account; removing waits until every change is sent, so it is off while offline with changes waiting). Signing in with another account than the phone's data asks right away (and in Settings → Account): "Use this account" (the other account's data leaves the phone, staying in its account; changes of it not sent are warned about, with Export backup) or Sign out; accounts are never mixed. The owner's e-mail is kept to show whose data it is (masked). Workout: a "How to" card (once, then from the title bar) with the rules in bullets; sets are done in order (a set opens, to fill in and tick off, once the one above is done; a tap on a closed one says which to finish), and a superset's rounds likewise; a set and its drops are one set with one check (fixes an exercise counted done with empty drops); "↳ + drop?" is small, under the set's number, and hidden once the set is done. Week planner: Clear under the repeat choice; Close and Save at the bottom.
- **v0.31.0:** the cats dress up for holidays: from Dec 18 to 26 every cat wears a Santa hat (fluffy band, its tip folding over with the pompom hanging) and snow falls slowly behind the lifting and sleeping cat (still flakes when motion is reduced). A holiday table (dates, Easter computed) drives it from the phone's date; the other holidays are listed, to be drawn.
- **v0.31.1:** workout "How to": a tip that exercises can be reordered by holding a card and dragging it; the drops and superset tips removed; smaller text. While the card is open (first visit or the "How to" button) the cat panel stays folded, whatever its setting, and comes back as it was when the card closes.
- **v0.32.0:** swap an exercise in the workout (the machine is taken): "Swap" on its card (also in a superset) opens a list with similar names first, then the same muscle group, then the rest, or a new exercise; exercises already in the workout are shaded and tagged but can still be picked (two cards, counted once in the summary). A confirmation names both, and says when done sets stay and when the exercise is already in. With no set done, the card changes exercise: sets, reps, drops and prescription stay, at the new exercise's loads of last time (empty without any). With sets done, those stay with the old exercise and the sets left go to a new card right after it, or right after its superset. This workout only; the routine is unchanged.
- **v0.33.0:** a Home tab apart from the Workout tab (five tabs: Home, Workout, History, Exercises, Settings). Home has the cat, a line on the week's progress (workouts out of the plan's, records, the largest load rise; last week's when nothing was done yet; opens the history), Plan the week, and a next-step card: "Where to start?" in three steps without routines; today's planned routine with a big Start; a rest day or, without a plan, no suggestion but a way to the routines; the workout in progress with Continue. The Workout tab is only the workout running (its minutes on the tab icon), or, with none, the sleeping cat, today's planned routines, Choose a routine and Free workout, and the routine catalogue (bigger Import, with an AI badge, and New routine; today's routines tagged). Starting from Home opens the Workout tab; the summary returns Home; the app opens on Workout when a workout is running. The start chooser sheet is gone. Each tab opens at its top and pages are at least screen-tall (a phone browser's hidden bottom bar left a gap under the tab bar). An empty workout shows Add exercise before "Or load a routine". The tour points at the next-step card and the Workout tab. Spanish free workout reads "Entreno libre".
- **v0.33.1:** "Plan the week" is now "Weekly schedule" and also sits in the Workout tab. Workout tab order: the sleeping cat (higher up), Choose a routine | Free workout, Weekly schedule, today's planned routines, the routines. Home: Weekly schedule above the next-step card.
- **v0.34.0:** save a workout as a routine (from its summary, e.g. after a free workout, or from a History card): an editable routine opens with every exercise, its sets, reps and loads, and a warning for exercises not done. Today's card: a quiet checklist with "Planned | Done" counts and the time each was done. Weekly schedule: hold and drag a routine to another day (at most 3 a day). Routines start with their cards folded. The routine editor is laid out like a workout: drag to reorder, "Acoplar em supersérie" between blocks, "Split superset" on the divider between two of its exercises (also in a workout's folded cards, not once the superset is done), and Swap. Loads for new reps follow Epley, rounded down to a plate step; record hints at the sets' own reps, exact to 0.1 kg. Trash icons on every discard/clear/delete; scroll to an added exercise; one Finish button, at the bottom. Swap and pick sheets: "+ Create new exercise" above the search, closing the form goes back to the list, sheets fit above the keyboard. Import: a pencil renames a new exercise. Home: a star after the week's records; the notebook is smaller, two exercises, "kg × rep.", names cut at 24 characters. Primary buttons are semibold.
- **v0.34.1:** fixes. The routine editor's Save stays on without a name: tapping it says "Enter a name." by the name field. With the iPhone keyboard up, a sheet takes all the room above it and its bottom action bar steps aside. A History card shows just "✓ Routine saved" after saving its workout as a routine (back to the button on leaving the tab; remembering it would need a new Supabase column).
- **v0.34.2:** fix: the Workout tab's today card links like the start screen's: a done routine opens its workout summary, one still to do opens the routine.
- **v0.35.0:** on an exercise card, Swap (with an arrows icon) sits above Remove, both aligned left, also in superset cards (Remove added there, as in the routine editor) and in the routine editor; no rest after the workout's last set, with an "all done, ready to finish" notice; muscle-group chips in Exercises; "Start another workout" opens the routines; the cat panel starts minimized and opens at the first rest; every routine start folds all cards and opens at the top.
- **v0.36.0:** numbers shown with up to two decimals everywhere; a "Best set" (weight × reps) chart metric, its set shown in the tooltip and the workouts list; reps records (more reps than ever at a weight lifted before, or heavier): an outlined "PR reps" tag, a "for a reps record at this weight" hint, a line in the workout summary and home log sheet, a "Reps records" table on the exercise page; record hints follow records set during the workout; the workouts list under the chart shows 10 at a time.
- **v0.37.0:** records as the estimated 10RM (weight for 10 reps, Epley) instead of the 1RM, counting only sets of 5 reps or more, with "What is the 10RM?" on the exercise page; no weight records (top weight keeps its reps); in a workout, "Record: … · top weight · best set" and "To beat the record: ↑load × reps" for each pending set's reps (exact, not rounded), "65 kg × ↑10" for a reps record, all kept to the records from before the workout; the Best set chart reads weight × reps (volume in the tooltip); the exercise page's reps records became the heaviest weight for each number of reps; the load estimate is no longer rounded to 2.5 kg.
- **v0.38.0:** performance as the history grows: records before each session in one pass (was quadratic), History reads only the sets on screen, and the start screen and History's record tags come from per-exercise digests kept in a local-only table, recomputed only for the exercises written to (Dexie hooks mark them in localStorage). With 5 years of synthetic history and the CPU slowed 4×: Home 170 ms (was ~1 s), History 75 ms (was 4.1 s). No visual change, no server change.
- **v0.39.0:** in a workout, the record line, "To beat the record" (still with up arrows) and the reps hint follow records set earlier in the same workout (the PR tags still compare with the records from before it); a set at exactly a hint's load is no record (the rule uses the tie load rounded to 0.01 kg, as shown); a set that loses its record (unticked or corrected) and beats it again is celebrated again; a workout just started is held at its top for 0.8 s and the scroll memory keeps nothing until then (iPhone opened some routine starts scrolled down; not reproduced on desktop).
- **v0.40.0:** two built-in exercises can be merged (a session logged under the wrong one, e.g. "Rosca Scott na máquina" for "Rosca Scott", could not be moved: the other built-in was left out of the merge list); the one that goes is archived, empty, instead of deleted. Merging only within the exercise's muscle group: exercises of other groups found by search or with a similar name are shown disabled, with the reason.
- **v0.41.0:** History: a day picked on the calendar shows its workouts below it, in place of the latest day's (no sheet), with "Back to the latest"; the calendar marks the picked day (filled) apart from today (ring). iPhone fixes: the tab and rest bars could stay mid-screen after the keyboard closed (a sheet now puts the keyboard away before closing, and the page is laid out again if the screen stayed short, WebKit standalone bug); a solid strip behind the status bar against iOS 26 dimming the top of the titles. The summary's volume tile keeps "kg" whole.
- **v0.42.0:** Trash in History: deleted workouts stay 30 days and can be restored, purged one by one or all at once (with confirmations). "Down" in the summary compares the best set by 10RM when there is no record (best sets shown before → now). A finished exercise can be swapped during a workout as a correction (done sets keep weight/reps; partial asks "Fix all" or "Only what's left"); collapsed cards show swap/remove icons, superset members aligned with normal cards. Swap and merge sheets use the muscle-group chips; swap puts "Similar names" first and "+ New" last. Merge is its own button beside Edit on the exercise page, with a clearer description; "+ Add to workout" below them; no load estimate without history. History: "Go to the latest" above the date (height kept); sheets lock the background scroll. Sleeping cat's ears fixed. Old deletions no longer re-stamp sets dropped at finish.
- **v0.42.1:** The trash closes by itself once it is empty (emptied, or its last workout restored or purged); emptying a single workout asks in the singular. Ships the M7.0 spike's test page (`push-spike/`, a separate web app on pump-dev, kept out of the app's service worker).
- **v0.43.0:** M7, the rest alarm in other apps: Settings → Rest → "Announce the end of a rest with Pump closed" (per phone, needs an account; on an iPhone, the home-screen app). Each rest writes its end to the phone's row in `push_devices`; a pg_cron job every second hands due alarms to the Edge Function `send-rest-alarms`, which sends the Web Push (about 2–3 s after the end). On screen near the end, the app calls the push off (the bell rings there). "Test the notification" button. Set up on pump-dev and pump (supabase/README.md); the spike's files are gone.
- **v0.44.0:** The rest notification picks one of eight phrases each time. The alarm is on by default for a signed-in account: once per phone (after this update, or after signing in) it turns on if notifications are already allowed, or the app asks ("Not now" / "Turn on", then the phone's own prompt); never during a workout, the tour or the terms, nor on an iPhone outside the home-screen app.
- **v0.44.1:** Shorter question offering the rest alarm (where to change it, on a line of its own).
- **v0.44.2:** Only the latest rest notification stays: a new one closes the earlier ones first (iPhones pile them up despite the shared tag), and opening the app clears them. To check on the iPhone; if iOS ignores it, try a `Topic` on the push (server side).
- **v0.44.3:** Rest notifications no longer share a `tag`: on iOS it hid all but one from `getNotifications()`, so the older ones could not be closed (WebKit bug 258922). To check on the iPhone. The white tabby has new markings (cheek and neck, chin), is a little rounder, and is bigger on the podium. A start screen test no longer depends on two workouts starting in different milliseconds.
- **Server, after v0.44.3:** `send-rest-alarms` sends every alarm with the same `Topic` (`rest`). With it and the v0.44.3 app (no `tag`), the owner's iPhone keeps only the latest notification. The piled-up ones had all shown the time "now", so they probably arrived almost together (not proven).
- **v0.44.4:** An exercise is done only when every set is ticked off, whatever its reps. Before, a set with no reps did not count, and clearing the reps to type another number (saved as 0 while typing) finished the exercise. The folded card's count and the warning when ending a workout include those sets too.
- **v0.44.5:** New terms of use (accounts are asked to accept them): data is stored outside Brazil, and an encrypted backup is made every day and kept for 30 days on GitHub. M6.5 is done: the daily backup is on, and the restore drill on pump-dev worked.
- **v0.45.0:** Ticking a set gives a quiet click and a light tap of the phone (on an iPhone through a native switch lying unseen over the ✓, `CheckButton`: scripts can no longer trigger it), and an exercise done a pencil stroke. History: the day's card is short (exercises, sets and volume, with edit and delete on top) and everything else is in View details, with each exercise's sets, its kind of record and Save as routine; the calendar stays on the day picked when coming back. Settings lost on the phone come back from the saved sign-in before the first paint, without the network. The rest notice has a cat for a symbol.
- **v0.45.1:** In the routine editor an exercise's name opens its page, over the editor, so nothing being edited is lost (an exercise merged there is replaced in the routine). There and in a workout, holding the name drags the exercise, as holding the rest of the card does.
- **v0.45.2:** The rest push no longer comes on top of the bell on a slow network: the app on screen calls it off earlier the slower the last write was (3.5 to 15 s before the end), and tries again when a write fails. One that still arrives with the app on screen is taken off the notification list at once.
- **v0.45.3:** The week's line on the start screen names its last part, "biggest gain", and counts only a rise of an exercise's 10RM record (before, any load above the last time's, even after a light workout).
- **v0.46.0:** the week's summary, a screen opened from the start screen's week line: totals against
  the week before (up to the same day while the week runs), every record, the workouts, and arrows
  through the weeks. The week starts on the day chosen in the week plan (now saved with its Save).
- **v0.47.0 (2026-12-19): bike rides with GPS, for the owner's account only for now.** Started from the Workout tab: distance, time, current and average speed, pause, then a summary with the route. The web GPS stops when the iPhone is locked or in another app (tested: no reading at all), so the screen is kept on and can be protected against touches (black, hold to unlock) for a phone carried in a basket. Stretches without GPS count as straight lines and the distance is then marked approximate. Rides are listed apart from workouts in History and in the week's summary. They stay on the phone (Dexie table `rides`): no sync nor backup yet. No indoor bike and no typed distances, by choice. To do: a real ride to check distance and battery, sync of the totals (not the route), other activities.
- **v0.48.0 (2026-12-20):** bike rides are saved in the account: the table `rides` (migration 20261220120000), synced once a ride is finished, with its full route, and so in the daily backup. Still the owner's account only, in the app (`useRidesEnabled`); the server already lets any approved account keep its own. In History each ride is a card that can be deleted, to the trash, as workouts; deleted for good, its route is erased on the server too. Standing still no longer adds distance (the GPS wanders: some 100 to 800 m in 10 minutes, simulated). Finishing a workout or a ride opens History. Before opening rides to everyone: a paragraph about the location in the terms, with a new TERMS_VERSION.
- **v0.48.1:** the backup file holds the finished rides, with their routes (the Excel and CSV sheets are still the sets only). A backup imported over a record still waiting to be sent no longer loses its mark, so it is sent. History: a symbol on each workout, as on the rides, and a legend for the calendar's marks.
- **v0.49.0:** a recovery screen when a screen, the whole app or its loading fails, with a record of errors kept on the phone; the main paths tested in WebKit and Chromium before each deploy (`e2e/`). "Finish workout" right after the last ✓ no longer asks to discard a workout with "no sets". Later, if more people join: errors sent to a table the admin sees, instead of shared by hand.
- **v0.50.0:** a Cardio tab after Workout (still the owner's account only, `useRidesEnabled`): a bike ride or a run on the same screen (`CardioScreen`), with the same GPS, summary, history, trash, backup and sync. A run is a row of `rides` with `kind` 'run' (migration 20261220150000, applied to both projects); each kind has its own longest. A running cat (`CardioCat` draws both). The pace (min/km) beside the speed. The cats' pale paws have an outline. Home: "Start workout" opens the Workout tab at its top.
- **v0.51.0:** cardio for everyone, with an account or not, with a section on the location in the terms (new TERMS_VERSION: accounts accept it before syncing again). Cardio in the week plan, beside the routines and whichever the kind: any ride or run that day does it. It is kept as a synced setting (`gym-tracker.cardioPlan`, see `ui/cardioPlan.ts`), so no migration; it is not in the backup file. Today's card and the week's line count cardio too. The real bike ride of item 3 was done: some 100 m off in 4 km, 7% of battery in 30 minutes.
- **v0.51.1:** the first day of the week ("Start the week on Monday", in the week plan) travels with the account's settings; it stayed on the phone it was chosen on.
- **v0.51.2:** an app left open in the background overnight shows the new day: what shows "today" (today's card, History's calendar, the week's line and summary, the routines' Today tag) follows the day as it turns (`ui/today.ts`: checked on coming back to the app, and every minute while open).
- **v0.52.0:** Settings → Account → "Change password": the current password is checked (by signing in again), the new one follows the sign-up rules, and the account's other devices are signed out (checked on pump-dev). "Forgot my password" needs e-mail to friends, so a domain of one's own for Resend: in the backlog. Browser tests for swapping an exercise mid-workout (`e2e/swap.spec.ts`).
- **v0.52.1:** a ride or a run going on shows on the start screen as a workout does ("In progress", its distance, "Continue ride/run"), and today's planned cardio says Continue, not Start.
- **v0.53.0:** Pump without an account allows one workout (or ride, or run); then starting another asks for an account. Whoever already used it without one gets one more, with a notice on the start screen; a sign-up waiting for approval keeps the app working. A quiet "Sign in" with a cat in the start screen's title bar (the cat as an avatar once signed in). Signing out and removing the phone's data takes the week plan too (cardio days, first day of the week).
- **v0.53.1:** usability: History cards named after their routine (deleted ones too), opened by a tap; Today says "1 planned · 3 done"; an empty History with the cat and a way to the Workout tab; the swap sheet lists every exercise of the muscle group (no "similar names"); switching sign-in/sign-up keeps the form in sight; the backup reminder can be closed (7 days); the sticky header's height is measured, not guessed; titles a little lower (iPhone's softened top edge). Faster start and History: queries that walked IndexedDB row by row (~16 ms a step in WebKit) now read at once.
- **v0.54.0:** usability, second pass. Workout: a shorter how-to (opened from its button, the screen goes up to it), "Discard workout" only at the top, Swap/Remove as small links at the foot of a card (away from the fold button; same in the routine editor), a quieter "Join in a superset" with a chain icon. Supersets: the exercises close together with their record in one line, each name over its rows in the round under way, Swap/Remove (asking which) and Separate at the foot. Routines: a tap anywhere on the card opens it (no pencil or trash), spaced cards, dragged into any order (kept with the account settings). Exercises: a one-line create button, "+ Workout" on each row. Home: a done workout with the dumbbell in Today; after signing in, routine and ride names arrive before the workouts (no generic names meanwhile).
- **v0.55.0:** New Year cats, Dec 30 to Jan 2: a golden tiara, fireworks behind, a garland of white flowers, and an open bottle of champagne spilling in an ice bucket on the floor (one bucket by the podium in Settings). The cardio cats stay as they are. Drawn but kept for later: a party hat with confetti (for a birthday) and a colourful garland (for Carnival).
- **v0.55.1:** iPhone fix, again: the tab and rest bars could stay mid-screen after the keyboard closed, when it was slow to go (the page scrolled while typing). The page is checked again a few times after a field loses focus, and at every touch, scroll and return to the app, so a short screen is mended at the next touch; if it cannot be, the sizes go once to the error log in Settings.
- **v0.56.0:** consistency pass. Sheets close only by a bigger drawn cross at the top (no Close button at the foot: workout and ride summaries, week plan, install guide, terms); notices and the rest bar use the same cross. History cards open with a tap anywhere, like routine cards; Edit and Delete are at the foot of the workout's details (a ride's Delete was already in its summary). Home's backup notice says "Export backup", as Settings does. Yes/no settings are checkboxes ("Show the cat on the workout screen"). Settings: one heading style for every part, small grey explanations, every lone button full width.
- **v0.57.0:** Carnival cats, Saturday to Shrove Tuesday (Feb 6–9 in 2027): a silver sequinned mask edged with white lace, beads round the eyes and a spray of white flowers, pearls and feathers; the colourful flower garland; round confetti and curled streamers falling behind. The cardio cats stay as they are.
- **v0.57.1:** fixes: an exercise can no longer be created twice under the same name (a double tap on Create, or a routine sheet naming a new exercise twice); the rest alarm is on by default: signed-in phones without it are asked once a day (or told how to unblock notifications), it switches itself on when permission is already granted, and turning it off in Settings stops the asking.
- **v0.57.2:** the rest alarm never turns on by itself: with notifications already allowed but the alarm off (turned off before v0.57.1, when Settings did not remember it) the app asks, once a day, instead of switching it on.
- **v0.57.3:** the rest alarm notes in the error log (Settings) what it decided and why: whether it asked (with the state on the phone), the answer, where turning it on failed, and when it was turned off. Only when it is off without having been turned off in Settings, so the log stays empty when all is well.
- **v0.57.4:** the rest alarm is checked again each time the app comes back on screen, not only when it starts: an iPhone keeps the app in memory for days, so the daily ask never came.
- **v0.57.5:** the garland sits narrower at the neck, its top ends tucked behind the head; every firework burst stays whole inside the drawing (none cut by its edge), and on a holiday the sleeping cat of the Workout tab is no longer pulled up under the header.
- **v0.57.6:** an exercise done without a load (bodyweight) no longer has a 0 kg estimated 10RM: its card names the most reps as its record and hints at the reps to beat, instead of an old set kept by a 0 kg tie and a "0 kg × 8" hint; the best set breaks ties by reps.
- **v0.58.0:** plans (fichas): routines grouped in a weekly plan in the Workout tab (dragged into, within and out of a plan), Home suggests its next routine when the week has no schedule, and a plan summary since its start or over the last N weeks (never before its start); a whole plan imported from the AI table (new plan column); log a past workout (from a routine or free, no rest or ticks, records only in the summary; move, superset and swap exercises there); duplicate a routine; the progress card shows only the last change; diagnostics for the screen left out of place after the keyboard; the trainer-PDF reader removed; the cat now gives existing users a short tour of what is new in each release.
- **v0.58.1:** wording fix in the Portuguese what's-new tour ("Esqueceu-se de anotar um treino?"); the v0.58.0 tour is still shown to whoever has not seen it.
- **v0.59.0:** Summaries screen (was Week summary): Week or Period, any period with its workouts, each exercise's progress and the cardio (rides and runs apart); plan summary counts calendar weeks from the week plan's first day, free workouts with its exercises and lists other exercises; no comparison with the period before; the app's own calendar for every date field, in the app's language; cat what's-new tour.
- **v0.60.0:** weekly reminder to train (Web Push from a daily server job, after 7 days without a workout or ride, for phones with the rest alarm on; Settings checkbox; migration 20270101120000); sheets no longer go out of sight after the iPhone lock (visualViewport only with a focused field); fewer repeated icons on the Workout tab; e2e tests pinned to the phones' time zone.
- **Next:** getting to version 1.0 (see the backlog, first in line). Then the other holiday costumes (to draw). The routine import by photo or PDF is in the backlog, designed but not started. M7 (rest alarm by Web Push) shipped in v0.43.0.
