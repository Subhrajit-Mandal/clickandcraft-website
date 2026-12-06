-- =====================================================================
-- Click & Craft — migration 05: email outbox (reliable delivery with retries)
-- Run AFTER 01–04, once, in the Supabase SQL Editor.
-- =====================================================================

create table public.email_outbox (
  id              uuid        primary key default gen_random_uuid(),
  kind            text        not null,        -- operator_request, visitor_ack, visitor_approved, visitor_sorry, operator_reminder, operator_lead
  to_email        text        not null,
  reply_to        text,
  subject         text        not null,
  html            text        not null,
  text            text        not null,
  status          text        not null default 'pending',
  attempts        int         not null default 0,
  last_error      text,
  created_at      timestamptz not null default now(),
  next_attempt_at timestamptz not null default now(),
  sent_at         timestamptz,
  constraint email_outbox_status_chk check (status in ('pending', 'sent', 'failed'))
);

-- The retry job scans only unsent mail that is due.
create index email_outbox_due_idx on public.email_outbox (next_attempt_at) where status = 'pending';
create index email_outbox_created_idx on public.email_outbox (created_at);

-- Hands out due messages to ONE worker. Each claim bumps the attempt count and pushes the next
-- attempt out (5, 20, 45, 80, 125, 180, 245 minutes), and SKIP LOCKED means two overlapping
-- jobs can never pick up the same message, so nobody gets a duplicate email.
create or replace function public.claim_outbox(p_limit int default 25)
returns setof public.email_outbox
language sql
as $$
  update public.email_outbox o
     set attempts = o.attempts + 1,
         next_attempt_at = now() + ((o.attempts + 1) * (o.attempts + 1)) * interval '5 minutes'
   where o.id in (
     select id from public.email_outbox
      where status = 'pending' and next_attempt_at <= now()
      order by created_at
      limit p_limit
      for update skip locked)
  returning o.*;
$$;

alter table public.email_outbox enable row level security;
revoke all on table public.email_outbox from anon, authenticated;
revoke execute on function public.claim_outbox(int) from public, anon, authenticated;
grant  execute on function public.claim_outbox(int) to service_role;
