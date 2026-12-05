import { esc } from './http.js';
import { MODES, SLOTS, BRAND, CALL_MINUTES } from './config.js';
import { fmtDay, slotLabel, fmtInstant } from './time.js';
import * as E from './email-ui.js';

const { T, hl, pill, slotCard, kv, softBox, layout } = E;

export const modesText = (modes) => modes.map((m) => MODES[m]).join(' · ');
const slotText = (b) => `${fmtDay(b.slot_date)} · ${slotLabel(b.slot)} IST`;
const firstName = (b) => esc(String(b.visitor_name).split(/\s+/)[0]);
const firstWord = (s) => esc(String(s).split(/\s+/)[0]);

export function toText(html) {
  return html.replace(/<head>[\s\S]*?<\/head>/, '').replace(/<div style="display:none[^>]*>[^<]*<\/div>/, '')
    .replace(/<img[^>]*alt="([^"]*)"[^>]*>/g, '$1')
    .replace(/<a [^>]*href="([^"]*)"[^>]*>([^<]*)<\/a>/g, '$2: $1\n')
    .replace(/<\/(p|tr|li|h1|div)>/g, '\n').replace(/<br\s*\/?>/g, '\n').replace(/<\/td>/g, '  ')
    .replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
    .replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}
const out = (subject, html) => ({ subject, html, text: toText(html) });

// ---------------------------------------------------------------------------------------------
// Emails
// ---------------------------------------------------------------------------------------------
const decisionPills = (links) =>
  Object.keys(MODES).filter((m) => links[m]).map((m) => pill(links[m], `Approve · ${MODES[m]}`)).join('') + pill(links.decline, 'Decline', true);

const details = (b) => kv([
  ['Name', esc(b.visitor_name)],
  b.brand && ['Brand', esc(b.brand)],
  ['Email', esc(b.visitor_email)],
  b.visitor_phone && ['Phone', esc(b.visitor_phone)],
  b.message && ['Message', esc(b.message).replace(/\n/g, '<br>')],
  ['Requested', esc(fmtInstant(new Date(b.created_at)))],
]);
const requestedSlot = (b) => slotCard({ label: 'Requested slot', big: esc(fmtDay(b.slot_date)), small: `${esc(slotLabel(b.slot))} IST · ${esc(modesText(b.modes))}` });

export function operatorRequest({ b, others, approved, links }) {
  const day = Object.fromEntries(approved.map((a) => [a.slot, a.visitor_name]));
  const dayLine = SLOTS.map((s) => `${slotLabel(s.id)} ${day[s.id] ? `booked (${esc(day[s.id])})` : 'free'}`).join(' &nbsp;·&nbsp; ');
  const waiting = others.length
    ? softBox(`<b>${others.length} other${others.length > 1 ? 's' : ''} waiting for this slot</b> (oldest first)<br>` +
      others.map((o) => `${esc(o.visitor_name)}${o.brand ? ` (${esc(o.brand)})` : ''} · ${esc(modesText(o.modes))} · asked ${esc(fmtInstant(new Date(o.created_at)))}`).join('<br>'))
    : E.small('Nobody else has asked for this slot yet.');
  const body = requestedSlot(b) + details(b) + waiting + E.small(`That day: ${dayLine}`) +
    `<div style="margin:20px 0 4px">${decisionPills(links)}</div>` +
    E.small('Each button opens a confirmation page first, so nothing happens by accident. Approving one request releases the others for the same slot, and they get an apology with other times. Links stop working when the slot starts.');
  return out(`New call request: ${b.visitor_name}, ${fmtDay(b.slot_date)} ${slotLabel(b.slot)}`,
    layout({ eyebrow: 'New call request', title: `New request from ${hl(firstName(b))}`, body, pre: `${b.visitor_name} wants ${slotText(b)}` }));
}

export function operatorReminder({ items }) {
  const b0 = items[0].b;
  const n = items.length;
  const body = items.map(({ b, links }, i) =>
    `<div style="${i ? `margin-top:22px;padding-top:20px;border-top:1px solid ${T.line}` : ''}">${details(b)}<div style="margin:14px 0 2px">${decisionPills(links)}</div></div>`).join('');
  return out(`Reminder: ${n} request${n > 1 ? 's' : ''} waiting, ${fmtDay(b0.slot_date)} ${slotLabel(b0.slot)}`,
    layout({ eyebrow: 'Reminder', title: `${hl(`${n} request${n > 1 ? 's' : ''}`)} still waiting`,
      sub: `For ${esc(slotText(b0))}. The slot starts soon.`, body, pre: 'A slot is about to start with open requests' }));
}

