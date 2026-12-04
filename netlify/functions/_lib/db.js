import { createClient } from '@supabase/supabase-js';
import { need } from './config.js';

let client;
export const db = () => (client ??= createClient(need('SUPABASE_URL'), need('SUPABASE_SECRET_KEY'),
  { auth: { persistSession: false, autoRefreshToken: false } }));

export async function takenSet(fromYmd, toYmd) {
  const { data, error } = await db().from('bookings').select('slot_date,slot')
    .eq('status', 'approved').gte('slot_date', fromYmd).lte('slot_date', toYmd);
  if (error) throw error;
  return new Set(data.map((r) => `${r.slot_date}:${r.slot}`));
}
export async function getBooking(id) {
  const { data, error } = await db().from('bookings').select('*').eq('id', id).maybeSingle();
  if (error) throw error;
  return data;
}
export async function pendingForSlot(ymd, slot, excludeId) {
  const { data, error } = await db().from('bookings').select('*')
    .eq('slot_date', ymd).eq('slot', slot).eq('status', 'pending').neq('id', excludeId)
    .order('created_at', { ascending: true });
  if (error) throw error;
  return data;
}
export async function approvedOnDay(ymd) {
  const { data, error } = await db().from('bookings').select('slot,visitor_name')
    .eq('slot_date', ymd).eq('status', 'approved');
  if (error) throw error;
  return data;
}
export async function countSince(table, column, value, sinceIso) {
  const { count, error } = await db().from(table).select('id', { count: 'exact', head: true })
    .eq(column, value).gte('created_at', sinceIso);
  if (error) throw error;
  return count ?? 0;
}

// Days/slots the studio has blocked, expanded to "YYYY-MM-DD:slot" keys (a whole-day block covers 1-3).
export async function blockedSet(fromYmd, toYmd) {
  const { data, error } = await db().from('blocked_slots').select('slot_date,slot')
    .gte('slot_date', fromYmd).lte('slot_date', toYmd);
  if (error) throw error;
  const out = new Set();
  for (const r of data) for (const id of r.slot == null ? [1, 2, 3] : [r.slot]) out.add(`${r.slot_date}:${id}`);
  return out;
}
