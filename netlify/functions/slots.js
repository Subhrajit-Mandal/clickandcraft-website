import { takenSet, blockedSet } from './_lib/db.js';
import { json } from './_lib/http.js';
import { SLOTS, MIN_LEAD_HOURS } from './_lib/config.js';
import { bookableDays, isBookable, fmtDay, slotLabel } from './_lib/time.js';

// GET /api/slots: the next 10 days (Mon–Sat) with each slot open / taken / closed.
export default async () => {
  try {
    const now = new Date();
    const days = bookableDays(now);
    const [taken, blocked] = await Promise.all([takenSet(days[0], days[days.length - 1]), blockedSet(days[0], days[days.length - 1])]);
    return json(200, {
      minLeadHours: MIN_LEAD_HOURS,
      days: days.map((ymd) => ({
        date: ymd, label: fmtDay(ymd),
        slots: SLOTS.map((s) => ({
          id: s.id, label: slotLabel(s.id),
          state: taken.has(`${ymd}:${s.id}`) ? 'taken' : blocked.has(`${ymd}:${s.id}`) || !isBookable(ymd, s.id, now) ? 'closed' : 'open',
        })),
      })),
    });
  } catch (e) {
    console.error('[slots]', e);
    return json(500, { error: 'Could not load availability right now.' });
  }
};
export const config = { path: '/api/slots' };
