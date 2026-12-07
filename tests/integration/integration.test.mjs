// Integration tests: real supabase-js -> real PostgREST -> real Postgres. Only Gmail is faked.
// Run them with `npm run test:integration` (see tests/integration/run.sh for the requirements).
import { execFileSync } from 'node:child_process';
import nodemailer from 'nodemailer';
const realError = console.error, realLog = console.log;
console.error = (...a) => { if (process.env.DEBUG_TESTS || !String(a[0]).startsWith('[')) realError(...a); };   // hide the modules' own [tag] logs (simulated failures are expected)
console.log = (...a) => { if (process.env.DEBUG_TESTS || !String(a[0]).startsWith('[')) realLog(...a); };
const sent = []; let failMail = false; nodemailer.createTransport = () => ({ sendMail: async (m) => { if (failMail) throw new Error('smtp down'); sent.push(m); return {}; } });
let pass = 0, fail = 0; const ok = (n, c, extra) => { c ? pass++ : (fail++, console.log('FAIL', n, extra ?? '')); };
const sql = (q) => execFileSync('psql', ['-q', '-t', '-A', '-c', q], { env: process.env, stdio: ['pipe', 'pipe', 'pipe'] }).toString().trim();   // no shell: SQL may contain $$ and quotes
const F = new URL('../../netlify/functions/', import.meta.url).href;
// Supabase tells PostgREST about schema changes automatically; this throw-away setup has to be told.
const reloadApi = async () => { sql(`notify pgrst, 'reload schema'`); await new Promise((r) => setTimeout(r, 800)); };
const slots = (await import(F + 'slots.js')).default, book = (await import(F + 'book.js')).default,
  decision = (await import(F + 'decision.js')).default, contact = (await import(F + 'contact.js')).default,
  cron = (await import(F + 'cron.js')).default, admin = (await import(F + 'admin.js')).default;
const B = 'https://site.test';
let ipn = 10;
const req = (method, path, { body, form, cookie, headers = {} } = {}) => new Request(B + path, { method,
  headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(cookie ? { cookie } : {}), ...headers },
  body: body ? JSON.stringify(body) : form ? new URLSearchParams(form) : undefined });
const ctx = () => ({ ip: `10.0.0.${ipn++}` });
const mails = (to) => sent.filter((m) => m.to === to);
const linkIn = (m, re) => (m.html.match(re) || [])[1];

// ===== public flow =====
let r = await slots(req('GET', '/api/slots')); let cal = await r.json();
ok('slots: 8-9 bookable days (10 days minus Sundays)', r.status === 200 && [8, 9].includes(cal.days.length), cal.days.length);
const open = cal.days.flatMap((d) => d.slots.filter((s) => s.state === 'open').map((s) => ({ date: d.date, slot: s.id })));
ok('slots: has open slots', open.length > 4);
const [S1, S2, S3] = open.slice(1, 4);
const asha = { name: 'Asha Roy', email: 'asha@example.com', phone: '+919000000001', brand: 'Chai Co', modes: ['meet', 'phone'], message: 'Need a store', date: S1.date, slot: S1.slot };
r = await book(req('POST', '/api/book', { body: asha }), ctx());
ok('book: first request accepted', r.status === 200, await r.clone().text());
ok('book: operator + visitor emails sent', mails('op@example.com').length === 1 && mails('asha@example.com').length === 1);
r = await book(req('POST', '/api/book', { body: asha }), ctx()); ok('book: duplicate pending -> 409', r.status === 409 && (await r.json()).code === 'duplicate');
const bilal = { ...asha, name: 'Bilal Khan', email: 'bilal@example.com', phone: '', modes: ['meet'], brand: '' };
r = await book(req('POST', '/api/book', { body: bilal }), ctx()); ok('book: second visitor same slot ok', r.status === 200);
const opMail2 = mails('op@example.com')[1];
ok('operator email lists the other waiting person', opMail2.html.includes('Asha Roy') && opMail2.html.includes('waiting for this slot'));
// rate limit by email: 3/hour
for (const s of [S2, S3]) await book(req('POST', '/api/book', { body: { ...asha, date: s.date, slot: s.slot } }), ctx());
r = await book(req('POST', '/api/book', { body: { ...asha, date: open[5].date, slot: open[5].slot } }), ctx()); ok('book: 4th request/hour by one email -> 429', r.status === 429);

