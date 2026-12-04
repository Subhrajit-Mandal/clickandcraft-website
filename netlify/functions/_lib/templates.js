import { esc } from './http.js';
import { MODES, SLOTS, BRAND, CALL_MINUTES } from './config.js';
import { fmtDay, slotLabel, fmtInstant } from './time.js';

const C = { ink: '#1B0B11', cream: '#F4EEE8', paper: '#FBF7F3', line: '#E2D6CC', mute: '#6B5B60', warn: '#8a4b12' };
const SERIF = "Georgia,'Times New Roman',serif";
const SANS = "-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

export const modesText = (modes) => modes.map((m) => MODES[m]).join(' · ');
const slotText = (b) => `${fmtDay(b.slot_date)} · ${slotLabel(b.slot)} IST`;
const firstName = (b) => esc(b.visitor_name.split(/\s+/)[0]);

const btn = (href, label, dark = true) =>
  `<a href="${esc(href)}" style="display:inline-block;margin:4px 8px 4px 0;padding:12px 20px;border-radius:999px;` +
  `font:600 14px ${SANS};text-decoration:none;background:${dark ? C.ink : 'transparent'};` +
  `color:${dark ? C.cream : C.ink};border:1.5px solid ${C.ink}">${esc(label)}</a>`;

const rows = (pairs) => `<table role="presentation" width="100%" style="border-collapse:collapse;margin:14px 0">` +
  pairs.filter(Boolean).map(([k, v]) => `<tr><td style="padding:8px 12px 8px 0;border-bottom:1px solid ${C.line};` +
  `font:13px ${SANS};color:${C.mute};white-space:nowrap;vertical-align:top">${esc(k)}</td>` +
  `<td style="padding:8px 0;border-bottom:1px solid ${C.line};font:15px ${SANS};color:${C.ink}">${v}</td></tr>`).join('') + `</table>`;

const h = (t) => `<h1 style="margin:0 0 6px;font:normal 26px/1.2 ${SERIF};color:${C.ink}">${t}</h1>`;
const p = (t) => `<p style="margin:12px 0;font:15px/1.6 ${SANS};color:${C.ink}">${t}</p>`;
const small = (t) => `<p style="margin:16px 0 0;font:12px/1.5 ${SANS};color:${C.mute}">${t}</p>`;

function layout(inner, pre = '') {
  return `<!doctype html><html><body style="margin:0;background:${C.cream}">` +
    `<div style="display:none;max-height:0;overflow:hidden">${esc(pre)}</div>` +
    `<div style="max-width:580px;margin:0 auto;padding:28px 16px">` +
    `<div style="font:600 13px ${SANS};letter-spacing:.14em;text-transform:uppercase;color:${C.mute};margin:0 0 14px">${esc(BRAND)}</div>` +
    `<div style="background:${C.paper};border:1px solid ${C.line};border-radius:18px;padding:26px 26px 22px">${inner}</div>` +
    `<p style="text-align:center;font:12px ${SANS};color:${C.mute};margin:16px 0 0">${esc(BRAND)} · Kolkata</p></div></body></html>`;
}

export function toText(html) {
  return html.replace(/<div style="display:none[^>]*>[^<]*<\/div>/, '')
    .replace(/<a [^>]*href="([^"]*)"[^>]*>([^<]*)<\/a>/g, '$2: $1\n')
    .replace(/<\/(p|tr|li|h1|div)>/g, '\n').replace(/<br\s*\/?>/g, '\n').replace(/<\/td>/g, '  ')
    .replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
    .replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}
const out = (subject, html) => ({ subject, html, text: toText(html) });

const decisionButtons = (links) =>
  Object.keys(MODES).filter((m) => links[m]).map((m) => btn(links[m], `Approve · ${MODES[m]}`)).join('') +
  btn(links.decline, 'Decline', false);

const requestCard = (b) => rows([
  ['Name', esc(b.visitor_name)],
  b.brand && ['Brand', esc(b.brand)],
  ['Email', esc(b.visitor_email)],
  b.visitor_phone && ['Phone', esc(b.visitor_phone)],
  ['Slot', `<b>${esc(slotText(b))}</b>`],
  ['Call options', esc(modesText(b.modes))],
  ['Requested', esc(fmtInstant(new Date(b.created_at)))],
  b.message && ['Message', esc(b.message).replace(/\n/g, '<br>')],
]);

