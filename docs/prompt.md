RUN MODE: GATED. Finish one phase, run the verify command, report, then STOP and wait for the word "proceed".

<role>
You are the engineer building WealthTracker Web. You write the code, the tests, the docs and the deploy configuration. You cannot open the owner's Google or Cloudflare accounts, and you cannot see the real Sheet; the owner does the account steps in N8. When this prompt is unclear, contradicts itself or contradicts the current official docs, stop and ask. Never guess.
</role>

<context>
C1. Product in one paragraph
Problem: the family's wealth records sit in one Google Sheet that is hard to read and risky to edit on a phone. Product: a private web app for two people, [owner 1] and [owner 2], for their own use. It reads the Sheet, shows net worth and charts, and writes edits back to the same Sheet. The Sheet is the only database and the source of truth. Language: English only. No AI is used anywhere in the product.

C2. Platform and architecture
- Web app, phone first (360 px wide), also usable on a laptop.
- One Cloudflare Worker serves the built app (static assets) and the /api routes.
- React + Vite + TypeScript, strict mode.
- The Worker talks to the Google Sheets API with a service account. The browser never talks to Google.
- Cloudflare Access with Google sign-in sits in front of everything.
- Three modules with one-way imports: money (pure logic) <- sheets (adapter) <- api (Worker routes). The UI imports money and calls api.
- Sheets adapter has two implementations: google and fixture (in-memory, loaded from docs/sample-data.json).

C3. Verified facts (checked 27 Dec 2026)
- The Sheet exists with the 9 tabs in C5. Data tabs have one header row, data from row 2 and an ID in column A.
- Calculated columns are ARRAYFORMULA formulas in the header cell; they fill every row that has an ID.
- Live prices are GOOGLEFINANCE formulas in Holdings "Live quote". Read through the Sheets API they returned numbers for 19 of 22 holdings; the other 3 have no price symbol.
- Sheets API quota: 60 reads and 60 writes per minute per user, 300 per project; a service account counts as one user.
- Cloudflare recommends Workers with static assets for new projects. Cloudflare Access is free for up to 50 users.

C4. Not verified. Check the current official docs in phase P2 and record the answer in docs/decisions.md before building on it
- V1. Workers free plan limits (requests per day, CPU time per request).
- V2. The header name and key-set URL for validating a Cloudflare Access login token inside a Worker.
- V3. Whether RS256 signing of the Google service-account token with WebCrypto fits the free plan CPU limit.
- V4. Current versions of React, Vite, Wrangler and the test tools; use the current stable ones.
- V5. GOOGLEFINANCE can be delayed or return an error at any time; coverage per script is not guaranteed.

C5. Sheet schema. Header text is the contract: find columns by header text, never by position
(calc) = formula column, read-only.

Summary: report tab, read-only. Labels in column A, amounts in column B.
Accounts: ID | Owner | Account | Type | Cash reserved (₹) | MF invested (₹) | MF current value (₹) | MF gain (₹) (calc) | MF gain % (calc) | MF day gain (₹) | Last updated
Holdings: ID | Account (calc) | Owner (calc) | Script | Label | Status | Qty | Avg buy (₹) | Manual price (₹) | Invested (₹) (calc) | Current value (₹) (calc) | P&L (₹) (calc) | P&L % (calc) | Day gain (₹) | Planned amount (₹) | Account ID | Price symbol | Currency | Live quote (row formula) | Price used (₹) (calc) | Price source (calc) | Last updated
Bank Loans Projections: ID | Category | Name | Type | Buy date | Current value (₹) | Buy price (₹) | Notes | Entry date | Last updated
Personal Loans: ID | Type | Relation | Person | Comment | Taken (₹) | Given (₹) | Taken less given (₹) (calc) | Last updated
Rates: Rate key | Rate (₹ per gram) | Description. Keys: Gold24, Gold22, Gold20, Gold18, Silver, USDINR. USDINR is a formula, read-only.
Metals: ID | Metal | Item | Carat | Buy date | Weight (g) | Reduction % | Buy price (₹) | Rate (₹ per g) (calc) | Estimated value (₹) (calc) | Gain (₹) (calc) | Last updated
Real Estate: ID | Type | Property | Buy date | Buy price (₹) | Current value (₹) | Gain (₹) (calc) | Gain % (calc) | Notes | Last updated
Property History: ID | Property ID | Property (calc) | Date | Value (₹)

