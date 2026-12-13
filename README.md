# cashew

A bank overview for people who are new to finances. Vue 3 (Composition API) and Vite.
It reads your real accounts through Enable Banking via a small local backend, or shows
made-up demo data.

## Run it
You need Node.js 20.19+ or 22.12+.

    npm install
    npm run server   # local backend on http://localhost:8000 (talks to Enable Banking)
    npm run dev      # the app on http://localhost:5173 (always this port)
    npm test         # calculation and bank-data tests (needs no installed packages)
    npm run build    # production build in dist/

Without the backend the app offers demo data instead.

## What is where
    server/index.js             local backend: bank login, callback, data, disconnect
    server/auth/                who is signed in, on the backend: one adapter per sign-in service
    src/auth/                   signing in, in the browser: the matching adapters
    server/enablebanking.js     signed calls to the Enable Banking API
    server/map.js               bank data -> the app's data shape (tested)
    config/                     git-ignored: your .pem key, session.json, cache.json, history.json
    src/App.vue                 loading / connect screen / your accounts
    src/LedgerApp.vue           the overview itself
    src/data/source.js          the one place the app gets data (backend or demo)
    src/data/demo.js            made-up accounts, payments and scheduled payments
    src/lib/                    plain JavaScript: calculations and formatting
    src/composables/            useLedger (state), useStoredChoices, useToast
    src/components/             one file per part of the screen
    src/styles.css              ReUI-inspired styling

Category choices, lists and order, and the colours you give accounts and categories, are
saved in your browser (localStorage).

Latest (the first tab, `LatestMovements.vue`, `src/lib/movements.js`): what has happened
since your last login (each visit to the app), as totals (came in, went out, between your accounts) and a timeline of
days, newest first. Each day lists money in, then money out, then moves between your own
accounts, gathered per account they left ("You moved 5.500 kr out of Everyday: 2.000 kr to
Savings, 3.500 kr to Shared home"). "Since last login" shows the payments you hadn't seen at
your last login, so logging in again with nothing new shows nothing. A payment is known by its
account, amount and name, not the bank's id or date: banks give pending payments new ids and
change the date when they book them (two alike payments are counted, so a second coffee is new).
Payments dated after today (planned ones the bank already lists) never show on Latest. Each
visit keeps what was shown (`<storage key>-visits`, in this browser); a visit within an hour of the last one counts as the
same visit, so a reload changes nothing. On your first login in a browser it shows the last 7 days.
"Last 7 days" and "Last 30 days" are there too. Both count back from the newest day the data reaches. Click a payment to open its details.
On "Since last login" each payment has a ✓ (Mark as seen): it leaves the list, with Undo. Settings →
App settings → "Keep payments that need a category" (`useAppSettings.js`, `lebank-app-settings`)
keeps payments that were new while still in "Needs sorting" on "Since last login" at later logins,
until you sort them or mark them as seen; switched off, they go at your next login. The kept ones and
this visit's seen marks are in `<storage key>-latest` (`reviewAtLogin` in `src/lib/movements.js`); a
mark finds its payment by id, or by account, amount and name if the bank changed the id.

Saved (`SavedView.vue`, the fourth tab): payments to come back to, for example one to ask the shop
or the bank about. Right-click any payment (Latest, Payments, Saved) for a menu with Save for later
(or Remove from saved) and, for sorted payments, its category's colour (`usePaymentMenu.js`, using the
colour menu); the bookmark in a payment's details does the same, which also works on phones. Saving
takes a payment off "Since last login" on Latest; elsewhere it stays, with a small bookmark by its
name. The Saved page lists them newest saved first for the account shown, with your note under each,
and keeps one the bank no longer lists (with its name, date and amount) until you remove it. Kept in
your choices (`saved`, marks found by id or by account, amount and name, see `resolveMarks`). On
screens from 861 to 1180px wide the Saved tab shows as its icon and count.

Payments: click one to open its details in a side panel: amount, date, account and number,
category, the bank's own text, other payments with the same name, and a note. Notes save as
you type, stay in this browser, and are found by the search box. J and K step through the
list; Escape closes.

By day, in date order, Payments uses the same timeline as Latest: a dot and heading per day
("Today", "Yesterday", "Wednesday 2 December") with its money in and out, and that day's
payments in a card. By category, or sorted by size, it is a plain list.

