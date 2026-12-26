# alienle

A daily gravity puzzle. Place planets, suns and black holes to bend the ship's path home.
Three new legs every day, the same for everyone, and one launch per leg.

## Run it locally

Needs Node.js 20 or newer.

```bash
npm install
npm run dev
```

Open the address Vite prints (usually http://localhost:5173).
To try it on your phone on the same Wi-Fi, run `npm run dev -- --host` and open the "Network" address on your phone.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Local dev server with hot reload |
| `npm run build` | Type-checks, then builds the static site into `dist/` |
| `npm run preview` | Serves the production build locally |
| `npm test` | Checks that daily levels are solvable and identical for everyone |
| `npm run typecheck` | TypeScript only |

## Deploy to Vercel

The site is fully static (no server), so Vercel just builds and hosts it.

1. Push this folder to a GitHub repository.
2. In Vercel, choose **Add New → Project** and import the repository.
3. Vercel detects Vite from `vercel.json`. Keep the defaults and click **Deploy**.

Every push to the main branch redeploys automatically; pull requests get preview URLs.

Or from the command line: `npx vercel` (preview) and `npx vercel --prod` (production).

## How it works

- **Daily levels** are generated in the browser from the date (`src/levels.ts`), using a seeded random number generator (`src/rng.ts`). Everyone gets the same three legs without a server.
- **Every level is checked** before it's used: the straight flight must miss home, and between 1 and 7 of 240 random placements must land. That keeps levels solvable and roughly equally hard.
- **Physics** (`src/physics.ts`) uses only basic arithmetic and square roots so results match on every device.
- **Scoring:** up to 200 points for getting home and up to 300 for flying through gravity rings, 500 per leg.
- **Tutorial:** first-time visitors get three short guided flights (`tutorialParts` in `src/levels.ts`). The ? button replays it.
- **Progress, streaks and settings** are saved in the player's browser (`localStorage`). There are no accounts and no backend.

## Project layout

```
index.html        page markup
src/main.ts       entry point (fonts, styles, start)
src/game.ts       game loop, input, panels and results
src/physics.ts    gravity, flight simulation, scoring
src/levels.ts     daily level generation and checking
src/render.ts     canvas drawing
src/audio.ts      sound effects
src/storage.ts    saved progress and dates
src/config.ts     tuning constants and text
src/style.css     styles
tests/            level and date tests
```

## Tuning

Most knobs live in `src/config.ts`: preview length (`PREVIEW_FRACTION`), launch speed, points split, and object sizes.
If you change level generation, bump `LEVEL_VERSION` in `src/storage.ts` so players' cached levels are regenerated.
