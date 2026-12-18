# cashew

Formerly "Lebank" (renamed 1 Dec 2026). Browser storage keys keep the `lebank-` prefix so
saved choices survive; the project folder is still `lebank`.

Personal bank overview for people new to finances. Vue 3 (Composition API, `<script setup>`) + Vite.
Read README.md for structure and the data shape.

## State (1 Dec 2026)
- Installed, built and checked in a browser at desktop and phone widths; `npm test` passes.
- Enable Banking sandbox app registered; key in git-ignored `config/<app id>.pem`.
  Local backend in `server/` (`npm run server`, port 8000, redirect
  `http://localhost:8000/callback`). App falls back to demo data on request.
- Deployed at https://cashew-bank.netlify.app (built from GitHub LasseRB/cashew). Backend runs as
  a Netlify Function. State goes in Supabase Postgres (free plan, chosen 13 Dec 2026) through
  the SQL adapter in `server/db/` once `SUPABASE_DB_URL` is set; until then Netlify Blobs.
  Keep routes on the store's get/set/del; another SQL database only needs a new driver.
  Backend-only: no Supabase in the frontend, no publishable key, RLS on with no policies.
  Choices (sorting, notes, names, colours, goals) sync per entry via /api/choices into the
  `choices` table (13 Dec 2026); the browser copy stays as a cache. Backend state stays as
  JSON per key; payment history is the candidate for its own table if it grows.
  Netlify Database driver kept for later; its creation was refused ("Forbidden", likely
  plan) and any deploy with `@netlify/database` installed tries to create it. Privacy policy and
  terms in `public/` (operator: Lasse Bruntse). Netlify settings are in the git-ignored `.env.local`.
- Landing page (`public/landing/`, Danish) is the front page at `/`; the app is at `/login`
  (17 Dec 2026). An `app.` subdomain needs a domain of our own first; steps in docs/landing.md.
  Waitlist sign-ups go to the `waitlist` table (migration 0004, not yet run on Supabase) and
  email the owner through Resend once RESEND_API_KEY and NOTIFY_EMAIL are set (not yet).
- Notes on the app (17 Dec 2026): Settings → App settings turns on a Vercel-style "Add a note
  here" in the right-click menu; notes go to the `feedback` table (migration 0005, not yet run on Supabase). Owners
  (OWNER_EMAILS, else NOTIFY_EMAIL) see all notes, can reply on them (18 Dec), and get a daily email (scheduled function
  `feedback-digest`, needs Resend set up).
- Budget tab (18 Dec 2026): the whole-year table from docs/mockups/budget.html, built in
  `BudgetView.vue` and `src/lib/budget.js`; choices sync as `budget` and `budgetSkip`.
- Shop logos from Logo.dev (18 Dec 2026): browser asks img.logo.dev with a publishable key
  (`VITE_LOGO_DEV_KEY`, build time; not yet set in Netlify). Only for shop payees; switch in App settings.
- Sign-in: Netlify Identity behind adapters (`server/auth/`, `src/auth/`) so the service can be
  swapped; keep routes and screens talking only to the adapter interface. Replaced the
  APP_PASSWORD/SESSION_SECRET password sign-in (3 Dec 2026). APP_EMAIL(_2) stay only until
  each person's first Identity sign-in links their old data; then delete them.

## Preferences
- Style should match ReUI (https://reui.io), recreated in plain CSS. No ReUI Pro
  access: do not try to connect the ReUI MCP.
- Keep wording plain enough for a finance beginner.
- No "·" (middle dot) between words in the UI or the landing page: use a comma, a new line or
  layout instead (all removed 17 Dec 2026). The "··1234" card-number mask is not a separator and stays.
- Layout: fixed header with account switcher; sticky category sidebar outside the
  main grid; main area uses the full remaining width.

## Open
- Bills tab (14 Dec 2026) finds regular bills and takes bills you type in. Digital Post
  (test.digitalpost.dk/api) would fill it in, but reading a citizen's mailbox is likely only for
  approved providers (mit.dk, e-Boks); not confirmed with Digitaliseringsstyrelsen. Its messages
  have no amount or due date, only title, PDFs and sometimes a pay link.
- "Coming up" subtracts all outgoing payments before incoming ones, so it can show an
  alarming shortfall. Proposed (not yet agreed): a date-by-date balance.
- Real data: keys never in the frontend or the repo. The user's bank is not yet known;
  sandbox login reaches Mock ASPSP, but the callback and data import are not yet tested
  against real responses. Production access at Enable Banking not yet requested.
- History: the backend fetches 24 months (falling back to 12, then 3) and keeps every booked
  payment in the 'history' store, so older months stay. Anything before the first download
  needs a CSV import from the user's netbank: agreed for later, needs a sample export first.
