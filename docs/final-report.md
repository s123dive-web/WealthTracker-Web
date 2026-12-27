# Final report

Date: 27 Dec 2026. All fixture names and numbers are made-up (`docs/sample-data.json`).

**Read this first.** Everything marked "pass" was run on the build machine, against made-up data, test login keys and a stand-in for the Google Sheets API. Nothing has been run against the real Sheet, real Cloudflare Access or a real deploy: the engineer had no access to them. Those items are marked "not verified" and are the owner's steps 6 to 8 in `docs/setup.md`.

## Change after this report was first written

On 27 Dec 2026 the owner chose to avoid the Google Cloud console. Sheet access now goes through a bridge script inside the Sheet (`apps-script/Code.gs`); see `docs/setup.md` and `docs/decisions.md`. The Sheet-access tests run on both routes. The script itself runs only on Google's servers and is **not verified**: it has never been executed. Open item 3 below now applies to the Apps Script steps.

## Verify result (D1)

`npm run verify`, last run 27 Dec 2026:

```
=== verify summary ===
pass           type check
pass           lint
pass           unit tests                          108 tests, 9 files
pass           API tests (fixture adapter)         113 tests, 3 files
pass           build
pass           browser tests (360 px, demo mode)   53 tests
pass           S2 secret scan                      80 files, 0 hits

VERIFY PASSED
```

The test counts are copied from the same run's output.

## Every requirement

| Item | Status | Evidence |
| --- | --- | --- |
| S1 Only allowed emails can load the app or call /api | pass in tests; **not verified** on real Cloudflare Access | `tests/api/access.test.ts`: no token 401, bad token 401 (10 kinds), wrong email 403, allowed email 200, for `/api/data`, `/` and an app file. Missing settings or unreachable keys refuse everyone |
| S2 No secret, Sheet ID, real name or real amount in the repo | pass | `scripts/scan-secrets.mjs` in verify; `tests/unit/scan.test.ts`. The two first names in the prompt copy were replaced by placeholders |
| S3 Never writes a (calc) column, Summary or USDINR | pass on the stand-in; **not verified** on the real Sheet | `tests/api/google.test.ts` (the stand-in records any write to a protected cell: none), `tests/api/api.test.ts` |
| S4 User text is text only | pass on the stand-in and in the browser; **not verified** on the real Sheet | `tests/api/google.test.ts` (values starting =, +, -, @ are written as text), `tests/browser/screens.spec.ts` (a script tag is shown as text) |
| S5 Never overwrites a newer edit | pass on the stand-in and in the browser; **not verified** on the real Sheet | `tests/api/api.test.ts`, `tests/browser/screens.spec.ts` ("Changed by someone else"). Setup step 7D is the real check |
| S6 Every write validated on the Worker | pass | `tests/unit/schema.test.ts`, `tests/api/api.test.ts` (types, lists, date range, sizes, unknown fields, 10 KB body) |
| R1 Dashboard, two net-worth figures first | pass | `tests/browser/dashboard.spec.ts` |
| R2 Seven screens: list, search, sort, add, edit, delete | pass in demo mode; **not verified** on the real Sheet | `tests/browser/screens.spec.ts` |
| R3 An edit reaches the Sheet and the totals | API test pass; D3 **not verified** | `tests/api/api.test.ts`; owner's check in setup step 7 |
| R4 Charts with text tables | pass | `tests/browser/charts.spec.ts`, `tests/unit/charts.test.ts` |
| R5 Data to check | pass | `tests/unit/checks.test.ts`, `tests/unit/answerKey.test.ts`, `tests/browser/charts.spec.ts` |
| R6 Summary warning above ₹1 | pass | `tests/unit/calc.test.ts`, `tests/browser/charts.spec.ts` (₹2 off warns and names the line; ₹1 off does not) |
| R7 Demo mode | pass | verify's browser tests run in it; `tests/api/access.test.ts` |
| F1 to F8 Money rules | pass | `tests/unit/answerKey.test.ts`, `calc.test.ts`, `checks.test.ts` |
| D1 verify passes | pass | above |
| D2 Fixture gives the answer key exactly | pass | `tests/unit/answerKey.test.ts` |
| D3 Edit goes both ways on the deployed app | **not verified** (owner) | steps in `docs/setup.md` step 7 |
| D4 Every /api route refuses without a valid allowed login | pass in tests; **not verified** on the deployed app | `tests/api/access.test.ts` (10 routes, three kinds of bad login each); setup step 6.3 |
| D5 Every screen works at 360 px, screenshots | pass | `tests/browser/a11y.spec.ts` (17 addresses, plus long names and large amounts); `docs/screens/` (23 pictures) |