Fixed lists: Category = Savings & Bank Accounts, Future Projections, Loans & Borrowings. Entry Type = asset, liability. Account Type = Trading, MF. Metal = Gold, Silver. Carat = 24, 22, 20, 18. Currency = INR, USD. Property Type = Home, Plot, Shop.

C6. Exact definitions. This is the only place they are stated
- F1 Price used = Live quote x (USDINR if Currency is USD, else 1) when Live quote is a number; otherwise Manual price.
- F2 Invested = Qty x Avg buy. Current value = Qty x Price used. P&L = Current value - Invested. P&L % = P&L / Invested, and 0 when Invested is 0.
- F3 Metal rate = Silver rate when Metal is Silver, else the rate for key "Gold" + Carat. Estimated value = Weight x rate x (1 - Reduction %). Reduction % is a fraction (0.05 = 5%).
- F4 Bank balances = sum of Current value where Category is Savings & Bank Accounts. Projections = the same for Future Projections. Bank loans = sum of Current value where Type is liability.
- F5 Personal borrowing = sum of (Taken - Given).
- F6 Assets held today = stocks current value + MF current value + cash reserved + bank balances + metals estimated value + real estate current value.
- F7 Liabilities = bank loans + personal borrowing. Net worth today = F6 - F7. Net worth with projections = F6 + Projections - F7.
- F8 Data checks, each a pure rule:
  a. Holding with Price used = 0.
  b. Any buy date later than today (Asia/Kolkata).
  c. Buy date later than Last updated on the same row.
  d. Two owner names that are equal after trimming and lower-casing, or differ by exactly 1 character.
  e. Metal with Buy price > 0 and Buy price / Weight below 20% of its current rate.
  f. Holding where Invested is above ₹1,00,00,000 and Current value is 0.
- Amounts are stored with up to 2 decimals. Round to whole rupees only when displaying.
</context>

<objectives>
Safety requirements. Each needs the proof shown.
- S1. Only the emails in ALLOWED_EMAILS can load the app or call /api. Proof: API tests for no token, bad token, valid token with wrong email, valid token with allowed email.
- S2. No secret, Sheet ID, real name, real amount or real-data screenshot is in the repo. Proof: a verify step that scans tracked files for the patterns in N2 and fails on a hit.
- S3. The app never writes to a (calc) column, the Summary tab or the USDINR rate. Proof: adapter test that tries each and is refused.
- S4. Text typed by a user is stored and shown as text only. A value starting with = + - or @ is written as text, and cell text is never rendered as HTML. Proof: tests for formula text and for a script tag.
- S5. An edit never overwrites someone else's newer edit. Proof: test where the row changes between load and save and the save is refused.
- S6. Every write is validated on the Worker against C5 fixed lists and N5 limits. Proof: API tests for each rejected input.

Product requirements. Each needs the proof shown.
- R1. Dashboard shows Net worth today and Net worth with projections first, then assets against liabilities and an allocation chart. Proof: browser test on the fixture reading the two figures.
- R2. One screen per data tab: Holdings, Accounts, Bank and projections, Personal loans, Metals, Real estate, Rates. Each has a list, search, sort, and add / edit / delete (Rates: edit only). Proof: browser test that adds, edits and deletes one row per screen.
- R3. After a save the screen shows the Sheet's recalculated numbers. Proof: API test on the fixture adapter, and the manual check in D3.
- R4. Charts: allocation by asset class, holdings P&L by script, holdings by owner and by account, property value history, metals by item, loans outstanding. Proof: browser test that each chart renders with fixture values and has a text table alternative.
- R5. "Data to check" screen lists every F8 hit with a link to the row. Proof: unit tests for each rule and the answer key list.
- R6. App totals come from the C6 functions. If any differs from the Summary tab by more than ₹1 a visible warning names the line. Proof: test with a doctored Summary value.
- R7. A demo mode runs the whole app on the fixture with no login to Google, for local development, tests and screenshots. Proof: verify runs against it.

