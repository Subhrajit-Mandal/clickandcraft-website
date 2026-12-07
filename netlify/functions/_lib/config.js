// Single source of truth for the booking rules. IST (UTC+05:30, no DST) everywhere.
export const SLOTS = [
  { id: 1, start: '10:00', end: '14:00' },
  { id: 2, start: '14:30', end: '18:30' },
  { id: 3, start: '19:00', end: '22:00' },
];
export const MODES = { meet: 'Google Meet', phone: 'Phone call', whatsapp: 'WhatsApp call' };
export const WINDOW_DAYS = 10;      // how far ahead people can book
export const MIN_LEAD_HOURS = 4;    // a slot can't be requested closer to its start than this
export const CALL_MINUTES = 30;
export const STEP_MINUTES = 15;
export const REMINDER_HOURS = 2;    // mirrors claim_reminders() in the database
export const BRAND = 'Click & Craft';
export const JOB_STALE_MINUTES = 40;   // the job runs every 15 minutes; two missed runs counts as stopped

export function need(key) {
  const v = process.env[key];
  if (!v) throw new Error(`Missing environment variable ${key}`);
  return v;
}
export const siteUrl = () => need('SITE_URL').replace(/\/+$/, '');
