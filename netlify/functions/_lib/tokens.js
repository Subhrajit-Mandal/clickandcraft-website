import crypto from 'node:crypto';
import { need } from './config.js';

const mac = (payload) => crypto.createHmac('sha256', need('SIGNING_SECRET')).update(payload).digest();

// Signed, expiring token. Contents are readable but cannot be altered or forged.
export function sign(obj, ttlMs) {
  const payload = Buffer.from(JSON.stringify({ ...obj, exp: Date.now() + ttlMs })).toString('base64url');
  return `${payload}.${mac(payload).toString('base64url')}`;
}
export function verify(token) {
  try {
    const [payload, sig] = String(token).split('.');
    if (!payload || !sig) return null;
    const want = mac(payload);
    const got = Buffer.from(sig, 'base64url');
    if (got.length !== want.length || !crypto.timingSafeEqual(got, want)) return null;
    const obj = JSON.parse(Buffer.from(payload, 'base64url').toString());
    return obj.exp > Date.now() ? obj : null;
  } catch { return null; }
}
export const ipHash = (ip) => crypto.createHash('sha256').update(need('IP_SALT') + ip).digest('hex').slice(0, 32);
