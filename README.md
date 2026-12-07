# Click & Craft — studio website

[![License: MIT](https://img.shields.io/badge/license-MIT-8C1C3C.svg)](LICENSE)
[![Live site](https://img.shields.io/badge/live-ventureprojectcnk.netlify.app-1B0B11.svg)](https://ventureprojectcnk.netlify.app/)
![Node](https://img.shields.io/badge/node-%3E%3D20-5A0F26.svg)

The website of **Click & Craft**, a web design studio in Kolkata. It is the first thing a client sees before placing an order, and it is also how we take orders: visitors book a free consultation call or send us a project brief, and the studio handles everything from one private admin page.

**Live:** <https://ventureprojectcnk.netlify.app/> · **Admin:** `/admin` (sign-in by email link)

<p align="center"><img src="docs/screenshots/home.png" alt="Click & Craft home page" width="860"></p>

## What it does

**For visitors**
- A showcase site: home, services, portfolio, about, contact, privacy policy.
- **Book a free consultation.** Pick a day (next 10 days, Monday to Saturday), one of three time slots, and how they would like to be called: Google Meet, phone, WhatsApp, or any mix.
- **Send a project brief** through the contact form.
- Clear emails at every step: request received, call confirmed (with a Meet link and an "Add to calendar" button), or a polite apology with the nearest open times and a one-click way to rebook.

**For the studio (the operator)**
- Every booking request arrives by email showing who asked, who else is waiting for the same slot, and what is already booked that day. Approve or decline from the email.
- A private **admin page**: today's calls and waiting requests, every booking and lead with search and filters, private notes, lead statuses, CSV export, permanent delete, and **blocking days or slots** for holidays.
- Approved Meet calls get a fresh Google Meet link and a Google Calendar event automatically.
- Nothing gets lost when email fails: every email is saved and retried, and anything stuck shows up on the admin page.

<table>
<tr>
<td width="40%"><img src="docs/screenshots/booking-modal.png" alt="Booking modal"><br><sub>Booking modal with live availability</sub></td>
<td width="60%"><img src="docs/screenshots/admin-today.png" alt="Admin: Today"><br><sub>Admin: today's requests, with approve / decline</sub></td>
</tr>
<tr>
<td><img src="docs/screenshots/email-confirmation.png" alt="Confirmation email"><br><sub>Confirmation email</sub></td>
<td><img src="docs/screenshots/email-operator-alert.png" alt="Operator alert email"><br><sub>The operator's alert email</sub></td>
</tr>
</table>

<sub>Screenshots use sample data. More: [admin sign-in](docs/screenshots/admin-signin.png), [availability blocking](docs/screenshots/admin-availability.png), [failed-email handling](docs/screenshots/admin-email-problems.png).</sub>

## How a booking works

```mermaid
sequenceDiagram
  autonumber
  actor V as Visitor
  participant W as Website
  participant F as Netlify Functions
  participant D as Supabase Postgres
  actor O as Operator
  V->>W: Pick a day, a slot and call options
  W->>F: GET /api/slots
  F->>D: Read approved and blocked slots
  F-->>W: Each slot is open, taken or closed
  V->>W: Send the request
  W->>F: POST /api/book
  F->>D: Save the request as pending
  F-->>V: Email: request received, not confirmed yet
  F-->>O: Email: details, others waiting, Approve or Decline
  O->>F: Open the link, choose a start time, confirm
  F->>D: approve_booking, one approved call per slot
  F-->>V: Email: confirmed, with the Meet link
  F-->>V: Apology and other times for anyone else waiting
```

Several visitors can ask for the same slot. When the operator approves one, the others are released automatically and each gets an apology email listing the nearest open slots, with links that pre-fill the booking form.

### Booking rules

| Rule | Value |
|---|---|
| Days | Monday to Saturday (Sunday closed) |
| Slots (IST) | 10:00 – 14:00, 14:30 – 18:30, 19:00 – 22:00 |
| Booking window | the next 10 days |
| Earliest request | at least 4 hours before the slot starts |
| Call length | 30 minutes, start time chosen by the operator inside the slot (15-minute steps) |
| Capacity | one approved call per slot, enforced by the database |
| Unanswered requests | expire when the slot starts; the visitor gets an apology with other times |
| Operator reminder | an email about 2 hours before a slot that still has open requests |

## Architecture

```mermaid
flowchart LR
  B["Browser<br/>static pages + /admin"] -->|"fetch /api/*"| F["Netlify Functions<br/>(Node 20)"]
  F --> D[("Supabase<br/>Postgres")]
  F --> G["Gmail SMTP<br/>(Nodemailer)"]
  F --> C["Google Calendar API<br/>(Meet links)"]
  S["Scheduled job<br/>every 15 minutes"] --> F
  O["Operator"] -->|"admin page and email links"| F
```

| Layer | Technology |
|---|---|
| Front end | Vanilla HTML, CSS and JavaScript. GSAP + ScrollTrigger and Lenis for motion, Three.js for the 3D hero laptop. Fonts: Bricolage Grotesque and Manrope |
| Backend | Netlify Functions (Node 20, ES modules). The browser never talks to the database directly |
| Database | Supabase (PostgreSQL). Business rules live in SQL functions, so they hold even if application code has a bug |
| Email | Gmail through Nodemailer, with a retry outbox |
| Calendar | Google Calendar API (OAuth refresh token) for Meet links |
| Hosting | Netlify, deployed from GitHub |

```
.
├── index.html, services.html, work.html, about.html, contact.html   the public site
├── privacy.html                      privacy policy
├── admin.html                        the operator's admin page (served at /admin)
├── css/, js/, assets/                styles, scripts, logo and email images
├── netlify/functions/
│   ├── slots.js  book.js  contact.js  rebook.js  decision.js  admin.js  health.js   HTTP endpoints
│   ├── cron.js                       scheduled job (every 15 minutes)
│   └── _lib/                         shared code: config, time rules, db, mail, outbox, templates, tokens...
├── db/                               SQL migrations 01 to 05, run in order
├── tests/                            unit, integration and browser tests
├── docs/screenshots/
└── netlify.toml                      build, redirects and security headers
```

## API

All endpoints live under `/api`.

| Endpoint | Purpose |
|---|---|
| `GET /api/slots` | Availability for the booking window: each slot is `open`, `taken` or `closed` |
| `GET /api/health` | For uptime monitors: `200 ok`, or `503 degraded` if the database or the scheduled job is not working (see [operations guide](docs/OPERATIONS.md)) |
| `POST /api/book` | Create a booking request |
| `POST /api/contact` | Submit a project brief |
| `GET /api/rebook?t=…` | Details to pre-fill the form from an apology email's link |
| `GET`, `POST /api/decision?t=…` | The operator's approve / decline pages, reached from the alert email (signed, expiring links) |

Admin endpoints (`/api/admin/*`) all need a signed-in session. Anything that changes data also needs a custom request header that other websites cannot send.

| Group | Endpoints |
|---|---|
| Sign-in | `POST login`, `GET`/`POST verify`, `POST logout`, `GET me` |
| Read | `GET summary`, `bookings`, `leads`, `blocks`, `emails`, `export` (CSV) |
| Actions | `POST decide`, `update`, `delete`, `block`, `unblock`, `email-retry`, `email-dismiss` |

## Data model

Created by the migrations in [`db/`](db). Run them in order and never edit one after it has been applied; add a new file instead.

| Migration | Adds |
|---|---|
| `01_schema.sql` | `bookings` and `leads`, slot rules, `approve_booking` / `decline_booking`, scheduled-job helpers, row-level security |
| `02_call_time.sql` | The exact call time and Meet link; the call must fit inside the slot |
| `03_admin.sql` | Private notes, `blocked_slots`, `admin_logins`, a trigger that refuses bookings on blocked slots |
| `04_blocking.sql` | `block_slots` (block and release waiting requests in one step) |
| `05_email_outbox.sql` | `email_outbox` and `claim_outbox` for reliable delivery |
| `06_heartbeat.sql` | `system_heartbeat`: the scheduled job records each run so problems are noticed |

Key guarantees enforced **by the database**:
- At most one approved call per date and slot (a unique index).
- A phone number is required when Phone or WhatsApp is offered; Sundays and invalid slots are rejected.
- A blocked slot cannot receive a booking, and cannot be approved into.
- Every table has row-level security with no public policies: only the server's secret key can read or write.

## Reliable email

Every email except the one-time admin sign-in link goes through an **outbox**. It is saved first and sent immediately. If sending fails, the scheduled job retries after 5, 20, 45, 80, 125, 180 and 245 minutes (8 attempts, about 10 hours). Overlapping jobs never send the same email twice. Anything that keeps failing appears under **Emails that need attention** on the admin Today page, with **Retry now** and **Dismiss**. Finished emails are deleted after 30 days.

## Security

- **No password to leak.** Admin sign-in uses a one-time email link (valid 15 minutes, single use). Sessions last 7 days and are revoked the moment an address leaves the allow-list.
- **Signed links.** Approve / decline and rebook links are HMAC-signed and expire; email scanners cannot trigger them because each opens a confirmation page first.
- **Server-side secrets.** The Supabase secret key, Gmail password and signing secrets exist only in Netlify's environment, never in the browser.
- **Abuse protection.** A hidden honeypot field, per-email and per-IP rate limits (IP addresses are stored only as salted hashes), and strict input validation: only plain ASCII email addresses are accepted, and newlines are stripped, so crafted addresses and email-header injection never reach the mail library.
- **Dependencies.** `npm audit` is clean, and Dependabot proposes updates weekly.
- **Safe output.** All user text is escaped in pages and emails; CSV export neutralises spreadsheet formula injection.
- **Locked-down hosting.** The admin page is not indexed or framable, and the repository's source, SQL and test files are not served publicly (see `netlify.toml`).
- Visitors' personal data is described in the [privacy policy](privacy.html).

## Setup

You need: a [Supabase](https://supabase.com) project, a Gmail account for sending, a [Netlify](https://netlify.com) site connected to this GitHub repository, and (for Meet links) a Google Cloud project.

### 1. Database
1. Create a Supabase project (Mumbai is closest to Kolkata).
2. In the **SQL Editor**, run `db/01_schema.sql` through `db/06_heartbeat.sql`, one at a time, in order.
3. Copy the **Project URL** and the **secret key** (Settings → API Keys).

### 2. Email
Turn on 2-Step Verification for the studio Gmail account, then create an **app password**.

### 3. Netlify
Connect the repository (Netlify installs the dependencies and builds the functions on every push). Under **Site configuration → Environment variables** add:

| Variable | Value |
|---|---|
| `SUPABASE_URL` | Supabase Project URL |
| `SUPABASE_SECRET_KEY` | Supabase secret key (keep secret) |
| `GMAIL_USER` | Gmail address that sends the emails |
| `GMAIL_APP_PASSWORD` | the app password (keep secret) |
| `OPERATOR_EMAIL` | where booking and brief alerts go; also the default admin login |
| `ADMIN_EMAILS` | optional, comma-separated extra admin addresses |
| `SIGNING_SECRET`, `IP_SALT` | two long random strings: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` |
| `SITE_URL` | the public address, no trailing slash (e.g. `https://ventureprojectcnk.netlify.app`) |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN` | Google Calendar / Meet (next step) |
| `GOOGLE_MEET_FALLBACK_LINK` | optional permanent Meet link, used only if Google fails |

`.env.example` lists the same variables. Environment changes only reach the functions after a **new deploy**.

### 4. Google Meet links (optional but recommended)
1. In Google Cloud, enable the **Google Calendar API** and set up the consent screen as **External**.
2. **Publish the app** (Audience → Publish app). While an app stays in *Testing*, its refresh tokens expire after 7 days.
3. Create an OAuth client of type **Web application** with the redirect URI `https://developers.google.com/oauthplayground`.
4. In the [OAuth Playground](https://developers.google.com/oauthplayground), use your own credentials, authorise the scope `https://www.googleapis.com/auth/calendar.events` with the studio account, and exchange the code for tokens. Put the refresh token in `GOOGLE_REFRESH_TOKEN`.

Without these, bookings still work; approved Meet calls just have no auto-generated link and the operator is warned.

### 5. First run
Open `/admin`, enter the operator address, and click the link in the email. Then make a test booking from the site and approve it.

## Local development

```bash
npm install
cp .env.example .env        # fill it in
npx netlify-cli dev         # static site + functions on http://localhost:8888
```

The scheduled job does not run by itself locally. Use a separate Supabase project for development, not the live one. Deploy by pushing to GitHub: dragging the folder onto Netlify Drop would publish the pages but not the backend.

## Testing

| Command | What it checks | Needs |
|---|---|---|
| `npm test` | **115 unit checks**: booking rules (IST, cutoff, window), signed links, strict email validation, the mail library's real output, the Google Calendar / Meet calls (network faked), email rendering, handler guards | Node only |
| `npm run test:integration` | **190 checks** against a real throw-away Postgres, a real PostgREST server and the real Supabase client, with Gmail faked: the whole booking flow, concurrency, blocking, the admin API, email failure and retry, health and heartbeat, reminders through the scheduled job, rate limits, and clean error pages when the database is down | PostgreSQL 14+, [PostgREST](https://github.com/PostgREST/postgrest/releases), curl |
| `npm run test:browser` | **78 checks** in headless Chromium against the real pages with the API mocked: booking modal, contact form, every admin screen | Python 3, `pip install playwright`, `python3 -m playwright install chromium` |

CI runs `npm test` on every push ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)).

What the tests cannot cover: real Gmail and Outlook rendering of the emails, and live Google Calendar. Check those by hand after a deploy.

## Running the studio

For monitoring, secret rotation, the incident table and a go-live checklist, see the **[operations guide](docs/OPERATIONS.md)**.


The admin page has five areas:
- **Today:** requests waiting for an answer, upcoming calls, new leads, and any emails that failed to send.
- **Bookings / Leads:** search and filter, open a row for details, add a private note, change a lead's status, export CSV, delete permanently.
- **Availability:** block a day or a slot (with an optional reason). Requests already waiting for it are released with an apology; approved calls are never cancelled silently, and you are told about them.

If a Meet link is missing, Google Calendar is not set up (or its token has expired): see Setup step 4. If an email shows under *Emails that need attention*, fix the cause (usually the Gmail app password) and press **Retry now**.

## Editing the site

| To change | Where |
|---|---|
| Phone, email and WhatsApp links | `CONFIG` at the top of `js/core.js` |
| Client reviews on the home page | the `REVIEWS` list near the bottom of `index.html` (remove `sample: true` once a review is real) |
| Logo | `assets/logo.png` (also drawn on the 3D laptop), `assets/logo-sm.png` (header), `assets/email/logo-email.png` (emails) |
| Colours and fonts | `:root` at the top of `css/style.css`. The admin page and the emails keep their own copy of the brand colours in `admin.html` and `netlify/functions/_lib/email-ui.js` |

The animation libraries (GSAP, Lenis, Three.js) and the fonts load from CDNs, so an internet connection is needed. The 3D laptop on the home page also needs a web server: opening `index.html` by double-clicking will not load it. For front-end-only work, `npx serve .` or VS Code's Live Server is enough; the booking forms need the functions (see *Local development*).

## Customising the slots

The slot times are defined in three places, because the database enforces them too. To change them:
1. `netlify/functions/_lib/config.js` — `SLOTS`.
2. A **new** migration redefining `slot_start()` and `slot_end()` (they live in `db/01_schema.sql` and `db/02_call_time.sql`).
3. The `SLOT` labels in `admin.html`.

The booking modal reads its labels from the API, so it needs no change. Run all three test suites afterwards.

## Troubleshooting

| Symptom | Likely cause |
|---|---|
| No email arrives | Check the spam folder, then **Emails that need attention** in the admin page; check `GMAIL_APP_PASSWORD` |
| Emails land in spam | Gmail sending from a personal address is easy to flag; sending from a custom domain (see roadmap) fixes it properly |
| Approved Meet call has no link | Google variables missing, or the refresh token expired (Testing-mode apps expire after 7 days) |
| Admin sign-in link says it expired | Links work once and last 15 minutes; request a new one |
| New environment variable has no effect | Trigger a new deploy |
| `/api/...` returns 500 | Open Netlify → Functions → the function's log |

## Known limitations and roadmap

- Visitors cannot cancel or reschedule themselves, and the operator cannot cancel an approved call from the page yet (the Google Calendar event would also need deleting).
- No reminder email to the visitor before the call.
- Emails are sent from a Gmail address, which has daily sending limits and weaker inbox placement than a domain-authenticated sender (SPF, DKIM, DMARC).
- No CAPTCHA; the honeypot and rate limits are the only bot defences so far.
- Slot times are fixed rather than editable from the admin page (see *Customising the slots*).

## Contributing

Work on a branch, run `npm test` (and the integration suite when you touch the backend) before opening a pull request, and add a new numbered file in `db/` for any schema change.

## Credits

Built by the Click & Craft team:
- **Deep Ghosh** — front end
- **Subhrajit Mandal** — backend

## License

[MIT](LICENSE) © 2026 Click & Craft
