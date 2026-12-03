import { db, getBooking, pendingForSlot } from './_lib/db.js';
import { html, esc } from './_lib/http.js';
import { MODES, need, CALL_MINUTES } from './_lib/config.js';
import { verify } from './_lib/tokens.js';
import { timeOptions, fmtDay, slotLabel, fmtInstant } from './_lib/time.js';
import { sendMail } from './_lib/mail.js';
import { page, pageParts, visitorApproved } from './_lib/templates.js';
import { createMeetEvent, calendarConfigured } from './_lib/google.js';
import { alternativesFor, sendSorry, logFailures } from './_lib/notify.js';

const { h, p, small, requestCard, C, SANS } = pageParts;
const msg = (title, text, status = 200) => html(status, page(title, h(esc(title)) + p(text)));
const gone = () => msg('This link has expired', 'It may already have been used, or the slot has started. Check your inbox for a newer email.', 410);
const handled = (b) => msg('Already handled', `This request is already <b>${esc(b.status)}</b>, so nothing was changed.`);

async function show(token) {
  const tk = verify(token);
  if (tk?.t !== 'dec') return gone();
  const b = await getBooking(tk.id);
  if (!b) return gone();
  if (b.status !== 'pending') return handled(b);

  const others = await pendingForSlot(b.slot_date, b.slot, b.id);
  const approve = tk.a !== 'decline';
  const select = approve
    ? `<label style="display:block;margin:14px 0 6px;font:600 14px ${SANS}">Call start time (IST)</label>` +
      `<select name="time" style="padding:10px 12px;font:15px ${SANS};border:1.5px solid ${C.ink};border-radius:10px;background:#fff">` +
      timeOptions(b.slot_date, b.slot).map((o) => `<option value="${esc(o.value)}">${esc(o.label)}</option>`).join('') + `</select>` +
      `<span style="font:13px ${SANS};color:${C.mute}"> &nbsp;${CALL_MINUTES}-minute call</span>`
    : '';
  const warn = others.length
    ? p(`<b>${others.length} other request${others.length > 1 ? 's' : ''} for this slot</b> ${approve ? 'will be released and sent an apology with other times' : 'stay open'}.`)
    : '';
  const label = approve ? `Confirm · ${MODES[tk.a]}` : 'Confirm decline';
  return html(200, page('Confirm', h(approve ? `Approve via ${esc(MODES[tk.a])}?` : 'Decline this request?') +
    requestCard(b) + warn +
    `<form method="post" action="/api/decision">` + `<input type="hidden" name="t" value="${esc(token)}">` + select +
    `<div style="margin-top:20px"><button type="submit" style="padding:13px 22px;border:0;border-radius:999px;background:${C.ink};color:#F4EEE8;font:600 15px ${SANS};cursor:pointer">${esc(label)}</button></div></form>` +
    small('Nothing happens until you press the button.')));
}

async function act(token, time) {
  const tk = verify(token);
  if (tk?.t !== 'dec') return gone();
  const b = await getBooking(tk.id);
  if (!b) return gone();
  if (b.status !== 'pending') return handled(b);
  const sb = db();

  if (tk.a === 'decline') {
    const { data, error } = await sb.rpc('decline_booking', { p_id: b.id });
    if (error) throw error;
    if (data.result !== 'declined') return handled(b);
    logFailures('decline', await Promise.allSettled([sendSorry(b, 'declined', await alternativesFor(b))]));
    return msg('Declined', `${esc(b.visitor_name)} has been sent an apology with the nearest open times.`);
  }

  const chosen = timeOptions(b.slot_date, b.slot).find((o) => o.value === String(time));
  if (!chosen) return msg('Pick a time', 'Please go back and choose a start time from the list.', 400);
  const { data: r, error } = await sb.rpc('approve_booking', { p_id: b.id, p_mode: tk.a, p_call_start: chosen.value, p_meet_link: null });
  if (error) throw error;
  if (r.result === 'not_pending') return handled(b);
  if (r.result !== 'approved') {
    const why = { slot_taken: 'Another call is already approved for this slot.', slot_passed: 'This slot has already started.',
      invalid_time: 'That start time doesn’t fit inside the slot.', invalid_mode: 'That call option wasn’t offered.', not_found: 'Request not found.' };
    return msg('Not approved', why[r.result] ?? 'Something didn’t add up.', 409);
  }

  let meetLink = null;
  if (tk.a === 'meet') {
    try { ({ meetLink } = await createMeetEvent(b, new Date(chosen.value))); }
    catch (e) { console.error('[decision] meet', e.message); meetLink = process.env.GOOGLE_MEET_FALLBACK_LINK || null; }
    if (meetLink) await sb.from('bookings').update({ meet_link: meetLink }).eq('id', b.id);
  }
  const approved = { ...b, status: 'approved', chosen_mode: tk.a, call_start: chosen.value, meet_link: meetLink };

  const released = r.released ?? [];
  let rel = [];
  if (released.length) {
    const { data } = await sb.from('bookings').select('*').in('id', released);
    rel = data ?? [];
  }
  const alts = rel.length ? await alternativesFor(b) : [];
  const results = await Promise.allSettled([
    sendMail({ to: b.visitor_email, ...visitorApproved({ b: approved }) }),
    ...rel.map((x) => sendSorry(x, 'released', alts)),
  ]);
  logFailures('decision', results);

  const notes = [];
  if (results[0].status === 'rejected') notes.push(`⚠ The confirmation email to ${esc(b.visitor_email)} failed to send. Please contact them directly.`);
  if (tk.a === 'meet' && !meetLink) notes.push('⚠ No Meet link could be created' + (calendarConfigured() ? ' (Google Calendar returned an error).' : ' (Google Calendar isn’t set up yet).') + ' The visitor was told a link will follow, so please send one.');
  if (rel.length) notes.push(`${rel.length} other request${rel.length > 1 ? 's' : ''} for this slot ${rel.length > 1 ? 'were' : 'was'} released with an apology.`);
  return html(200, page('Approved', h('Approved ✓') +
    p(`${esc(b.visitor_name)} is booked for <b>${esc(fmtInstant(new Date(chosen.value)))}</b> via ${esc(MODES[tk.a])}.`) +
    notes.map((n) => p(n)).join('') + small('You can close this tab.')));
}

export default async (req) => {
  try {
    if (req.method === 'GET') return await show(new URL(req.url).searchParams.get('t'));
    if (req.method === 'POST') { const f = await req.formData(); return await act(f.get('t'), f.get('time')); }
    return msg('Not allowed', 'Unsupported request.', 405);
  } catch (e) {
    console.error('[decision]', e);
    return msg('Something went wrong', 'Nothing was changed. Please press the button in the email again.', 500);
  }
};
export const config = { path: '/api/decision' };
