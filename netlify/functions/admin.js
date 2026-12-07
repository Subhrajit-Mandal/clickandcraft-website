import { db, countSince, getBooking } from './_lib/db.js';
import { json, html, readJson, clientIp, esc, HttpError } from './_lib/http.js';
import { siteUrl } from './_lib/config.js';
import { JOB_STALE_MINUTES } from './_lib/config.js';
import { istDate, timeOptions, isValidDate, isSunday, addDays, fmtDay, slotLabel } from './_lib/time.js';
import { sign, verify, ipHash } from './_lib/tokens.js';
import { isAllowed, requireAdmin, sessionCookie, clearCookie } from './_lib/session.js';
import { sendMail } from './_lib/mail.js';
import { adminSignin, page, pageParts } from './_lib/templates.js';
import { logFailures, alternativesFor, sendSorry } from './_lib/notify.js';
import { declineBooking, approveBooking, WHY_NOT } from './_lib/decide.js';
import { processOutbox } from './_lib/outbox.js';

const { h, p, small } = pageParts;
const STATUSES = ['pending', 'approved', 'declined', 'released', 'expired'];
const LEAD_STATUSES = ['new', 'contacted', 'won', 'lost'];
const BOOKING_COLS = 'id,slot_date,slot,status,visitor_name,visitor_email,visitor_phone,brand,message,modes,chosen_mode,call_start,meet_link,created_at,decided_at,admin_note';
// An email "needs attention" once it has failed for good, or has already failed three times.
const EMAIL_COLS = 'id,kind,to_email,subject,status,attempts,last_error,created_at,next_attempt_at';
const emailProblems = (q) => q.or('status.eq.failed,and(status.eq.pending,attempts.gte.3)');
const LEAD_COLS = 'id,name,brand,email,phone,needs,budget,launch,message,status,admin_note,created_at';

