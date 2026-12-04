import { sign, verify } from './tokens.js';
import { need } from './config.js';
import { HttpError } from './http.js';

const COOKIE = 'cc_admin';
const WEEK = 7 * 864e5;

// Who may sign in: ADMIN_EMAILS (comma separated) or, by default, the operator address.
export const adminEmails = () =>
  (process.env.ADMIN_EMAILS || need('OPERATOR_EMAIL')).split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
export const isAllowed = (email) => adminEmails().includes(String(email ?? '').trim().toLowerCase());

const flags = 'HttpOnly; Secure; SameSite=Strict; Path=/';
export const sessionCookie = (email) => `${COOKIE}=${sign({ t: 'admin', e: email }, WEEK)}; ${flags}; Max-Age=${WEEK / 1000}`;
export const clearCookie = () => `${COOKIE}=; ${flags}; Max-Age=0`;

export function getSession(req) {
  const raw = (req.headers.get('cookie') || '').split(/;\s*/).find((c) => c.startsWith(`${COOKIE}=`));
  if (!raw) return null;
  const t = verify(raw.slice(COOKIE.length + 1));
  // re-check the allow-list on every request, so removing an address revokes access immediately
  return t?.t === 'admin' && isAllowed(t.e) ? { email: t.e } : null;
}

// Every admin endpoint starts with this. Writes also need a custom header that other sites
// cannot add to a cross-site request (a second layer on top of SameSite=Strict).
export function requireAdmin(req, { write = false } = {}) {
  const s = getSession(req);
  if (!s) throw new HttpError(401, 'Not signed in');
  if (write && req.headers.get('x-requested-with') !== 'cc-admin') throw new HttpError(403, 'Forbidden');
  return s;
}