Page changes (Latest, Payments, Statistics, Saved) fade and slide a little, with
[Motion for Vue](https://motion.dev/docs/vue) (`motion-v`, in `LedgerApp.vue`). It is off when
your system asks for less motion. Payments and Statistics have some room at the sides (up to
1240px wide); Latest is a narrower column.

User menu: your picture in the top right corner (`UserMenu.vue`, after ReUI's
c-dropdown-menu-15). It is the picture from your sign-in account if it has one, else your
Gravatar picture (the browser asks gravatar.com by the SHA-256 of your email), else the first
letter of your name or email, else an outline. The menu shows your name and email, and has
Your account, Bank connection, App settings and Sign out (Leave the demo with demo data). Locally sign-in is off,
so the menu only has Bank connection and App settings.

Settings (`SettingsSheet.vue`, a side panel with tabs). App settings: how cashew behaves, kept in this browser. Bank connection: which bank, when it
last updated, Get new payments and Disconnect. Your account: change your first and last name (kept apart,
as we can't tell which part of a name is which; Latest greets you by your first name), email (it changes once
you open the link sent to the new address) and password. These are kept by the sign-in
service, not by cashew.

Months: click the month in the header (`MonthPicker.vue`) to pick one month, or click a
month and then another for a range; the arrows beside the year move between years, even
in the middle of picking a range, and clicking the year picks all of it. Any month from
the first payment up to this one can be picked (months with no payments fetched are faint;
earlier and future months can't be picked). Quick choices sit underneath: the last 3, 6 and 12
months, this year and last year, the last 2, 3 and 5 years, and everything fetched; one
reaching before the first payment is shown but can't be picked. Over several months, Payments shows one running list with a marker where
each month starts (its number of payments and total). The column headings and the current
month's marker stay at the top while you scroll. The arrows, and ⌘← and ⌘→ (Ctrl on Windows
and Linux), move the month or the whole range one month back or on, except while typing in
a field or with the details panel or a menu open.

The warp pattern (the moving blue, purple and pink of the sign-in screen, `WarpBackground.vue`,
shader in `src/lib/warpShader.js`) shows up in a few more places. It's behind the balance on
Payments, in the account's colour (`warpPalette` in `src/lib/warp.js`; no colour or All accounts
use the sign-in colours). Small still squares of it mark accounts in the switcher (`AccountMark.vue`,
`src/lib/warpStill.js`: one shared canvas, as browsers allow only a few live ones). It's a breathing
ball on the loading screen (`App.vue`). Review (`MonthStory.vue`, `monthReview` in `src/lib/review.js`): at the top of Statistics, for the
months picked there ("How November went", or "is going" while the last month is still under way;
then the months before count only up to the same day). On Latest it also shows in the first 10 days
of a month for last month, until you open or hide it (`<storage key>-review`). It has a page each for
in and out, where the money went ("Needs sorting" counted apart), your sorting (how many you gave a
category yourself, which category most went into, and "Sort the rest"), your regular place and biggest payment, which weekday you pay
most often, payments under 100 kr, and the months before. Pages with nothing to show are left out.
Blues when more came in than went out, warmer colours when more went out. Savings goal (`SavingsGoal.vue`): one per account, kept in your choices
(`goals`). The account's balance fills a jar, and the date is a guess from how much the account grew a
month over the last three whole months (`savingPace`, `goalOutlook`).

Accounts: right-click one (in the switcher, or the circle on its page) to rename it or colour
it. "Use the bank's name" undoes a rename.

Colours: right-click a category, an account (in the switcher) or a payment to colour it
(a payment colours its category). "+ New colour" opens a colour wheel; colours you make
are kept for reuse, and right-clicking one in the menu deletes it. On an account page the
circle before its name does the same. Payment cards take their category's hue.
A payment's category is picked with `CategorySelect.vue`, a select with a coloured dot per
category (after ReUI's c-select-17), in the list and in the details panel. From the keyboard:
Enter, Space or the arrows open it; arrows, Home/End and letters move; Enter picks.

Statistics: the Payments | Statistics switch in the header. It covers the months picked
in the header (`statistics()` in `src/lib/finance.js`): totals, where the money went and
top places add up the whole range; changes compare it with the same number of months just
before (only when all of those have payments fetched). "In and out by month" and "Each
category, month by month" show the range, or at least three months for context. While a
month is still going, earlier months count only the same days. Cards can be dragged by their
grip (or moved with the arrow keys) and snap into open space on a 12-column grid
(`src/lib/layout.js`, `DashGrid.vue`). Drag a card's right edge (or Shift + left/right
arrow on its grip) to change its width in whole columns; heights follow the content. The
layout is saved in your browser, and "Reset layout" restores it. On narrow screens the
cards stack and dragging changes their order.

