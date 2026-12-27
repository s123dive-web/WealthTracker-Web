# Setup steps for the owner

These are the steps the engineer cannot do (N8). Do them in order. Allow about 40 minutes.

**Honest note on accuracy.** The Cloudflare steps were written from the Cloudflare docs as read on 27 Dec 2026. The Apps Script steps were written from Google's docs and from memory. Neither set was verified by doing it. Menu names move; if a name differs, look for the closest match and tell the engineer so this file can be corrected.

**Cost.** Every step below uses a free plan. If any screen asks for a card or a paid plan, stop and ask.

**Never** paste a key, the Sheet ID or a real email address into the repo, an issue or a chat. They go only into Cloudflare's secret settings.

**No Google Cloud console is needed.** The app reaches the Sheet through a small "bridge" script that lives inside the Sheet itself (`apps-script/Code.gs`). The older route through a Google Cloud service account still works and is described at the end of this file.

You will collect five values. Keep them in a private note until step 4:

| Name | What it is | You get it in |
| --- | --- | --- |
| `BRIDGE_SECRET` | A long random password you make yourself | Step 1 |
| `BRIDGE_URL` | The address of the bridge script | Step 2 |
| `ALLOWED_EMAILS` | The two email addresses, comma separated | You know these |
| `ACCESS_TEAM_DOMAIN` | Like `yourteam.cloudflareaccess.com` | Step 5 |
| `ACCESS_AUD` | The Access application's AUD tag | Step 5 |

**What the bridge means for safety.** The bridge address can be reached by anyone on the internet who knows it. It answers only when the request carries `BRIDGE_SECRET`, which only the Cloudflare Worker holds. Treat both the address and the password as secrets. If either leaks, do "Changing the password" at the end of this file.

---

## Step 1. Make the password

You need one long random password. Any of these works:

- On a computer with Node.js, run this in a terminal and copy the line it prints:

  ```
  node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
  ```

- Or use a password manager's generator: 40 or more letters and digits, no spaces.

It must be at least 32 characters. Put it in your private note as `BRIDGE_SECRET`. You will paste it in two places: the script (step 2) and Cloudflare (step 4).

## Step 2. Put the bridge script in the Sheet

The Apps Script screens below were written from Google's documentation (read 27 Dec 2026) and from memory; they were **not verified** by doing them.

1. Open the wealth Sheet in Google Sheets, signed in as its owner.
2. Check the tab names are exactly: `Summary`, `Accounts`, `Holdings`, `Bank Loans Projections`, `Personal Loans`, `Rates`, `Metals`, `Real Estate`, `Property History`.
3. Check the Summary tab's labels in column A. The app looks for these 14 labels (capital letters, spaces and "(₹)" do not matter). A label it cannot find shows as a warning on the dashboard; nothing breaks.

   Stocks current value, MF current value, Cash reserved, Bank balances, Metals estimated value, Real estate current value, Assets held today, Projections, Assets with projections, Bank loans, Personal borrowing, Liabilities, Net worth today, Net worth with projections.

   If your labels differ, either rename them in the Sheet or tell the engineer the exact labels.
4. In the Sheet's menu select **Extensions** > **Apps Script**. A new browser tab opens with a file named `Code.gs`.
5. Open `apps-script/Code.gs` in the GitHub repo, select **Raw**, and copy everything. In the Apps Script tab, delete what is in `Code.gs`, paste, and select the **Save** icon.
6. On the left, next to **Services**, select **Add a service** (the + sign). Choose **Google Sheets API** and select **Add**.
7. On the left, select **Project Settings** (the gear). Scroll to **Script properties** and select **Add script property**.
   - Property: `BRIDGE_SECRET`
   - Value: the password from step 1
   - Select **Save script properties**.
8. At the top right select **Deploy** > **New deployment**.
   - Next to "Select type" select the gear, then **Web app**.
   - Description: `WealthTracker bridge`
   - Execute as: **Me**
   - Who has access: **Anyone**
   - Select **Deploy**.
