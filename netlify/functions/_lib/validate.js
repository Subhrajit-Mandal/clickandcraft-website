import { MODES } from './config.js';

const oneLine = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, max);
const multiLine = (v, max) => String(v ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim().slice(0, max);
// Deliberately strict: plain ASCII addresses only. Comments, quotes, groups and angle brackets are valid
// in the email standard but are exactly what mail libraries have been tricked by, so we never accept them.
const EMAIL_LOCAL = /^[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+)*$/;
const EMAIL_DOMAIN = /^(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+(?:[A-Za-z]{2,24}|xn--[A-Za-z0-9-]{1,59})$/;
export function isEmail(v) {
  const s = String(v ?? '');
  const at = s.lastIndexOf('@');
  return at > 0 && s.indexOf('@') === at && s.length <= 254 && at <= 64 && EMAIL_LOCAL.test(s.slice(0, at)) && EMAIL_DOMAIN.test(s.slice(at + 1));
}

export function cleanPhone(v) {
  const p = String(v ?? '').replace(/[\s().-]/g, '');
  return /^\+?\d{7,15}$/.test(p) ? p : null;
}

function common(b) {
  const name = oneLine(b.name, 100);
  if (!name) return { error: 'Please tell us your name.', field: 'name' };
  const email = oneLine(b.email, 254).toLowerCase();
  if (!isEmail(email)) return { error: 'That email address doesn’t look right.', field: 'email' };
  const rawPhone = oneLine(b.phone, 30);
  const phone = rawPhone ? cleanPhone(rawPhone) : null;
  if (rawPhone && !phone) return { error: 'That phone number doesn’t look right.', field: 'phone' };
  return { name, email, phone, brand: oneLine(b.brand, 150) || null };
}

export function validateBooking(b) {
  const c = common(b);
  if (c.error) return c;
  const modes = [...new Set(Array.isArray(b.modes) ? b.modes : [])].filter((m) => m in MODES);
  if (!modes.length) return { error: 'Pick at least one way you’d like us to call.', field: 'modes' };
  if (modes.some((m) => m !== 'meet') && !c.phone) {
    return { error: 'We need your phone number for phone or WhatsApp calls.', field: 'phone' };
  }
  return { ...c, modes, message: multiLine(b.message, 2000) || null, date: String(b.date ?? ''), slot: Number(b.slot) };
}

export function validateLead(b) {
  const c = common(b);
  if (c.error) return c;
  const needs = (Array.isArray(b.need) ? b.need : []).map((n) => oneLine(n, 60)).filter(Boolean).slice(0, 10);
  return { ...c, needs, budget: oneLine(b.budget, 80) || null, launch: oneLine(b.when, 80) || null,
           message: multiLine(b.msg, 4000) || null };
}
