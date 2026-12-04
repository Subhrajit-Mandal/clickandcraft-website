import { db, countSince } from './_lib/db.js';
import { json, html, readJson, clientIp, esc, HttpError } from './_lib/http.js';
import { siteUrl } from './_lib/config.js';
import { istDate } from './_lib/time.js';
import { sign, verify, ipHash } from './_lib/tokens.js';
import { isAllowed, requireAdmin, sessionCookie, clearCookie } from './_lib/session.js';
import { sendMail } from './_lib/mail.js';
import { adminSignin, page, pageParts } from './_lib/templates.js';
import { logFailures } from './_lib/notify.js';

const { h, p, small, C, SANS } = pageParts;
const STATUSES = ['pending', 'approved', 'declined', 'released', 'expired'];
const LEAD_STATUSES = ['new', 'contacted', 'won', 'lost'];
const BOOKING_COLS = 'id,slot_date,slot,status,visitor_name,visitor_email,visitor_phone,brand,message,modes,chosen_mode,call_start,meet_link,created_at,decided_at,admin_note';
const LEAD_COLS = 'id,name,brand,email,phone,needs,budget,launch,message,status,admin_note,created_at';

const int = (v, dflt, min, max) => { const n = parseInt(v, 10); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : dflt; };
// Search text goes into a PostgREST filter string, so keep it to harmless characters.
const cleanQ = (v) => String(v ?? '').replace(/[^\p{L}\p{N}@.+\- ]/gu, '').trim().slice(0, 60);
const isYmd = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v ?? ''));
const must = (r) => { if (r.error) throw r.error; return r; };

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
  p('Sign-in links work once and last 15 minutes. <a href="/admin" style="color:inherit">Request a new one</a>.')));

function verifyPage(url) {
  const t = url.searchParams.get('t');
  const tk = verify(t);
  if (tk?.t !== 'adminlink' || !isAllowed(tk.e)) return expired();
  return html(200, page('Sign in', h('Sign in to admin?') + p(`You are signing in as <b>${esc(tk.e)}</b>.`) +
    `<form method="post" action="/api/admin/verify"><input type="hidden" name="t" value="${esc(t)}">` +
    `<button type="submit" style="padding:13px 22px;border:0;border-radius:999px;background:${C.ink};color:#F4EEE8;font:600 15px ${SANS};cursor:pointer">Sign in</button></form>` +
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
  const [up, pend, nPend, nLeads] = (await Promise.all([
    sb.from('bookings').select(BOOKING_COLS).eq('status', 'approved').gte('call_start', new Date().toISOString()).order('call_start').limit(30),
    sb.from('bookings').select(BOOKING_COLS).eq('status', 'pending').gte('slot_date', istDate()).order('slot_date').order('slot').order('created_at').limit(50),
    sb.from('bookings').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
    sb.from('leads').select('id', { count: 'exact', head: true }).eq('status', 'new'),
  ])).map(must);
  return json(200, { upcoming: up.data, pending: pend.data, counts: { pending: nPend.count, newLeads: nLeads.count, upcoming: up.data.length } });
}

async function listBookings(url) {
  const q = url.searchParams, lim = int(q.get('limit'), 25, 1, 100), off = int(q.get('offset'), 0, 0, 100000);
  let query = db().from('bookings').select(BOOKING_COLS, { count: 'exact' })
    .order('slot_date', { ascending: false }).order('slot', { ascending: false }).order('created_at', { ascending: false }).range(off, off + lim - 1);
  if (STATUSES.includes(q.get('status'))) query = query.eq('status', q.get('status'));
  if (isYmd(q.get('from'))) query = query.gte('slot_date', q.get('from'));
  if (isYmd(q.get('to'))) query = query.lte('slot_date', q.get('to'));
  const s = cleanQ(q.get('q'));
  if (s) query = query.or(`visitor_name.ilike.%${s}%,visitor_email.ilike.%${s}%,brand.ilike.%${s}%`);
  const { data, count } = must(await query);
  return json(200, { rows: data, total: count });
}

async function listLeads(url) {
  const q = url.searchParams, lim = int(q.get('limit'), 25, 1, 100), off = int(q.get('offset'), 0, 0, 100000);
  let query = db().from('leads').select(LEAD_COLS, { count: 'exact' }).order('created_at', { ascending: false }).range(off, off + lim - 1);
  if (LEAD_STATUSES.includes(q.get('status'))) query = query.eq('status', q.get('status'));
  const s = cleanQ(q.get('q'));
  if (s) query = query.or(`name.ilike.%${s}%,email.ilike.%${s}%,brand.ilike.%${s}%`);
  const { data, count } = must(await query);
  return json(200, { rows: data, total: count });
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
      default: return json(404, { error: 'Not found' });
    }
  } catch (e) {
    if (e instanceof HttpError) return json(e.status, { error: e.message });
    console.error('[admin]', e);
    return json(500, { error: 'Something went wrong.' });
  }
};
export const config = { path: '/api/admin/*' };