9. Google asks you to authorise the script. Select **Authorize access** and choose your account. If you see "Google hasn't verified this app", select **Advanced**, then **Go to (project name) (unsafe)**, then **Allow**. This is your own script asking to open your own Sheet.
10. Copy the **Web app URL**. It starts with `https://script.google.com/macros/s/` and ends with `/exec`. Put it in your private note as `BRIDGE_URL`.
11. Quick check: open that URL in a browser. You should see the words `WealthTracker bridge` and nothing else.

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
npx wrangler secret put BRIDGE_URL
npx wrangler secret put BRIDGE_SECRET
npx wrangler secret put ALLOWED_EMAILS
```

- `BRIDGE_SECRET`: exactly the same password as in the script property of step 2.7.
- `ALLOWED_EMAILS`: the two addresses with a comma between them, like `you@example.com, partner@example.com` (use the real ones).

Do **not** set `DEMO_MODE` on the deployed app. Demo mode has no login. (If it is ever set together with the bridge settings, the app refuses to run.)

## Step 5. Turn on Cloudflare Access

1. In the Cloudflare dashboard, go to **Workers & Pages**. Select the Worker `wealthtracker-web`.
2. Go to **Settings** > **Domains & Routes**.
3. Next to the `workers.dev` address, select **Enable Cloudflare Access**. If asked to set up Zero Trust, choose a team name (any short name) and the **Free** plan.
4. A box appears showing two values. Copy both to your private note:
   - the **AUD tag** (a long string of letters and digits) is `ACCESS_AUD`
   - the **team domain** (like `https://yourteam.cloudflareaccess.com`) is `ACCESS_TEAM_DOMAIN`
5. Also turn Access on for **Preview URLs** in the same place, or turn Preview URLs off. Otherwise old versions of the app stay reachable at other addresses. (The app still checks the login itself, so they would show the sign-in error, not data.)
6. Select **Manage Cloudflare Access**. In the policy, set the rule to **Emails** and enter exactly your two Google addresses. Remove any wider rule (such as "everyone" or a whole email domain). Save.
7. Sign-in method: leave it as Cloudflare sets it, which is a **one-time code sent by email**. Each of you types your email address, gets a code, and enters it. Only your two addresses are let in. (A "Sign in with Google" button is possible but needs a Google Cloud project; it is not needed.)
8. Set the last two secrets in the terminal:

   ```
   npx wrangler secret put ACCESS_TEAM_DOMAIN
   npx wrangler secret put ACCESS_AUD
   ```

## Step 6. First sign-in

1. Open the app's address in a private browser window. Cloudflare asks for your email address and sends a code to it. Use one of the two allowed addresses.
2. You should see the dashboard with your real net worth and **no** "Demo mode" banner.
3. Sign-in check (D4). In a second private window, try an email address that is **not** allowed. No code may arrive, and you must not get in. Then open `https://<your app address>/api/data` in a window where you are not signed in at all: you must get a sign-in page or an error, never data.

If the dashboard shows a message instead of numbers, it says what to do. The common ones:

| Message | Fix |
| --- | --- |
| The Sheet's bridge script refused the app | `BRIDGE_SECRET` differs between Cloudflare (step 4) and the script property (step 2.7). Set both to the same value |
| The Sheet's bridge script did not answer | `BRIDGE_URL` is wrong, or the deployment's access is not **Anyone** (step 2.8) |
| The app is not set up correctly ... BRIDGE_URL and BRIDGE_SECRET | The address must end in `/exec`; the password must be 32 characters or more |
| The Sheet tab "X" has no column "Y" | The header text in the Sheet differs from the specification. Fix the header or ask the engineer |
| Google Sheets is not responding | Wait a minute and retry. If it never works, check step 2.6 (the Google Sheets API service was added) |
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

## Changing the bridge script later

If `apps-script/Code.gs` changes in the repo: paste the new file into the Apps Script editor, save, then **Deploy** > **Manage deployments** > the pencil > Version: **New version** > **Deploy**. This keeps the same address. (Choosing "New deployment" instead makes a new address, which then has to be set as `BRIDGE_URL` again.)

## Changing the password

Do this if the password or the bridge address may have leaked.

1. Make a new password (step 1).
2. Apps Script > **Project Settings** > **Script properties**: replace the value of `BRIDGE_SECRET`. From this moment the old password no longer works.
3. `npx wrangler secret put BRIDGE_SECRET` with the new value.
4. To change the address as well: **Deploy** > **Manage deployments** > **Archive** the old one, make a new deployment (step 2.8), and set `BRIDGE_URL` again.

## The other route: a Google Cloud service account

The app also works without the bridge script, through a Google Cloud service account. It needs the Google Cloud console but has no public address at all. In short: create a project, enable the Google Sheets API, create a service account with a JSON key, share the Sheet with the service account's address (like `wealthtracker@your-project-id.iam.gserviceaccount.com`) as Editor, and set the secrets `GOOGLE_SERVICE_ACCOUNT_JSON` (the key file's contents) and `SHEET_ID` (the long token in the Sheet's address) instead of `BRIDGE_URL` and `BRIDGE_SECRET`. If both pairs are set, the bridge is used.

## Running the real Worker on your own computer (optional)

Copy `.dev.vars.example` to `.dev.vars`, fill in the values, and run `npm run build` then `npx wrangler dev`. Git ignores `.dev.vars`. Cloudflare Access is not in front of a local Worker, so it will show the sign-in error; local work is normally done in demo mode (`npm run demo`) instead.
