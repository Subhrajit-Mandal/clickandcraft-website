import { SLOTS, WINDOW_DAYS, MIN_LEAD_HOURS, CALL_MINUTES, STEP_MINUTES } from './config.js';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MIN = 60000;

export const slotDef = (id) => SLOTS.find((s) => s.id === id);
const utcMidnight = (ymd) => new Date(`${ymd}T00:00:00Z`);

export function isValidDate(ymd) {
  return typeof ymd === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(ymd) &&
    utcMidnight(ymd).toISOString().slice(0, 10) === ymd;
}
export const istDate = (now = new Date()) => new Date(now.getTime() + 330 * MIN).toISOString().slice(0, 10);
export function addDays(ymd, n) {
  const d = utcMidnight(ymd);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export const isSunday = (ymd) => utcMidnight(ymd).getUTCDay() === 0;
export const at = (ymd, hhmm) => new Date(`${ymd}T${hhmm}:00+05:30`);
export const slotStart = (ymd, id) => at(ymd, slotDef(id).start);
export const slotEnd = (ymd, id) => at(ymd, slotDef(id).end);

export function fmtDay(ymd) {
  const d = utcMidnight(ymd);
  return `${DAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}
export function fmt12(hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`;
}
export const slotLabel = (id) => `${fmt12(slotDef(id).start)} – ${fmt12(slotDef(id).end)}`;
export function fmtInstant(date) {          // "Mon 15 Dec, 6:00 PM IST"
  const s = new Date(date.getTime() + 330 * MIN).toISOString();
  return `${fmtDay(s.slice(0, 10))}, ${fmt12(s.slice(11, 16))} IST`;
}

export function bookableDays(now = new Date()) {
  const today = istDate(now);
  const out = [];
  for (let i = 0; i < WINDOW_DAYS; i++) {
    const d = addDays(today, i);
    if (!isSunday(d)) out.push(d);
  }
  return out;
}
export function isBookable(ymd, id, now = new Date()) {
  if (!isValidDate(ymd) || !slotDef(id)) return false;
  if (!bookableDays(now).includes(ymd)) return false;
  return slotStart(ymd, id).getTime() - now.getTime() >= MIN_LEAD_HOURS * 60 * MIN;
}

// Possible call start times inside a slot window (calls last CALL_MINUTES and must fit).
export function timeOptions(ymd, id) {
  const out = [];
  const end = slotEnd(ymd, id).getTime();
  for (let t = slotStart(ymd, id).getTime(); t + CALL_MINUTES * MIN <= end; t += STEP_MINUTES * MIN) {
    out.push({ value: new Date(t).toISOString(), label: fmt12(new Date(t + 330 * MIN).toISOString().slice(11, 16)) });
  }
  return out;
}

// Nearest-in-time open slots, for the "pick another slot" emails.
export function nearestOpen(origYmd, origSlot, taken, now = new Date(), n = 5) {
  const o = slotStart(origYmd, origSlot).getTime();
  const c = [];
  for (const ymd of bookableDays(now)) {
    for (const s of SLOTS) {
      if ((ymd === origYmd && s.id === origSlot) || taken.has(`${ymd}:${s.id}`) || !isBookable(ymd, s.id, now)) continue;
      c.push({ ymd, slot: s.id, dist: Math.abs(slotStart(ymd, s.id).getTime() - o) });
    }
  }
  return c.sort((a, b) => a.dist - b.dist).slice(0, n);
}
