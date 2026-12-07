# Operations guide

How to keep the Click & Craft site healthy once it is live. Everything here is for the person running the studio's accounts.

## 1. Know when something is wrong

**Health endpoint.** `https://ventureprojectcnk.netlify.app/api/health` answers in plain JSON:

| Answer | Meaning |
|---|---|
| `200` `{"status":"ok", ...}` | The database answers **and** the background job ran in the last 40 minutes without problems |
| `503` `{"status":"degraded", "database":false, ...}` | The site cannot reach the database (Supabase down, paused or misconfigured) |
| `503` `{"status":"degraded", "database":true, "scheduledJob":false}` | The database is fine, but the background job has stopped or its last run hit a problem: reminders, expiries and email retries are paused |

Right after a fresh deploy it shows `degraded` for up to 15 minutes, until the background job runs for the first time.

**Set up an uptime monitor (free, 5 minutes).** Use any uptime service (UptimeRobot, Better Stack, and so on): create an HTTP(s) monitor for the address above, check every 5 minutes, and send alerts to the studio email. A monitor that sees a 503 will email you before a client notices. As a bonus, each check touches the database, which also counts as activity on a free Supabase plan.

**The admin page** shows the same thing on the Today tab: a line saying when the background job last ran, turning red if it stopped or hit problems, plus an **Emails that need attention** box if any email could not be delivered.

## 2. Routine

| When | What |
|---|---|
| Daily (or when an alert email arrives) | Open `/admin` → Today: answer waiting requests, glance at the status line and the email box |
| Monthly | Download the CSV exports (Bookings and Leads tabs → Export CSV) and keep them somewhere safe. Also check the Supabase plan's backup terms |
| After any change to Gmail, Google or Supabase settings | Make one test booking end to end |

## 3. Secrets and how to replace them

Change secrets in **Netlify → Site configuration → Environment variables**, then trigger a **new deploy** (changes do not reach the functions otherwise).

| Secret | Replace it when | Effect of replacing |
|---|---|---|
| `GMAIL_APP_PASSWORD` | Emails fail with a login error, or a laptop with access is lost | Create a new app password in the Google account, update Netlify, deploy, then delete the old one |
| `SUPABASE_SECRET_KEY` | It may have leaked | Create a new secret key in Supabase, update Netlify, deploy, then delete the old key |
| `SIGNING_SECRET` | It may have leaked | Everyone is signed out of `/admin` and **all open approve / decline / rebook links stop working**. Pending requests can still be handled from the admin page |
| `IP_SALT` | Rarely | Only resets the memory of rate limits |
| `GOOGLE_REFRESH_TOKEN` | Meet links stop being created, or access should be revoked | Repeat the OAuth Playground step from the README, then remove the old access at myaccount.google.com → Security → Third-party access |

## 4. When something breaks

| Symptom | Check | Fix |
|---|---|---|
| Health shows `database:false` | Supabase dashboard | A free project may have been **paused** after a week of low activity: press Restore. Otherwise check the project is up and `SUPABASE_URL` / `SUPABASE_SECRET_KEY` are right |
| Health shows `scheduledJob:false` | Netlify → Functions → the scheduled function's log | Scheduled functions only run for the live production deploy. Make sure the latest production deploy succeeded; redeploy if needed. If the admin page lists a problem, it names the failing step |
| Emails are not arriving | Admin → Today → Emails that need attention | Fix the cause (usually the Gmail app password), then press **Retry now** |
| Approved Meet calls have no link | The approval page told the operator | Google token expired or Calendar not set up: redo the Google step in the README |
| A visitor cannot book a slot that looks free | Admin → Availability | The slot may be blocked, or already approved |

## 5. Go-live checklist (do this once, before announcing the site)

- [ ] **Two-step verification** is on for the Gmail, Google Cloud, Netlify, GitHub and Supabase accounts.
- [ ] All environment variables are set; `SITE_URL` matches the live address.
- [ ] A decision has been made on the Supabase plan (free projects can pause; paid ones do not).
- [ ] `/api/health` returns `ok`, and the uptime monitor is created.
- [ ] Rehearsal booking, from a phone: request received email arrives (check spam too); the operator alert arrives; approving via **Meet**, **phone** and **WhatsApp** each send the right confirmation; the Meet link opens from a second device.
- [ ] A second request for the same slot gets the apology with other times, and its "pick another time" link pre-fills the form.
- [ ] Blocking a slot works and the visitor sees it greyed out.
- [ ] Email check: open the emails in Gmail on a computer and a phone (and Outlook or Apple Mail if you can) and read them in dark mode too.
- [ ] Failure drill: put a wrong `GMAIL_APP_PASSWORD`, make a booking, confirm it still succeeds and the email box on Today shows the stuck emails, then restore the password and press **Retry now**.
- [ ] The first monthly export is downloaded and stored.
