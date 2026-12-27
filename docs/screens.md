# Screen map

Written before any UI code (N6). Phone first: every screen is designed for 360 px wide and also works on a laptop.

## One visual system

Defined once in `src/ui/styles.css` as CSS variables and used everywhere.

| Thing | Value |
| --- | --- |
| Font stack | `system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans", sans-serif` (no external fonts) |
| Type sizes | 14, 16 (body), 20, 28 px |
| Spacing scale | 4, 8, 12, 16, 24, 32 px |
| Colours | ink, muted, background, surface, line, accent (blue), positive (green), negative (red), warning (amber) |
| Touch targets | at least 44 px high |
| Contrast | text at least 4.5:1 (checked by `tests/unit/contrast.test.ts`) |

Rules that apply on every screen:

- Amounts use Indian digit grouping (₹12,34,567). Cards show lakh and crore (₹6.90 lakh).
- A loss is shown with a minus sign and the word "loss", a gain with the word "gain". Colour is extra, never the only signal.
- A missing price is shown as the words "No price", never as 0.
- Every control has a visible label and works with the keyboard. Focus is visible.
- Cell text is shown as plain text. It is never treated as HTML.
- In demo mode a banner on every screen says "Demo mode: made-up numbers".

## Navigation

A header with the app name and a "Menu" button. The menu lists the ten destinations below. On a laptop (900 px and wider) the menu is a fixed side list.

Addresses use the part after `#`, so a reload keeps the screen: `#/`, `#/holdings`, `#/accounts`, `#/entries`, `#/personal-loans`, `#/metals`, `#/real-estate`, `#/rates`, `#/checks`. A row opens at `#/holdings/hol000001`; a new row at `#/holdings/new`.

## Screens

| # | Screen | Address | Answers | Main action |
| --- | --- | --- | --- | --- |
| 1 | Dashboard | `#/` | "What is our net worth?" within 5 seconds | Refresh |
| 2 | Holdings | `#/holdings` | What stocks do we hold and how are they doing? | Add holding |
| 3 | Accounts | `#/accounts` | Which broker and fund accounts are there? | Add account |
| 4 | Bank and projections | `#/entries` | Bank balances, projections, bank loans | Add entry |
| 5 | Personal loans | `#/personal-loans` | Who owes whom? | Add personal loan |
| 6 | Metals | `#/metals` | Gold and silver items and their value | Add metal item |
| 7 | Real estate | `#/real-estate` | Properties and their value | Add property |
| 8 | Rates | `#/rates` | Today's gold, silver and dollar rates | Edit a rate |
| 9 | Data to check | `#/checks` | Which rows look wrong? | Open the row |
| 10 | Row form | `#/{tab}/{id}` or `#/{tab}/new` | Add or edit one row | Save |
| 11 | Sign-in error | served by the Worker | Why can I not get in? | Try again |

### 1. Dashboard

Top to bottom:

1. **Net worth today** (large) and **Net worth with projections** (large). These two come first (R1).
2. Assets against liabilities: two bars with amounts, then the line items of F6 and F7.
3. Allocation by asset class: chart with a text table (R4).
4. Loans outstanding: chart with a text table (R4).
5. Warnings, shown above the figures when present: Summary mismatch (R6, names each line), and a link "N rows to check" (R5).

States: loading (skeleton figures and the words "Loading from the Sheet"), error (what happened, Retry), empty (the Sheet has no rows: figures show ₹0 and a hint to add a row).

### 2 to 7. Data screens (one per data tab)

- Title and a count, then the main action button "Add …".
- Search box (label "Search"), sort control (label "Sort by", with a direction button).
- A "List / Charts" switch where the tab has charts (Holdings, Metals, Real estate, Bank and projections, Personal loans).
- The list: one card per row, with the name, two or three key facts and the main amount. Tapping a card opens the row form.
- Holdings cards show P&L with sign, the word gain or loss, and the price source (Live or Manual, or "No price").

States: loading, empty ("No holdings yet. Add the first one."), no search results ("Nothing matches …" with Clear search), error with Retry, saved (a "Saved" message after returning from the form).

### 8. Rates

Six rows: key, description, rate. Each of the five editable rates has an Edit button that turns the row into a one-field form with Save and Cancel. USDINR shows "Set by the Sheet" and has no Edit button.

### 9. Data to check

One card per F8 hit: what is wrong in plain words, the tab, and a link "Open row" to the row form. Empty state: "Nothing to check. All rows passed the six checks."

### 10. Row form

- Only the fields of C5 that are not calculated. Fixed lists are select boxes. Dates are date inputs limited to 1 Jan 1990 through today. Amounts are number inputs.
- Read-only facts from the Sheet are shown below the form for an existing row (for a holding: live quote, price used, value, P&L).
- Buttons: Save (main), Cancel, and Delete for an existing row. Delete asks once for confirmation. Deleting a property with history says how many history rows go with it.
- Errors: a summary at the top says what happened and what to do; each wrong field has its own message. A failed save keeps everything typed.
- "Changed by someone else. Reload and try again." appears with a Reload button; the typed values stay on screen until Reload is pressed.
- States: saving (button shows "Saving…", fields locked), saved (returns to the list with "Saved"), error (as above).

### 11. Sign-in error

Shown by the Worker instead of the app when the login is missing, invalid, or not one of the allowed addresses. It says what happened ("You are not signed in" or "This account is not allowed"), what to do next (sign in with an allowed Google account, or ask the owner), and has a "Try again" link. It holds no data. The same screen is shown inside the app if an /api call returns 401 or 403 (for example when the login expires).

## Fallback states (N10)

| Situation | What the user sees |
| --- | --- |
| Google Sheets unreachable on first load | Error state with Retry. No data, so no edit controls. |
| Google Sheets unreachable on refresh or save | The last loaded data stays with a banner "Could not reach Google Sheets. Showing data from HH:MM. Editing is off until a refresh works." Add, Save and Delete are disabled. Typed values stay. |
| No live price for a holding | Manual price is used and the row shows "Manual"; with no manual price either it shows "No price". |
| Login invalid or Access unreachable | Sign-in error screen. |
| Summary tab missing or changed | App works from its own totals and shows the Summary warning. |