Categories in the sidebar are reordered the same way: drag a category by its grip (or
up/down arrow on it). "Needs sorting" stays last.

There is one category list for money in and money out. Each category has "Show for:
Money out / Money in" ticks in its right-click menu (at least one stays ticked), so a
category can be offered for either kind of payment or both; both sides of a payment
between two accounts can then share one. The sidebar and the category menus list the
categories shown for that direction, plus any other one a payment already has (so the
amounts always add up). The starting categories begin on their usual side, your own on
the side you added them. Older saved choices with two lists keep their sides.
Right-click a category to rename it (its payments, colour and saved choices follow), give it a
colour, or delete it (moving its payments to another category first).

Filtering by category: click a category in the sidebar to show only its payments (click it
again for all); shift-click to add it to the filter or take it out. The filter row above the
payments (`CategoryFilter.vue`) shows "Category · is any of · …"; click its value, or
"Filter" when nothing is filtered, to tick categories on or off. `view.categories` holds the
list (empty: everything). Switching account, direction or Money in/out clears it.

Sorting suggestions (`SortSuggestions.vue`, logic in `src/lib/suggest.js`): a card above the
payments, shown only when there is something to suggest, for payments that need sorting in any
month or account. A name you sorted before gets the category you usually chose (not if you
mixed); a similar name (same shop word, e.g. "netto") needs two earlier payments that agree;
otherwise a list of well-known Danish and international shops is used, only for categories
you have and that are shown for that direction. Each row's category can be changed before
applying. Apply (or "Apply all") sorts them with undo; Skip saves a "shop→Category" key in
your choices so that suggestion never comes back.

Calculator: a drawer that pulls up from the bottom (`CalculatorDrawer.vue`, maths in
`src/lib/calculator.js`). It stays hidden until you open it with the header button or ⌘J
(Ctrl+J); hide it again the same way, with the bar's arrow or a click on the bar. Drag the bar to change its height (remembered). One calculation
per line, a little like Soulver: `+ - * / ^ ( ) x`, Danish numbers (`1.234,50`, `5k`),
`20% of`, `+ 10%`, `15% off`, `sum` (lines above, back to the last empty line), `prev`,
`goal = 50.000` to name a number; other words, `Label:` and `// comments` are ignored.
Type `@` (or use "+ Account or payment") to add any account balance or any payment in any
month as `@[Name]`; payments are `@[Name D Mon]` (the year is added for other years, `#2`
for a second one the same day), and the name alone works when only one payment has it.
While it is open, clicking a balance or a payment's amount on the page adds it to the end of
the current line. Click a result to copy it. The sheet is saved in this browser, per person
(storage key + `-calc`).

The numbers row and "Coming up" are hidden for now: `showExtras` in `src/LedgerApp.vue`.
Choices are saved per payment; they are not yet applied to payments that arrive later.

## Coming up
- **Scheduled**: items in `scheduled` (what a bank might report).
- **Expected**: once in each of the last three months, within 3 days, amounts within 20%.
  It assumes `asOf` is at or near a month end, and caps the day at the 28th.
  A real-data version needs a better rule, including weekends and mid-month dates.
- A scheduled item replaces an expected one with the same account, name, direction and month.
- Transfers between your accounts show only when viewing a single account.

## Real data (Enable Banking)
Set up once:
1. Register an application at enablebanking.com (sandbox while testing) with the
   redirect URL `http://localhost:8000/callback`.
2. Put the downloaded key in `config/` as `<application id>.pem` (the name it downloads
   with). `EB_KEY_FILE` and `EB_APP_ID` override this. Never commit it.
3. `npm run server`, `npm run dev`, open the app and pick your bank. In the sandbox, use
   "Mock ASPSP" (a made-up test bank) or a real bank's test version.

