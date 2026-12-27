# Decisions

Format: date, decision, reason, source. Dates are Asia/Kolkata.

| Date | Decision | Reason | Source |
| --- | --- | --- | --- |
| 2026-12-27 | The copy of the specification in `docs/prompt.md` has the two family first names replaced by `[owner 1]` and `[owner 2]`. Nothing else is changed. | S2 says no real name is in the repo, the repo is public (N2), and N11 says docs/ holds the prompt. N1 puts safety first. | docs/prompt.md S2, N1, N2, N11 |
| 2026-12-27 | The S2 scan (to be built in P1) must skip the pattern words where they are quoted on the single N2 rule line in `docs/prompt.md` and `CLAUDE.md`. Every other line of those files is still scanned. | N2 names the scan strings literally; N11 requires N2 to be copied into both files, so a plain scan would always fail. | docs/prompt.md N2, N11 |
| 2026-12-27 | The owner authorised continuing through all phases without stopping, taking decisions alone, and pushing to `main`. | Owner may be offline. Every decision taken alone is listed in this file. | Owner message, 27 Dec 2026 |
| 2026-12-27 | TypeScript 6.0.x, not 7.x. | typescript-eslint 8.77 supports TypeScript below 6.1 only (its peer dependency range). | `npm view typescript-eslint peerDependencies`, 27 Dec 2026 |
| 2026-12-27 | MF gain % and real-estate Gain % are 0 when the invested amount or buy price is 0. | C6 states this rule for holdings P&L % only; the same rule is applied so no division by zero is shown. Matches the answer key. | docs/prompt.md C6 F2; docs/sample-data.json |
| 2026-12-27 | A USD holding with a live quote but no USDINR rate is treated as "no live price" and falls back to Manual price. | F1 needs USDINR to convert; an unknown is never guessed (N7). | docs/prompt.md C6 F1, N7 |
| 2026-12-27 | F8d compares the owner names in the Accounts tab; "differ by exactly 1 character" means one inserted, removed or replaced character after trimming and lower-casing. | Holdings Owner is a calc column copied from Accounts, so Accounts is the only place owners are typed. | docs/prompt.md C5, C6 F8 |
| 2026-12-27 | F8b and F8c apply to the three tabs that have a Buy date: Bank Loans Projections, Metals, Real Estate. | C5 lists Buy date in these tabs only. | docs/prompt.md C5 |
| 2026-12-27 | Summary tab lines are matched to the C6 totals by label text (case, spacing, punctuation and "(₹)" ignored). The expected labels are the 14 in `TOTAL_LINES` in `src/money/calc.ts`. **Not verified against the real Sheet**: C5 does not list the Summary labels. A label that is not found shows as a "missing" warning, never as a guessed number. | R6 needs a mapping and the specification gives none. The owner should compare the labels with the real Summary tab and edit `TOTAL_LINES` if they differ. | docs/prompt.md C5, R6, N10 |

## Open checks (C4). To be done in P2, not verified yet

| ID | Question | Answer | Source and date |
| --- | --- | --- | --- |
| V1 | Workers free plan limits (requests per day, CPU time per request) | not verified | |
| V2 | Header name and key-set URL for validating a Cloudflare Access login token in a Worker | not verified | |
| V3 | Does RS256 signing of the service-account token with WebCrypto fit the free plan CPU limit | not verified | |
| V4 | Current stable versions of React, Vite, Wrangler and the test tools | not verified | |
| V5 | GOOGLEFINANCE can be delayed or error at any time | accepted as a risk; handled by F1 and N10 | docs/prompt.md C4 |
