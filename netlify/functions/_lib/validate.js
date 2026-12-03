import { MODES } from './config.js';

const oneLine = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, max);
const multiLine = (v, max) => String(v ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim().slice(0, max);
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export function cleanPhone(v) {
  const p = String(v ?? '').replace(/[\s().-]/g, '');
  return /^\+?\d{7,15}$/.test(p) ? p : null;
}

function common(b) {
  const name = oneLine(b.name, 100);
  if (!name) return { error: 'Please tell us your name.', field: 'name' };
  const email = oneLine(b.email, 254).toLowerCase();
  if (!EMAIL.test(email)) return { error: 'That email address doesn’t look right.', field: 'email' };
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
