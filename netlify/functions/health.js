import { db } from './_lib/db.js';
import { json } from './_lib/http.js';
import { JOB_STALE_MINUTES } from './_lib/config.js';

// GET /api/health: for uptime monitors. 200 when the database answers AND the scheduled job has run
// recently, 503 otherwise. Deliberately tiny: it reveals nothing beyond "ok / degraded".
export default async (req) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return json(405, { error: 'Method not allowed' });
  let database = false, scheduledJob = false;
  try {
    const { data, error } = await db().from('system_heartbeat').select('last_run_at,details').eq('name', 'cron').maybeSingle();
    if (error) throw error;
    database = true;
    // healthy = it ran recently AND its last run finished without hitting problems
    scheduledJob = !!data && Date.now() - new Date(data.last_run_at).getTime() < JOB_STALE_MINUTES * 60e3 && !(data.details?.errors?.length);
  } catch (e) { console.error('[health] database check failed:', e.message || e); }
  const ok = database && scheduledJob;
  return json(ok ? 200 : 503, { status: ok ? 'ok' : 'degraded', database, scheduledJob, checkedAt: new Date().toISOString() });
};
export const config = { path: '/api/health' };
