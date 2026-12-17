# cashew landing page

A static waitlist page in Danish, in `public/landing/`: `index.html`, its styles in `landing.css`, and the images in `assets/`. It has no build step and no dependencies apart from Google Fonts. It is the front page: with `npm run dev` it is at http://localhost:5173/ and the app is at http://localhost:5173/login (its paths start with `/landing/`, so opening the file directly shows no images or styles).

The first design lives on the canvas at https://claude.ai/artifact/9D1dAKqN77ZVG4K4ckmGHR (15 Dec 2026). The page was polished here on 17 Dec 2026 (styles moved to `landing.css`, new screenshot grid, a second sign-up form at the bottom), so it no longer matches the canvas.

## Before going live

- **The waitlist forms save to the backend** (17 Dec 2026): `POST /api/waitlist`, into Supabase's `waitlist` table once `npm run db:migrate` has added it (migration 0004), with an email to you per new sign-up once `RESEND_API_KEY` and `NOTIFY_EMAIL` are set in Netlify. See README, "The waitlist".
- **No placeholders left (17 Dec 2026).** The price answer says "free in beta, you'll hear in good time"; the bank answer says PSD2 covers most Danish banks and we check yours before your place is ready; the footer says it is run privately by Lasse Bruntse (as the privacy policy does) and links the contact address from there. Change these once there is a price, a confirmed bank list or a company.
- **Retake the screenshots in `assets/screen-*.jpg|webp` once the app is in Danish.** They come from the app's demo data.

## Images

- `warp-band.jpg` and `mark.png` are stills of the app's warp shader (`src/lib/warpShader.js`) in the brand colours (`BRAND_WARP` in `src/lib/warp.js`).
- `screen-*` are cropped screenshots of the app running on demo data.

## Deploying

It is the front page at `/`, and the app is at `/login` (rules in `netlify.toml`; the same in
`npm run dev` and `npm run preview` through `vite.config.js`). Vite copies `public/landing/` into
`dist/` as it is. The old address `/landing/` sends you to `/`. It still asks search engines to leave
it out (a robots meta tag and an `X-Robots-Tag` header); take both out when it goes live.

The page sends some visitors on to `/login` before it shows (the script at the top of `<head>`):
- **Links in sign-in emails** (confirm, invite, password reset) come to `/` with a token after `#`,
  so they are passed on to `/login`, where the app reads them.
- **Someone signed in in this browser.** The app sets `lebank-signed-in` in localStorage while you are
  signed in (not with demo data) and removes it at sign-in or demo (`src/App.vue`). `/?forside`
  shows the landing page anyway.

The bank sends you back to `/login?connected=1` (or `?connect_error=…`) via `/api/callback`.

## Later: the app at app.<domain>

Not possible on `cashew-bank.netlify.app` (a netlify.app address can't have its own subdomains), so
this waits for a domain of our own. What it needs then:
- Add `app.<domain>` as a domain alias of the same Netlify site, and host rules in `netlify.toml`:
  `https://app.<domain>/*` → `/index.html` (200), and `https://<domain>/login` → `https://app.<domain>/` (301).
- The backend uses Netlify's `URL` as the app's address: for the callback return (`backToApp` in
  `server/core.js`) and the origin check on POSTs. Both must become `https://app.<domain>`, and the
  callback URL must be registered again at Enable Banking.
- localStorage is per address: the signed-in marker would need a cookie on `.<domain>` instead, and
  choices saved only in the browser (visits on Latest) start over on the new address once.
- Netlify Identity's email links and site URL must point at the app's address.
