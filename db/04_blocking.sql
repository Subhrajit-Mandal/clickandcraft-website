-- =====================================================================
-- Click & Craft — migration 04: availability blocking (admin stage 3)
-- Run AFTER 01, 02 and 03, once, in the Supabase SQL Editor.
-- =====================================================================

-- Block a whole day (p_slot NULL) or one slot, and release every request still waiting for it.
-- Runs atomically. Takes the same per-slot locks as approve_booking, so a block and an approval
-- for the same slot can never interleave.
create or replace function public.block_slots(p_date date, p_slot smallint, p_reason text)
returns jsonb
language plpgsql
as $$
declare
  s        smallint;
  created  boolean := true;
  released uuid[];
  approved uuid[];
begin
  for s in 1..3 loop
    if p_slot is null or p_slot = s then
      perform pg_advisory_xact_lock(hashtextextended(p_date::text || ':' || s::text, 0));
    end if;
  end loop;

  begin
    insert into public.blocked_slots (slot_date, slot, reason)
    values (p_date, p_slot, nullif(btrim(p_reason), ''));
  exception when unique_violation then
    created := false;
  end;

  with r as (
    update public.bookings
       set status = 'released', decided_at = now()
     where slot_date = p_date and status = 'pending' and (p_slot is null or slot = p_slot)
    returning id
  )
  select coalesce(array_agg(id), '{}') into released from r;

  select coalesce(array_agg(id), '{}') into approved
    from public.bookings
   where slot_date = p_date and status = 'approved' and (p_slot is null or slot = p_slot);

  return jsonb_build_object('created', created, 'released', to_jsonb(released), 'approved', to_jsonb(approved));
end;
$$;

-- approve_booking now refuses a slot that has been blocked (closes the tiny window where a
-- request could slip in just before a block was committed).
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
  if exists (select 1 from public.blocked_slots k
              where k.slot_date = b.slot_date and (k.slot is null or k.slot = b.slot)) then
    return jsonb_build_object('result', 'slot_blocked');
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

revoke execute on function public.block_slots(date, smallint, text) from public, anon, authenticated;
grant  execute on function public.block_slots(date, smallint, text) to service_role;
-- create or replace keeps the existing grants on approve_booking; re-assert them anyway.
revoke execute on function public.approve_booking(uuid, text, timestamptz, text) from public, anon, authenticated;
grant  execute on function public.approve_booking(uuid, text, timestamptz, text) to service_role;