How it works: the app asks the backend for a login link, you approve access on the bank's
own site, the bank sends you to `/callback`, and the backend stores the session in
`config/session.json` (90 days, or less if the bank allows less). Data is fetched for the
current month and the 24 before (12, then 3, if the bank refuses that much), cached for 6 hours in `config/cache.json`;
"Get new payments" fetches again. Every booked payment is also saved in `config/history.json`,
so months the bank no longer gives stay in the app (`keepHistory` in `server/map.js`); for the
span just downloaded the bank's data wins. "Disconnect" deletes the history too. The backend listens on 127.0.0.1 only.

What the mapping does (`server/map.js`):
- Account ids are the IBAN (stable across reconnects); transaction ids are the bank's
  reference, or built from the details when there is none. Those built ids use the name as
  it was tidied before DK-NOTA texts were understood (`idName`), so they never change and
  saved choices keep matching. Improve `cleanName`, never `idName`.
- Accounts are named by product ("Grundkonto"), not the holder's name; repeats get the
  last 4 digits.
- Names are cleaned so repeat payments match: card prefixes, amounts, dates and long
  reference numbers are removed ("Visa køb 90.00 MURRES CAFE Den 04.06" -> "MURRES CAFE",
  "DK-NOTAC5191 365 VALBY" -> "365 VALBY").
- How a payment was made (Dankort, Visa/Dankort, Visa, Mastercard, MobilePay, Apple Pay, …)
  is read from the bank's text into `method`, shown under the payment and in its details,
  and searchable. The code after "DK-NOTA" is that payment's own reference, not a shop id.
- Logos come from card-logo.com (the `card-logo` MCP server in `.mcp.json`), saved as SVG:
  card and wallet logos in `src/assets/pay/`, service logos in `src/assets/brands/`
  (cut down to the symbol where the logo has one, so it fits the round picture).
  `src/lib/logos.js` says which file belongs to a method or a payment name; a payment
  without a logo keeps its letters, a method without one shows its name.
- Payments between your own accounts become transfers: by the other IBAN, by one of your
  account numbers in the text, or by an opposite amount on the same day when one side
  reads like a transfer and names no one else's account. Amount alone gave false matches.
- The available balance is preferred. Pending payments are included in the month.
- Amounts are rounded to øre. Everything is shown as kr, even if the bank reports another
  currency (the app says so). Banks give no scheduled payments here, so "Coming up" uses
  only the expected ones.
- Saved category choices for real data use their own storage key (`lebank-live-v1`).
  Storage keys keep the app's old name, lebank, so saved choices survived the rename.

Still to do: a mid-month rule for expected payments, weekends, more banks' quirks, and
production access at Enable Banking.

