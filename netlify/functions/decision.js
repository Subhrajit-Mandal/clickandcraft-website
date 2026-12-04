import { getBooking, pendingForSlot } from './_lib/db.js';
import { html, esc } from './_lib/http.js';
import { MODES, CALL_MINUTES } from './_lib/config.js';
import { verify } from './_lib/tokens.js';
import { timeOptions } from './_lib/time.js';
import { page, pageParts } from './_lib/templates.js';
import { declineBooking, approveBooking, WHY_NOT } from './_lib/decide.js';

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

  if (tk.a === 'decline') {
    const r = await declineBooking(b);
    if (r.result !== 'declined') return handled(b);
    return msg('Declined', `${esc(b.visitor_name)} has been sent an apology with the nearest open times.`);
  }

  const r = await approveBooking(b, tk.a, time);
  if (r.result === 'bad_time') return msg('Pick a time', 'Please go back and choose a start time from the list.', 400);
  if (r.result === 'not_pending') return handled(b);
  if (r.result !== 'approved') return msg('Not approved', esc(WHY_NOT[r.result] ?? 'Something didn’t add up.'), 409);
  return html(200, page('Approved', h('Approved ✓') +
    p(`${esc(b.visitor_name)} is booked for <b>${esc(r.whenText)}</b> via ${esc(r.modeText)}.`) +
    r.notes.map((n) => p('⚠ ' + esc(n))).join('') + small('You can close this tab.')));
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
