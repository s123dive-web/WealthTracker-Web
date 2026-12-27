# Setup steps for the owner

These are the steps the engineer cannot do (N8). Do them in order. Allow about 45 minutes.

**Honest note on accuracy.** The Cloudflare steps were written from the Cloudflare docs as read on 27 Dec 2026. The Google Cloud steps were written from memory of the console and were **not verified** against it on that date. Menu names move; if a name differs, look for the closest match and tell the engineer so this file can be corrected.

**Cost.** Every step below uses a free plan. If any screen asks for a card or a paid plan, stop and ask.

**Never** paste a key, the Sheet ID or a real email address into the repo, an issue or a chat. They go only into Cloudflare's secret settings.

You will collect five values. Keep them in a private note until step 4:

| Name | What it is | You get it in |
| --- | --- | --- |
| `GOOGLE_SERVICE_ACCOUNT_JSON` | Contents of the key file | Step 1 |
| `SHEET_ID` | The long token in the Sheet's address | Step 2 |
| `ALLOWED_EMAILS` | The two Google addresses, comma separated | You know these |
| `ACCESS_TEAM_DOMAIN` | Like `yourteam.cloudflareaccess.com` | Step 5 |
| `ACCESS_AUD` | The Access application's AUD tag | Step 5 |

---

## Step 1. Google Cloud: project, Sheets API, service account, key

1. Open `https://console.cloud.google.com/` and sign in with the Google account that owns the Sheet.
2. At the top, select the project picker, then **New project**. Name it `wealthtracker`. Select **Create**. Wait, then select the new project in the picker.
3. Open the menu (three lines, top left) > **APIs & Services** > **Library**. Search for `Google Sheets API`. Open it. Select **Enable**.
4. Open the menu > **IAM & Admin** > **Service accounts**. Select **Create service account**.
   - Name: `wealthtracker`. Select **Create and continue**.
   - Skip the two optional steps (no roles are needed). Select **Done**.
5. In the list, note the service account's address. It looks like `wealthtracker@your-project-id.iam.gserviceaccount.com`. You need it in step 2.
6. Select that service account > **Keys** tab > **Add key** > **Create new key** > **JSON** > **Create**. A `.json` file downloads.
7. Open the file in a plain text editor. Its whole contents are the value of `GOOGLE_SERVICE_ACCOUNT_JSON`. Keep the file private. Delete it from Downloads after step 4.

## Step 2. Share the Sheet with the service account

1. Open the wealth Sheet in Google Sheets.
2. Select **Share**. Paste the service account's address from step 1.5. Set the role to **Editor**. Untick "Notify people". Select **Share**.
3. Look at the Sheet's address bar. It reads `https://docs.google.com/spreadsheets/d/` followed by a long token, then `/edit`. That long token is `SHEET_ID`.
4. Check the tab names are exactly: `Summary`, `Accounts`, `Holdings`, `Bank Loans Projections`, `Personal Loans`, `Rates`, `Metals`, `Real Estate`, `Property History`.
5. Check the Summary tab's labels in column A. The app looks for these 14 labels (capital letters, spaces and "(₹)" do not matter). A label it cannot find shows as a warning on the dashboard; nothing breaks.

   Stocks current value, MF current value, Cash reserved, Bank balances, Metals estimated value, Real estate current value, Assets held today, Projections, Assets with projections, Bank loans, Personal borrowing, Liabilities, Net worth today, Net worth with projections.

   If your labels differ, either rename them in the Sheet or tell the engineer the exact labels.

## Step 3. Cloudflare account and first deploy

You need a computer with Node.js 22 or newer and git.

1. Create a free account at `https://dash.cloudflare.com/sign-up`. Confirm your email.
2. On your computer, in a terminal:

   ```
   git clone https://github.com/s123dive-web/wealthtracker-web.git
   cd wealthtracker-web
   npm ci
   npx wrangler login
   ```

   A browser window opens. Select **Allow**.
3. Build and deploy:

   ```
   npm run build
   npx wrangler deploy
   ```

   The last lines show the app's address, like `https://wealthtracker-web.your-subdomain.workers.dev`. Note it.
4. Open that address. You should see **"The app is not set up yet"**. That is correct: the app refuses everyone until sign-in is set up. If you see anything else, stop and ask.

## Step 4. Set the first three secrets

In the same terminal, run each line. Each asks you to paste the value; paste it and press Enter. Nothing is shown on screen or saved in the repo.

```
npx wrangler secret put GOOGLE_SERVICE_ACCOUNT_JSON
npx wrangler secret put SHEET_ID
npx wrangler secret put ALLOWED_EMAILS
```

- `GOOGLE_SERVICE_ACCOUNT_JSON`: paste the whole contents of the key file from step 1.7.
- `ALLOWED_EMAILS`: the two addresses with a comma between them, like `you@example.com, partner@example.com` (use the real ones).

Do **not** set `DEMO_MODE` on the deployed app. Demo mode has no login. (If it is ever set together with `SHEET_ID`, the app refuses to run.)

## Step 5. Turn on Cloudflare Access with Google sign-in

1. In the Cloudflare dashboard, go to **Workers & Pages**. Select the Worker `wealthtracker-web`.
2. Go to **Settings** > **Domains & Routes**.
3. Next to the `workers.dev` address, select **Enable Cloudflare Access**. If asked to set up Zero Trust, choose a team name (any short name) and the **Free** plan.
4. A box appears showing two values. Copy both to your private note:
   - the **AUD tag** (a long string of letters and digits) is `ACCESS_AUD`
   - the **team domain** (like `https://yourteam.cloudflareaccess.com`) is `ACCESS_TEAM_DOMAIN`
