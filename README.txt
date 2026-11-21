Click & Craft website
=====================

Open index.html through a local server (3D needs it — double-clicking the file won't load the laptop):
  1. Open this folder in VS Code
  2. Install the "Live Server" extension, right-click index.html > "Open with Live Server"
  (or in a terminal here:  npx serve .   or   python -m http.server 8000)

Deploy: drag this whole folder onto https://app.netlify.com/drop (or Vercel / Cloudflare Pages).

Things to edit
- Phone, email, booking link ...... js/core.js  (CONFIG at the top; paste a Calendly/Cal.com link in bookingUrl to use it)
- Client reviews .................. index.html  (REVIEWS list near the bottom; remove "sample: true" once real)
- Logo ............................ assets/logo.png  (also drawn on the laptop lid and screen)
- Colours / fonts ................. css/style.css  (:root at the top)

Libraries load from CDNs (GSAP, ScrollTrigger, Lenis, Three.js), so an internet connection is needed.
