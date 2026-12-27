# WealthTracker Web: rules for anyone (human or AI) working in this repo

The full specification is `docs/prompt.md`. The four rule sets below are copied from it (N1 to N4) and apply to every change. If this file and `docs/prompt.md` disagree, stop and ask the owner.

Run mode is gated: finish one phase, run `npm run verify`, report, then stop and wait for "proceed".

## N1. Order of precedence when rules clash

Safety (S1 to S6, N2), then correctness (C6, N4, N5), then scope (N9), then polish (N6). If a clash remains, stop and ask.

## N2. Privacy and secrets

- The repo github.com/s123dive-web/wealthtracker-web is public.
- Secrets live only in Cloudflare settings and a git-ignored .dev.vars file: GOOGLE_SERVICE_ACCOUNT_JSON, SHEET_ID, ALLOWED_EMAILS, ACCESS_TEAM_DOMAIN, ACCESS_AUD.
- Scan patterns for S2: "private_key", "BEGIN PRIVATE KEY", a Google Sheet ID (the long token after /spreadsheets/d/), any email address outside docs/setup.md placeholders.
- No analytics, no third-party scripts, no external fonts.
- Logs hold route, status and duration only. No amounts, names or emails.
- The browser keeps data in memory only: no localStorage, IndexedDB or service-worker cache of Sheet data.

## N3. Accuracy rules

- Report every item as pass, fail or not verified. A guess is never reported as a result.
- Check current official docs before using any library or platform feature; note the version and date in docs/decisions.md.
- Fixture numbers are made-up; label them so in the README and screenshots.
- Never invent a Sheet column, a limit or an API field. If it is not in C5 or the docs, ask.

## N4. Writing to the Sheet

- Find the row by ID. Never accept a row number from the browser.
- Before update or delete, re-read the row. If any field differs from what the browser loaded, refuse with "Changed by someone else. Reload and try again."
- New ID: 9 characters, lowercase letters and digits, first character a letter, unique within the tab. The browser creates it, so a retried create cannot make a duplicate: if the ID already exists with the same values, return success.
- Set Last updated to today's date in Asia/Kolkata on create and update.
- Store dates as real dates and numbers as real numbers.
- A new Holdings row also gets this formula in "Live quote", with the Price symbol column letter and row number filled in: =IF(Q{row}="","",IFERROR(GOOGLEFINANCE(Q{row},"price"),""))
- Delete removes the whole sheet row. Deleting an account that still has holdings is refused. Deleting a property also deletes its Property History rows after one confirmation.
- On HTTP 429 or 5xx from Google: retry after 1 s, 2 s, 4 s, then fail with a clear message. Updates and deletes are safe to retry because of the re-read.

## Owner's change of 27 Dec 2026: Sheet access without Google Cloud

The owner chose to avoid the Google Cloud console. The Worker now reaches the Sheet through a bridge script inside the Sheet (`apps-script/Code.gs`). This adds two secrets to the N2 list: BRIDGE_URL and BRIDGE_SECRET. They follow the same rule: Cloudflare settings and .dev.vars only. The S2 scan also looks for a deployed Apps Script address. The service-account route still works. See `docs/decisions.md`.

## Working conventions

- Modules import one way only: `src/money` <- `src/sheets` <- `src/api`. `src/ui` imports `money` and calls `/api`.
- Strict TypeScript, no `any`. Errors are handled at the API boundary and the UI boundary.
- Commit after every working step. Push after every phase. Nothing is pushed while verify fails.
- Record every platform or library decision in `docs/decisions.md` (date, decision, reason, source).
- Update `docs/trace.md` when a requirement's status changes.
- New ideas go in `docs/v2.md`, not into the build (N9).