5. Also turn Access on for **Preview URLs** in the same place, or turn Preview URLs off. Otherwise old versions of the app stay reachable at other addresses. (The app still checks the login itself, so they would show the sign-in error, not data.)
6. Select **Manage Cloudflare Access**. In the policy, set the rule to **Emails** and enter exactly your two Google addresses. Remove any wider rule (such as "everyone" or a whole email domain). Save.
7. Add Google as the sign-in method: go to **Zero Trust** > **Integrations** > **Identity providers** > **Add new identity provider** > **Google**. Follow the on-screen steps. They send you to Google Cloud to create an "OAuth client"; when asked for the "Authorized redirect URI" enter `https://yourteam.cloudflareaccess.com/cdn-cgi/access/callback` with your own team name. Paste the Client ID and Client secret back into Cloudflare and save.
   - Without this step Access signs people in with a one-time code sent by email. That also works and is also limited to your two addresses.
8. Set the last two secrets in the terminal:

   ```
   npx wrangler secret put ACCESS_TEAM_DOMAIN
   npx wrangler secret put ACCESS_AUD
   ```

## Step 6. First sign-in

1. Open the app's address in a private browser window. Cloudflare asks you to sign in. Use one of the two allowed Google accounts.
2. You should see the dashboard with your real net worth and **no** "Demo mode" banner.
3. Sign-in check (D4). In a second private window, try a Google account that is **not** allowed. You must be refused by Cloudflare. Then open `https://<your app address>/api/data` in a window where you are not signed in at all: you must get a sign-in page or an error, never data.

If the dashboard shows a message instead of numbers, it says what to do. The common ones:

| Message | Fix |
| --- | --- |
| The app is not allowed to open the Sheet | Step 2.2: share the Sheet with the service account as Editor |
| The Sheet was not found | `SHEET_ID` is wrong. Run `npx wrangler secret put SHEET_ID` again |
| The Sheet tab "X" has no column "Y" | The header text in the Sheet differs from the specification. Fix the header or ask the engineer |
| Google refused the app's sign-in | `GOOGLE_SERVICE_ACCOUNT_JSON` is incomplete. Paste the whole file again |
| The app is not set up yet | A secret from step 4 or 5 is missing |

## Step 7. The D3 check (an edit goes both ways)

Do this once on the deployed app. It proves the app and the real Sheet agree. Before you start, in Google Sheets use **File** > **Version history** > **Name current version** and call it `before D3 check`, so you can go back.

**A. App to Sheet**

1. In the app open **Menu** > **Rates**. Note the Silver rate. Select **Edit** next to Silver, add 1 to the rate, select **Save**. The app shows "Saved".
2. Open the Sheet's **Rates** tab. The Silver rate must show the new number. The **USDINR** cell must still hold its formula.
3. In the app, the dashboard's Metals line must have changed if you hold silver.
4. Put the Silver rate back the same way.

**B. Sheet to app**

1. In the Sheet's **Bank Loans Projections** tab, change one **Current value (₹)** by 100.
2. In the app, open the **Dashboard** and select **Refresh**. Net worth must change by 100 (up for an asset, down for a liability).
3. Change the value back in the Sheet. Refresh the app.

**C. Add and delete a row**

1. In the app open **Menu** > **Personal loans** > **Add personal loan**. Person: `D3 test`. Taken: `1`. Save.
2. In the Sheet's **Personal Loans** tab a new last row must show `D3 test`, with a 9-character ID in column A, today's date in **Last updated**, and the **Taken less given (₹)** column filled in by the Sheet's own formula.
3. In the app open that row, select **Delete**, confirm. The row must be gone from the Sheet, and the rows above it unchanged.

**D. Two people at once**

1. Open the same Bank row in the app. Do not save yet.
2. In the Sheet, change that row's **Current value (₹)**.
3. In the app change something and select **Save**. The app must refuse with "Changed by someone else. Reload and try again." and the Sheet must keep the value you typed in the Sheet.
4. Put the value back in the Sheet.

**E. A new holding (only if you want live prices checked)**

1. Add a holding in the app with a real **Price symbol** (for example the same symbol an existing row uses) and a manual price.
2. In the Sheet's **Holdings** tab the new row's **Live quote** cell must contain a formula starting `=IF(` and, after a few seconds, a price. The calc columns of that row must be filled by the Sheet.
3. Delete the holding in the app.

Report each of A to E to the engineer as pass or fail. If anything looks wrong in the Sheet, restore `before D3 check` from the version history.

## Step 8. Check the free-plan CPU limit (V3)

This was not verifiable before deploy. After a day of normal use:

1. Cloudflare dashboard > **Workers & Pages** > `wealthtracker-web` > **Metrics**.
2. Look at **CPU time**. The free plan allows 10 ms per request. If the chart shows requests near or above 10 ms, or the app shows Cloudflare error 1102, tell the engineer. Do not upgrade to a paid plan without asking.

## Later: deploying a new version

```
git pull
npm ci
npm run verify
npm run build
npx wrangler deploy
```

Secrets stay as they are. Do not deploy if `npm run verify` fails.

## Running the real Worker on your own computer (optional)

Copy `.dev.vars.example` to `.dev.vars`, fill in the values, and run `npm run build` then `npx wrangler dev`. Git ignores `.dev.vars`. Cloudflare Access is not in front of a local Worker, so it will show the sign-in error; local work is normally done in demo mode (`npm run demo`) instead.
