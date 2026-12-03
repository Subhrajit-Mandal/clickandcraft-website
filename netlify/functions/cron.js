import { db } from './_lib/db.js';
import { need } from './_lib/config.js';
import { sendMail } from './_lib/mail.js';
import { operatorReminder } from './_lib/templates.js';
import { alternativesFor, sendSorry, decisionLinks, logFailures } from './_lib/notify.js';

// Runs every 15 minutes: (1) expire requests whose slot has started and apologise,
// (2) remind the operator about requests whose slot starts within 2 hours.
export default async () => {
  const sb = db();
  const { data: expired, error: e1 } = await sb.rpc('expire_past_pending');
  if (e1) console.error('[cron] expire', e1); 
  for (const b of expired ?? []) {
    try { await sendSorry(b, 'expired', await alternativesFor(b)); }
    catch (e) { console.error('[cron] sorry', e.message); }
  }

  const { data: due, error: e2 } = await sb.rpc('claim_reminders');
  if (e2) console.error('[cron] reminders', e2);
  const groups = new Map();
  for (const b of due ?? []) {
    const k = `${b.slot_date}:${b.slot}`;
    groups.set(k, [...(groups.get(k) ?? []), { b, links: decisionLinks(b) }]);
  }
  logFailures('cron', await Promise.allSettled(
    [...groups.values()].map((items) => sendMail({ to: need('OPERATOR_EMAIL'), ...operatorReminder({ items }) }))));
  console.log(`[cron] expired=${expired?.length ?? 0} reminded=${due?.length ?? 0}`);
};
export const config = { schedule: '*/15 * * * *' };
