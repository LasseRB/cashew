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
    src/composables/            useLedger (state), useStoredChoices, useChoicesSync, useToast
    src/components/             one file per part of the screen
    src/styles.css              ReUI-inspired styling
    public/landing/             the landing page, the front page at / (Danish, static; notes in docs/landing.md).
                                The app itself is at /login

Category choices, lists and order, and the colours you give accounts and categories, are
saved in your browser (localStorage). With real data they are also kept on the server, so all
your devices show the same; see "Choices on every device" below.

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

Bills (`BillsView.vue`, `src/lib/bills.js`, the fourth tab): bills you pay regularly and bills you add
yourself, in three parts: "Needs a look" (late), "Coming up" (due within 31 days), "Paid recently" and "Further
ahead" (due later; dates outside this year show the year). Each bill is a ticket with a
torn-off stub for its amount and where it stands (late, due soon, due, scheduled, paid). Its actions
(I paid it, Update from the bill, Not a bill …) are in its ⋯ menu, which right-clicking the ticket also opens.
Clicking a ticket opens its side panel: the bill, the payments it was found from (click one for its details),
and its actions as up to three footer buttons, with the rest behind ⋯
(the shared menu, ColorMenu.vue) (bills you added that
were paid in the last 45 days). Regular bills are found in your payments: the same name from the same
account once every 1, 3, 6 or 12 months (3, 3, 2 and 2 payments in a row), within 5 days of the same
day and with the biggest amount at most 1.5 times the smallest. More than one a month, a move between
your accounts, or the categories Groceries, Eating out, Fun and Shopping rule a payee out. The next one
is due an interval after the last; a payment the bank has planned within 10 days of that shows as
Scheduled. Regular bills are judged by the newest day of your bank's data: 3 days past due is late,
and one late by more than an interval (40 days for monthly ones) has most likely stopped and is left
out. Up to two newer payments that break the pattern (a settlement, a new price) each pay one
round and the pattern stays, so a utility's settlement for a different amount clears it. A late
round is also paid by a payment from 15 days before its due date to a name sharing a distinctive
word (BS HOFOR A/S and HOFOR). Bank words ("Forretning:", "Dankort-nota"), numbers and words found in
three or more payee names don't count, so "Forretning: Dropbox" and "Forretning: SP WESTWING" stay apart. Water, heat, power and gas companies, and bills whose amounts moved
more than 10%, show "≈" and "the next one may differ": their real amount and date are on the bill.
"Update from the bill" takes the bill's amount and pay-by date for that round (`billFixes`,
"account|name|round", where the round is our guessed due date); it then counts as paid by a payment
of that amount under any name, and is kept even when long overdue. "Use our guess" undoes it.
"Stopped (cancelled or ended)" hides one you no longer pay (`billsStopped`, "account|name" → the
newest day of your bank's data then); only later payments count, so it comes back once you pay it regularly
again. "Not a bill" hides one for good (`notBills`). Both are listed under "Hidden bills" with Show again; "I paid it" on a late one moves it to the next round
(`billsHandled`, "account|name|round"). Bills you add (company, amount, pay-by date, optionally the
account and a note; `bills`, by id) count from today. One is paid when a payment of the same amount
(within 1 kr) shows up from 30 days before you added it (or its due date) up to 90 days after the due
date; one naming the company wins, then one from the account you chose, then the closest to the due
date, and each payment pays one bill. "Not this payment" makes it look for another; "I paid it" marks
it paid by hand. Bills you added with no account show on every account. The Bills tab shows how many
are late on any account (a dot on phones). We'd like these to fill in from your digital post one day,
but a personal app can't read it: only approved mailbox providers such as mit.dk and e-Boks can, and
its messages carry no amount or due date anyway (only a title, PDFs and sometimes a pay link).

Budget (`BudgetView.vue`, `src/lib/budget.js`, after Statistics): your year as one table. Months up to
today are real payments; months to come are your plan (in italics). One budget for all accounts: on one
account each row is the plan times that account's share of the category over your usual year, and rows
with nothing on that account are left out. A year with no budget offers "Make a budget from my last 12
months" (each category's usual month, rounded to 50 kr) or an empty one. The switch next to the years swaps between
the two later (it replaces the plan and the months you typed, with Undo). Categories sit under headlines
you rename by clicking, drag between with the grip, fold, and add with "+ New headline"; a headline with no
categories is typed in like a spreadsheet (a plan a month, and any month typed over it). "Plan a month"
fills the months to come; type in a month to change only that one. Saving is moves to your savings
accounts. Payments every 3, 6 or 12 months are found as on the Bills tab and shown under their category
as suggestions: Add puts them in the plan (and out of the usual month, so they are not counted twice),
✕ says no. "+ Add an expected payment" adds a one-off. Money in is your real income (your usual income
for months to come); Going out includes moves to your other accounts on one account. The two sums at
the end of each row can be changed. "Download as" gives CSV (semicolons, for Danish Excel), Excel
(`src/lib/sheet.js` writes the .xlsx itself) or PDF (the print dialog). Right-click a payment to leave
it out of the budget. Kept in your choices: `budget` (by key, see the top of budget.js) and `budgetSkip`.

Subscriptions (`SubscriptionsView.vue`, `src/lib/subscriptions.js`): the other half of the "Bills &
subscriptions" tab, picked with the Bills / Subscriptions switch at its top (`view.billsPart`; phones
show the tab as "Bills"). A regular bill is a subscription when it is in a category whose name
says subscriptions ("Subscriptions", "Abonnementer") or goes to a known service (`KINDS`: film and
TV, music and books, phone and internet, apps and software, news, fitness, games). Payments to
such a service, or in that category, that aren't regular bills (in "Fun", say, or on a day that
moves) are "Maybe subscriptions" when their median gap is about 1, 3, 6 or 12 months, there is at
most one a month, and the last one is not overdue by more than about a month; you say Yes or No.
Subscriptions are grouped by kind with what each kind costs a month (a yearly one counts a
twelfth), plus a total a month and a year, and a new price shows the old one. Other regular bills
are folded under "Other regular payments", each with "It's a subscription". Your answers are kept in
your choices (`subscriptions`, "account|name" → 'yes' or 'no'); a yes with no clear pattern (in-app
purchases) counts what you paid on average a month over the last year.