export function operatorLead({ lead }) {
  const body = kv([
    ['Name', esc(lead.name)], lead.brand && ['Brand', esc(lead.brand)], ['Email', esc(lead.email)],
    lead.phone && ['WhatsApp / phone', esc(lead.phone)],
    lead.needs?.length && ['Needs', esc(lead.needs.join(', '))],
    lead.budget && ['Budget', esc(lead.budget)], lead.launch && ['Launch', esc(lead.launch)],
    lead.message && ['Message', esc(lead.message).replace(/\n/g, '<br>')],
  ]) + E.small('Reply to this email to answer them directly.');
  return out(`Website brief from ${lead.name}`,
    layout({ eyebrow: 'New website brief', title: `${hl(firstWord(lead.name))} sent a brief`, body, pre: `${lead.name} sent a brief` }));
}

export function visitorAck({ b }) {
  const body = requestedSlot(b) +
    softBox(`${E.dot(T.warn)}<b>It isn’t confirmed yet.</b> You’ll hear from us by email either way.`) +
    E.small('Typos happen to the best of us. If anything above is wrong, just reply to this email.');
  return out('Got your request. We’re checking the calendar',
    layout({ eyebrow: 'Request received', title: `Got it, ${hl(firstName(b))}.`,
      sub: 'Your request is with the person who makes the calls, and he’s checking the calendar.', body, pre: 'Request received, pending confirmation' }));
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
  const when = fmtInstant(new Date(b.call_start));                 // "Tue 15 Dec, 6:00 PM IST"
  const [d, t] = when.split(', ');
  const how = {
    meet: b.meet_link
      ? `<div style="margin:6px 0 2px">${pill(b.meet_link, 'Join Google Meet')}</div>` +
        E.p(`Or paste this link into your browser: <a class="lnk" href="${esc(b.meet_link)}" style="color:${T.wine}">${esc(b.meet_link)}</a>`)
      : E.p('We’ll send you the Google Meet link at this address before the call.'),
    phone: E.p(`We’ll call you on <b>${esc(b.visitor_phone)}</b>.`),
    whatsapp: E.p(`We’ll WhatsApp-call you on <b>${esc(b.visitor_phone)}</b>.`),
  }[b.chosen_mode];
  const body = slotCard({ label: 'Your call', big: esc(d), small: `${esc(t)} · ${esc(MODES[b.chosen_mode])} · about ${CALL_MINUTES} minutes` }) +
    E.p(`Your free consultation is confirmed for <b>${esc(when)}</b>.`) + how +
    `<div style="margin:10px 0 2px">${pill(calendarUrl(b), 'Add to Google Calendar', true)}</div>` +
    E.small('Need to change the time? Just reply to this email.');
  return out(`Confirmed: your call with ${BRAND}, ${fmtDay(b.slot_date)}`,
    layout({ eyebrow: 'Consultation confirmed', live: true, title: `You’re ${hl('booked')}, ${firstName(b)}.`, body, pre: `Confirmed for ${when}` }));
}

export function visitorSorry({ b, reason, alternatives }) {
  const why = {
    released: `another request for ${esc(fmtDay(b.slot_date))}, ${esc(slotLabel(b.slot))} was confirmed just before yours. That’s the only reason.`,
    declined: `we couldn’t make ${esc(fmtDay(b.slot_date))}, ${esc(slotLabel(b.slot))} work on our side.`,
    unavailable: `we’re not available on ${esc(fmtDay(b.slot_date))}, ${esc(slotLabel(b.slot))} after all.`,
    expired: `that slot started before we could get back to you, and that’s on us.`,
  }[reason];
  const alts = alternatives.length
    ? E.p('These are the nearest open times. One click and your details are already filled in:') +
      `<div style="margin:10px 0">${alternatives.map((a) => pill(a.url, a.label, true)).join('')}</div>`
    : E.p('Nothing else is open in the next few days, but reply to this email and we’ll find you a time.');
  const body = E.p(`We’re sorry. ${why.charAt(0).toUpperCase() + why.slice(1)}`) + alts +
    E.small('Or reply to this email and we’ll sort something out personally.');
  const subject = reason === 'expired' ? 'That slot slipped by. Let’s find you a new one' : `A rain check on ${fmtDay(b.slot_date)}, not a goodbye`;
  return out(subject, layout({ eyebrow: 'About your request', title: `Sorry, ${hl(firstName(b))}.`,
    sub: 'A different time is only a click away.', body, pre: 'A different time is a click away' }));
}

export function adminSignin({ link }) {
  const body = E.p('Use the button to open the admin page. The link works once and expires in 15 minutes.') +
    `<div style="margin:16px 0 4px">${pill(link, 'Sign in to admin')}</div>` +
    E.small('Didn’t ask for this? Ignore this email. Nobody can sign in without the link.');
  return out('Your Click & Craft admin sign-in link',
    layout({ eyebrow: 'Admin sign-in', title: `Your sign-in ${hl('link')}.`, body, pre: 'Sign in to the admin page' }));
}

