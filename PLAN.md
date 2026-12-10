# Pump (gym tracker) — plan

A personal app for tracking weight × reps per exercise over time, used on an iPhone.

## Decisions

| Topic | Decision | Why |
|---|---|---|
| Platform | **PWA** (web app installed on the iPhone home screen) | Built and tested entirely from Windows, free, no App Store. |
| Users | Just me for now; maybe others later | Keep the core logic portable (see "Future-proofing"). |
| Devices | Phone only, no sync, no backend | Data stays on the phone, in IndexedDB. |
| What is tracked | Weight × reps only | No cardio, timed sets or bodyweight-only sets. |
| Stack | Vite + React + TypeScript, `vite-plugin-pwa`, Dexie.js (IndexedDB), a small chart library, Vitest | Small, fast and widely used. |
| Location | `C:\Users\lucas\Documents\gym-tracker` | Kept separate from research code. |
| Languages | English and Portuguese (Brazil), chosen from the phone language, switchable in Settings | Built-in exercise names are translated too; names I give my own exercises are kept as typed. |
| Hosting | Public repo `assuncao-lucas/gym-tracker` on my personal GitHub, deployed to GitHub Pages | Free; the code is public but the workout data never leaves the phone. |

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

## Status

- **v0.1.0:** M0 setup; M1 exercises (standard list in both languages, create/rename/archive, "add to workout" from the list, and "create and add to workout" from the picker); M2 workout logging; a basic history list.
- **v0.2.0:** M3. Each exercise has a progress page (tap it in Exercises, in a workout or in History): personal records (heaviest, best estimated 1RM, best volume), a chart of estimated 1RM / top weight / volume over time with 3M/6M/1Y/All, and the list of workouts. PR badges on record sets while logging and in History. **Load estimate**: the weight for 1–15 reps from the latest, best or a typed-in 1RM (inverse Epley, rounded to 2.5 kg / 5 lb).
- **v0.3.0:** M4. Settings → Backup: save a JSON backup (share sheet on the phone: Files, iCloud Drive, mail), restore one (merged into the phone's data, newest version of each record wins, nothing deleted; built-in exercises matched by key so nothing is duplicated), and export a CSV with one row per set (`;` and decimal comma in Portuguese). The Workout screen reminds to back up when finished workouts are in no backup and the last one is over a week old.
- **v0.4.0:** M5. Sets are *planned* until ticked ✓ (unticked sets are dropped when the workout is finished, after a confirmation). **Rest timer**: a bar above the tabs with −15 s/+15 s, started by ✓ (Settings: duration 1–4 min, auto-start on/off), beeps and vibrates at the end while the app is open. **Routines**: create, edit and reorder them on the Workout screen, or save the current workout as one; starting a routine adds its exercises with the sets of last time as planned sets. **Progression hint**: under each exercise, the lowest reps at each recent weight that would beat the best estimated 1RM.
- **v0.5.0:** the app is now **Pump**. Colour themes (orange, the default, green and blue) and a light/dark/automatic appearance in Settings. Mascot: an orange tabby cat ("gato malhado") that lifts dumbbells on the Workout screen, sleeps during the rest and wakes up lifting when the bell rings. Gym-themed line icons in the tab bar, weight-plate points in the chart, new app icon. The URL, database and settings keep their `gym-tracker` names so existing data carries over.
- **v0.5.1:** app icon redrawn (the cat pressing dumbbells overhead, on light gray); chart points are the Workout tab's dumbbell.
