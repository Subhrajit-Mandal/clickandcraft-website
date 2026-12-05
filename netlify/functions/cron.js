import { db } from './_lib/db.js';
import { need } from './_lib/config.js';
import { queueMail, processOutbox, purgeOutbox } from './_lib/outbox.js';
import { operatorReminder } from './_lib/templates.js';
import { alternativesFor, sendSorry, decisionLinks } from './_lib/notify.js';

// Runs every 15 minutes: (1) expire requests whose slot has started and apologise,
// (2) remind the operator about requests whose slot starts within 2 hours.
export default async () => {
  const sb = db();
  const retried = await processOutbox();          // first: resend anything that failed earlier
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
  await Promise.all([...groups.values()].map((items) => queueMail('operator_reminder', { to: need('OPERATOR_EMAIL'), ...operatorReminder({ items }) })));
  await purgeOutbox();
  console.log(`[cron] expired=${expired?.length ?? 0} reminded=${due?.length ?? 0} outbox sent=${retried.sent} failed=${retried.failed}`);
};
export const config = { schedule: '*/15 * * * *' };
