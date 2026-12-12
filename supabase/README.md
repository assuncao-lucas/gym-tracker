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

## Accounts by invitation (migration 20261213120000)

Every new account waits for the owner's approval before it can sync, and records the version of
the terms of use it accepted. The owner gets an e-mail for each sign-up and approves it in the
app (Settings → Accounts). Set up once per project, **`pump-dev` first**:

1. **Migrations.** Run `migrations/20261213120000_profiles_approval.sql` in the SQL Editor (it
   approves the accounts that already exist), then `20261213130000_delete_account.sql` and
   `20261213140000_admin_workout_counts.sql`, in that order.
2. **Admin.** In the SQL Editor, with your own e-mail:
   `update public.profiles set is_admin = true where email = '<your e-mail>';`
3. **`pump-dev` only**, so the schema check's anonymous users can sync:
   `insert into public.app_settings values ('auto_approve_anonymous', 'on');`
   Then run `node scripts/check-sync-schema.mjs <pump-dev url> <pump-dev publishable key>`.
4. **E-mail to the owner** ([Resend](https://resend.com), free plan). Without a domain of your
   own, Resend's test sender only delivers to the Resend account's own address, which is all this
   needs.
   - Create a Resend account with the address that should get the notices, and an API key
     (sending access).
   - Edge Functions → **Secrets**: add `RESEND_API_KEY` (the key), `NOTIFY_EMAIL` (that address)
     and `WEBHOOK_SECRET` (a long random text; a password generator will do).
   - Edge Functions → **Deploy a new function** → via editor, named `notify-signup`: paste
     `functions/notify-signup/index.ts`, turn **Verify JWT off** (the shared secret protects it),
     and deploy.
   - Database → **Webhooks** → Create: name `notify-signup`, table `public.profiles`, event
     **Insert**, type **Supabase Edge Functions**, function `notify-signup`, and an HTTP header
     `x-webhook-secret` with the same `WEBHOOK_SECRET` value.
5. Keep **Confirm email** off for now: the approval step is the check.

To approve by hand instead (e.g. without the app):
`update public.profiles set status = 'approved', reviewed_at = now() where email = '<e-mail>';`
