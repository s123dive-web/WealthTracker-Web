// Takes the 360 x 740 screenshots of docs/screens (D5). Every picture shows the "Demo mode: made-up numbers" banner.
import { expect, test, type Page } from "@playwright/test";
import { signInErrorPage } from "../../src/api/pages";

const OUT = "docs/screens";

async function shot(page: Page, name: string): Promise<void> {
  await expect(page.getByText("Demo mode: made-up numbers")).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: true });
}

test.beforeEach(async ({ request }) => {
  await request.post("/__demo/reset");
});

const PLAIN: [string, string][] = [
  ["01-dashboard", "#/"],
  ["02-holdings", "#/holdings"],
  ["03-accounts", "#/accounts"],
  ["04-bank-and-projections", "#/entries"],
  ["05-personal-loans", "#/personal-loans"],
  ["06-metals", "#/metals"],
  ["07-real-estate", "#/real-estate"],
  ["08-rates", "#/rates"],
  ["09-data-to-check", "#/checks"],
  ["10-row-form-edit", "#/holdings/hol000001"],
  ["11-row-form-add", "#/metals/new"],
];

for (const [name, hash] of PLAIN) {
  test(name, async ({ page }) => {
    await page.goto(`/${hash}`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await shot(page, name);
  });
}

for (const [name, slug] of [["12-holdings-charts", "holdings"], ["13-real-estate-charts", "real-estate"], ["14-metals-charts", "metals"]] as const) {
  test(name, async ({ page }) => {
    await page.goto(`/#/${slug}`);
    await page.getByRole("button", { name: "Charts" }).click();
    await shot(page, name);
  });
}

test("15-menu", async ({ page }) => {
  await page.goto("/#/");
  await page.getByRole("button", { name: "Menu" }).click();
  await shot(page, "15-menu");
});

test("16-form-errors", async ({ page }) => {
  await page.goto("/#/metals/new");
  await page.getByLabel("Item").fill("Bangle");
  await page.getByLabel("Weight (g)").fill("abc");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("alert")).toBeVisible();
  await shot(page, "16-form-errors");
});

test("17-changed-by-someone-else", async ({ page, request }) => {
  await page.goto("/#/entries/ent000001");
  await expect(page.getByLabel("Current value")).toBeVisible();
  await request.post("/__demo/edit", { data: { tab: "entries", id: "ent000001", values: { currentValue: 999 } } });
  await page.getByLabel("Current value").fill("1234");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("alert")).toContainText("Changed by someone else");
  await shot(page, "17-changed-by-someone-else");
});

test("18-sheets-unreachable", async ({ page, request }) => {
  await page.goto("/#/entries");
  await expect(page.getByRole("list", { name: "Bank and projections" })).toBeVisible();
  await request.post("/__demo/fail", { data: { count: 1 } });
  await page.goto("/#/");
  await page.getByRole("button", { name: "Refresh" }).click();
  await expect(page.getByText("Could not reach Google Sheets")).toBeVisible();
  await page.goto("/#/entries");
  await shot(page, "18-sheets-unreachable");
});

test("19-summary-warning", async ({ page, request }) => {
  await request.post("/__demo/summary", { data: { label: "Net worth today", amount: 689702 } });
  await page.goto("/#/");
  await expect(page.getByTestId("summary-warnings")).toBeVisible();
  await shot(page, "19-summary-warning");
});

test("20-delete-confirmation", async ({ page }) => {
  await page.goto("/#/real-estate/rea000001");
  await page.getByRole("button", { name: /^Delete this/ }).click();
  await expect(page.getByRole("button", { name: "Yes, delete" })).toBeVisible();
  await shot(page, "20-delete-confirmation");
});

test("21-empty-list", async ({ page }) => {
  await page.goto("/#/metals/met000001");
  await page.getByRole("button", { name: /^Delete this/ }).click();
  await page.getByRole("button", { name: "Yes, delete" }).click();
  await expect(page.getByText("No metals yet")).toBeVisible();
  await shot(page, "21-empty-list");
});

// The sign-in error screen is served by the Worker, not by the demo server, so it is rendered here from the same code.
// It holds no data, so it carries no demo banner.
for (const [name, status, reason] of [["22-sign-in-not-signed-in", 401, "no_token"], ["23-sign-in-not-allowed", 403, "not_allowed"]] as const) {
  test(name, async ({ page }) => {
    await page.setContent(await signInErrorPage(status, reason).text());
    await expect(page.getByRole("link", { name: "Try again" })).toBeVisible();
    await page.screenshot({ path: `${OUT}/${name}.png` });
  });
}