Platform checks (C4): V1, V2 and V4 verified from documentation; **V3 (RS256 within the free CPU limit) is not verified** and can only be checked after deploy (setup step 8); V5 accepted as a risk.

## Open items for the owner

1. **Deploy and do setup steps 1 to 8.** Until then S1, S3 to S5, R2, R3, D3, D4 and V3 stay "not verified" against the real services.
2. **Summary tab labels are an assumption.** The specification does not give the label text of the Summary tab. The app looks for the 14 labels listed in setup step 2.5. A label it cannot find shows as a warning on the dashboard and breaks nothing. Tell the engineer the real labels if they differ.
3. **Google Cloud steps in `docs/setup.md` were written from memory**, not checked against the console on the day. The Cloudflare steps were checked against its docs.
4. **Names in the prompt copy.** The two family first names in the specification were replaced by placeholders in `docs/prompt.md`, because S2 forbids real names in a public repo. This departs from "copy verbatim".
5. **Commit author details.** The repo's commit history carries the author name and address that git was configured with. This was left as it was; changing it would mean rewriting history.
6. **Property History has no screen.** The API can write it (and a property delete removes its rows), but the specification lists seven screens and this is not one. Edit it in the Sheet. Noted in `docs/v2.md`.
7. **A small gap remains in S5.** The Worker re-reads the row and then writes. An edit made in the Sheet in the fraction of a second between the two could be overwritten. The Sheets API offers no "write only if unchanged". For two users this is very unlikely; it is not zero.
8. **Preview URLs.** Turn Cloudflare Access on for Preview URLs too, or turn Preview URLs off (setup step 5.5).
9. **Negative day-gain amounts** are allowed (a day's loss). Every other amount must be zero or more. The specification's "0 to 99,99,99,99,999" was read as not applying to day gain; say if that is wrong.

## What changed from the plan

- Run mode: the owner replaced "stop after every phase" with "do not stop, decide alone". Every decision taken alone is in `docs/decisions.md`.
- TypeScript 6.0 instead of the newest major, because the lint tooling does not support the newest yet.
- No JWT or chart library: both are short enough to write against WebCrypto and SVG, which keeps third-party code out of the login path and off the page.

## Lessons for the owner's project guidance

1. **"Copy verbatim" met "no real names".** The prompt held two real first names and also said to copy it into a public repo verbatim. Put placeholders in the prompt itself, or say which rule wins.
2. **The scan rule matched its own text.** N2's list of scan patterns contains the patterns. Say up front that the specification's own rule line is exempt, or the scan fails on the file that defines it.
3. **The Summary tab's labels were not given.** R6 compares against the tab but C5 lists only data tabs. Add the Summary tab's exact layout (label column, value column, label text) to the column list.
4. **Required fields were not marked.** C5 gives types and lists but not which fields may be empty. A "required" mark per column would remove a guess.
5. **Where charts live was not said.** R4 lists seven charts but not their screens, and "holdings by owner" does not say which amount. One line per chart (screen, amount) would settle it.
6. **Property History is writable but has no screen.** N4 talks about deleting its rows; R2 does not list it. Say whether it is in or out.
7. **A gated run needs a fallback for an absent owner.** The run mode was changed mid-way to "do not stop". A line such as "if I do not answer within X, decide, record it and continue" would cover both cases from the start.
8. **Say what "verified" can mean without access.** The engineer had no Cloudflare or Google account. Proofs that need them (S1, D3, D4, V3) should be marked "owner verifies" in the trace table from the start, as D3 already was.
9. **Amount ranges need the sign rule per column.** "0 to 99,99,99,99,999" cannot hold for day gain or for a P&L.
10. **Give the test date rule.** The fixture says "today is 2026-12-27". State that tests must fix the clock to the fixture's date, so "future date" checks do not depend on the day they run.
11. **Demo mode and the login rule pull against each other.** R7 wants no login; S1 wants no way in without one. The prompt should say that demo mode must be impossible to combine with real secrets (this build refuses to start in that case).
12. **Environment limits belong in the prompt.** Pinning the browser-test tool to the build machine's browser, and the blocked network hosts, cost time. A line on the build environment helps.
