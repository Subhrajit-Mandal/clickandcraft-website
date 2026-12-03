import nodemailer from 'nodemailer';
import { need, BRAND } from './config.js';

let transport;
const get = () => (transport ??= nodemailer.createTransport({
  service: 'gmail',
  auth: { user: need('GMAIL_USER'), pass: need('GMAIL_APP_PASSWORD') },
  connectionTimeout: 10000, socketTimeout: 15000,
}));

export function sendMail({ to, subject, html, text, replyTo }) {
  return get().sendMail({ from: `"${BRAND}" <${need('GMAIL_USER')}>`, to, subject, html, text, replyTo });
}