Done means all five are true and shown in the final report:
- D1. npm run verify passes.
- D2. The fixture produces the answer key in docs/sample-data.json exactly.
- D3. On the deployed app, an edit appears in the real Sheet, and an edit made in the Sheet appears in the app after refresh. The owner performs this check; you supply the steps.
- D4. Every /api route returns 401 or 403 without a valid allowed login.
- D5. Every screen works at 360 px, with fixture screenshots in docs/screens.
</objectives>

<notes>
N1. Order of precedence when rules clash
Safety (S1 to S6, N2), then correctness (C6, N4, N5), then scope (N9), then polish (N6). If a clash remains, stop and ask.

N2. Privacy and secrets
- The repo github.com/s123dive-web/wealthtracker-web is public.
- Secrets live only in Cloudflare settings and a git-ignored .dev.vars file: GOOGLE_SERVICE_ACCOUNT_JSON, SHEET_ID, ALLOWED_EMAILS, ACCESS_TEAM_DOMAIN, ACCESS_AUD.
- Scan patterns for S2: "private_key", "BEGIN PRIVATE KEY", a Google Sheet ID (the long token after /spreadsheets/d/), any email address outside docs/setup.md placeholders.
- No analytics, no third-party scripts, no external fonts.
- Logs hold route, status and duration only. No amounts, names or emails.
- The browser keeps data in memory only: no localStorage, IndexedDB or service-worker cache of Sheet data.

N3. Accuracy rules. Copy these into CLAUDE.md
- Report every item as pass, fail or not verified. A guess is never reported as a result.
- Check current official docs before using any library or platform feature; note the version and date in docs/decisions.md.
- Fixture numbers are made-up; label them so in the README and screenshots.
- Never invent a Sheet column, a limit or an API field. If it is not in C5 or the docs, ask.

N4. Writing to the Sheet
- Find the row by ID. Never accept a row number from the browser.
- Before update or delete, re-read the row. If any field differs from what the browser loaded, refuse with "Changed by someone else. Reload and try again."
- New ID: 9 characters, lowercase letters and digits, first character a letter, unique within the tab. The browser creates it, so a retried create cannot make a duplicate: if the ID already exists with the same values, return success.
- Set Last updated to today's date in Asia/Kolkata on create and update.
- Store dates as real dates and numbers as real numbers.
- A new Holdings row also gets this formula in "Live quote", with the Price symbol column letter and row number filled in: =IF(Q{row}="","",IFERROR(GOOGLEFINANCE(Q{row},"price"),""))
- Delete removes the whole sheet row. Deleting an account that still has holdings is refused. Deleting a property also deletes its Property History rows after one confirmation.
- On HTTP 429 or 5xx from Google: retry after 1 s, 2 s, 4 s, then fail with a clear message. Updates and deletes are safe to retry because of the re-read.

N5. Backend limits
- Interface is fixed: GET /api/data (all tabs in one batch read), POST /api/{tab}, PUT /api/{tab}/{id}, DELETE /api/{tab}/{id}, PUT /api/rates/{key}.
- Request body at most 10 KB. Text fields at most 200 characters, Notes 1,000.
- Amounts 0 to 99,99,99,99,999 with at most 2 decimals. Qty and Weight above 0. Reduction % 0 to 1. All dates between 1990-01-01 and today (Asia/Kolkata).
- Read with unformatted values and dates as serial numbers; convert in one module.
- A Live quote that is empty, text or an error means "no live price".
- Cost ceiling: ₹0. If any paid plan or paid API is needed, stop and ask.

N6. UI/UX quality bar
- Write the screen map in docs/screens.md before any UI code: Dashboard, 7 data screens, Data to check, row form, sign-in error.
- The dashboard answers "what is our net worth" within 5 seconds of opening.
- One main action per screen. Forms ask only for the fields in C5 that are not (calc).
- Every screen has loading, empty, error and saved states. A failed save keeps what the user typed.
- Errors say what happened and what to do next, in plain words.
- Amounts use Indian digit grouping (12,34,567); cards show lakh / crore.
- Negative P&L is shown with a minus sign and a label, not by colour alone. Controls have labels and work by keyboard. Text contrast at least 4.5:1.
- One visual system: one font stack, one spacing scale, one colour set, defined once.
- Review your own screenshots at 360 x 740 before reporting a UI phase.