const int = (v, dflt, min, max) => { const n = parseInt(v, 10); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : dflt; };
// Search text goes into a PostgREST filter string, so keep it to harmless characters.
const cleanQ = (v) => String(v ?? '').replace(/[^\p{L}\p{N}@.+\- ]/gu, '').trim().slice(0, 60);
const isYmd = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v ?? ''));
const must = (r) => { if (r.error) throw r.error; return r; };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const needId = (v) => { if (!UUID.test(String(v))) throw new HttpError(400, 'Bad id'); return String(v); };
const cleanNote = (v) => String(v ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim().slice(0, 2000) || null;
// Pending rows carry the start times the operator can choose from.
const withOptions = (rows) => rows.map((r) => (r.status === 'pending' ? { ...r, options: timeOptions(r.slot_date, r.slot) } : r));

function bookingFilters(query, q) {
  if (STATUSES.includes(q.get('status'))) query = query.eq('status', q.get('status'));
  if (isYmd(q.get('from'))) query = query.gte('slot_date', q.get('from'));
  if (isYmd(q.get('to'))) query = query.lte('slot_date', q.get('to'));
  const s = cleanQ(q.get('q'));
  return s ? query.or(`visitor_name.ilike.%${s}%,visitor_email.ilike.%${s}%,brand.ilike.%${s}%`) : query;
}
function leadFilters(query, q) {
  if (LEAD_STATUSES.includes(q.get('status'))) query = query.eq('status', q.get('status'));
  const s = cleanQ(q.get('q'));
  return s ? query.or(`name.ilike.%${s}%,email.ilike.%${s}%,brand.ilike.%${s}%`) : query;
}

// ---------- sign-in ----------
async function login(req, ctx) {
  const body = await readJson(req, 2000);
  const email = String(body.email ?? '').trim().toLowerCase().slice(0, 254);
  const ip = ipHash(clientIp(req, ctx));
  const since = new Date(Date.now() - 3600e3).toISOString();
  const [byIp, byEmail] = await Promise.all([countSince('admin_logins', 'ip_hash', ip, since), countSince('admin_logins', 'email', email, since)]);
  if (byIp >= 6) return json(429, { error: 'Too many sign-in attempts. Please try again in an hour.' });

  const { data: row } = must(await db().from('admin_logins').insert({ email, ip_hash: ip }).select('id').single());
  // Same answer whether or not the address is allowed, so nobody can probe who has access.
  if (isAllowed(email) && byEmail < 5) {
    const link = `${siteUrl()}/api/admin/verify?t=${sign({ t: 'adminlink', e: email, j: row.id }, 15 * 60e3)}`;
    logFailures('admin-login', await Promise.allSettled([sendMail({ to: email, ...adminSignin({ link }) })]));
  }
  return json(200, { ok: true });
}

const expired = () => html(410, page('Link expired', h('This link has expired') +
  p('Sign-in links work once and last 15 minutes. <a href="/admin">Request a new one</a>.')));

function verifyPage(url) {
  const t = url.searchParams.get('t');
  const tk = verify(t);
  if (tk?.t !== 'adminlink' || !isAllowed(tk.e)) return expired();
  return html(200, page('Sign in', h('Sign in to admin?') + p(`You are signing in as <b>${esc(tk.e)}</b>.`) +
    `<form method="post" action="/api/admin/verify"><input type="hidden" name="t" value="${esc(t)}">` +
    `<button type="submit" class="btn">Sign in</button></form>` +
    small('This button is here so email scanners can’t use up your link.')));
}

async function verifyPost(req) {
  const f = await req.formData();
  const tk = verify(f.get('t'));
  if (tk?.t !== 'adminlink' || !isAllowed(tk.e)) return expired();
  const cutoff = new Date(Date.now() - 15 * 60e3).toISOString();
  const { data } = must(await db().from('admin_logins').update({ used_at: new Date().toISOString() })
    .eq('id', tk.j).is('used_at', null).gte('created_at', cutoff).select('id'));
  if (!data?.length) return expired();               // already used (single-use) or too old
  return new Response(null, { status: 303, headers: { location: '/admin', 'set-cookie': sessionCookie(tk.e), 'cache-control': 'no-store' } });
}

// ---------- read-only data ----------
async function summary() {
  const sb = db();
  const [up, pend, nPend, nLeads, nMail, beat] = (await Promise.all([
    sb.from('bookings').select(BOOKING_COLS).eq('status', 'approved').gte('call_start', new Date().toISOString()).order('call_start').limit(30),
    sb.from('bookings').select(BOOKING_COLS).eq('status', 'pending').gte('slot_date', istDate()).order('slot_date').order('slot').order('created_at').limit(50),
    sb.from('bookings').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
    sb.from('leads').select('id', { count: 'exact', head: true }).eq('status', 'new'),
    emailProblems(sb.from('email_outbox').select('id', { count: 'exact', head: true })),
    sb.from('system_heartbeat').select('last_run_at,details').eq('name', 'cron').maybeSingle(),
  ])).map(must);
  const last = beat.data?.last_run_at ?? null;
  const minutes = last ? Math.floor((Date.now() - new Date(last).getTime()) / 60000) : null;
  return json(200, { upcoming: up.data, pending: withOptions(pend.data), counts: { pending: nPend.count, newLeads: nLeads.count, upcoming: up.data.length, emailProblems: nMail.count },
    system: { jobLastRun: last, jobMinutesAgo: minutes, jobStale: minutes === null || minutes >= JOB_STALE_MINUTES,
      jobErrors: beat.data?.details?.errors ?? [] } });
}

async function listBookings(url) {
  const q = url.searchParams, lim = int(q.get('limit'), 25, 1, 100), off = int(q.get('offset'), 0, 0, 100000);
  const query = bookingFilters(db().from('bookings').select(BOOKING_COLS, { count: 'exact' })
    .order('slot_date', { ascending: false }).order('slot', { ascending: false }).order('created_at', { ascending: false })
    .range(off, off + lim - 1), q);
  const { data, count } = must(await query);
  return json(200, { rows: withOptions(data), total: count });
}

async function listLeads(url) {
  const q = url.searchParams, lim = int(q.get('limit'), 25, 1, 100), off = int(q.get('offset'), 0, 0, 100000);
  const { data, count } = must(await leadFilters(db().from('leads').select(LEAD_COLS, { count: 'exact' })
    .order('created_at', { ascending: false }).range(off, off + lim - 1), url.searchParams));
  return json(200, { rows: data, total: count });
}

// ---------- actions (all require the signed-in session AND the x-requested-with header) ----------
async function decide(req) {
  const b = await readJson(req, 2000);
  const bk = await getBooking(needId(b.id));
  if (!bk) throw new HttpError(404, 'Request not found');
  if (b.action === 'decline') {
    const r = await declineBooking(bk);
    if (r.result !== 'declined') return json(409, { error: 'This request was already handled.' });
    return json(200, { ok: true, message: `${bk.visitor_name} was sent an apology with the nearest open times.` });
  }
  if (b.action !== 'approve') throw new HttpError(400, 'Unknown action');
  const r = await approveBooking(bk, String(b.mode), b.time);
  if (r.result === 'bad_time') throw new HttpError(400, 'Choose a start time from the list.');
  if (r.result === 'not_pending') return json(409, { error: 'This request was already handled.' });
  if (r.result !== 'approved') return json(409, { error: WHY_NOT[r.result] ?? 'Could not approve this request.' });
  return json(200, { ok: true, message: `${bk.visitor_name} is booked for ${r.whenText} via ${r.modeText}.`, notes: r.notes });
}

const kindTable = (k) => { if (k === 'lead') return ['leads', LEAD_COLS]; if (k === 'booking') return ['bookings', BOOKING_COLS]; throw new HttpError(400, 'Unknown kind'); };

async function update(req) {
  const b = await readJson(req, 5000);
  const [table, cols] = kindTable(b.kind);
  const patch = {};
  if (b.note !== undefined) patch.admin_note = cleanNote(b.note);
  if (b.status !== undefined) {
    if (b.kind !== 'lead' || !LEAD_STATUSES.includes(b.status)) throw new HttpError(400, 'Invalid status');
    patch.status = b.status;
  }
  if (!Object.keys(patch).length) throw new HttpError(400, 'Nothing to update');
  const { data } = must(await db().from(table).update(patch).eq('id', needId(b.id)).select(cols));
  if (!data.length) throw new HttpError(404, 'Not found');
  return json(200, { ok: true, row: b.kind === 'booking' ? withOptions(data)[0] : data[0] });
}

async function remove(req) {
  const b = await readJson(req, 2000);
  const [table] = kindTable(b.kind);
  const { data } = must(await db().from(table).delete().eq('id', needId(b.id)).select('id'));
  if (!data.length) throw new HttpError(404, 'Not found');
  return json(200, { ok: true });
}

// ---------- email outbox ----------
async function listEmails() {
  const { data } = must(await emailProblems(db().from('email_outbox').select(EMAIL_COLS)).order('created_at', { ascending: false }).limit(50));
  return json(200, { rows: data });
}
async function emailRetry(req) {
  const id = needId((await readJson(req, 2000)).id);
  const { data } = must(await db().from('email_outbox')
    .update({ status: 'pending', attempts: 0, next_attempt_at: new Date().toISOString(), last_error: null })
    .eq('id', id).in('status', ['pending', 'failed']).select('id'));
  if (!data.length) throw new HttpError(404, 'Not found');
  await processOutbox();                                   // try right now instead of waiting for the next job
  const { data: row } = must(await db().from('email_outbox').select(EMAIL_COLS).eq('id', id).maybeSingle());
  return json(200, { ok: true, sent: row?.status === 'sent', row });
}
async function emailDismiss(req) {
  const id = needId((await readJson(req, 2000)).id);
  const { data } = must(await db().from('email_outbox').delete().eq('id', id).in('status', ['pending', 'failed']).select('id'));
  if (!data.length) throw new HttpError(404, 'Not found');
  return json(200, { ok: true });
}

// ---------- availability blocking ----------
async function listBlocks() {
  const { data } = must(await db().from('blocked_slots').select('id,slot_date,slot,reason,created_at')
    .gte('slot_date', istDate()).order('slot_date').order('slot', { nullsFirst: true }));
  return json(200, { rows: data });
}

async function block(req) {
  const b = await readJson(req, 2000);
  const date = String(b.date ?? '');
  const today = istDate();
  if (!isValidDate(date) || date < today || date > addDays(today, 365)) throw new HttpError(400, 'Pick a date from today up to a year ahead.');
  if (isSunday(date)) throw new HttpError(400, 'Sundays are already closed.');
  const slot = b.slot === null || b.slot === undefined || b.slot === '' ? null : Number(b.slot);
  if (slot !== null && ![1, 2, 3].includes(slot)) throw new HttpError(400, 'Unknown slot.');
  const reason = String(b.reason ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, 200) || null;

  const { data: r } = must(await db().rpc('block_slots', { p_date: date, p_slot: slot, p_reason: reason }));
  const sb = db();
  const rel = r.released.length ? must(await sb.from('bookings').select('*').in('id', r.released)).data : [];
  const apps = r.approved.length ? must(await sb.from('bookings').select('visitor_name,visitor_email,slot,call_start').in('id', r.approved)).data : [];
  if (!r.created && !rel.length) throw new HttpError(409, 'That is already blocked.');

  logFailures('block', await Promise.allSettled(rel.map(async (x) => sendSorry(x, 'unavailable', await alternativesFor(x)))));
  const what = `${fmtDay(date)} · ${slot ? slotLabel(slot) : 'whole day'}`;
  return json(200, { ok: true, message: `Blocked ${what}.` + (rel.length ? ` ${rel.length} waiting request${rel.length > 1 ? 's were' : ' was'} released with an apology.` : ''),
    released: rel.length, approvedCalls: apps.map((a) => ({ name: a.visitor_name, email: a.visitor_email, slot: a.slot, when: a.call_start })) });
}

async function unblock(req) {
  const b = await readJson(req, 2000);
  const { data } = must(await db().from('blocked_slots').delete().eq('id', needId(b.id)).select('id'));
  if (!data.length) throw new HttpError(404, 'Not found');
  return json(200, { ok: true });
}

// ---------- CSV export ----------
const CSV_COLS = {
  leads: ['created_at', 'name', 'brand', 'email', 'phone', 'needs', 'budget', 'launch', 'message', 'status', 'admin_note'],
  bookings: ['created_at', 'slot_date', 'slot', 'status', 'visitor_name', 'visitor_email', 'visitor_phone', 'brand', 'modes', 'chosen_mode', 'call_start', 'meet_link', 'message', 'admin_note'],
};
function cell(v) {
  let s = Array.isArray(v) ? v.join('; ') : String(v ?? '');
  // Spreadsheet formula injection: text starting with = + - @ would run as a formula when opened.
  if (/^[=+\-@\t\r]/.test(s) && !/^\+\d[\d\s-]{6,}$/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}
async function exportCsv(url) {
  const kind = url.searchParams.get('kind') === 'bookings' ? 'bookings' : 'leads';
  const cols = CSV_COLS[kind], rows = [];
  for (let off = 0; off < 10000; off += 1000) {
    const base = kind === 'leads' ? db().from('leads').select(LEAD_COLS).order('created_at', { ascending: false })
      : db().from('bookings').select(BOOKING_COLS).order('slot_date', { ascending: false }).order('slot', { ascending: false }).order('created_at', { ascending: false });
    const { data } = must(await (kind === 'leads' ? leadFilters : bookingFilters)(base, url.searchParams).range(off, off + 999));
    rows.push(...data);
    if (data.length < 1000) break;
  }
  const csv = '\uFEFF' + [cols.join(','), ...rows.map((r) => cols.map((c) => cell(r[c])).join(','))].join('\r\n') + '\r\n';
  return new Response(csv, { status: 200, headers: { 'content-type': 'text/csv; charset=utf-8', 'cache-control': 'no-store',
    'content-disposition': `attachment; filename="clickandcraft-${kind}-${istDate()}.csv"` } });
}

export default async (req, ctx) => {
  const url = new URL(req.url);
  const route = url.pathname.replace(/^\/api\/admin\/?/, '').replace(/\/+$/, '');
  try {
    switch (`${req.method} ${route}`) {
      case 'POST login': return await login(req, ctx);
      case 'GET verify': return verifyPage(url);
      case 'POST verify': return await verifyPost(req);
      case 'POST logout': return new Response(JSON.stringify({ ok: true }), { status: 200,
        headers: { 'content-type': 'application/json', 'set-cookie': clearCookie(), 'cache-control': 'no-store' } });
      case 'GET me': return json(200, requireAdmin(req));
      case 'GET summary': requireAdmin(req); return await summary();
      case 'GET bookings': requireAdmin(req); return await listBookings(url);
      case 'GET leads': requireAdmin(req); return await listLeads(url);
      case 'GET export': requireAdmin(req); return await exportCsv(url);
      case 'GET blocks': requireAdmin(req); return await listBlocks();
      case 'GET emails': requireAdmin(req); return await listEmails();
      case 'POST email-retry': requireAdmin(req, { write: true }); return await emailRetry(req);
      case 'POST email-dismiss': requireAdmin(req, { write: true }); return await emailDismiss(req);
      case 'POST block': requireAdmin(req, { write: true }); return await block(req);
      case 'POST unblock': requireAdmin(req, { write: true }); return await unblock(req);
      case 'POST decide': requireAdmin(req, { write: true }); return await decide(req);
      case 'POST update': requireAdmin(req, { write: true }); return await update(req);
      case 'POST delete': requireAdmin(req, { write: true }); return await remove(req);
      default: return json(404, { error: 'Not found' });
    }
  } catch (e) {
    if (e instanceof HttpError) return json(e.status, { error: e.message });
    console.error('[admin]', e);
    return json(500, { error: 'Something went wrong.' });
  }
};
export const config = { path: '/api/admin/*' };