// ---------------------------------------------------------------------------------------------
// Operator confirmation pages: same look as the admin page (dark bar, brand fonts, wine pills)
// ---------------------------------------------------------------------------------------------
const FONTS = 'https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,700&family=Manrope:wght@500;600;700;800&display=swap';
const PAGE_CSS = `:root{--cream:#F4EEE8;--paper:#FBF7F3;--ink:#1B0B11;--wine:#8C1C3C;--wine-deep:#5A0F26;--rose:#E66A8C;--blush:#F2D3DC;--mute:#75636B;--line:#E6DAD0;--display:'Bricolage Grotesque','Helvetica Neue',Arial,sans-serif;--body:'Manrope','Helvetica Neue',Arial,sans-serif}
*{box-sizing:border-box}body{margin:0;background:var(--cream);color:var(--ink);font:500 15px/1.6 var(--body);-webkit-font-smoothing:antialiased}
header.top{background:var(--ink) radial-gradient(70% 220% at 90% -60%,var(--wine-deep) 0%,var(--ink) 70%)}
header .in{max-width:620px;margin:0 auto;padding:14px 18px}
.brandl{display:inline-flex;align-items:center;gap:10px;color:var(--cream);text-decoration:none}.brandl img{height:34px;display:block}
.brandl b{font:700 21px var(--display);letter-spacing:-.04em;line-height:1}
main{max-width:620px;margin:0 auto;padding:28px 18px 70px}
.card{background:var(--paper);border:1px solid var(--line);border-radius:22px;padding:28px}
h1{font:700 34px/1 var(--display);letter-spacing:-.035em;margin:0 0 12px}p{margin:12px 0}
.small{font-size:12.5px;color:var(--mute);margin:18px 0 0}
a{color:var(--wine)}
.kv{width:100%;border-collapse:collapse;margin:14px 0}.kv td{padding:9px 0;border-bottom:1px solid var(--line);vertical-align:top}.kv td:first-child{color:var(--mute);font-weight:600;font-size:13px;white-space:nowrap;padding-right:14px}
.btn{display:inline-flex;align-items:center;padding:12px 22px;border:0;border-radius:999px;background:var(--wine);color:#fff;font:700 15px var(--body);text-decoration:none;cursor:pointer;margin:4px 8px 4px 0}
.btn:hover{background:#a02045}.btn.ghost{background:transparent;color:var(--wine);box-shadow:inset 0 0 0 1.5px var(--wine)}
.lb{display:block;margin:16px 0 6px;font-weight:700;font-size:14px}.hint{font-size:13px;color:var(--mute)}
select{padding:10px 13px;border:1.5px solid var(--line);border-radius:12px;background:#fff;font:500 15px var(--body);color:var(--ink)}
select:focus{outline:none;border-color:var(--wine);box-shadow:0 0 0 3px rgba(140,28,60,.14)}`;

const rows = (pairs) => `<table class="kv">${pairs.filter(Boolean).map(([k, v]) => `<tr><td>${esc(k)}</td><td>${v}</td></tr>`).join('')}</table>`;
const h = (t) => `<h1>${t}</h1>`;
const p = (t) => `<p>${t}</p>`;
const small = (t) => `<p class="small">${t}</p>`;
const btn = (href, label, dark = true) => `<a class="btn${dark ? '' : ' ghost'}" href="${esc(href)}">${esc(label)}</a>`;
const requestCard = (b) => rows([
  ['Name', esc(b.visitor_name)], b.brand && ['Brand', esc(b.brand)], ['Email', esc(b.visitor_email)],
  b.visitor_phone && ['Phone', esc(b.visitor_phone)], ['Slot', `<b>${esc(slotText(b))}</b>`],
  ['Call options', esc(modesText(b.modes))], ['Requested', esc(fmtInstant(new Date(b.created_at)))],
  b.message && ['Message', esc(b.message).replace(/\n/g, '<br>')],
]);

export function page(title, inner) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">` +
    `<meta name="robots" content="noindex"><title>${esc(title)} · ${esc(BRAND)}</title><link rel="icon" href="/assets/favicon.png">` +
    `<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link href="${FONTS}" rel="stylesheet">` +
    `<style>${PAGE_CSS}</style></head><body>` +
    `<header class="top"><div class="in"><a class="brandl" href="/"><img src="/assets/logo-sm.png" alt=""><b>click&amp;craft</b></a></div></header>` +
    `<main><div class="card">${inner}</div></main></body></html>`;
}
export const pageParts = { h, p, rows, small, requestCard, btn };
