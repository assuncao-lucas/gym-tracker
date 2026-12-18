# Database backups and how to restore them

Every day the GitHub Action **Database backup** (`.github/workflows/backup.yml`) saves an
encrypted copy of the `pump` database: every app table and the accounts (with their password
hashes, so everyone keeps their password). Before saving it, it loads the copy into an empty
database, so a broken one fails right away. GitHub keeps each copy for 30 days and e-mails the
owner when a run fails.

**Only the private key `pump-backup.key` opens the backups.** It is in the owner's password manager
and nowhere else. Without it they are useless.

Not in the backup: sessions (everyone signs in again after a restore), secrets, Edge Functions and
scheduled jobs. Those are set up by hand (see `supabase/README.md`).

## Setting it up (once)

1. `winget install FiloSottile.age`, then, in a new terminal, `age-keygen -o pump-backup.key`.
2. Keep the whole file in the password manager. Save its public key (`age1…`, about 2,000
   characters; it can only encrypt) with
   `age-keygen -y -o scripts/backup/recipient.txt path/to/pump-backup.key`.
3. In Supabase → **Connect** → **Session pooler**, note the host (`….pooler.supabase.com`) of each
   project and put it in `scripts/backup/projects.json`. It is not a secret.
4. In GitHub → Settings → Secrets and variables → Actions, create the repository secret
   `PUMP_DB_PASSWORD` with the database password of `pump`.
5. GitHub → Actions → **Database backup** → **Run workflow**. It should end green, with an artifact.

If the database password is ever reset, update the secret. GitHub turns scheduled workflows off
after 60 days without a commit (it e-mails first); turn it back on in Actions.

## Restoring

It **replaces everything** in the project. On `pump`, run a new backup first, unless its data is
already lost: what is there now cannot be brought back otherwise.

1. GitHub → Actions → Database backup → the run → download the artifact, and unzip it.
2. Get `pump-backup.key` from the password manager.
3. A new project only: create its tables first, by running the files of `supabase/migrations` in
   order (the rest alarm one needs its setup), and put its ref and host in `projects.json`.
4. In the repository folder, after `npm install`:

   ```
   node scripts/backup/restore.mjs pump-dev path/to/data.sql.gz.age --key path/to/pump-backup.key
   ```

   It asks for that project's database password, shows the rows there now and in the backup, and
   starts only after the project's name is typed. It is all or nothing: if a step fails or a count
   does not match, the project stays as it was.
5. Delete the downloaded copy and the key file from the computer.

`schema.sql.gz.age` is a spare copy of the tables' definitions, in case the migrations are lost.

## Drill (on `pump-dev`)

1. Restore the latest backup into `pump-dev`, as above. Every count should match.
2. `npm run dev`, sign in with your own account and check your workouts.
3. Empty it again, since it now holds everyone's real data:
   `node scripts/backup/restore.mjs pump-dev --empty`
4. For the schema checks to work again, in the SQL Editor of **`pump-dev`** (never `pump`):
   `insert into public.app_settings values ('auto_approve_anonymous', 'on');`

Drills done: 2026-12-18 (first backup, restored into `pump-dev`; counts and workouts checked).
