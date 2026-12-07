import nodemailer from 'nodemailer';
import { need, BRAND } from './config.js';

let transport;
const get = () => (transport ??= nodemailer.createTransport({
  service: 'gmail',
  auth: { user: need('GMAIL_USER'), pass: need('GMAIL_APP_PASSWORD') },
  connectionTimeout: 10000, socketTimeout: 15000,
}));

// Kept separate so tests can check exactly what is handed to the mail library.
export const buildMessage = ({ to, subject, html, text, replyTo }) =>
  ({ from: `"${BRAND}" <${need('GMAIL_USER')}>`, to, subject, html, text, replyTo });

export function sendMail(message) {
  return get().sendMail(buildMessage(message));
}