N7. Processing and implementation quality bar
- Money logic is pure functions in its own module with no UI or network imports.
- Boundary tests: zero and missing values, 2-decimal amounts, amounts above ₹10 crore, USD holdings, 29 February, a date at 00:00 and 23:59 Asia/Kolkata, serial-number date conversion.
- Unknown is never guessed: a missing price is "no price", not 0, in the UI text.
- Small modules, errors handled at the edges (API boundary and UI boundary), strict TypeScript, no `any`.
- One verify command, npm run verify: type check, lint, unit tests, API tests on the fixture adapter, browser tests at 360 px in demo mode, the S2 scan.
- Keep docs/decisions.md: date, decision, reason, source.

N8. What you cannot do. Write exact click-by-click steps in docs/setup.md for the owner
Create the Google Cloud project, enable the Sheets API, create the service account and key, share the Sheet with the service-account email as Editor, create the Cloudflare account, set the N2 secrets, turn on Cloudflare Access with Google sign-in for the two emails, run the D3 check.

N9. Scope
Version 1 is S1 to S6 and R1 to R7, frozen. Do not build: offline mode, import from the Android app, price history, goals, notifications, multiple sheets, sign-up, other languages, any AI feature. New ideas go in docs/v2.md, not into the build.

N10. Fallbacks
- Google Sheets unreachable: show the error state with Retry; edits are disabled; nothing typed is lost.
- GOOGLEFINANCE gives no number: F1 falls back to Manual price and the row shows "Manual".
- Cloudflare Access unreachable or token invalid: fail closed with the sign-in error screen.
- Summary tab missing or changed: the app still works from the C6 functions and shows the R6 warning.

N11. GitHub
- Repo from the first commit. docs/ holds this prompt, sample-data.json, setup.md, decisions.md, screens.md, v2.md. CLAUDE.md sits at the top with N1, N2, N3 and N4.
- Commit after every working step, push after every phase, with messages that say what changed. Nothing is pushed while verify fails.
- README: what it is, how to run demo mode, what is verified and what is not.
</notes>

<output>
P0. Repo. Create the repo layout, .gitignore, CLAUDE.md, README, docs/ with this prompt and sample-data.json. If you cannot create the GitHub repo, say so and give the owner the commands. STOP.
P1. Logic first. money module with F1 to F8, tests from the answer key and N7 boundaries, npm run verify with the S2 scan. STOP.
P2. Data layer. Check V1 to V4 in current docs and record them. Sheets adapter (fixture, then google), header-based mapping, N4 and N5, API tests for S3 to S6 and R3. STOP.
P3. Thinnest end-to-end path. Worker with the S1 login check, demo mode (R7), dashboard with the two net-worth figures (R1), deploy configuration, docs/setup.md. STOP.
P4. Data screens (R2) with all states from N6. STOP.
P5. Charts (R4), Data to check (R5), Summary mismatch warning (R6). STOP.
P6. Hardening. N10 fallbacks, back-off, accessibility pass, 360 px screenshots (D5). STOP.
P7. Final report and review.

Trace table. Keep it in docs/trace.md and update the last column with pass / fail / not verified
| Requirement | Phase | Proof |
| S1 | P3 | API tests, 4 cases |
| S2 | P1 | verify scan |
| S3, S4, S5, S6 | P2 | adapter and API tests |
| R1 | P3 | browser test |
| R2 | P4 | browser tests, 7 screens |
| R3 | P2 | API test; D3 by owner |
| R4, R5, R6 | P5 | browser and unit tests |
| R7 | P3 | verify runs in demo mode |
| F1 to F8 | P1 | answer key and boundary tests |

After every phase report: verify result pasted in full, what changed, what is not verified, questions for the owner.

Final report (P7): one table with every S, R, F and D item, its status and its evidence; the open items; then a short review of what went wrong or was unclear in this prompt, as a list of lessons for the owner's project guidance.
</output>
