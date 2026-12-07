import { db } from './_lib/db.js';
import { need } from './_lib/config.js';
import { queueMail, processOutbox, purgeOutbox } from './_lib/outbox.js';
import { operatorReminder } from './_lib/templates.js';
import { alternativesFor, sendSorry, decisionLinks } from './_lib/notify.js';

// Runs every 15 minutes: (1) resend emails that failed earlier, (2) expire requests whose slot has
// started and apologise, (3) remind the operator about requests whose slot starts within 2 hours.
// Whatever goes wrong along the way is recorded in the heartbeat, so /api/health and the admin page
// report "degraded" instead of a false all-clear.
export default async () => {
  const sb = db();
  const problems = [];
  const note = (step, e) => { const m = `${step}: ${e?.message || e}`; problems.push(m.slice(0, 300)); console.error('[cron]', m); };

  const retried = await processOutbox();
  if (retried.error) note('email retries', retried.error);

  const { data: expired, error: e1 } = await sb.rpc('expire_past_pending');
  if (e1) note('expiring requests', e1);
  for (const b of expired ?? []) {
    try { await sendSorry(b, 'expired', await alternativesFor(b)); }
    catch (e) { note('apology for expired request', e); }
  }

  const { data: due, error: e2 } = await sb.rpc('claim_reminders');
  if (e2) note('operator reminders', e2);
  const groups = new Map();
  for (const b of due ?? []) {
    const k = `${b.slot_date}:${b.slot}`;
    groups.set(k, [...(groups.get(k) ?? []), { b, links: decisionLinks(b) }]);
  }
  try {
    await Promise.all([...groups.values()].map((items) => queueMail('operator_reminder', { to: need('OPERATOR_EMAIL'), ...operatorReminder({ items }) })));
  } catch (e) { note('queueing reminders', e); }

  const purged = await purgeOutbox();
  if (purged) note('cleaning old emails', purged);

  const details = { expired: expired?.length ?? 0, reminded: due?.length ?? 0, outboxSent: retried.sent, outboxFailed: retried.failed, errors: problems };
  const { error: beatError } = await sb.from('system_heartbeat').upsert({ name: 'cron', last_run_at: new Date().toISOString(), details });
  if (beatError) console.error('[cron] could not record heartbeat:', beatError.message);
  console.log(`[cron] expired=${details.expired} reminded=${details.reminded} outbox sent=${retried.sent} failed=${retried.failed} problems=${problems.length}`);
};
export const config = { schedule: '*/15 * * * *' };
