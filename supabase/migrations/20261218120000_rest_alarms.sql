-- M7: the rest alarm in other apps, by Web Push.
--
-- * `push_devices`: one row per phone that turned on "Notify me in other apps" (Settings → Rest):
--   its push subscription, and the alarm it has pending, if any (`fire_at`, with the text to show
--   in the phone's language). Starting a rest sets `fire_at`; ±15 s moves it; ending the rest, or
--   the app being on screen as the rest ends, clears it.
-- * A pg_cron job, every second, takes the due alarms (clearing `fire_at`, so none is sent twice)
--   and hands them to the Edge Function `send-rest-alarms`, which sends the pushes. It calls the
--   function only when an alarm is due. Alarms more than a minute late are dropped, not sent.
-- * The job reads the project's URL and the secret it shares with the function from Vault. Create
--   both once per project, BEFORE this migration (see supabase/README.md):
--     select vault.create_secret('https://<project>.supabase.co', 'project_url');
--     select vault.create_secret('<long random text>', 'rest_alarm_secret');
-- * Needs the pg_cron and pg_net extensions (Database → Extensions).

create table public.push_devices (
  user_id uuid not null references auth.users (id) on delete cascade,
  device_id text not null check (length(device_id) between 8 and 64),
  -- only the browsers' push services: the function never posts anywhere else
  endpoint text not null check (
    length(endpoint) < 1000
    and endpoint ~ '^https://([a-z0-9-]+\.)*(push\.apple\.com|fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)/'
  ),
  p256dh text not null check (length(p256dh) < 200),
  auth text not null check (length(auth) < 100),
  fire_at timestamptz check (fire_at < now() + interval '1 hour'),
  title text check (length(title) <= 120),
  body text check (length(body) <= 240),
  updated_at timestamptz not null default now(),
  primary key (user_id, device_id)
);
create index push_devices_due on public.push_devices (fire_at) where fire_at is not null;

alter table public.push_devices enable row level security;
revoke all on public.push_devices from anon, authenticated;
grant select, insert, update, delete on public.push_devices to authenticated;

-- Each approved account sees and changes only its own phones.
create policy "push devices: own" on public.push_devices for all to authenticated
  using ((select auth.uid()) = user_id and (select public.is_approved()))
  with check ((select auth.uid()) = user_id and (select public.is_approved()));

-- ---- the job ----------------------------------------------------------------------

create or replace function public.send_due_rest_alarms()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  alarms jsonb;
begin
  with due as (
    update public.push_devices set fire_at = null
    where fire_at <= now()
    returning endpoint, p256dh, auth, title, body, fire_at
  )
  select jsonb_agg(jsonb_build_object(
    'endpoint', endpoint, 'p256dh', p256dh, 'auth', auth, 'title', title, 'body', body, 'fire_at', fire_at))
  into alarms
  from due
  where fire_at > now() - interval '1 minute';

  if alarms is null then
    return;
  end if;
  perform net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url') || '/functions/v1/send-rest-alarms',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'rest_alarm_secret')),
    body := jsonb_build_object('alarms', alarms),
    timeout_milliseconds := 10000
  );
end;
$$;
revoke all on function public.send_due_rest_alarms() from public, anon, authenticated;

select cron.schedule('send-rest-alarms', '1 seconds', 'select public.send_due_rest_alarms()');
-- The every-second job leaves a line per run in cron's log: keep only the last day of it.
select cron.schedule('trim-cron-log', '17 4 * * *',
  $$delete from cron.job_run_details where end_time < now() - interval '1 day'$$);