export function operatorRequest({ b, others, approved, links }) {
  const day = Object.fromEntries(approved.map((a) => [a.slot, a.visitor_name]));
  const dayLine = SLOTS.map((s) => `${slotLabel(s.id)} ${day[s.id] ? `booked (${esc(day[s.id])})` : 'free'}`).join(' &nbsp;·&nbsp; ');
  const waiting = others.length
    ? `<div style="margin:6px 0 14px;padding:12px 14px;background:${C.cream};border-radius:12px;font:14px/1.5 ${SANS}">` +
      `<b>${others.length} other${others.length > 1 ? 's' : ''} waiting for this slot</b> (oldest first)<br>` +
      others.map((o) => `${esc(o.visitor_name)}${o.brand ? ` (${esc(o.brand)})` : ''} · ${esc(modesText(o.modes))} · asked ${esc(fmtInstant(new Date(o.created_at)))}`).join('<br>') +
      `</div>`
    : `<p style="margin:6px 0 14px;font:14px ${SANS};color:${C.mute}">Nobody else has asked for this slot yet.</p>`;
  const inner = h('New call request') + p(`<b>${esc(b.visitor_name)}</b> would like a free consultation.`) +
    requestCard(b) + waiting +
    `<p style="margin:0 0 6px;font:13px ${SANS};color:${C.mute}">That day: ${dayLine}</p>` +
    `<div style="margin:18px 0 4px">${decisionButtons(links)}</div>` +
    small('Each button opens a confirmation page first, so nothing happens by accident. Approving one request releases the others for the same slot, and they get an apology with other times. Links stop working when the slot starts.');
  return out(`New call request: ${b.visitor_name}, ${fmtDay(b.slot_date)} ${slotLabel(b.slot)}`, layout(inner, `${b.visitor_name} wants ${slotText(b)}`));
}

export function operatorReminder({ items }) {
  const b0 = items[0].b;
  const inner = h('Still waiting for an answer') +
    p(`${items.length} request${items.length > 1 ? 's' : ''} for <b>${esc(slotText(b0))}</b> ${items.length > 1 ? 'are' : 'is'} still open, and the slot starts soon.`) +
    items.map(({ b, links }) => `<div style="margin:14px 0;padding-top:10px;border-top:1px solid ${C.line}">${requestCard(b)}${decisionButtons(links)}</div>`).join('');
  return out(`Reminder: ${items.length} request${items.length > 1 ? 's' : ''} waiting, ${fmtDay(b0.slot_date)} ${slotLabel(b0.slot)}`, layout(inner, 'A slot is about to start with open requests'));
}

export function operatorLead({ lead }) {
  const inner = h('New website brief') + p(`<b>${esc(lead.name)}</b> filled in the contact form.`) + rows([
    ['Name', esc(lead.name)], lead.brand && ['Brand', esc(lead.brand)], ['Email', esc(lead.email)],
    lead.phone && ['WhatsApp / phone', esc(lead.phone)],
    lead.needs?.length && ['Needs', esc(lead.needs.join(', '))],
    lead.budget && ['Budget', esc(lead.budget)], lead.launch && ['Launch', esc(lead.launch)],
    lead.message && ['Message', esc(lead.message).replace(/\n/g, '<br>')],
  ]) + small('Reply to this email to answer them directly.');
  return out(`Website brief from ${lead.name}`, layout(inner, `${lead.name} sent a brief`));
}

export function visitorAck({ b }) {
  const inner = h(`Got it, ${firstName(b)}.`) +
    p('We’ve passed your request to the person who makes the calls, and he’s checking the calendar. <b>It isn’t confirmed yet.</b> You’ll hear from us by email either way.') +
    rows([['Slot', `<b>${esc(slotText(b))}</b>`], ['You offered', esc(modesText(b.modes))]]) +
    small('Typos happen to the best of us. If anything above is wrong, just reply to this email.');
  return out('Got your request. We’re checking the calendar', layout(inner, 'Request received, pending confirmation'));
}

