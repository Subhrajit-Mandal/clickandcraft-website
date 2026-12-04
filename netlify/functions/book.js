import { db, getBooking, countSince, pendingForSlot, approvedOnDay, blockedSet } from './_lib/db.js';
import { json, readJson, clientIp, HttpError } from './_lib/http.js';
import { need } from './_lib/config.js';
import { validateBooking } from './_lib/validate.js';
import { isBookable } from './_lib/time.js';
import { ipHash, verify } from './_lib/tokens.js';
import { sendMail } from './_lib/mail.js';
import { operatorRequest, visitorAck } from './_lib/templates.js';
import { decisionLinks, logFailures } from './_lib/notify.js';

// POST /api/book: store a request, alert the operator, acknowledge the visitor.
export default async (req, ctx) => {
  if (req.method !== 'POST') return json(405, { error: 'Method not allowed' });
  try {
    const body = await readJson(req);
    if (body.website) return json(200, { ok: true });                    // honeypot: bots fill hidden fields
    const v = validateBooking(body);
    if (v.error) return json(400, { error: v.error, field: v.field });

    const now = new Date();
    if (!isBookable(v.date, v.slot, now)) {
      return json(409, { code: 'slot_unavailable', error: 'That slot isn’t available any more. Please pick another.' });
    }

    if ((await blockedSet(v.date, v.date)).has(`${v.date}:${v.slot}`)) {
      return json(409, { code: 'slot_unavailable', error: 'That slot isn’t available any more. Please pick another.' });
    }

    const ip = ipHash(clientIp(req, ctx));
    const since = new Date(now.getTime() - 3600e3).toISOString();
    const [byEmail, byIp] = await Promise.all([
      countSince('bookings', 'visitor_email', v.email, since), countSince('bookings', 'ip_hash', ip, since)]);
    if (byEmail >= 3 || byIp >= 6) {
      return json(429, { error: 'That’s a lot of requests in a short time. Please try again a little later, or message us on WhatsApp.' });
    }

    const { data: clash, error: clashErr } = await db().from('bookings').select('id')
      .eq('slot_date', v.date).eq('slot', v.slot).eq('status', 'approved').maybeSingle();
    if (clashErr) throw clashErr;
    if (clash) return json(409, { code: 'slot_taken', error: 'Someone just booked that slot. Please pick another.' });

    let rebookOf = null;
    const rt = body.rebook ? verify(body.rebook) : null;
    if (rt?.t === 'rebook' && (await getBooking(rt.id))) rebookOf = rt.id;

    const { data: b, error } = await db().from('bookings').insert({
      slot_date: v.date, slot: v.slot, visitor_name: v.name, visitor_email: v.email, visitor_phone: v.phone,
      brand: v.brand, message: v.message, modes: v.modes, rebook_of: rebookOf, ip_hash: ip,
    }).select().single();
    if (error) {
      if (error.code === 'CC001') return json(409, { code: 'slot_unavailable', error: 'That slot isn’t available any more. Please pick another.' });
      if (error.code === '23505') {
        return json(409, { code: 'duplicate', error: 'You’ve already requested this slot. We’ll email you as soon as it’s decided.' });
      }
      throw error;
    }

    const [others, approved] = await Promise.all([pendingForSlot(b.slot_date, b.slot, b.id), approvedOnDay(b.slot_date)]);
    const op = operatorRequest({ b, others, approved, links: decisionLinks(b, now) });
    logFailures('book', await Promise.allSettled([
      sendMail({ to: need('OPERATOR_EMAIL'), replyTo: b.visitor_email, ...op }),
      sendMail({ to: b.visitor_email, ...visitorAck({ b }) }),
    ]));
    return json(200, { ok: true });
  } catch (e) {
    if (e instanceof HttpError) return json(e.status, { error: e.message });
    console.error('[book]', e);
    return json(500, { error: 'Something went wrong on our side. Please try again, or message us on WhatsApp.' });
  }
};
export const config = { path: '/api/book' };
