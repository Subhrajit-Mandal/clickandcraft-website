-- =====================================================================
-- Click & Craft — migration 06: heartbeat for the scheduled job
-- Run AFTER 01–05, once, in the Supabase SQL Editor.
-- =====================================================================

-- The scheduled job records "I ran, and this is what I did" here every time it finishes.
-- /api/health and the admin page read it to notice when the job has stopped.
create table public.system_heartbeat (
  name        text        primary key,
  last_run_at timestamptz not null default now(),
  details     jsonb       not null default '{}'
);

alter table public.system_heartbeat enable row level security;
revoke all on table public.system_heartbeat from anon, authenticated;
