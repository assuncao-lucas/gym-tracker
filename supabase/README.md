# Supabase (cloud sync, M6)

Two projects, both in São Paulo:

| Project | Use | URL |
|---|---|---|
| `pump` | real data | https://nijvtcjznjkrhqhqruck.supabase.co |
| `pump-dev` | tests | https://umrpglhvelqfgllbmgqe.supabase.co |

Their URLs and **publishable** keys are in `.env.production` and `.env.development`. These keys are
meant to be public: they ship inside the app, and row-level security decides what each signed-in
user may read or write. The secret / `service_role` key and the database password must never be
committed.

## Applying a migration

Migrations live in `migrations/`, oldest first. Apply each one once per project, **`pump-dev`
first**:

1. Dashboard → the project → **SQL Editor** → **New query**.
2. Paste the whole file and press **Run**. It should end with "Success. No rows returned".

Then check the result on `pump-dev`:

1. Authentication → **Sign In / Providers** → turn on **Allow anonymous sign-ins** (`pump-dev`
   only: the check needs two throwaway users).
2. Run `node scripts/check-sync-schema.mjs <pump-dev url> <pump-dev publishable key>`. Every line
   should start with `ok`.

Only after that, apply the same file to `pump`. Leave anonymous sign-ins **off** there.
