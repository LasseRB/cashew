# cashew landing page

A static waitlist page in Danish, in `public/landing/`: `index.html` plus the images in `assets/`. It has no build step and no dependencies apart from Google Fonts. With `npm run dev` it is at http://localhost:5173/landing/ (its image paths start with `/landing/`, so opening the file directly shows no images).

The design lives on the canvas at https://claude.ai/artifact/9D1dAKqN77ZVG4K4ckmGHR. This folder is an export of it from 15 Dec 2026.

## Before going live

- **The waitlist form saves nothing yet.** It only swaps in the thank-you text. Hook it up in the `<script>` at the bottom of `index.html`. For example, add `data-netlify="true"` and `name="venteliste"` to the form for Netlify Forms, or post to your own `/api` endpoint.
- **Fill in the placeholders:** `[PRIS]`, `[BANKLISTE]`, `[CVR-NUMMER]` and `[KONTAKT-EMAIL]`.
- **Retake the screenshots in `assets/screen-*.jpg|webp` once the app is in Danish.** They come from the app's demo data.

## Images

- `warp-band.jpg` and `mark.png` are stills of the app's warp shader (`src/lib/warpShader.js`) in the brand colours (`BRAND_WARP` in `src/lib/warp.js`).
- `screen-*` are cropped screenshots of the app running on demo data.

## Deploying

It is served with the app at `/landing/` (it lives in `public/landing/`, which Vite copies into
`dist/` as it is). Nothing links to it and it asks search engines to leave it out (a robots meta
tag and an `X-Robots-Tag` header in `netlify.toml`), so only people with the link find it. Paths
to images start with `/landing/assets/`, apart from the app's own `/assets/`.
