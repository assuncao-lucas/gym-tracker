# Pump (gym tracker) — plan

A personal app for tracking weight × reps per exercise over time, used on an iPhone.

## Decisions

| Topic | Decision | Why |
|---|---|---|
| Platform | **PWA** (web app installed on the iPhone home screen) | Built and tested entirely from Windows, free, no App Store. |
| Users | Just me for now; maybe others later | Keep the core logic portable (see "Future-proofing"). |
| Devices | Phone only; data in IndexedDB on the phone. From M6, synced to Supabase (Postgres), local-first | Losing the phone must not lose data; the app keeps working offline. |
| What is tracked | Weight × reps only | No cardio, timed sets or bodyweight-only sets. |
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
- **Project:** created by me in the Supabase dashboard, region São Paulo (`sa-east-1`).
  - Free plan limits: 2 active projects, 500 MB database. A set row takes a few hundred bytes, so this holds millions of sets.
  - Use two projects: `pump` (real data) and `pump-dev` (testing). The URL and key come from Vite env vars (`VITE_SUPABASE_URL`, `VITE_SUPABASE_KEY`), set as GitHub Actions variables for the deploy. Without them, the app builds with sync off.
- **Pausing:** free projects pause after 7 days of low activity. The data is kept, but the project has to be restored from the dashboard. Regular training keeps it active; the backup job below also queries it every few days.
- **Backups** (the free plan has no automatic database backups): a scheduled GitHub Action runs every 3 days.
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
- [ ] **Privacy page** (LGPD): what is stored, where (Supabase, São Paulo), why, for how long, and how to delete it.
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
5. **M6.4 First sync and migration:** link the existing phone data to the account (built-in id re-mapping). Tested with a copy of my real backup in `pump-dev` before pointing the app at `pump`.
6. **M6.5 Operations:** the encrypted backup Action, with a restore drill.
7. **M6.6 Multi-user readiness:** the checklist above. Do this only when someone else is going to use it.

## Later: native iPhone app (to do)
A web app cannot get the rest bell fully right on iPhone: Safari only lets a page choose the audio session *type*. "Ambient" mixes with music but the silent switch mutes it; "playback" rings in silent mode but stops other apps' music (Spotify does not resume). A native app can use "playback" with *mix with others* or *duck others*. Locked-screen alarms also need a native app.
- [ ] **Wrap the same React app with Capacitor** (no rewrite; Dexie and Supabase sync stay as they are).
- [ ] **Small native plugin for the bell:** set `AVAudioSession` to `.playback` with `.duckOthers` while it rings, so it sounds in silent mode and the music only dips for a moment.
- [ ] **Local notification at the end of the rest**, so the alarm fires with the screen locked or in another app. Its sound obeys silent mode; going through it needs Apple's Critical Alerts entitlement, which a fitness app is unlikely to get.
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
- **Next:** M6.4 (choices when the phone's data belongs to another account; sign-out options), M6.5 (encrypted database backups).
