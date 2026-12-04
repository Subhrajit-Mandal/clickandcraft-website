-- =====================================================================
-- Click & Craft — migration 03: admin page support
-- Run AFTER 01_schema.sql and 02_call_time.sql, once, in the Supabase SQL Editor.
-- =====================================================================

-- Private notes the operator can attach to a lead or a booking.
alter table public.bookings add column admin_note text;
alter table public.leads    add column admin_note text;
alter table public.bookings add constraint bookings_note_len_chk check (char_length(coalesce(admin_note, '')) <= 2000);
alter table public.leads    add constraint leads_note_len_chk    check (char_length(coalesce(admin_note, '')) <= 2000);

-- Days / slots the studio is unavailable. slot NULL means the whole day.
create table public.blocked_slots (
  id         uuid        primary key default gen_random_uuid(),
  slot_date  date        not null,
  slot       smallint,
  reason     text,
  created_at timestamptz not null default now(),
  constraint blocked_slot_chk   check (slot is null or slot between 1 and 3),
  constraint blocked_reason_chk check (char_length(coalesce(reason, '')) <= 200)
);
create unique index blocked_slots_unique on public.blocked_slots (slot_date, coalesce(slot, 0));

-- Defence in depth: even if application code were bypassed, a booking can't be
-- created on a blocked day/slot.
create or replace function public.reject_blocked_booking()
returns trigger
language plpgsql
as $$
begin
  if exists (select 1 from public.blocked_slots b
              where b.slot_date = new.slot_date and (b.slot is null or b.slot = new.slot)) then
    raise exception 'slot_blocked' using errcode = 'CC001';
  end if;
  return new;
end;
$$;

create trigger bookings_reject_blocked
  before insert on public.bookings
  for each row execute function public.reject_blocked_booking();

-- One row per sign-in link requested: used for rate limiting and to make each link single-use.
create table public.admin_logins (
  id         uuid        primary key default gen_random_uuid(),
  email      text        not null,
  ip_hash    text,
  created_at timestamptz not null default now(),
  used_at    timestamptz
);
create index admin_logins_email_recent_idx on public.admin_logins (email, created_at desc);
create index admin_logins_ip_recent_idx    on public.admin_logins (ip_hash, created_at desc);

-- Same lockdown as the other tables: only the server-side service key gets in.
alter table public.blocked_slots enable row level security;
alter table public.admin_logins  enable row level security;
revoke all on table public.blocked_slots, public.admin_logins from anon, authenticated;
revoke execute on function public.reject_blocked_booking() from public, anon, authenticated;
