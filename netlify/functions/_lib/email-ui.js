// Brand layer for every email: dark wine-black header band, light body, wine pill buttons.
// Built from nested tables with inline styles, because that is what Gmail and Outlook render
// reliably. Web fonts are a progressive extra: Apple Mail / iOS show the real brand fonts,
// Gmail falls back to Helvetica/Arial with the same tight tracking.
import { esc } from './http.js';
import { siteUrl, BRAND } from './config.js';

export const T = {
  ink: '#1B0B11', wine: '#8C1C3C', wineDeep: '#5A0F26', rose: '#E66A8C', blush: '#F2D3DC',
  cream: '#F4EEE8', cream2: '#ECE3DC', paper: '#FBF7F3', mute: '#75636B', soft: '#B9A8AF',
  line: '#E6DAD0', ok: '#7CF0A6', warn: '#F2B84B',
};
const DISPLAY = "'Bricolage Grotesque','Manrope','Helvetica Neue',Helvetica,Arial,sans-serif";
const BODY = "'Manrope','Helvetica Neue',Helvetica,Arial,sans-serif";
const WA = 'https://wa.me/919007190194';

export const hl = (t) => `<span style="color:${T.rose}">${t}</span>`;            // the rose "highlight word"
export const dot = (c = T.ok) => `<span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${c};margin-right:8px;vertical-align:middle"></span>`;

export const p = (t) => `<p class="txt" style="margin:12px 0;font:500 15px/1.65 ${BODY};color:${T.ink}">${t}</p>`;
export const small = (t) => `<p class="mute" style="margin:18px 0 0;font:500 12.5px/1.6 ${BODY};color:${T.mute}">${t}</p>`;

// Bulletproof pill button: the <td> carries the colour so Outlook still shows a solid rectangle.
export function pill(href, label, ghost = false) {
  const a = `display:inline-block;padding:13px 22px;border-radius:999px;font:700 14px ${BODY};text-decoration:none;color:${ghost ? T.wine : '#ffffff'}`;
  return `<table role="presentation" cellspacing="0" cellpadding="0" border="0" style="display:inline-block;margin:4px 8px 4px 0;vertical-align:top"><tr>` +
    `<td ${ghost ? 'class="gb"' : `bgcolor="${T.wine}"`} style="${ghost ? `border:1.5px solid ${T.wine}` : `background:${T.wine}`};border-radius:999px">` +
    `<a ${ghost ? 'class="lnk" ' : ''}href="${esc(href)}" style="${a}">${esc(label)}</a></td></tr></table>`;
}

// The dark "key fact" card: the slot / the confirmed time.
export function slotCard({ label, big, small: sm }) {
  return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 18px"><tr>` +
    `<td class="slotc" bgcolor="${T.ink}" style="background:${T.ink};border-radius:16px;padding:20px 24px">` +
    `<div style="font:700 11px ${BODY};letter-spacing:.16em;text-transform:uppercase;color:${T.rose}">${esc(label)}</div>` +
    `<div style="margin-top:8px;font:700 28px/1.05 ${DISPLAY};letter-spacing:-.035em;color:${T.cream}">${big}</div>` +
    `<div style="margin-top:8px;font:500 14px/1.5 ${BODY};color:#CDBFC5">${sm}</div></td></tr></table>`;
}

export const kv = (pairs) => `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:6px 0 4px">` +
  pairs.filter(Boolean).map(([k, v]) => `<tr><td class="mute line" style="padding:9px 14px 9px 0;border-bottom:1px solid ${T.line};font:600 12.5px ${BODY};color:${T.mute};white-space:nowrap;vertical-align:top">${esc(k)}</td>` +
    `<td class="txt line" style="padding:9px 0;border-bottom:1px solid ${T.line};font:500 15px/1.5 ${BODY};color:${T.ink}">${v}</td></tr>`).join('') + `</table>`;

export const softBox = (inner) => `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:14px 0"><tr>` +
  `<td class="soft" bgcolor="${T.cream}" style="background:${T.cream};border-radius:14px;padding:14px 18px;font:500 14px/1.65 ${BODY};color:${T.ink}">${inner}</td></tr></table>`;

