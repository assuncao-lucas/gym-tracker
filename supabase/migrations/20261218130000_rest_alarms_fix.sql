-- Fix for 20261218120000_rest_alarms.sql: send_due_rest_alarms() sent nothing. Its UPDATE …
-- RETURNING gave back each row as it was after the update, with fire_at already cleared, so the
-- "less than a minute late" filter dropped every alarm. Now the due alarms are read (and locked)
-- first, then cleared; the alarms sent are the ones read.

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
    select user_id, device_id, endpoint, p256dh, auth, title, body, fire_at
    from public.push_devices
    where fire_at <= now()
    for update skip locked
  ), cleared as (
    -- runs even though nothing reads it: taken alarms are never sent twice
    update public.push_devices d set fire_at = null
    from due
    where d.user_id = due.user_id and d.device_id = due.device_id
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
