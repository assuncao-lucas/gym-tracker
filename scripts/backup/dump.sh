#!/usr/bin/env bash
# Dumps pump's data (M6.5), checks that the dump loads, and leaves two files in $OUT:
#   data.sql    every app table and the accounts (auth.users, auth.identities), as INSERTs; its
#               last line has each table's number of rows, which restore.mjs checks
#   schema.sql  the public schema, as a safety copy (it is also in supabase/migrations)
#
# Runs inside the postgres image of the server's own version (.github/workflows/backup.yml). The
# connection comes from the usual PGHOST, PGUSER, PGPASSWORD... variables.
#
# The workflow's log is public: never print rows, counts or error details here.
set -euo pipefail
OUT=${OUT:?}
TABLES=(--table='auth.users' --table='auth.identities' --table='public.*')
export PGCONNECT_TIMEOUT=20

echo 'dumping'
pg_dump --no-owner --no-privileges --data-only --column-inserts --rows-per-insert=200 "${TABLES[@]}" --file="$OUT/data.sql"
pg_dump --no-owner --schema-only --schema=public --file="$OUT/schema.sql"
work=$(mktemp -d)
pg_dump --no-owner --no-privileges --section=pre-data "${TABLES[@]}" --file="$work/tables.sql"

echo 'checking that it loads into an empty database'
initdb --pgdata="$work/db" --username=check --auth=trust --encoding=UTF8 --no-sync > "$work/initdb.log"
port=${CHECK_PORT:-54329}
printf '%s\n' "port = $port" "listen_addresses = '127.0.0.1'" "unix_socket_directories = ''" >> "$work/db/postgresql.conf"
pg_ctl --pgdata="$work/db" --log="$work/server.log" --wait start > /dev/null
trap 'pg_ctl --pgdata="$work/db" --mode=immediate stop > /dev/null; rm -rf -- "${work:?}"' EXIT
# errors show only their code: the details could quote someone's data
check() {
  env -u PGPASSWORD -u PGOPTIONS PGHOST=127.0.0.1 PGPORT="$port" PGUSER=check PGDATABASE=postgres PGSSLMODE=disable \
    psql --no-psqlrc --quiet --tuples-only --no-align --set=ON_ERROR_STOP=1 --set=VERBOSITY=sqlstate "$@"
}
# what the tables' defaults refer to
check --command="create schema auth; create function auth.uid() returns uuid language sql as 'select null::uuid'"
check --file="$work/tables.sql" > /dev/null
check --file="$OUT/data.sql" > /dev/null
counts=$(check --command="
  select json_object_agg(t, n order by t) from (
    select format('%s.%s', table_schema, table_name) as t,
      (xpath('/row/n/text()', query_to_xml(format('select count(*) as n from %I.%I', table_schema, table_name), false, true, '')))[1]::text::bigint as n
    from information_schema.tables where table_schema in ('auth', 'public') and table_type = 'BASE TABLE') c" | tr -d '\r\n')
# an empty dump is a failure, not a backup
if [ "$(check --command="select exists (select from auth.users) and exists (select from public.profiles) and exists (select from public.sets)" | tr -d '\r')" != t ]; then
  echo 'the dump has no accounts or no sets: not a backup' >&2
  exit 1
fi
printf -- '\n-- counts: %s\n' "$counts" >> "$OUT/data.sql"
echo 'ok'