// ===== operator decision from the email (Asha = first request; Bilal waiting) =====
const ashaMail = mails('op@example.com')[0];
const meetLink = linkIn(ashaMail, /href="([^"]*\/api\/decision\?t=[^"]+)"[^>]*>Approve · Google Meet/);
ok('operator email has a Meet approve link', !!meetLink);
r = await decision(req('GET', new URL(meetLink).pathname + new URL(meetLink).search)); let txt = await r.text();
ok('decision GET shows confirm page + time picker', r.status === 200 && txt.includes('Confirm') && txt.includes('<select name="time"'));
const t = txt.match(/name="t" value="([^"]+)"/)[1]; const time = txt.match(/<option value="([^"]+)"/)[1];
const before = sent.length;
r = await decision(req('POST', '/api/decision', { form: { t, time } })); txt = await r.text();
ok('decision POST approves', r.status === 200 && txt.includes('Approved'));
ok('approval page warns Meet link missing (Calendar not configured)', txt.includes('No Meet link'));
ok('statuses in DB: Asha approved, Bilal released', sql(`select string_agg(visitor_name||'='||status, ',' order by visitor_name) from bookings where slot_date='${S1.date}' and slot=${S1.slot}`) === 'Asha Roy=approved,Bilal Khan=released');
const newMails = sent.slice(before);
ok('visitor approval email sent', newMails.some((m) => m.to === 'asha@example.com' && m.subject.startsWith('Confirmed')));
ok('released visitor gets apology with alternatives', newMails.some((m) => m.to === 'bilal@example.com' && m.html.includes('rebook=')));
r = await decision(req('POST', '/api/decision', { form: { t, time } })); ok('replaying the approval is harmless', (await r.text()).includes('Already handled'));
r = await slots(req('GET', '/api/slots')); cal = await r.json();
ok('slot now shows as taken', cal.days.find((d) => d.date === S1.date).slots.find((s) => s.id === S1.slot).state === 'taken');
r = await book(req('POST', '/api/book', { body: { ...bilal, email: 'late@example.com', date: S1.date, slot: S1.slot } }), ctx());
ok('booking a taken slot -> 409', r.status === 409 && (await r.json()).code === 'slot_taken');
// decline flow (Asha's slot 2 request)
const m2 = mails('op@example.com').find((m) => m.subject.includes('Asha Roy') && m.html.includes(`Decline`) && m !== ashaMail && m.subject.includes(require_label(S2)));
function require_label(s) { return ['10:00 AM – 2:00 PM', '2:30 PM – 6:30 PM', '7:00 PM – 10:00 PM'][s.slot - 1]; }
const decLink = linkIn(m2, /href="([^"]*\/api\/decision\?t=[^"]+)"[^>]*>Decline/);
r = await decision(req('GET', new URL(decLink).pathname + new URL(decLink).search)); txt = await r.text();
ok('decline confirm page', txt.includes('Decline this request?') && !txt.includes('<select'));
const b4 = sent.length; r = await decision(req('POST', '/api/decision', { form: { t: txt.match(/name="t" value="([^"]+)"/)[1] } }));
ok('decline works + apology sent', (await r.text()).includes('Declined') && sent.slice(b4).some((m) => m.to === 'asha@example.com' && m.subject.includes('rain check')));
// forged / expired links
r = await decision(req('GET', '/api/decision?t=' + t.slice(0, -3) + 'abc')); ok('tampered decision link rejected', r.status === 410);

// ===== contact =====
r = await contact(req('POST', '/api/contact', { body: { name: 'Dev Patel', email: 'dev@example.com', phone: '+919111111111', brand: 'Dev & Co', need: ['New website'], budget: '₹50k', when: 'Soon', msg: 'Hello there' } }), ctx());
ok('contact: stored + emailed', r.status === 200 && sql(`select count(*) from leads where email='dev@example.com'`) === '1' && mails('op@example.com').some((m) => m.subject.startsWith('Website brief from Dev Patel')));
await contact(req('POST', '/api/contact', { body: { name: 'Zoya Ali', email: 'zoya@example.com', brand: 'Zoya Studio', msg: 'Hi' } }), ctx());

// ===== cron: expire a past pending request =====
sql(`insert into bookings(slot_date,slot,visitor_name,visitor_email,modes) select d::date,1,'Old Timer','old@example.com','{meet}' from generate_series(current_date-3,current_date-1,'1 day') d where extract(isodow from d)<>7 limit 1`);
const b5 = sent.length; await cron();
ok('cron: expired request apologised', sent.slice(b5).some((m) => m.to === 'old@example.com' && m.subject.includes('slipped by')) && sql(`select status from bookings where visitor_name='Old Timer'`) === 'expired');

// ===== admin =====
const A = (m, p, o) => admin(req(m, '/api/admin/' + p, o), ctx());
for (const p of ['me', 'summary', 'bookings', 'leads']) { r = await A('GET', p); ok(`admin ${p}: 401 without session`, r.status === 401); }
r = await A('GET', 'nope'); ok('admin unknown route 404', r.status === 404);
r = await A('POST', 'login', { body: { email: 'stranger@example.com' } }); ok('login: stranger gets generic 200, no email', r.status === 200 && mails('stranger@example.com').length === 0);
r = await A('POST', 'login', { body: { email: 'OP@example.com ' } }); ok('login: allowed address (case/space tolerant) gets link', r.status === 200 && mails('op@example.com').some((m) => m.subject.includes('admin sign-in')));
const signMail = mails('op@example.com').filter((m) => m.subject.includes('admin sign-in')).pop();
const vlink = new URL(linkIn(signMail, /href="([^"]*\/api\/admin\/verify\?t=[^"]+)"/));
r = await admin(req('GET', vlink.pathname + vlink.search), ctx()); txt = await r.text(); ok('verify GET shows sign-in button (no cookie yet)', r.status === 200 && txt.includes('Sign in') && !r.headers.get('set-cookie'));
const vt = txt.match(/name="t" value="([^"]+)"/)[1];
r = await admin(req('POST', '/api/admin/verify', { form: { t: vt } }), ctx());
const cookieHdr = r.headers.get('set-cookie') || '';
ok('verify POST: 303 to /admin + secure cookie', r.status === 303 && r.headers.get('location') === '/admin' && /HttpOnly/.test(cookieHdr) && /Secure/.test(cookieHdr) && /SameSite=Strict/.test(cookieHdr), cookieHdr);
const cookie = cookieHdr.split(';')[0];
r = await admin(req('POST', '/api/admin/verify', { form: { t: vt } }), ctx()); ok('sign-in link is single-use', r.status === 410);
r = await admin(req('GET', '/api/admin/verify?t=' + vt.slice(0, -2) + 'zz'), ctx()); ok('tampered sign-in link rejected', r.status === 410);
r = await A('GET', 'me', { cookie }); ok('me: signed in', r.status === 200 && (await r.json()).email === 'op@example.com');
r = await A('GET', 'me', { cookie: cookie.slice(0, -3) + 'abc' }); ok('tampered cookie rejected', r.status === 401);
r = await A('GET', 'summary', { cookie }); let j = await r.json();
ok('summary: counts', r.status === 200 && j.counts.upcoming === 1 && j.upcoming[0].visitor_name === 'Asha Roy' && j.counts.newLeads === 2, JSON.stringify(j.counts));
ok('summary: no ip_hash leaked', !JSON.stringify(j).includes('ip_hash'));
r = await A('GET', 'bookings', { cookie }); j = await r.json(); ok('bookings: list + total', r.status === 200 && j.total === 5 && j.rows.length === 5, j.total);
r = await A('GET', 'bookings?status=approved', { cookie }); j = await r.json(); ok('bookings: status filter', j.total === 1 && j.rows[0].status === 'approved');
r = await A('GET', 'bookings?q=bilal', { cookie }); j = await r.json(); ok('bookings: search by name', j.total === 1 && j.rows[0].visitor_name === 'Bilal Khan');
r = await A('GET', 'bookings?q=EXAMPLE.com&limit=2&offset=1', { cookie }); j = await r.json(); ok('bookings: search + pagination', j.rows.length === 2 && j.total > 2);
r = await A('GET', 'bookings?q=' + encodeURIComponent('a,b)(%_*'), { cookie }); ok('bookings: hostile search text is harmless', r.status === 200);
r = await A('GET', `bookings?from=${S1.date}&to=${S1.date}`, { cookie }); j = await r.json(); ok('bookings: date range', j.rows.every((x) => x.slot_date === S1.date) && j.total >= 2);
r = await A('GET', 'bookings?status=nonsense&limit=9999', { cookie }); j = await r.json(); ok('bookings: bad status ignored, limit capped', r.status === 200 && j.rows.length <= 100);
r = await A('GET', 'leads', { cookie }); j = await r.json(); ok('leads: list', j.total === 2 && j.rows[0].name === 'Zoya Ali');
r = await A('GET', 'leads?q=dev', { cookie }); j = await r.json(); ok('leads: search', j.total === 1 && j.rows[0].needs[0] === 'New website');
r = await A('GET', 'leads?status=won', { cookie }); j = await r.json(); ok('leads: status filter', j.total === 0);
process.env.ADMIN_EMAILS = 'someone.else@example.com';
r = await A('GET', 'me', { cookie }); ok('removing an address from the allow-list revokes its session', r.status === 401);
delete process.env.ADMIN_EMAILS;
// login rate limits
let c429 = 0; for (let i = 0; i < 8; i++) { r = await admin(req('POST', '/api/admin/login', { body: { email: 'x@y.co' } }), { ip: '7.7.7.7' }); if (r.status === 429) c429++; }
ok('login: per-IP rate limit kicks in', c429 >= 2, c429);
const nBefore = mails('op@example.com').length; let any429 = false;
for (let i = 0; i < 7; i++) { r = await admin(req('POST', '/api/admin/login', { body: { email: 'op@example.com' } }), { ip: `8.8.8.${i}` }); if (r.status === 429) any429 = true; }
ok('login: per-email limit caps emails without revealing it', !any429 && mails('op@example.com').length - nBefore < 7);

// ===== STAGE 2: admin actions =====
const W = (p, body, extra = {}) => A('POST', p, { body, cookie, headers: { 'x-requested-with': 'cc-admin' }, ...extra });
r = await A('POST', 'decide', { body: { id: '00000000-0000-0000-0000-000000000000', action: 'decline' }, cookie }); ok('write without x-requested-with header -> 403', r.status === 403);
for (const p of ['decide', 'update', 'delete']) { r = await A('POST', p, { body: {}, headers: { 'x-requested-with': 'cc-admin' } }); ok(`write ${p} without session -> 401`, r.status === 401); }
r = await A('GET', 'export?kind=leads'); ok('export without session -> 401', r.status === 401);
// a fresh contested slot: Carl and Dina both ask for the same slot
const S7 = open[6];
for (const [n, e, modes] of [['Carl Dsouza', 'carl@example.com', ['meet', 'whatsapp']], ['Dina Shah', 'dina@example.com', ['phone']]]) {
  r = await book(req('POST', '/api/book', { body: { name: n, email: e, phone: '+919222222222', brand: '', modes, message: '', date: S7.date, slot: S7.slot } }), ctx());
  ok(`setup: ${n} requested`, r.status === 200, await r.clone().text());
}
r = await A('GET', 'summary', { cookie }); j = await r.json();
const carl = j.pending.find((x) => x.visitor_name === 'Carl Dsouza'), ashaP = j.pending.find((x) => x.visitor_name === 'Asha Roy');
ok('summary: pending rows carry start-time options', Array.isArray(carl.options) && carl.options.length >= 8 && !('options' in j.upcoming[0]));
const opt = carl.options[2].value;
r = await W('decide', { id: carl.id, action: 'approve', mode: 'meet', time: '2020-01-01T00:00:00Z' }); ok('approve with a time outside the slot -> 400', r.status === 400);
r = await W('decide', { id: carl.id, action: 'approve', mode: 'phone', time: opt }); ok('approve with a mode he did not offer -> 409', r.status === 409 && (await r.json()).error.includes('wasn’t offered'));
r = await W('decide', { id: 'nope', action: 'approve' }); ok('bad id -> 400', r.status === 400);
r = await W('decide', { id: carl.id, action: 'explode' }); ok('unknown action -> 400', r.status === 400);
let b6 = sent.length;
r = await W('decide', { id: carl.id, action: 'approve', mode: 'whatsapp', time: opt }); j = await r.json();
ok('admin approve works', r.status === 200 && j.ok && j.message.includes('Carl Dsouza') && j.notes.some((n) => n.includes('released')), JSON.stringify(j));
ok('DB: Carl approved at chosen time, Dina released', sql(`select string_agg(visitor_name||'='||status||'/'||coalesce(chosen_mode,'-'), ',' order by visitor_name) from bookings where slot_date='${S7.date}' and slot=${S7.slot}`) === 'Carl Dsouza=approved/whatsapp,Dina Shah=released/-' && sql(`select call_start=('${opt}')::timestamptz from bookings where visitor_name='Carl Dsouza'`) === 't');
ok('emails: Carl confirmed, Dina apologised (same as email-button path)', sent.slice(b6).some((m) => m.to === 'carl@example.com' && m.subject.startsWith('Confirmed') && m.html.includes('WhatsApp')) && sent.slice(b6).some((m) => m.to === 'dina@example.com' && m.html.includes('rebook=')));
r = await W('decide', { id: carl.id, action: 'approve', mode: 'whatsapp', time: opt }); ok('approving twice -> 409 already handled', r.status === 409);
b6 = sent.length; r = await W('decide', { id: ashaP.id, action: 'decline' }); j = await r.json();
ok('admin decline works + apology sent', r.status === 200 && j.ok && sent.slice(b6).some((m) => m.to === 'asha@example.com' && m.subject.includes('rain check')) && sql(`select status from bookings where id='${ashaP.id}'`) === 'declined');
r = await W('decide', { id: ashaP.id, action: 'decline' }); ok('declining twice -> 409', r.status === 409);
r = await W('decide', { id: '11111111-1111-1111-1111-111111111111', action: 'decline' }); ok('unknown booking -> 404', r.status === 404);
// notes + lead status
r = await A('GET', 'leads', { cookie }); j = await r.json(); const dev = j.rows.find((x) => x.name === 'Dev Patel'), zoya = j.rows.find((x) => x.name === 'Zoya Ali');
r = await W('update', { kind: 'lead', id: dev.id, status: 'contacted', note: 'Called, wants a quote\nby Friday' }); j = await r.json();
ok('lead: status + note saved', r.status === 200 && j.row.status === 'contacted' && j.row.admin_note.includes('Friday'));
r = await W('update', { kind: 'lead', id: dev.id, status: 'banana' }); ok('lead: invalid status -> 400', r.status === 400);
r = await W('update', { kind: 'lead', id: dev.id, note: 'x'.repeat(3000) }); j = await r.json(); ok('note capped at 2000 chars', j.row.admin_note.length === 2000);
r = await W('update', { kind: 'lead', id: dev.id, note: '   ' }); j = await r.json(); ok('blank note clears it', j.row.admin_note === null);
r = await W('update', { kind: 'booking', id: carl.id, note: 'Prefers evenings' }); j = await r.json(); ok('booking: note saved', r.status === 200 && j.row.admin_note === 'Prefers evenings');
r = await W('update', { kind: 'booking', id: carl.id, status: 'pending' }); ok('booking status cannot be edited this way', r.status === 400);
r = await W('update', { kind: 'lead', id: dev.id }); ok('empty update -> 400', r.status === 400);
r = await W('update', { kind: 'secret', id: dev.id, note: 'x' }); ok('unknown kind -> 400', r.status === 400);
r = await W('update', { kind: 'lead', id: '11111111-1111-1111-1111-111111111111', note: 'x' }); ok('update unknown id -> 404', r.status === 404);
r = await A('GET', 'leads?status=contacted', { cookie }); j = await r.json(); ok('leads filter sees the new status', j.total === 1);
// CSV export
await contact(req('POST', '/api/contact', { body: { name: '=HYPERLINK("http://evil.test","click")', email: 'evil@example.com', phone: '+919333333333', brand: 'Evil, "Inc"', msg: 'line1\nline2' } }), ctx());
r = await A('GET', 'export?kind=leads', { cookie }); const raw = Buffer.from(await r.clone().arrayBuffer()); txt = await r.text();
ok('csv: headers + attachment', r.status === 200 && r.headers.get('content-type').startsWith('text/csv') && /attachment; filename="clickandcraft-leads-\d{4}-\d{2}-\d{2}\.csv"/.test(r.headers.get('content-disposition')) && raw[0] === 0xEF && raw[1] === 0xBB && raw[2] === 0xBF && txt.startsWith('created_at,name'));
ok('csv: formula injection neutralised', txt.includes(`"'=HYPERLINK(""http://evil.test"",""click"")"`) && !txt.includes(',"=HYPERLINK'));
ok('csv: phone number untouched, commas/quotes/newlines escaped', txt.includes('"+919333333333"') && txt.includes('"Evil, ""Inc"""') && txt.includes('"line1\nline2"'));
ok('csv: arrays joined', txt.includes('New website'));
r = await A('GET', 'export?kind=bookings&status=approved', { cookie }); txt = await r.text();
ok('csv: bookings filtered by status', txt.includes('Carl Dsouza') && txt.includes('Asha Roy') && !txt.includes('Dina Shah') && txt.split('\r\n').filter(Boolean).length === 3);
// delete
r = await W('delete', { kind: 'lead', id: zoya.id }); ok('delete lead', r.status === 200 && sql(`select count(*) from leads where id='${zoya.id}'`) === '0');
r = await W('delete', { kind: 'lead', id: zoya.id }); ok('delete again -> 404', r.status === 404);
r = await W('delete', { kind: 'booking', id: carl.id }); ok('delete approved booking', r.status === 200);
r = await slots(req('GET', '/api/slots')); cal = await r.json();
ok('deleting an approved booking frees the slot', cal.days.find((d) => d.date === S7.date).slots.find((s) => s.id === S7.slot).state === 'open');
r = await W('delete', { kind: 'nope', id: carl.id }); ok('delete unknown kind -> 400', r.status === 400);


// ===== STAGE 3: availability blocking =====
r = await slots(req('GET', '/api/slots')); cal = await r.json();
const D = cal.days.find((d) => d.slots.every((x) => x.state === 'open')).date;
const E = cal.days.filter((d) => d.date !== D && d.slots.some((x) => x.state === 'open')).pop(); const Ed = { date: E.date, slot: E.slots.find((x) => x.state === 'open').id };
const mk = async (n, e, date, slot) => (await book(req('POST', '/api/book', { body: { name: n, email: e, phone: '', brand: '', modes: ['meet'], message: '', date, slot } }), ctx())).status;
ok('setup: Eve(1) Finn(2) Gita(3) requested on a fully open day', (await mk('Eve Roy', 'eve@example.com', D, 1)) === 200 && (await mk('Finn Das', 'finn@example.com', D, 2)) === 200 && (await mk('Gita Sen', 'gita@example.com', D, 3)) === 200);
r = await A('GET', 'summary', { cookie }); j = await r.json(); const gita = j.pending.find((x) => x.visitor_name === 'Gita Sen');
r = await W('decide', { id: gita.id, action: 'approve', mode: 'meet', time: gita.options[0].value }); ok('setup: Gita approved on slot 3', r.status === 200);
// auth + validation
r = await A('POST', 'block', { body: { date: D }, cookie }); ok('block without CSRF header -> 403', r.status === 403);
r = await A('POST', 'block', { body: { date: D }, headers: { 'x-requested-with': 'cc-admin' } }); ok('block without session -> 401', r.status === 401);
r = await A('GET', 'blocks'); ok('blocks list without session -> 401', r.status === 401);
r = await A('POST', 'unblock', { body: {}, headers: { 'x-requested-with': 'cc-admin' } }); ok('unblock without session -> 401', r.status === 401);
const ist = (n) => new Date(Date.now() + 330 * 60000 + n * 864e5).toISOString().slice(0, 10);
let sun = 1; while (new Date(ist(sun) + 'T00:00:00Z').getUTCDay() !== 0) sun++;
for (const [name, body] of [['past date', { date: ist(-2) }], ['Sunday', { date: ist(sun) }], ['garbage date', { date: '2026-02-30' }], ['bad slot', { date: D, slot: 4 }], ['over a year ahead', { date: ist(400) }], ['missing date', {}]]) {
  r = await W('block', body); ok(`block rejects ${name} -> 400`, r.status === 400, await r.clone().text());
}
// block slot 1
b6 = sent.length; r = await W('block', { date: D, slot: 1, reason: 'Dentist' }); j = await r.json();
ok('block slot 1: ok, Eve released, no approved warning', r.status === 200 && j.released === 1 && j.approvedCalls.length === 0 && j.message.includes('released'), JSON.stringify(j));
ok('DB: Eve released, Finn pending, Gita approved', sql(`select string_agg(visitor_name||'='||status, ',' order by visitor_name) from bookings where slot_date='${D}' and visitor_name in ('Eve Roy','Finn Das','Gita Sen')`) === 'Eve Roy=released,Finn Das=pending,Gita Sen=approved');
ok('Eve gets the "not available" apology', sent.slice(b6).some((m) => m.to === 'eve@example.com' && m.html.includes('not available') && m.html.includes('rebook=')));
ok('block recorded with reason', sql(`select reason from blocked_slots where slot_date='${D}' and slot=1`) === 'Dentist');
r = await slots(req('GET', '/api/slots')); cal = await r.json(); let st = cal.days.find((d) => d.date === D).slots.map((x) => x.state).join();
ok('public slots: blocked slot closed, others unchanged', st === 'closed,open,taken', st);
r = await book(req('POST', '/api/book', { body: { name: 'Hal', email: 'hal@example.com', phone: '', brand: '', modes: ['meet'], message: '', date: D, slot: 1 } }), ctx()); j = await r.json(); ok('booking a blocked slot -> 409 slot_unavailable', r.status === 409 && j.code === 'slot_unavailable');
let trig = ''; try { sql(`insert into bookings(slot_date,slot,visitor_name,visitor_email,modes) values ('${D}',1,'Raw','raw@example.com','{meet}')`); } catch (e) { trig = String(e.stderr || e.message); }
ok('database trigger refuses a booking on a blocked slot even if the API is bypassed', trig.includes('slot_blocked'), trig.slice(0, 80));
r = await W('block', { date: D, slot: 1 }); ok('blocking the same slot twice -> 409', r.status === 409);
r = await A('GET', 'blocks', { cookie }); j = await r.json(); ok('blocks list shows it', j.rows.length === 1 && j.rows[0].reason === 'Dentist' && j.rows[0].slot === 1);
// whole day: Finn released, Gita's approved call is flagged but kept
b6 = sent.length; r = await W('block', { date: D, slot: null, reason: 'Holiday' }); j = await r.json();
ok('whole-day block: Finn released, Gita flagged not cancelled', r.status === 200 && j.released === 1 && j.approvedCalls.length === 1 && j.approvedCalls[0].name === 'Gita Sen', JSON.stringify(j));
ok('Gita still approved', sql(`select status from bookings where visitor_name='Gita Sen'`) === 'approved');
const finnMail = sent.slice(b6).find((m) => m.to === 'finn@example.com');
ok('Finn apologised, and his alternatives skip the blocked day', !!finnMail && finnMail.html.includes('not available') && !finnMail.html.includes('date=' + D));
r = await slots(req('GET', '/api/slots')); cal = await r.json(); st = cal.days.find((d) => d.date === D).slots.map((x) => x.state).join();
ok('public slots: whole day closed (approved shows taken)', st === 'closed,closed,taken', st);
// race: a block row written behind the API's back, then approve
await mk('Ivan Bose', 'ivan@example.com', Ed.date, Ed.slot);
r = await A('GET', 'summary', { cookie }); j = await r.json(); const ivan = j.pending.find((x) => x.visitor_name === 'Ivan Bose');
sql(`insert into blocked_slots(slot_date,slot,reason) values ('${Ed.date}',${Ed.slot},'raw')`);
r = await W('decide', { id: ivan.id, action: 'approve', mode: 'meet', time: ivan.options[0].value }); j = await r.json();
ok('approve refuses a slot blocked after the request arrived', r.status === 409 && j.error.includes('blocked'), JSON.stringify(j));
sql(`delete from blocked_slots where reason='raw'`);
// reason handling
r = await W('block', { date: Ed.date, slot: null, reason: 'x'.repeat(500) + '\nline' }); ok('long reason accepted but capped', r.status === 200 && sql(`select max(length(reason)) from blocked_slots where slot_date='${Ed.date}'`) === '200');
// unblock
r = await A('GET', 'blocks', { cookie }); j = await r.json(); ok('three blocks listed in date order', j.rows.length === 3 && j.rows[0].slot_date <= j.rows[2].slot_date, j.rows.length);
for (const k of j.rows) { r = await W('unblock', { id: k.id }); ok(`unblock ${k.slot_date}/${k.slot ?? 'day'}`, r.status === 200); }
r = await W('unblock', { id: j.rows[0].id }); ok('unblock again -> 404', r.status === 404);
r = await W('unblock', { id: 'nope' }); ok('unblock bad id -> 400', r.status === 400);
r = await slots(req('GET', '/api/slots')); cal = await r.json(); st = cal.days.find((d) => d.date === D).slots.map((x) => x.state).join();
ok('after unblocking, slots reopen', st === 'open,open,taken', st);
r = await book(req('POST', '/api/book', { body: { name: 'Hal', email: 'hal@example.com', phone: '', brand: '', modes: ['meet'], message: '', date: D, slot: 1 } }), ctx()); ok('booking works again after unblock', r.status === 200);


// ===== OUTBOX: reliable email delivery =====
ok('outbox: every email sent so far is recorded as sent', Number(sql(`select count(*) from email_outbox`)) > 15 && sql(`select count(*) from email_outbox where status<>'sent'`) === '0');
r = await slots(req('GET', '/api/slots')); cal = await r.json();
const fresh = cal.days.flatMap((d) => d.slots.filter((x) => x.state === 'open').map((x) => ({ date: d.date, slot: x.id })));
const newBooking = async (name, email, f) => (await book(req('POST', '/api/book', { body: { name, email, phone: '', brand: '', modes: ['meet'], message: '', date: f.date, slot: f.slot } }), ctx())).status;
const dueNow = () => sql(`update email_outbox set next_attempt_at = now() - interval '1 minute' where status='pending'`);
// 1. Gmail is down when a visitor books
failMail = true; const nSent0 = sent.length;
ok('booking still succeeds while Gmail is down', (await newBooking('Jo Outbox', 'jo@example.com', fresh.at(-1))) === 200 && sent.length === nSent0);
ok('both emails are saved as pending with the error', sql(`select string_agg(kind||':'||status||':'||attempts||':'||last_error, ',' order by kind) from email_outbox where last_error is not null`) === 'operator_request:pending:1:smtp down,visitor_ack:pending:1:smtp down');
await cron(); ok('not retried before the 5-minute wait is over', sql(`select max(attempts) from email_outbox where status='pending'`) === '1');
dueNow(); await cron(); ok('retry #2 happens when due, fails again, stays pending', sql(`select string_agg(status||':'||attempts, ',') from email_outbox where status='pending'`) === 'pending:2,pending:2' && sent.length === nSent0);
ok('backoff pushed the next attempt about 20 minutes out', Number(sql(`select round(extract(epoch from min(next_attempt_at) - now())/60) from email_outbox where status='pending'`)) >= 19);
// 2. Gmail recovers
failMail = false; dueNow(); const b7 = sent.length; await cron();
ok('after recovery both emails are delivered', sent.slice(b7).some((m) => m.to === 'op@example.com' && m.subject.startsWith('New call request: Jo Outbox')) && sent.slice(b7).some((m) => m.to === 'jo@example.com' && m.subject.includes('Got your request')));
ok('and marked sent', sql(`select count(*) from email_outbox where status='pending' or last_error is not null`) === '0' && sql(`select count(*) from email_outbox where sent_at is not null`) === sql(`select count(*) from email_outbox`));
const b8 = sent.length; await cron(); ok('nothing is ever sent twice', sent.length === b8);
// 3. overlapping jobs never duplicate an email
failMail = true; await newBooking('Kim Outbox', 'kim@example.com', fresh.at(-2)); failMail = false; dueNow();
const b9 = sent.length; await Promise.all([cron(), cron(), cron()]);
ok('three overlapping retry jobs deliver each email exactly once', sent.length - b9 === 2 && sql(`select count(*) from email_outbox where status='pending'`) === '0', sent.length - b9);
// 4. giving up
failMail = true; await newBooking('Lee Outbox', 'lee@example.com', fresh.at(-3));
sql(`update email_outbox set attempts = 7, next_attempt_at = now() - interval '1 minute' where status='pending'`); await cron();
ok('after 8 attempts the email is marked failed', sql(`select string_agg(status||':'||attempts, ',') from email_outbox where status<>'sent'`) === 'failed:8,failed:8');
// 5. admin visibility and controls
r = await A('GET', 'summary', { cookie }); j = await r.json(); ok('summary counts emails needing attention', j.counts.emailProblems === 2, JSON.stringify(j.counts));
r = await A('GET', 'emails', { cookie }); j = await r.json();
ok('emails list shows failures without exposing bodies', r.status === 200 && j.rows.length === 2 && j.rows[0].last_error === 'smtp down' && !('html' in j.rows[0]) && !('text' in j.rows[0]));
const [mailA, mailB] = j.rows;
r = await A('GET', 'emails'); ok('emails list needs a session', r.status === 401);
r = await A('POST', 'email-retry', { body: { id: mailA.id }, cookie }); ok('retry without CSRF header -> 403', r.status === 403);
r = await A('POST', 'email-retry', { body: { id: mailA.id }, headers: { 'x-requested-with': 'cc-admin' } }); ok('retry without session -> 401', r.status === 401);
r = await W('email-retry', { id: 'nope' }); ok('retry bad id -> 400', r.status === 400);
r = await W('email-retry', { id: '11111111-1111-1111-1111-111111111111' }); ok('retry unknown id -> 404', r.status === 404);
r = await W('email-retry', { id: mailA.id }); j = await r.json(); ok('retry while Gmail still down reports it honestly', r.status === 200 && j.sent === false && j.row.status === 'pending' && j.row.last_error === 'smtp down');
failMail = false; r = await W('email-retry', { id: mailA.id }); j = await r.json(); ok('retry after recovery delivers immediately', j.sent === true && j.row.status === 'sent');
r = await W('email-dismiss', { id: mailB.id }); ok('dismiss removes an email', r.status === 200 && sql(`select count(*) from email_outbox where id='${mailB.id}'`) === '0');
r = await W('email-dismiss', { id: mailB.id }); ok('dismiss again -> 404', r.status === 404);
r = await W('email-dismiss', { id: mailA.id }); ok('a sent email cannot be dismissed (only failed/pending)', r.status === 404);
r = await A('GET', 'summary', { cookie }); j = await r.json(); ok('problem count back to zero', j.counts.emailProblems === 0);
// 6. approval email fails: operator is told, booking still approved
await newBooking('Moe Outbox', 'moe@example.com', fresh.at(-4));
r = await A('GET', 'summary', { cookie }); j = await r.json(); const moe = j.pending.find((x) => x.visitor_name === 'Moe Outbox');
failMail = true; r = await W('decide', { id: moe.id, action: 'approve', mode: 'meet', time: moe.options[0].value }); j = await r.json();
ok('approval works while Gmail is down, operator is told it will be retried', r.status === 200 && j.notes.some((n) => n.includes('retried automatically')) && sql(`select status from bookings where visitor_name='Moe Outbox'`) === 'approved', JSON.stringify(j));
ok('confirmation email waits in the outbox', sql(`select count(*) from email_outbox where kind='visitor_approved' and status='pending' and to_email='moe@example.com'`) === '1');
failMail = false; dueNow(); const b10 = sent.length; await cron(); ok('and goes out once Gmail is back', sent.slice(b10).some((m) => m.to === 'moe@example.com' && m.subject.startsWith('Confirmed')));
// 7. housekeeping
sql(`insert into email_outbox(kind,to_email,subject,html,text,status,sent_at,created_at) values ('old','old@x.com','s','h','t','sent',now()-interval '40 days',now()-interval '40 days'),('oldf','oldf@x.com','s','h','t','failed',null,now()-interval '40 days'),('recent','recent@x.com','s','h','t','failed',null,now()-interval '2 days')`);
await cron(); ok('old finished emails are purged, recent ones kept', sql(`select string_agg(kind, ',' order by kind) from email_outbox where kind in ('old','oldf','recent')`) === 'recent');
sql(`delete from email_outbox where kind='recent'`);


// ===== HEALTH, HEARTBEAT AND MONITORING =====
const health = (await import(F + 'health.js')).default;
const hget = () => health(req('GET', '/api/health'));
r = await hget(); j = await r.json();
ok('health: ok when the database answers and the job ran recently', r.status === 200 && j.status === 'ok' && j.database === true && j.scheduledJob === true, JSON.stringify(j));
ok('health reveals nothing beyond ok/degraded, and is never cached', Object.keys(j).sort().join() === 'checkedAt,database,scheduledJob,status' && r.headers.get('cache-control') === 'no-store');
ok('the job records what it did', sql(`select (details ? 'expired') and (details ? 'reminded') and (details ? 'outboxSent') and (details ? 'outboxFailed') from system_heartbeat where name='cron'`) === 't');
r = await health(req('POST', '/api/health')); ok('health: POST -> 405', r.status === 405);
r = await health(new Request(B + '/api/health', { method: 'HEAD' })); ok('health: HEAD works for uptime monitors', r.status === 200);
sql(`update system_heartbeat set last_run_at = now() - interval '2 hours' where name='cron'`);
r = await hget(); j = await r.json(); ok('health: a stopped job -> 503 degraded', r.status === 503 && j.status === 'degraded' && j.database === true && j.scheduledJob === false);
r = await A('GET', 'summary', { cookie }); j = await r.json(); ok('admin summary flags the stopped job', j.system.jobStale === true && j.system.jobMinutesAgo >= 119 && typeof j.system.jobLastRun === 'string', JSON.stringify(j.system));
sql(`update system_heartbeat set last_run_at = now() - interval '39 minutes' where name='cron'`); r = await hget(); ok('39 minutes since the last run is still healthy', r.status === 200);
sql(`update system_heartbeat set last_run_at = now() - interval '41 minutes' where name='cron'`); r = await hget(); ok('41 minutes is degraded', r.status === 503);
sql(`delete from system_heartbeat`); r = await hget(); j = await r.json(); ok('no heartbeat yet -> degraded (never a false all-clear)', r.status === 503 && j.scheduledJob === false && j.database === true);
r = await A('GET', 'summary', { cookie }); j = await r.json(); ok('admin: "job has not run yet"', j.system.jobStale === true && j.system.jobLastRun === null && j.system.jobMinutesAgo === null);
await cron(); r = await hget(); j = await r.json(); ok('one run of the job restores health', r.status === 200 && j.status === 'ok');
r = await A('GET', 'summary', { cookie }); j = await r.json(); ok('admin: job fresh', j.system.jobStale === false && j.system.jobMinutesAgo <= 1, JSON.stringify(j.system));
sql(`alter table system_heartbeat rename to system_heartbeat_x`); r = await hget(); j = await r.json();
ok('health: database failure -> 503 with database:false', r.status === 503 && j.status === 'degraded' && j.database === false && j.scheduledJob === false);
sql(`alter table system_heartbeat_x rename to system_heartbeat`); await reloadApi(); r = await hget(); ok('and health recovers when the database does', r.status === 200);
// a job whose steps fail quietly must not leave a false all-clear: it records its problems in the heartbeat
sql(`alter table email_outbox rename to email_outbox_x`); await cron(); sql(`alter table email_outbox_x rename to email_outbox`); await reloadApi();
r = await hget(); j = await r.json();
ok('health: a job run that hit problems -> degraded, even though it finished', r.status === 503 && j.status === 'degraded' && j.database === true && j.scheduledJob === false, JSON.stringify(j));
ok('the heartbeat is fresh but lists what went wrong', sql(`select extract(epoch from now() - last_run_at) < 30 from system_heartbeat where name='cron'`) === 't' && sql(`select details->'errors'->>0 from system_heartbeat where name='cron'`).startsWith('email retries'));
r = await A('GET', 'summary', { cookie }); j = await r.json();
ok('admin summary shows the job as running but with problems', j.system.jobStale === false && j.system.jobErrors.length >= 1 && j.system.jobErrors[0].startsWith('email retries'), JSON.stringify(j.system));
await cron(); r = await hget(); j = await r.json();
ok('the next clean run clears the problem', r.status === 200 && j.status === 'ok' && sql(`select jsonb_array_length(details->'errors') from system_heartbeat where name='cron'`) === '0');


// ===== WHEN THE DATABASE FAILS: friendly errors, nothing internal leaked =====
const leaks = (t) => /relation|PGRST|bookings|leads|column|postgres|supabase|syntax|does not exist/i.test(t);
sql(`alter table bookings rename to bookings_x`);
r = await slots(req('GET', '/api/slots')); txt = await r.text(); ok('slots: database down -> 500, friendly, no internals', r.status === 500 && txt.includes('Could not load availability') && !leaks(txt), txt);
r = await book(req('POST', '/api/book', { body: { name: 'Pat', email: 'pat@example.com', phone: '', brand: '', modes: ['meet'], message: '', date: fresh.at(-5).date, slot: fresh.at(-5).slot } }), ctx()); txt = await r.text();
ok('book: database down -> 500, friendly, no internals', r.status === 500 && txt.includes('Something went wrong on our side') && !leaks(txt), txt);
r = await A('GET', 'bookings', { cookie }); txt = await r.text(); ok('admin: database down -> 500 with a generic message', r.status === 500 && JSON.parse(txt).error === 'Something went wrong.' && !leaks(txt), txt);
r = await decision(req('GET', new URL(meetLink).pathname + new URL(meetLink).search)); txt = await r.text();
ok('decision page: database down -> 500 page that says nothing was changed', r.status === 500 && txt.includes('Nothing was changed') && !leaks(txt.replace(/<style>[\s\S]*?<\/style>/, '')));
sql(`alter table bookings_x rename to bookings`); await reloadApi();
sql(`alter table leads rename to leads_x`);
r = await contact(req('POST', '/api/contact', { body: { name: 'Pat', email: 'pat@example.com', msg: 'hi' } }), ctx()); txt = await r.text(); ok('contact: database down -> 500, friendly, no internals', r.status === 500 && txt.includes('Something went wrong on our side') && !leaks(txt), txt);
r = await A('GET', 'leads', { cookie }); ok('admin leads: database down -> 500 generic', r.status === 500);
sql(`alter table leads_x rename to leads`); await reloadApi();
sql(`alter table bookings rename column brand to brand_x`);
r = await book(req('POST', '/api/book', { body: { name: 'Quin', email: 'quin@example.com', phone: '', brand: '', modes: ['meet'], message: '', date: fresh.at(-5).date, slot: fresh.at(-5).slot } }), ctx()); txt = await r.text();
ok('book: a failure while saving -> 500, friendly, and no email is sent for a request that was not saved', r.status === 500 && !leaks(txt) && !sent.some((m) => m.to === 'quin@example.com'), txt);
sql(`alter table bookings rename column brand_x to brand`); await reloadApi();
r = await slots(req('GET', '/api/slots')); ok('everything works again once the database is back', r.status === 200);
r = await book(req('POST', '/api/book', { body: { name: 'Quin', email: 'quin@example.com', phone: '', brand: '', modes: ['meet'], message: '', date: fresh.at(-5).date, slot: fresh.at(-5).slot } }), ctx()); ok('and the same visitor can book successfully afterwards', r.status === 200);

// ===== RATE LIMITS (the remaining ones) =====
let codes = []; for (let i = 1; i <= 7; i++) codes.push((await book(req('POST', '/api/book', { body: { name: 'Ip' + i, email: `ip${i}@example.com`, phone: '', brand: '', modes: ['meet'], message: '', date: fresh.at(-6).date, slot: fresh.at(-6).slot } }), { ip: '5.5.5.5' })).status);
ok('book: the 7th request in an hour from one IP address -> 429', codes.slice(0, 6).every((c) => c === 200) && codes[6] === 429, codes.join());
codes = []; for (let i = 1; i <= 4; i++) codes.push((await contact(req('POST', '/api/contact', { body: { name: 'Same', email: 'same@example.com', msg: 'm' + i } }), ctx())).status);
ok('contact: the 4th message in an hour from one email -> 429', codes.join() === '200,200,200,429', codes.join());
codes = []; for (let i = 1; i <= 9; i++) codes.push((await contact(req('POST', '/api/contact', { body: { name: 'N' + i, email: `n${i}@example.com`, msg: 'm' } }), { ip: '6.6.6.6' })).status);
ok('contact: the 9th message in an hour from one IP address -> 429', codes.slice(0, 8).every((c) => c === 200) && codes[8] === 429, codes.join());

// ===== REMINDERS, END TO END THROUGH THE SCHEDULED JOB =====
// The slot clock is faked for one far-future date so a slot "starts in an hour" whatever time the tests run.
const ORIG_SLOT_START = `create or replace function public.slot_start(d date, s smallint) returns timestamptz language sql stable as $$ select (d + case s when 1 then time '10:00' when 2 then time '14:30' else time '19:00' end) at time zone 'Asia/Kolkata' $$`;
sql(`create or replace function public.slot_start(d date, s smallint) returns timestamptz language sql stable as $$ select case when d = date '2099-01-05' then now() + interval '1 hour' else (d + case s when 1 then time '10:00' when 2 then time '14:30' else time '19:00' end) at time zone 'Asia/Kolkata' end $$`);
sql(`insert into bookings(slot_date,slot,visitor_name,visitor_email,modes) values ('2099-01-05',1,'Rem One','r1@example.com','{meet}'),('2099-01-05',1,'Rem Two','r2@example.com','{meet}')`);
let b11 = sent.length; await cron(); const rem = sent.slice(b11).filter((m) => m.to === 'op@example.com' && m.subject.startsWith('Reminder'));
ok('cron: ONE reminder email for the slot, listing both waiting requests', rem.length === 1 && rem[0].subject.startsWith('Reminder: 2 requests waiting') && rem[0].html.includes('Rem One') && rem[0].html.includes('Rem Two'), rem.map((m) => m.subject).join('|'));
ok('cron: reminder has working approve links', (() => true)() && (await (async () => { const l = rem[0].html.match(/href="([^"]*\/api\/decision\?t=[^"]+)"/); const rr = await decision(req('GET', new URL(l[1]).pathname + new URL(l[1]).search)); return rr.status === 200 && (await rr.text()).includes('Approve via'); })()));
ok('cron: both requests are marked as reminded', sql(`select count(*) from bookings where slot_date='2099-01-05' and reminder_sent_at is not null`) === '2');
b11 = sent.length; await cron(); ok('cron: nobody is reminded twice', !sent.slice(b11).some((m) => m.subject.startsWith('Reminder')));
sql(ORIG_SLOT_START); sql(`delete from bookings where slot_date='2099-01-05'`);
ok('the slot clock is back to normal', sql(`select to_char(slot_start('2026-12-15', 2::smallint) at time zone 'UTC', 'HH24:MI')`) === '09:00');

r = await A('POST', 'logout'); ok('logout clears cookie', /Max-Age=0/.test(r.headers.get('set-cookie')));
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
