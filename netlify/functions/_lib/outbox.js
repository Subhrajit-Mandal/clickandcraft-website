// Reliable email: every message is saved first, sent immediately, and retried by the scheduled job
// if sending fails. Nothing is lost when Gmail has a bad moment, and anything that keeps failing
// shows up in the admin page instead of disappearing into a log.
import { db } from './db.js';
import { sendMail } from './mail.js';

export const MAX_ATTEMPTS = 8;          // about 10 hours of retries, then it is marked failed
const short = (e) => String(e?.message || e).slice(0, 500);

async function markSent(id) {
  for (let i = 0; i < 2; i++) {
    const { error } = await db().from('email_outbox').update({ status: 'sent', sent_at: new Date().toISOString(), last_error: null }).eq('id', id);
    if (!error) return;
  }
  console.error('[outbox] sent but could not mark as sent:', id);
}

// Never throws. Resolves to { sent: true } or { sent: false, error }.
export async function queueMail(kind, { to, replyTo, subject, html, text }) {
  let id = null;
  try {
    const { data, error } = await db().from('email_outbox').insert({
      kind, to_email: to, reply_to: replyTo ?? null, subject, html, text,
      attempts: 1, next_attempt_at: new Date(Date.now() + 5 * 60e3).toISOString(),   // this immediate try counts as attempt 1
    }).select('id').single();
    if (error) throw error;
    id = data.id;
  } catch (e) { console.error('[outbox] could not queue, sending directly:', short(e)); }
  try {
    await sendMail({ to, replyTo, subject, html, text });
    if (id) await markSent(id);
    return { sent: true };
  } catch (e) {
    console.error(`[outbox] ${kind} to ${to} failed, will retry:`, short(e));
    if (id) await db().from('email_outbox').update({ last_error: short(e) }).eq('id', id);
    return { sent: false, error: short(e) };
  }
}

// Called by the scheduled job (and by "Retry now" in the admin page).
export async function processOutbox(limit = 25) {
  const sb = db();
  const { data: due, error } = await sb.rpc('claim_outbox', { p_limit: limit });
  if (error) { console.error('[outbox] claim failed:', error.message); return { sent: 0, failed: 0, error: error.message }; }
  let sent = 0, failed = 0;
  for (const row of due ?? []) {
    try {
      await sendMail({ to: row.to_email, replyTo: row.reply_to ?? undefined, subject: row.subject, html: row.html, text: row.text });
      await markSent(row.id); sent++;
    } catch (e) {
      failed++;
      await sb.from('email_outbox').update({ last_error: short(e), ...(row.attempts >= MAX_ATTEMPTS ? { status: 'failed' } : {}) }).eq('id', row.id);
      console.error(`[outbox] retry ${row.attempts}/${MAX_ATTEMPTS} of ${row.kind} to ${row.to_email} failed:`, short(e));
    }
  }
  return { sent, failed };
}

// Housekeeping: finished messages hold personal data, so don't keep them forever.
export async function purgeOutbox(days = 30) {
  const cutoff = new Date(Date.now() - days * 864e5).toISOString();
  const { error } = await db().from('email_outbox').delete().lt('created_at', cutoff).in('status', ['sent', 'failed']);
  return error ? error.message : null;
}
