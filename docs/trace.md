# Trace table

Status is one of: pass, fail, not verified.

| Requirement | Phase | Proof | Status |
| --- | --- | --- | --- |
| S1 | P3 | API tests, 4 cases, for /api and for the app page (`tests/api/access.test.ts`) | pass with test keys; not verified against real Cloudflare Access (owner, setup step 6) |
| S2 | P1 | verify scan (`scripts/scan-secrets.mjs`, `tests/unit/scan.test.ts`) | pass |
| S3, S4, S5, S6 | P2 | adapter and API tests (`tests/api/api.test.ts`, `tests/api/google.test.ts`) | pass on the fixture and on a fake Sheets API; not verified on the real Sheet |
| R1 | P3 | browser test (`tests/browser/dashboard.spec.ts`) | pass |
| R2 | P4 | browser tests, 7 screens: add, edit, delete, search, sort (`tests/browser/screens.spec.ts`) | pass in demo mode; not verified on the real Sheet (D3) |
| R3 | P2 | API test; D3 by owner | API test: pass. D3: not verified (owner) |
| R4, R5, R6 | P5 | browser and unit tests (`tests/browser/charts.spec.ts`, `tests/unit/charts.test.ts`, `tests/unit/checks.test.ts`, `tests/unit/calc.test.ts`) | pass |
| R7 | P3 | verify runs in demo mode (`vite.config.ts`, `tests/api/access.test.ts`) | pass |
| F1 to F8 | P1 | answer key and boundary tests (`tests/unit`) | pass |
| D1 | P7 | npm run verify passes (output in `docs/final-report.md`) | pass |
| D2 | P1 | fixture produces the answer key exactly (`tests/unit/answerKey.test.ts`) | pass |
| D3 | P7 | owner's manual check on the deployed app | not verified |
| D4 | P3 | every /api route returns 401 or 403 without a valid allowed login (`tests/api/access.test.ts`) | pass in tests; not verified on the deployed app (owner, setup step 6) |
| D5 | P6 | every screen checked at 360 px (`tests/browser/a11y.spec.ts`); 23 fixture screenshots in `docs/screens` | pass |
