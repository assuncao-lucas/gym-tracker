# Pump

A small personal app for logging gym workouts — weight × reps, set by set — and seeing how each
exercise progresses. It is a web app (PWA) meant to be installed on an iPhone home screen, in
English or Portuguese (Brazil). All data stays on the phone; there is no server.

**App:** https://assuncao-lucas.github.io/gym-tracker/

## Install on iPhone

Open the link above in **Safari**, tap **Share**, then **Add to Home Screen**. Once installed it
opens full-screen, works offline, and the browser will not clear its data.

**Back up regularly** (Settings → Backup → Save backup, then save the file in Files or iCloud
Drive): the phone holds the only copy of the data. Restoring a backup merges it with what is on
the phone and never deletes anything.

## Develop

Requires Node.js (LTS).

```bash
npm install
npm run dev      # dev server, also reachable from the phone on the same Wi-Fi (http, so no offline mode)
npm test         # unit tests (Vitest)
npm run test:e2e # the main paths in real browsers (Playwright); first time: npx playwright install chromium webkit
npm run lint
npm run build    # production build in dist/
npm run icons    # regenerate the PNG icons from public/logo.svg
```

Every push to `main` is tested, built and deployed to GitHub Pages by
`.github/workflows/deploy.yml`. The installed app picks up the new version the next time it is
opened.

## Layout

| Folder | What it holds |
| --- | --- |
| `src/domain/` | Types, calculations (1RM, volume, units, number parsing), the built-in exercise list. Plain TypeScript, no React or storage. |
| `src/data/` | IndexedDB storage (Dexie) behind the `Repo` class; the UI only talks to `Repo`. |
| `src/i18n/` | `en.ts` (reference) and `ptBR.ts` strings, including built-in exercise names. A key missing from `ptBR.ts` is a compile error. |
| `src/screens/`, `src/ui/` | React screens and shared components. |

Records have UUIDs, `updatedAt` and soft deletes (`deletedAt`), so sync between devices can be
added later without migrating data. See `PLAN.md` for the roadmap.
