-- =====================================================================
-- Click & Craft — migration 02: exact call time + Meet link on approval
-- Run AFTER 01_schema.sql, once, in the Supabase SQL Editor.
-- =====================================================================

alter table public.bookings
  add column call_start timestamptz,   -- exact start chosen by the operator inside the slot window
  add column meet_link  text;          -- Google Meet link, when the chosen mode is 'meet'

alter table public.bookings
  add constraint bookings_approved_time_chk check (status <> 'approved' or call_start is not null);

create or replace function public.slot_end(d date, s smallint)
returns timestamptz
language sql stable
as $$
  select (d + case s when 1 then time '14:00' when 2 then time '18:30' else time '22:00' end)
         at time zone 'Asia/Kolkata'
$$;

-- approve_booking now also records WHEN the call happens. A call lasts 30 minutes and
-- must fit entirely inside the requested slot window.
drop function if exists public.approve_booking(uuid, text);

create or replace function public.approve_booking(
  p_id uuid, p_mode text, p_call_start timestamptz, p_meet_link text default null)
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
  if p_call_start < public.slot_start(b.slot_date, b.slot)
     or p_call_start + interval '30 minutes' > public.slot_end(b.slot_date, b.slot) then
    return jsonb_build_object('result', 'invalid_time');
  end if;

  begin
    update public.bookings
       set status = 'approved', chosen_mode = p_mode, call_start = p_call_start,
           meet_link = p_meet_link, decided_at = now()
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

revoke execute on function public.slot_end(date, smallint)                          from public, anon, authenticated;
revoke execute on function public.approve_booking(uuid, text, timestamptz, text)    from public, anon, authenticated;
grant  execute on function public.slot_end(date, smallint)                          to service_role;
grant  execute on function public.approve_booking(uuid, text, timestamptz, text)    to service_role;
