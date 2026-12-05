import { siteUrl } from './config.js';
import { bookableDays, nearestOpen, fmtDay, slotLabel, slotStart } from './time.js';
import { takenSet, blockedSet } from './db.js';
import { sign } from './tokens.js';
import { queueMail } from './outbox.js';
import { visitorSorry } from './templates.js';

const DAY = 864e5;

// Decision links for the operator: one per offered mode, plus decline. Expire when the slot starts.
export function decisionLinks(b, now = new Date()) {
  const ttl = Math.max(slotStart(b.slot_date, b.slot).getTime() - now.getTime(), 60000);
  const url = (a) => `${siteUrl()}/api/decision?t=${sign({ t: 'dec', id: b.id, a }, ttl)}`;
  return { ...Object.fromEntries(b.modes.map((m) => [m, url(m)])), decline: url('decline') };
}

export async function alternativesFor(b, now = new Date()) {
  const days = bookableDays(now);
  const [taken, blocked] = await Promise.all([takenSet(days[0], days[days.length - 1]), blockedSet(days[0], days[days.length - 1])]);
  return nearestOpen(b.slot_date, b.slot, new Set([...taken, ...blocked]), now);
}

export async function sendSorry(b, reason, alts) {
  const token = sign({ t: 'rebook', id: b.id }, 7 * DAY);
  const alternatives = alts.map((a) => ({
    label: `${fmtDay(a.ymd)} · ${slotLabel(a.slot)}`,
    url: `${siteUrl()}/?rebook=${encodeURIComponent(token)}&date=${a.ymd}&slot=${a.slot}#book`,
  }));
  const m = visitorSorry({ b, reason, alternatives });
  return queueMail('visitor_sorry', { to: b.visitor_email, ...m });
}

export function logFailures(label, results) {
  results.forEach((r) => { if (r.status === 'rejected') console.error(`[${label}]`, r.reason?.message || r.reason); });
}
