-- =====================================================================
-- Click & Craft — backend schema (Supabase / Postgres)
--
-- Slots (IST, Monday–Saturday):  1 = 10:00–14:00   2 = 14:30–18:30   3 = 19:00–22:00
-- Access model: the browser NEVER talks to the database directly. Only the
-- Netlify Functions do, using the Supabase secret (service_role) key, which
-- bypasses RLS. RLS is enabled with no policies, so anon/authenticated get
-- nothing even if a key leaks into the front end.
-- =====================================================================

-- ---------------------------------------------------------------------
-- bookings: one row per consultation request
-- ---------------------------------------------------------------------
create table public.bookings (
  id               uuid        primary key default gen_random_uuid(),
  slot_date        date        not null,
  slot             smallint    not null,
  status           text        not null default 'pending',
  visitor_name     text        not null,
  visitor_email    text        not null,
  visitor_phone    text,
  brand            text,
  message          text,
  modes            text[]      not null,          -- what the visitor offered: meet / phone / whatsapp
  chosen_mode      text,                          -- what the operator picked on approval
  rebook_of        uuid        references public.bookings (id) on delete set null,
  ip_hash          text,                          -- salted hash, for rate limiting only
  created_at       timestamptz not null default now(),
  decided_at       timestamptz,
  reminder_sent_at timestamptz,

  constraint bookings_slot_chk          check (slot between 1 and 3),
  constraint bookings_status_chk        check (status in ('pending','approved','declined','released','expired')),
  constraint bookings_not_sunday_chk    check (extract(isodow from slot_date) <> 7),
  constraint bookings_modes_chk         check (cardinality(modes) between 1 and 3
                                               and modes <@ array['meet','phone','whatsapp']),
  -- a phone number is mandatory if the visitor wants a phone or WhatsApp call
  constraint bookings_phone_chk         check (not (modes && array['phone','whatsapp'])
                                               or nullif(btrim(visitor_phone), '') is not null),
  constraint bookings_chosen_mode_chk   check (chosen_mode is null or chosen_mode = any (modes)),
  constraint bookings_approved_mode_chk check (status <> 'approved' or chosen_mode is not null),
  constraint bookings_email_chk         check (visitor_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  constraint bookings_len_chk           check (char_length(visitor_name)  between 1 and 100
                                               and char_length(visitor_email) <= 254
                                               and char_length(coalesce(visitor_phone, '')) <= 30
                                               and char_length(coalesce(brand, ''))   <= 150
                                               and char_length(coalesce(message, '')) <= 2000)
);

-- The database itself guarantees one approved call per slot. Even a double-click
-- or two simultaneous approvals cannot double-book.
create unique index bookings_one_approved_per_slot
  on public.bookings (slot_date, slot) where status = 'approved';

-- The same person can't stack duplicate pending requests for the same slot.
create unique index bookings_no_duplicate_pending
  on public.bookings (lower(visitor_email), slot_date, slot) where status = 'pending';

-- Operator email: "who else is waiting for this slot, and since when".
create index bookings_pending_by_slot_idx
  on public.bookings (slot_date, slot, created_at) where status = 'pending';

-- Rate limiting lookups.
create index bookings_email_recent_idx on public.bookings (lower(visitor_email), created_at desc);
create index bookings_ip_recent_idx    on public.bookings (ip_hash, created_at desc);

-- ---------------------------------------------------------------------
-- leads: contact-form briefs
-- ---------------------------------------------------------------------
create table public.leads (
  id         uuid        primary key default gen_random_uuid(),
  name       text        not null,
  brand      text,
  email      text        not null,
  phone      text,
  needs      text[]      not null default '{}',
  budget     text,
  launch     text,
  message    text,
  status     text        not null default 'new',
  ip_hash    text,
  created_at timestamptz not null default now(),

  constraint leads_status_chk check (status in ('new','contacted','won','lost')),
  constraint leads_email_chk  check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  constraint leads_len_chk    check (char_length(name) between 1 and 100
                                     and char_length(email) <= 254
                                     and char_length(coalesce(phone, ''))   <= 30
                                     and char_length(coalesce(brand, ''))   <= 150
                                     and char_length(coalesce(message, '')) <= 4000)
);

create index leads_email_recent_idx on public.leads (lower(email), created_at desc);
create index leads_ip_recent_idx    on public.leads (ip_hash, created_at desc);

-- ---------------------------------------------------------------------
-- Slot clock (IST)
-- ---------------------------------------------------------------------
create or replace function public.slot_start(d date, s smallint)
returns timestamptz
language sql stable
as $$
  select (d + case s when 1 then time '10:00' when 2 then time '14:30' else time '19:00' end)
         at time zone 'Asia/Kolkata'
$$;

-- ---------------------------------------------------------------------
-- approve_booking: approve one request, release every other pending request
-- for the same slot. Returns the ids released so the API can email them.
-- ---------------------------------------------------------------------
create or replace function public.approve_booking(p_id uuid, p_mode text)
returns jsonb
language plpgsql
as $$
declare
  b        public.bookings;
  released uuid[];
begin
  select * into b from public.bookings where id = p_id;
  if not found then
    return jsonb_build_object('result', 'not_found');
  end if;

  -- one approval at a time per slot: avoids lock-order deadlocks between siblings
  perform pg_advisory_xact_lock(hashtextextended(b.slot_date::text || ':' || b.slot::text, 0));

  select * into b from public.bookings where id = p_id for update;

  if b.status <> 'pending' then
    return jsonb_build_object('result', 'not_pending', 'status', b.status);
  end if;
  if not (p_mode = any (b.modes)) then
    return jsonb_build_object('result', 'invalid_mode');
  end if;
  if public.slot_start(b.slot_date, b.slot) <= now() then
    return jsonb_build_object('result', 'slot_passed');
  end if;

  begin
    update public.bookings
       set status = 'approved', chosen_mode = p_mode, decided_at = now()
     where id = p_id;
  exception when unique_violation then
    return jsonb_build_object('result', 'slot_taken');
  end;

  with r as (
    update public.bookings
       set status = 'released', decided_at = now()
     where slot_date = b.slot_date and slot = b.slot
       and status = 'pending' and id <> p_id
    returning id
  )
  select coalesce(array_agg(id), '{}') into released from r;

  return jsonb_build_object('result', 'approved', 'released', to_jsonb(released));
end;
$$;

-- ---------------------------------------------------------------------
-- decline_booking
-- ---------------------------------------------------------------------
create or replace function public.decline_booking(p_id uuid)
returns jsonb
language plpgsql
as $$
declare
  b public.bookings;
begin
  update public.bookings
     set status = 'declined', decided_at = now()
   where id = p_id and status = 'pending'
  returning * into b;

  if not found then
    return jsonb_build_object('result', 'not_pending');
  end if;
  return jsonb_build_object('result', 'declined');
end;
$$;

-- ---------------------------------------------------------------------
-- Scheduled jobs (called by a Netlify scheduled function)
-- ---------------------------------------------------------------------
-- Pending requests whose slot has started: expire them, return rows so the
-- visitors can be sent the apology + alternatives email.
create or replace function public.expire_past_pending()
returns setof public.bookings
language sql
as $$
  update public.bookings
     set status = 'expired', decided_at = now()
   where status = 'pending'
     and public.slot_start(slot_date, slot) <= now()
  returning *;
$$;

-- Pending requests starting within 2 hours that the operator hasn't been
-- reminded about yet. Marked as reminded in the same statement.
create or replace function public.claim_reminders()
returns setof public.bookings
language sql
as $$
  update public.bookings
     set reminder_sent_at = now()
   where status = 'pending'
     and reminder_sent_at is null
     and public.slot_start(slot_date, slot) >  now()
     and public.slot_start(slot_date, slot) <= now() + interval '2 hours'
  returning *;
$$;

-- ---------------------------------------------------------------------
-- Lock everything down
-- ---------------------------------------------------------------------
alter table public.bookings enable row level security;
alter table public.leads    enable row level security;
-- (intentionally no policies: only the service_role key, used by the functions, gets in)

revoke all on table public.bookings, public.leads from anon, authenticated;

revoke execute on function public.slot_start(date, smallint)      from public, anon, authenticated;
revoke execute on function public.approve_booking(uuid, text)     from public, anon, authenticated;
revoke execute on function public.decline_booking(uuid)           from public, anon, authenticated;
revoke execute on function public.expire_past_pending()           from public, anon, authenticated;
revoke execute on function public.claim_reminders()               from public, anon, authenticated;

grant execute on function public.slot_start(date, smallint)       to service_role;
grant execute on function public.approve_booking(uuid, text)      to service_role;
grant execute on function public.decline_booking(uuid)            to service_role;
grant execute on function public.expire_past_pending()            to service_role;
grant execute on function public.claim_reminders()                to service_role;