Payee pictures (`PicturePicker.vue`, `src/lib/pictures.js`): click the round picture at the top of a
payment's details to open the picture window. Search about 3,500 logos from Dashboard Icons
(dashboardicons.com, Apache-2.0; `src/lib/iconSearch.js` suggests some from the payment's name), pick one
of the app's own logos, upload your own picture (a person, a shop), use the letters, or go back to our
guess. It shows by every payment with that name (lower case, spaces tidied). Uploads and found logos are
made into a 96px square WebP, PNG or JPEG of at most 7000 characters (`shrinkImage.js`), so one fits in a
single choice and syncs like the rest (`pictures`, name → { logo } | { icon, image } | { image } | { letters }).
While the window is open, logo thumbnails load from jsDelivr; once chosen, nothing more is fetched.
The searchable list is `src/data/dashboard-icons.json`, loaded only when the window opens; `npm run icons`
brings it up to date. Without a choice, `brandLogo` in `src/lib/logos.js` guesses from the name (Prime Video
shows Amazon's mark). The app's own logos are in `src/assets/brands/` (from card-logo.com); `BRAND_CHOICES`
lists them.

Shop logos from Logo.dev (`src/lib/logoDev.js`, only when `VITE_LOGO_DEV_KEY` is set at build): a payee
with no choice and no logo of our own asks img.logo.dev for one, by the web address in the bank's text
(NETFLIX.COM) or else the first two words of the name without card words and numbers ("NETTO 1234 KBH" asks
for "netto kbh"). Only shops are looked up: payees paid by card, wallet or Betalingsservice (`shopPayees`),
or with a web address; MobilePay and transfers are often to people. With `fallback=404` an unknown shop
shows its letters. The picture window also shows Logo.dev's logo for what you type (a name or web address)
and a guess before you type; picking it keeps `{ site, image }` like a Dashboard Icons logo (only `{ site }`
if the browser may not read the image). Settings, App settings, "Find shop logos" turns the guesses off
(`shopLogos`, on by default). The free plan wants a visible "Logos provided by Logo.dev" link on a public
page: it is in the landing page footer and the picture window; the privacy policy says what Logo.dev sees.

Saved (`SavedView.vue`, the fifth tab): payments to come back to, for example one to ask the shop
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
you type, are shared with your other devices like your sorting, and are found by the search box. J and K step through the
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
a Theme switch (light, dark, or the same as your device; `theme` in `lebank-app-settings`, put on
`<html data-theme>` before the app shows, which styles.css reads), and Your account, Bank connection, App settings and Sign out (Leave the demo with demo data). Locally sign-in is off,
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

Your money over time (`BalanceChart.vue`, `src/lib/balance.js`): at the top of Statistics, under the
review banner. Banks only give today's balance, so each day's balance is counted back from it, minus the
payments after that day; the line starts at the first payment we have. "Over time" shows 1M, 3M, 6M, 1Y,
2Y (those the payments reach back to) and All, with a dashed line where the period started. "This month vs
last" puts the month picked in the header next to the month before, both from the 1st, the earlier one
toned down; while the month is still going, it guesses the month's end from how the rest of last month went.
Point at the chart (or drag on a phone, or use the arrow keys) for any day and its biggest payments. Up is
green, down is amber. Its numbers sit in a column on the right (under the chart on narrow screens). "Hide chart"
folds it to one line with today's balance; that is kept in this browser (`balanceFolded` in `lebank-app-settings`). The design mockup is `docs/mockups/money-over-time.html`.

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
Press the dot before a category (or right-click it) to rename it (its payments, colour and saved choices follow), give it a
colour, or delete it (moving its payments to another category first).

Filtering by category: click a category in the sidebar to show only its payments (click it
again for all); shift-click to add it to the filter or take it out. The filter row above the
payments (`CategoryFilter.vue`) shows "Category", "is any of" and the chosen categories side by side; click its value, or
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
- Banks don't list the cards on an account, so `src/lib/cards.js` reads them from card and
  wallet payments: each account gets `cards` (method, last digits, how often, last used).
  Payments without digits join the one numbered card they fit on that account; a Visa/Dankort
  takes in "Dankort" (shops at home) and "Visa" (abroad, online) payments. The account page
  shows them under "About this account" with the bank's details; Settings → Bank connection
  lists every card with the account it takes money from; the switcher shows the logos.
  Most Danish banks (Arbejdernes Landsbank included) show no card number at all, so you can
  type a card's last four digits there; they are kept as the `cardDigits` choice
  ("account|method" → digits) and sync like your other choices. Wallets get no field.
  Connections made before details were kept ask the bank's details endpoint once.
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
in Supabase, or in Netlify Blobs until a database is set (see "The database" below). Because it is on the internet, people sign in with
[Netlify Identity](https://docs.netlify.com/security/secure-access-to-sites/identity/); the
local server has no sign-in.

Set these in Netlify → Site configuration → Environment variables (never in the repo):

| Name | Value |
|---|---|
| `EB_APP_ID` | the Enable Banking application id |
| `EB_PRIVATE_KEY` | the whole `.pem` file (or `EB_PRIVATE_KEY_BASE64`: the file in base64) |
| `RESEND_API_KEY` | optional: an API key from [Resend](https://resend.com), for an email per waitlist sign-up |
| `NOTIFY_EMAIL` | optional: where that email goes (with Resend's test sender, the email your Resend account was made with) |
| `NOTIFY_FROM` | optional: the sender, once a domain of your own is verified at Resend |
| `OWNER_EMAILS` | optional: the sign-in emails of who runs cashew (comma between them): they see everyone's notes on the app. Without it, `NOTIFY_EMAIL` |
| `VITE_LOGO_DEV_KEY` | optional: the *publishable* key (`pk_...`) from [Logo.dev](https://www.logo.dev), for shop logos. Read when the app is built, so redeploy after setting it. It ends up in the browser, which Logo.dev allows for `pk_` keys; limit it to the site's domain in Logo.dev's dashboard. Never the secret `sk_` key |

Without them the function refuses to work and says what is missing. Then, at Enable
Banking, add the redirect URL `https://cashew-bank.netlify.app/api/callback`, and use
`https://cashew-bank.netlify.app/privacy.html` and `/terms.html` as the privacy and terms URLs.
POSTs are only accepted from the site itself, as JSON.

### Notes on the app
Settings → App settings → "Notes on the app" (`notesOn` in `lebank-app-settings`) adds "Add a
note here" to the right-click menu (`FeedbackLayer.vue`, `src/lib/annotate.js`), a little like
comments in Vercel's toolbar: right-click anything and write what should change. On things with
their own right-click menu (payments, categories, accounts, bills) it is the last item of that menu
(`extra` in `useColorMenu.js`); anywhere else a menu with just that item opens. Fields and links keep
the browser's own menu. Phones without right-click (iPhone) can't add notes yet.
Each open note shows as a pin with the writer's initial where it was left (found again by the element
pointed at, or by the spot if that element is gone); the button in the bottom right corner lists every
note, with Show (goes to the page and points at the pin), Done, Open again and Delete. The writer and the
owners can reply on a note (a question back, an answer), in the list or on its pin; replies are kept with
the note (`replies`, `POST /api/feedback/reply`). At login a message says who replied, and the list marks
notes with something new.

The backend (`server/feedback.js`, `/api/feedback`) keeps the notes in the `feedback` table
(migration 0005, not yet run on Supabase) or under the `feedback` key in the store. The owners
(`OWNER_EMAILS`, else `NOTIFY_EMAIL`; locally everyone) see everyone's notes; others see only their
own. Only the writer and the owners can mark a note done or delete it. An owner sees the notes button
whenever there are open notes, even with the setting off, and at login a message says who left new
ones (kept in `<storage key>-notes-seen` once you open the list).

Once a day (`netlify/functions/feedback-digest.mjs`, a Netlify scheduled function at 07:00 UTC) the
notes and replies left since the last email by anyone but the owners go to `NOTIFY_EMAIL` through Resend, each
with a link (`/login?note=<id>`) that opens it. No new notes, no email; without `RESEND_API_KEY` and
`NOTIFY_EMAIL`, nothing is sent.

### The waitlist
The forms on the landing page post to `POST /api/waitlist` (`server/waitlist.js`), which anyone
may use, signed in or not. Each email is kept once: in the `waitlist` table (migration 0004,
one row per email with the time it signed up, row level security like `store_entries`), or
without a database under the `waitlist` key in the store. A hidden `website` field catches bots.
For a new email the backend also sends an email to `NOTIFY_EMAIL` through an email adapter
(`server/notify.js`, Resend for now); without `RESEND_API_KEY` it sends nothing. If the email
fails, the sign-up is kept all the same. To see the list: the `waitlist` table in Supabase's
Table Editor.

### The database (Supabase)
The backend keeps its state in Supabase's Postgres, in one table, `store_entries`, with one
JSON value per key. Only the backend connects, with the database's connection string. The
browser never talks to Supabase, and the publishable key is not used. Row level security is
on with no policies (migration 0002), so Supabase's public API cannot read the table.

To switch it on:
1. In Supabase → Connect, copy the **Transaction pooler** connection string (port 6543) and
   fill in the database password. Put it in `.env.local` as `SUPABASE_DB_URL`.
2. `npm run db:migrate` creates the tables. Run it again whenever a file is added to
   `server/db/migrations/` (`0003_…sql`; never edit one that has already run).
3. In Netlify → Environment variables, set `SUPABASE_DB_URL` to the same value, then redeploy.

Without `SUPABASE_DB_URL` the backend uses Netlify Blobs, as before. The connection is always
encrypted and checked against Supabase's root certificate, which is in
`server/db/supabase-ca.js` (valid until April 2031). Should Supabase change it, download the new
one from Project Settings → Database → SSL Configuration and replace that file, or set it as
`SUPABASE_DB_CA` (PEM or base64).

`withFallback` copies data from Netlify Blobs into the database the first time it is read,
and deleting removes both copies. Once everyone has signed in after the move, the Blobs
fallback can go.

`npm run server` saves to files in `config/`.

#### Netlify Database (not used)
A driver for Netlify Database is ready too. The first try (13 Dec 2026) failed: Netlify
answered "Forbidden" when a deploy tried to create the database, probably because it needs a
credit-based plan. Any deploy with `@netlify/database` installed tries to create one. To use
it: create the database in Netlify → Data & Storage → Database, `npm install @netlify/database`,
copy `server/db/migrations/` to `netlify/database/migrations/` (Netlify applies them on each
deploy), and in `storage()` in `netlify/setup.mjs` use
`withFallback(sqlStore(postgresDriver(getDatabase().pool)), blobs)`.

### Choices on every device
Your choices (`useStoredChoices.js`: categories and their order, how payments are sorted,
notes, account names, colours, dismissed suggestions, saved payments, goals, the statistics
layout) are kept in the browser and, with real data, on the server too
(`useChoicesSync.js`, `GET`/`POST /api/choices`). Demo data never leaves the browser.

- Each choice is its own entry (`src/lib/choiceEntries.js`): one payment's category, one
  note, one colour. A change sends only the entries it touched, so two devices only clash
  when both change the very same thing (the later one wins).
- On opening, the app loads the server's choices. The first time a browser that already had
  choices syncs, the ones the server lacks are added (the server's win where both have one;
  the category list keeps categories from both). A new browser with only the starting
  choices sends nothing until you change something. Coming back to the app loads again.
- Changes are sent a moment after you make them, in batches under the 10 kB request limit,
  and again every 30 seconds if sending failed.
- On the server they live in the `choices` table, one row per entry (migration 0003, with
  row level security like `store_entries`), or without a database under one `choices` key
  per person in the store. They stay when the bank is disconnected.

### Swapping the database
The routes only see a store with `get`, `set` and `del` (`server/stores.js`). `server/db/` builds
that store on SQL:
- `index.js`: `sqlStore(driver)`, written in SQL that both Postgres and SQLite accept. A
  driver is `{ query(text, params) }` returning rows as objects, with `?` for each parameter.
- `postgres.js` is the driver for Postgres. It takes any `pg`-style pool, Netlify Database's
  included, so it needs no database package itself.
- `supabase.js` opens that pool for Supabase from `SUPABASE_DB_URL`.
- `migrate.js` applies the migration files to a database Netlify does not manage.
- To move: write a driver for the new database, run `migrate(driver)` once, and use
  `sqlStore(driver)`, `sqlChoices(driver)`, `sqlWaitlist(driver)` and `sqlFeedback(driver)` in `storage()` in `netlify/setup.mjs`. Copy the data over with the
  same `withFallback`, the new store first and the old one second. MySQL needs its own upsert
  in `sqlStore`.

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
      accounts:     [{ id, name, balance, number?, info? }],
      transactions: [{ id, date, account, name, amount, category, transferTo, method?, card? }],
      scheduled:    [{ date, account, name, amount, transferTo? }]
    }

`info` is what the bank says about the account, where it says it: `{ type, product, currency,
use, creditLimit, about }` (see `accountInfo` in `server/map.js`). `card` is a card's last four
digits when the bank's text shows a masked card number.

Amounts are in DKK; money out is negative. `category` is `'Needs sorting'` if unknown
(`null` for transfers); `transferTo` is the other account's id for transfers only.

Never put private keys or tokens in the frontend: everything there is readable in the browser.

## Design credit
Styling adapted from ReUI (https://github.com/keenthemes/reui), MIT. The notice is in
`src/styles.css`. These are not ReUI's React components.
