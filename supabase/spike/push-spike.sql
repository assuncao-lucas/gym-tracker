-- M7.0 spike: rest-over push, pump-dev ONLY. Not a migration: everything here is removed by the
-- clean-up at the end once the spike is over. Run each part on its own in the SQL Editor.

-- ── Part 1. Versions (after enabling pg_cron and pg_net in Database → Extensions) ──────────────
-- pg_cron needs 1.5 or newer for schedules in seconds.
select extname, extversion from pg_extension where extname in ('pg_cron', 'pg_net');


-- ── Part 2. Test table: the page writes one row per test alarm ──────────────────────────────────
create table public.push_spike (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  fire_at timestamptz not null,
  sub jsonb not null,              -- the push subscription: endpoint and keys
  called_at timestamptz            -- set by the cron job when it hands the alarm to the function
);
alter table public.push_spike enable row level security;
-- The page may only add alarms, at most 10 minutes ahead; nobody can read them through the API.
create policy push_spike_insert on public.push_spike for insert to anon, authenticated
  with check (called_at is null and fire_at < now() + interval '10 minutes');
grant insert on public.push_spike to anon, authenticated;


-- ── Part 3. The cron job, every second ──────────────────────────────────────────────────────────
-- Replace COLE_AQUI_O_CRON_SECRET with the same text as the function's CRON_SECRET secret.
-- It claims the due alarms (so none is sent twice) and calls the function only when there are any.
select cron.schedule('push-spike', '1 seconds', $job$
  with due as (
    update public.push_spike set called_at = now()
    where called_at is null and fire_at <= now()
    returning id, sub, fire_at, called_at
  )
  select net.http_post(
    url := 'https://umrpglhvelqfgllbmgqe.supabase.co/functions/v1/push-spike',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', 'COLE_AQUI_O_CRON_SECRET'),
    body := jsonb_build_object('alarms', jsonb_agg(to_jsonb(due))),
    timeout_milliseconds := 10000
  )
  from due
  having count(*) > 0
$job$);


-- ── Part 4. Results, after each test ────────────────────────────────────────────────────────────
-- Delay on the server: from the alarm time to the cron job's claim.
select created_at, fire_at, called_at, called_at - fire_at as server_delay
from public.push_spike order by created_at desc limit 10;
-- What the function answered (each push service's status: 201 = accepted).
select created, status_code, content from net._http_response order by created desc limit 10;
-- Whether the job really runs every second.
select start_time, status, return_message from cron.job_run_details
where jobid = (select jobid from cron.job where jobname = 'push-spike')
order by start_time desc limit 10;


-- ── Part 5. Clean-up, when the spike is over ────────────────────────────────────────────────────
select cron.unschedule('push-spike');
delete from cron.job_run_details where command like '%push_spike%';
drop table public.push_spike;
-- Then: Edge Functions → push-spike → delete; and remove the CRON_SECRET secret.
-- (Keep the VAPID secrets if M7 goes ahead.)
