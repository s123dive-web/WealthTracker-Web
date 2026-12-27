# WealthTracker Web

A private web app for one family. It reads their wealth records from one Google Sheet, shows net worth and charts, and writes edits back to the same Sheet. The Sheet is the only database. English only. No AI is used anywhere in the product.

Status: see the table under "What is verified and what is not".

## How it is built

- One Cloudflare Worker serves the built app and the `/api` routes.
- React + Vite + TypeScript (strict).
- The Worker reaches the Sheet through a small bridge script inside the Sheet (`apps-script/Code.gs`), or through a Google Cloud service account. The browser never talks to Google.
- Cloudflare Access sits in front of everything and lets in two email addresses only.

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

The full table, with evidence for every requirement, is in `docs/final-report.md`. In short:

| Item | Status |
| --- | --- |
| `npm run verify` (type check, lint, 108 unit tests, 113 API tests, build, 53 browser tests at 360 px, secret scan) | pass |
| Money logic against the answer key in `docs/sample-data.json` | pass |
| Login check, write rules and conflict handling | pass in tests, against test keys and a stand-in for the Google Sheets API |
| Anything against the real Sheet, real Cloudflare Access or a real deploy | **not verified**. The owner does this with `docs/setup.md` (steps 6 to 8) |
| CPU time within the Cloudflare free limit | **not verified** until deployed |

## Docs

- `docs/prompt.md`: the specification this app is built from.
- `docs/setup.md`: account steps for the owner, click by click.
- `docs/final-report.md`: status and evidence for every requirement, open items, lessons.
- `docs/screens/`: screenshots at 360 px, made-up numbers.
- `docs/decisions.md`: dated decisions with reasons and sources.
- `docs/screens.md`: screen map (written before any UI code).
- `docs/trace.md`: requirement, phase, proof, status.
- `docs/v2.md`: ideas that are out of scope for version 1.
