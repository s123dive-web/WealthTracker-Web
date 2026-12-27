# WealthTracker Web

A private web app for one family. It reads their wealth records from one Google Sheet, shows net worth and charts, and writes edits back to the same Sheet. The Sheet is the only database. English only. No AI is used anywhere in the product.

Status: see the table under "What is verified and what is not".

## How it is built

- One Cloudflare Worker serves the built app and the `/api` routes.
- React + Vite + TypeScript (strict).
- The Worker talks to the Google Sheets API with a service account. The browser never talks to Google.
- Cloudflare Access with Google sign-in sits in front of everything.

| Folder | Holds | Phase |
| --- | --- | --- |
| `src/money` | Pure money logic (F1 to F8) | P1 |
| `src/sheets` | Sheets adapter: `google` and `fixture` | P2 |
| `src/api` | Worker routes | P2, P3 |
| `src/ui` | React app | P3 onward |
| `tests` | Unit, API and browser tests | P1 onward |
| `scripts` | Verify helpers, including the secret scan | P1 |
| `docs` | Specification, sample data, setup steps, decisions, screens, trace table | all |

## Demo mode

Demo mode runs the whole app on `docs/sample-data.json` with no login and no Google. You need Node.js 22 or newer.

```
npm ci
npm run demo
```

Open `http://localhost:5173`. A banner says "Demo mode: made-up numbers". Edits are kept in memory and vanish when you stop the server.

Other commands:

| Command | What it does |
| --- | --- |
| `npm run verify` | Type check, lint, unit tests, API tests, build, browser tests at 360 px in demo mode, secret scan |
| `npm run build` | Builds the app into `dist/` |
| `npm run screenshots` | Re-creates the screenshots in `docs/screens` from demo mode |

The browser tests need Chromium: run `npx playwright install chromium` once.

## Sample data

`docs/sample-data.json` holds **made-up numbers and made-up names**. It is not real data. Every test, demo screen and screenshot in this repo uses it.

## What is verified and what is not

| Item | Status |
| --- | --- |
| Repo layout, `.gitignore`, `CLAUDE.md`, docs skeleton | pass (P0) |
| `docs/sample-data.json` is valid JSON and its answer-key totals add up | pass (P0, checked by script at commit time) |
| `npm run verify` | not verified: the command does not exist until P1 |
| Everything in S1 to S6, R1 to R7, F1 to F8, D1 to D5 | not verified: not built yet. See `docs/trace.md` |
| Platform facts V1 to V5 | not verified: to be checked in P2. See `docs/decisions.md` |

## Docs

- `docs/prompt.md`: the specification this app is built from.
- `docs/setup.md`: account steps for the owner (written in P3).
- `docs/decisions.md`: dated decisions with reasons and sources.
- `docs/screens.md`: screen map (written before any UI code).
- `docs/trace.md`: requirement, phase, proof, status.
- `docs/v2.md`: ideas that are out of scope for version 1.