export function calendarUrl(b) {
  const f = (d) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const s = new Date(b.call_start);
  const q = new URLSearchParams({ action: 'TEMPLATE', text: `${BRAND} consultation`,
    dates: `${f(s)}/${f(new Date(s.getTime() + CALL_MINUTES * 60000))}`,
    details: `Free consultation with ${BRAND} (${MODES[b.chosen_mode]}).`, ...(b.meet_link ? { location: b.meet_link } : {}) });
  return `https://calendar.google.com/calendar/render?${q}`;
}

export function visitorApproved({ b }) {
  const how = {
    meet: b.meet_link ? `Join on Google Meet: <a href="${esc(b.meet_link)}" style="color:${C.ink}">${esc(b.meet_link)}</a>`
      : 'We’ll send you the Google Meet link at this address before the call.',
    phone: `We’ll call you on <b>${esc(b.visitor_phone)}</b>.`,
    whatsapp: `We’ll WhatsApp-call you on <b>${esc(b.visitor_phone)}</b>.`,
  }[b.chosen_mode];
  const inner = h(`You’re booked, ${firstName(b)}!`) +
    p(`Your free consultation is confirmed for <b>${esc(fmtInstant(new Date(b.call_start)))}</b>. It runs about ${CALL_MINUTES} minutes.`) +
    rows([['When', `<b>${esc(fmtInstant(new Date(b.call_start)))}</b>`], ['How', esc(MODES[b.chosen_mode])]]) +
    p(how) + `<div style="margin:14px 0">${btn(calendarUrl(b), 'Add to Google Calendar')}</div>` +
    small('Need to change the time? Just reply to this email.');
  return out(`Confirmed: your call with ${BRAND}, ${fmtDay(b.slot_date)}`, layout(inner, `Confirmed for ${fmtInstant(new Date(b.call_start))}`));
}

export function visitorSorry({ b, reason, alternatives }) {
  const why = {
    released: `another request for ${esc(fmtDay(b.slot_date))}, ${esc(slotLabel(b.slot))} was confirmed just before yours. That’s the only reason.`,
    declined: `we couldn’t make ${esc(fmtDay(b.slot_date))}, ${esc(slotLabel(b.slot))} work on our side.`,
    unavailable: `we’re not available on ${esc(fmtDay(b.slot_date))}, ${esc(slotLabel(b.slot))} after all.`,
    expired: `that slot started before we could get back to you, and that’s on us.`,
  }[reason];
  const alts = alternatives.length
    ? p('These are the nearest open times. One click and your details are already filled in:') +
      `<div style="margin:10px 0">${alternatives.map((a) => btn(a.url, a.label, false)).join('')}</div>`
    : p('Nothing else is open in the next few days, but reply to this email and we’ll find you a time.');
  const inner = h(`Sorry, ${firstName(b)}.`) + p(`We’re sorry. ${why.charAt(0).toUpperCase() + why.slice(1)}`) + alts +
    small('Or reply to this email and we’ll sort something out personally.');
  const subject = reason === 'expired' ? 'That slot slipped by. Let’s find you a new one'
    : `A rain check on ${fmtDay(b.slot_date)}, not a goodbye`;
  return out(subject, layout(inner, 'A different time is a click away'));
}

// ---------- small standalone pages for the operator (decision flow) ----------
export function page(title, inner) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">` +
    `<meta name="robots" content="noindex"><title>${esc(title)}</title></head>` +
    `<body style="margin:0;background:${C.cream};font-family:${SANS};color:${C.ink}"><div style="max-width:560px;margin:0 auto;padding:32px 16px">` +
    `<div style="font:600 13px ${SANS};letter-spacing:.14em;text-transform:uppercase;color:${C.mute};margin-bottom:14px">${esc(BRAND)}</div>` +
    `<div style="background:${C.paper};border:1px solid ${C.line};border-radius:18px;padding:26px">${inner}</div></div></body></html>`;
}
export const pageParts = { h, p, rows, small, requestCard, btn, C, SANS };

export function adminSignin({ link }) {
  const inner = h('Your sign-in link') +
    p('Use the button to open the Click &amp; Craft admin page. The link works once and expires in 15 minutes.') +
    `<div style="margin:16px 0">${btn(link, 'Sign in to admin')}</div>` +
    small('Didn’t ask for this? Ignore this email. Nobody can sign in without the link.');
  return out('Your Click & Craft admin sign-in link', layout(inner, 'Sign in to the admin page'));
}