export function layout({ eyebrow, title, sub = '', body, pre = '', live = false }) {
  const site = siteUrl();
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">` +
    `<meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><title>${esc(BRAND)}</title>` +
    `<link href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,700&family=Manrope:wght@500;600;700;800&display=swap" rel="stylesheet">` +
    `<style>@media(max-width:520px){.wrap{padding:0!important}.px{padding-left:22px!important;padding-right:22px!important}.h1{font-size:30px!important}.tag{display:none!important}}` +
    `@media(prefers-color-scheme:dark){.bg{background:#120609!important}.card{background:#1d0f15!important;border-color:#33202a!important}.txt{color:#F4EEE8!important}.mute{color:#B9A8AF!important}.soft{background:#2a1620!important;color:#F4EEE8!important}.line{border-color:#3a2530!important}.lnk{color:#E66A8C!important}.gb{border-color:#E66A8C!important}.slotc{background:#3a1826!important}}</style></head>` +
    `<body class="bg" style="margin:0;padding:0;background:${T.cream2}">` +
    `<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(pre)}</div>` +
    `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" class="bg" style="background:${T.cream2}"><tr><td align="center" class="wrap" style="padding:26px 12px">` +
    `<table role="presentation" width="600" cellspacing="0" cellpadding="0" border="0" style="width:100%;max-width:600px">` +
    // header band
    `<tr><td class="px" bgcolor="${T.ink}" style="background-color:${T.ink};background-image:radial-gradient(120% 150% at 88% -25%,${T.wineDeep} 0%,${T.ink} 62%);border-radius:22px 22px 0 0;padding:28px 36px 34px">` +
    `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr>` +
    `<td><a href="${esc(site)}"><img src="${esc(site)}/assets/email/logo-email.png" width="159" height="40" alt="click&amp;craft" style="display:block;border:0;outline:none"></a></td>` +
    `<td align="right" class="tag" style="font:700 9px ${BODY};letter-spacing:.22em;color:${T.soft}">DIGITAL EXPERIENCES THAT MATTER</td></tr></table>` +
    `<div style="margin-top:32px;font:700 12px ${BODY};letter-spacing:.16em;text-transform:uppercase;color:${T.rose}">${live ? dot() : ''}${esc(eyebrow)}</div>` +
    `<h1 class="h1" style="margin:12px 0 0;font:700 36px/1.02 ${DISPLAY};letter-spacing:-.035em;color:${T.cream}">${title}</h1>` +
    (sub ? `<p style="margin:14px 0 0;font:500 15.5px/1.6 ${BODY};color:#CDBFC5">${sub}</p>` : '') + `</td></tr>` +
    // light body
    `<tr><td class="px card" bgcolor="${T.paper}" style="background:${T.paper};border:1px solid ${T.line};border-top:0;border-radius:0 0 22px 22px;padding:28px 36px 26px">${body}</td></tr>` +
    // footer
    `<tr><td align="center" style="padding:22px 12px 6px;font:500 12.5px/1.8 ${BODY};color:${T.mute}">` +
    `<div class="mute" style="font:700 9px ${BODY};letter-spacing:.24em;color:${T.mute}">DIGITAL EXPERIENCES THAT MATTER</div>` +
    `<div class="mute" style="margin-top:8px"><a class="lnk" href="${esc(site)}" style="color:${T.wine};text-decoration:none;font-weight:700">Website</a> &nbsp;·&nbsp; ` +
    `<a class="lnk" href="${WA}" style="color:${T.wine};text-decoration:none;font-weight:700">WhatsApp</a> &nbsp;·&nbsp; ` +
    `<a class="lnk" href="${esc(site)}/privacy.html" style="color:${T.wine};text-decoration:none;font-weight:700">Privacy</a></div>` +
    `<div class="mute" style="margin-top:6px">${esc(BRAND)} · Kolkata, India</div></td></tr>` +
    `</table></td></tr></table></body></html>`;
}
