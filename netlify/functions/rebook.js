import { getBooking } from './_lib/db.js';
import { json } from './_lib/http.js';
import { verify } from './_lib/tokens.js';

// GET /api/rebook?t=...: details to prefill the form from an apology email's link.
export default async (req) => {
  try {
    const t = verify(new URL(req.url).searchParams.get('t'));
    if (t?.t !== 'rebook') return json(404, { error: 'Link expired' });
    const b = await getBooking(t.id);
    if (!b) return json(404, { error: 'Not found' });
    return json(200, { name: b.visitor_name, email: b.visitor_email, phone: b.visitor_phone, brand: b.brand, modes: b.modes });
  } catch (e) {
    console.error('[rebook]', e);
    return json(500, { error: 'Something went wrong' });
  }
};
export const config = { path: '/api/rebook' };
