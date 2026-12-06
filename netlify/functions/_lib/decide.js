// The ONE place where a request is approved or declined. Used by the email-link page
// (decision.js) and by the admin page (admin.js), so they can never disagree.
import { db } from './db.js';
import { timeOptions } from './time.js';
import { queueMail } from './outbox.js';
import { visitorApproved } from './templates.js';
import { createMeetEvent, calendarConfigured } from './google.js';
import { alternativesFor, sendSorry, logFailures } from './notify.js';
import { fmtInstant } from './time.js';
import { MODES } from './config.js';

export const WHY_NOT = {
  slot_taken: 'Another call is already approved for this slot.',
  slot_passed: 'This slot has already started.',
  invalid_time: 'That start time doesn’t fit inside the slot.',
  invalid_mode: 'That call option wasn’t offered by the visitor.',
  slot_blocked: 'This day or slot has been blocked in Availability.',
  not_found: 'Request not found.',
};

export async function declineBooking(b) {
  if (b.status !== 'pending') return { result: 'not_pending' };
  const { data, error } = await db().rpc('decline_booking', { p_id: b.id });
  if (error) throw error;
  if (data.result !== 'declined') return { result: 'not_pending' };
  logFailures('decline', await Promise.allSettled([sendSorry(b, 'declined', await alternativesFor(b))]));
  return { result: 'declined' };
}

// Returns { result: 'approved', when, notes[], released } or { result: <reason> }.
export async function approveBooking(b, mode, time) {
  if (b.status !== 'pending') return { result: 'not_pending' };
  const chosen = timeOptions(b.slot_date, b.slot).find((o) => o.value === String(time));
  if (!chosen) return { result: 'bad_time' };
  const sb = db();
  const { data: r, error } = await sb.rpc('approve_booking', { p_id: b.id, p_mode: mode, p_call_start: chosen.value, p_meet_link: null });
  if (error) throw error;
  if (r.result !== 'approved') return { result: r.result };

  let meetLink = null;
  if (mode === 'meet') {
    try { ({ meetLink } = await createMeetEvent(b, new Date(chosen.value))); }
    catch (e) { console.error('[decide] meet', e.message); meetLink = process.env.GOOGLE_MEET_FALLBACK_LINK || null; }
    if (meetLink) await sb.from('bookings').update({ meet_link: meetLink }).eq('id', b.id);
  }
  const approved = { ...b, status: 'approved', chosen_mode: mode, call_start: chosen.value, meet_link: meetLink };

  let rel = [];
  if ((r.released ?? []).length) {
    const { data } = await sb.from('bookings').select('*').in('id', r.released);
    rel = data ?? [];
  }
  const alts = rel.length ? await alternativesFor(b) : [];
  const [approvedMail] = await Promise.all([
    queueMail('visitor_approved', { to: b.visitor_email, ...visitorApproved({ b: approved }) }),
    ...rel.map((x) => sendSorry(x, 'released', alts)),
  ]);

  const notes = [];
  if (!approvedMail.sent) notes.push(`The confirmation email to ${b.visitor_email} could not be sent just now. It will be retried automatically; if it keeps failing it will appear on the Today page, and you may want to contact them directly.`);
  if (mode === 'meet' && !meetLink) notes.push('No Meet link could be created' + (calendarConfigured() ? ' (Google Calendar returned an error).' : ' (Google Calendar isn’t set up yet).') + ' The visitor was told a link will follow, so please send one.');
  if (rel.length) notes.push(`${rel.length} other request${rel.length > 1 ? 's' : ''} for this slot ${rel.length > 1 ? 'were' : 'was'} released with an apology.`);
  return { result: 'approved', when: chosen.value, whenText: fmtInstant(new Date(chosen.value)), modeText: MODES[mode], notes, released: rel.length };
}
