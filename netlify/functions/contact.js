import { db, countSince } from './_lib/db.js';
import { json, readJson, clientIp, HttpError } from './_lib/http.js';
import { need } from './_lib/config.js';
import { validateLead } from './_lib/validate.js';
import { ipHash } from './_lib/tokens.js';
import { sendMail } from './_lib/mail.js';
import { operatorLead } from './_lib/templates.js';
import { logFailures } from './_lib/notify.js';

// POST /api/contact: store a website brief and email it to the studio.
export default async (req, ctx) => {
  if (req.method !== 'POST') return json(405, { error: 'Method not allowed' });
  try {
    const body = await readJson(req);
    if (body.website) return json(200, { ok: true });
    const v = validateLead(body);
    if (v.error) return json(400, { error: v.error, field: v.field });

    const ip = ipHash(clientIp(req, ctx));
    const since = new Date(Date.now() - 3600e3).toISOString();
    const [byEmail, byIp] = await Promise.all([countSince('leads', 'email', v.email, since), countSince('leads', 'ip_hash', ip, since)]);
    if (byEmail >= 3 || byIp >= 8) return json(429, { error: 'Too many messages just now. Please try again a little later.' });

    const { data: lead, error } = await db().from('leads').insert({
      name: v.name, brand: v.brand, email: v.email, phone: v.phone, needs: v.needs,
      budget: v.budget, launch: v.launch, message: v.message, ip_hash: ip,
    }).select().single();
    if (error) throw error;

    logFailures('contact', await Promise.allSettled([
      sendMail({ to: need('OPERATOR_EMAIL'), replyTo: lead.email, ...operatorLead({ lead }) })]));
    return json(200, { ok: true });
  } catch (e) {
    if (e instanceof HttpError) return json(e.status, { error: e.message });
    console.error('[contact]', e);
    return json(500, { error: 'Something went wrong on our side. Please try again, or message us on WhatsApp.' });
  }
};
export const config = { path: '/api/contact' };
