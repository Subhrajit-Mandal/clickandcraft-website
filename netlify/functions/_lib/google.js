import crypto from 'node:crypto';
import { BRAND, CALL_MINUTES } from './config.js';

const KEYS = ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_REFRESH_TOKEN'];
export const calendarConfigured = () => KEYS.every((k) => process.env[k]);

async function accessToken() {
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    body: new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID, client_secret: process.env.GOOGLE_CLIENT_SECRET,
      refresh_token: process.env.GOOGLE_REFRESH_TOKEN, grant_type: 'refresh_token' }),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(`Google token error: ${j.error_description || j.error}`);
  return j.access_token;
}

// Creates a calendar event with a fresh Meet link on the studio calendar and invites the visitor.
// Returns { meetLink }. Falls back to GOOGLE_MEET_FALLBACK_LINK (or null) if Calendar isn't set up.
export async function createMeetEvent(b, start) {
  if (!calendarConfigured()) return { meetLink: process.env.GOOGLE_MEET_FALLBACK_LINK || null };
  const end = new Date(start.getTime() + CALL_MINUTES * 60000);
  const r = await fetch('https://www.googleapis.com/calendar/v3/calendars/primary/events?conferenceDataVersion=1&sendUpdates=all', {
    method: 'POST',
    headers: { authorization: `Bearer ${await accessToken()}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      summary: `${BRAND} consultation: ${b.visitor_name}`,
      description: [b.brand && `Brand: ${b.brand}`, b.message].filter(Boolean).join('\n\n'),
      start: { dateTime: start.toISOString(), timeZone: 'Asia/Kolkata' },
      end: { dateTime: end.toISOString(), timeZone: 'Asia/Kolkata' },
      attendees: [{ email: b.visitor_email }],
      conferenceData: { createRequest: { requestId: crypto.randomUUID(), conferenceSolutionKey: { type: 'hangoutsMeet' } } },
    }),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(`Calendar error: ${j.error?.message || r.status}`);
  return { meetLink: j.hangoutLink || j.conferenceData?.entryPoints?.find((e) => e.uri)?.uri || null };
}
