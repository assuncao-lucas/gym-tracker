-- A reminder to train, by the same Web Push as the rest alarm (20261218120000_rest_alarms.sql):
-- to a phone with "Notify me in other apps" on, once a week has gone by since the account's last
-- workout or ride, and then once a week more while nothing is done.
--
-- * Each phone keeps in `push_devices` the reminder's text in its language (`remind_title`,
--   `remind_body`, set by the app; none: turned off on that phone) and when it was last sent
--   (`reminded_at`).
-- * A pg_cron job, once a day at 12:00 UTC (9:00 in Brasília), takes the phones due and hands them
--   to the Edge Function `send-rest-alarms` as alarms of kind 'remind'.
-- * Uses the Vault secrets of the rest alarm: nothing new to set up. Run it after that migration.

alter table public.push_devices
  add column remind_title text check (length(remind_title) <= 120),
  add column remind_body text check (length(remind_body) <= 240),
  add column reminded_at timestamptz;

-- The phone sets its own reminder's text; only the job says when it was sent (the upsert that
-- saves a subscription also sets user_id and device_id: the policy keeps them the caller's own).
revoke update on public.push_devices from authenticated;
grant update (user_id, device_id, endpoint, p256dh, auth, fire_at, title, body, remind_title, remind_body, updated_at) on public.push_devices to authenticated;

create or replace function public.send_weekly_reminders()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  reminders jsonb;
begin
  with last_training as (
    -- in ms since 1970, as the app keeps times
    select user_id, max(started_at) as at
    from (
      select user_id, started_at from public.workouts where finished_at is not null and deleted_at is null
      union all
      select user_id, started_at from public.rides where deleted_at is null
    ) t
    group by user_id
  ), due as (
    select d.user_id, d.device_id, d.endpoint, d.p256dh, d.auth, d.remind_title, d.remind_body
    from public.push_devices d
    join last_training l on l.user_id = d.user_id
    where d.remind_title is not null
      and to_timestamp(l.at / 1000.0) < now() - interval '7 days'
      -- not again within the week, nor for the same stretch without training before a week more
      and (d.reminded_at is null
        or d.reminded_at < to_timestamp(l.at / 1000.0)
        or d.reminded_at < now() - interval '6 days 20 hours')
    for update of d skip locked
  ), marked as (
    update public.push_devices d set reminded_at = now()
    from due
    where d.user_id = due.user_id and d.device_id = due.device_id
  )
  select jsonb_agg(jsonb_build_object(
    'endpoint', endpoint, 'p256dh', p256dh, 'auth', auth, 'title', remind_title, 'body', remind_body,
    'fire_at', now(), 'kind', 'remind'))
  into reminders
  from due;

  if reminders is null then
    return;
  end if;
  perform net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url') || '/functions/v1/send-rest-alarms',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'rest_alarm_secret')),
    body := jsonb_build_object('alarms', reminders),
    timeout_milliseconds := 10000
  );
end;
$$;
revoke all on function public.send_weekly_reminders() from public, anon, authenticated;

select cron.schedule('send-weekly-reminders', '0 12 * * *', 'select public.send_weekly_reminders()');
