export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
export const json = (status, body) => new Response(JSON.stringify(body), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
});
export const html = (status, body) => new Response(body, {
  status,
  headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store',
             'x-robots-tag': 'noindex', 'referrer-policy': 'no-referrer' },
});
export async function readJson(req, max = 20000) {
  const text = await req.text();
  if (text.length > max) throw new HttpError(413, 'Request too large');
  try { return JSON.parse(text); } catch { throw new HttpError(400, 'Invalid JSON'); }
}
export const clientIp = (req, ctx) => ctx?.ip || req.headers.get('x-nf-client-connection-ip') || '0';
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g,
  (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