## Running on Netlify
The site at https://cashew-bank.netlify.app is built from GitHub (`netlify.toml`). The backend
runs there as a Netlify Function at `/api/*` (`netlify/functions/api.mjs`, same routes as the
local server via `server/core.js`). The bank connection and a 6-hour copy of the data are kept
in Netlify Blobs, or in Netlify Database once the site has one (see "The database" below). Because it is on the internet, people sign in with
[Netlify Identity](https://docs.netlify.com/security/secure-access-to-sites/identity/); the
local server has no sign-in.

Set these in Netlify → Site configuration → Environment variables (never in the repo):

| Name | Value |
|---|---|
| `EB_APP_ID` | the Enable Banking application id |
| `EB_PRIVATE_KEY` | the whole `.pem` file (or `EB_PRIVATE_KEY_BASE64`: the file in base64) |

Without them the function refuses to work and says what is missing. Then, at Enable
Banking, add the redirect URL `https://cashew-bank.netlify.app/api/callback`, and use
`https://cashew-bank.netlify.app/privacy.html` and `/terms.html` as the privacy and terms URLs.
POSTs are only accepted from the site itself, as JSON.

### The database (Netlify Database)
The backend is ready to keep its state in Netlify Database, a Postgres database run by
Netlify, in one table, `store_entries`, with one JSON value per key. **It is not switched on
yet:** the first try (13 Dec 2026) failed because Netlify answered "Forbidden" when the deploy
tried to create the database. Netlify Database needs a credit-based Netlify plan. Until it
exists, the backend uses Netlify Blobs as before.

To switch it on:
1. In Netlify → Data & Storage → Database, create the database (change plan if asked).
2. Move `server/db/migrations/` to `netlify/database/migrations/` and point `MIGRATIONS` in
   `server/db/migrate.js` there. Netlify applies the files in that folder on every deploy,
   before the deploy goes live, and a failing migration stops the deploy. While the folder
   exists, Netlify also tries to create the database on deploy, which is what failed.
3. Push. The function sees the database (`NETLIFY_DB_URL`) and uses it.

Add a table with a new numbered file (`0002_…sql`); never edit one that has already run.

Data in Netlify Blobs is copied into the database the first time it is read, and deleting
removes both copies. Once everyone has signed in after the move, the Blobs fallback can go
(`withFallback` in `netlify/functions/api.mjs`).

`npm run server` saves to files in `config/`. `netlify dev` starts a local database; apply
the migrations there with `netlify database migrations apply`.

### Swapping the database
The routes only see a store with `get`, `set` and `del` (`server/stores.js`). `server/db/` builds
that store on SQL:
- `index.js`: `sqlStore(driver)`, written in SQL that both Postgres and SQLite accept. A
  driver is `{ query(text, params) }` returning rows as objects, with `?` for each parameter.
- `netlify-database.js` is the driver for Netlify Database.
- `migrate.js` applies the migration files to a database Netlify does not manage.
- To move: write a driver for the new database, run `migrate(driver)` once, and pass
  `sqlStore(driver)` in `netlify/functions/api.mjs`. Copy the data over with the same
  `withFallback`, the new store first and the old one second. MySQL needs its own upsert
  in `sqlStore`.

### Sign-in (Netlify Identity)
Set up once, in Netlify → Project configuration → Identity:
1. Enable Identity.
2. Registration: **Invite only**. Anyone who can make an account can connect a bank through
   your Enable Banking application. (If you open it, the sign-in screen offers "Make an
   account" by itself.)
3. Identity → Invite users: invite yourself and anyone else. The email links to the site,
   where they choose a password. The emails (invite, confirm, password reset, email change)
   can be reworded under Identity → Emails.

Each person has their own bank connection and data; their categories, notes and colours are
kept apart in the browser too. A new person's data is kept under their Identity id.

Moving over from the old passwords: keep `APP_EMAIL` (and `APP_EMAIL_2`) set until each
person has signed in once with Identity using that email. Their first sign-in links them to
the data they already had (stored as `account-<identity id>`; an old account is only
ever taken over once). Then delete `APP_EMAIL`, `APP_EMAIL_2`, `APP_PASSWORD`,
`APP_PASSWORD_2` and `SESSION_SECRET` from Netlify; nothing reads the last three any more.

To try sign-in on your own computer, run the site with the Netlify CLI linked to the site
(`netlify dev`), which serves `/.netlify/identity`. `npm run server` has sign-in off.

### Swapping the sign-in service
Sign-in is built from adapters, so Netlify Identity can be replaced without touching the
routes or the screens:
- `server/auth/index.js` describes the backend adapter: `{ name, signIn, userOf(req) }`, where
  `userOf` gives `{ id, email, name, firstName, lastName, pictureUrl }` or null. `netlify-identity.js` is one;
  `noSignIn()` (the local server) is another.
- `src/auth/index.js` describes the browser adapter (sign in, make an account, reset the
  password, accept an invite, change name, email or password, follow email links) and lists
  the adapters by name. `/api/status` says which `provider` to load.
- To move: write both halves under a new name, use it in `netlify/functions/api.mjs`, and add
  it to `adapters` in `src/auth/index.js`. People's data is keyed by the service's user id, so
  link the old ids to the new ones (the `account-<id>` records in the store, as `accountOf` in
  `server/core.js` does for the old passwords).

`loadData()` (via the backend, or demo) gives:

    {
      asOf: 'YYYY-MM-DD',
      accounts:     [{ id, name, balance }],
      transactions: [{ id, date, account, name, amount, category, transferTo }],
      scheduled:    [{ date, account, name, amount, transferTo? }]
    }

Amounts are in DKK; money out is negative. `category` is `'Needs sorting'` if unknown
(`null` for transfers); `transferTo` is the other account's id for transfers only.

Never put private keys or tokens in the frontend: everything there is readable in the browser.

## Design credit
Styling adapted from ReUI (https://github.com/keenthemes/reui), MIT. The notice is in
`src/styles.css`. These are not ReUI's React components.
