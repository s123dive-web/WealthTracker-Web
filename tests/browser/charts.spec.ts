// R4: every chart renders with fixture values and has a text table. R5: Data to check. R6: Summary warning.
import type { Page } from "@playwright/test";
import { demo, expect, expectNoSidewaysScroll, open, test } from "./helpers";

const chart = (page: Page, id: string) => page.locator(`[data-chart="${id}"]`);

/** Opens the text table of a chart and returns its rows as text. */
async function tableRows(page: Page, id: string): Promise<string[]> {
  await chart(page, id).getByText("Show as a table").click();
  const rows = chart(page, id).locator("tbody tr");
  await expect(rows.first()).toBeVisible();
  return (await rows.allInnerTexts()).map((row) => row.replace(/\s+/g, " ").trim());
}

async function showCharts(page: Page, slug: string): Promise<void> {
  await open(page, `#/${slug}`);
  await page.getByRole("button", { name: "Charts" }).click();
}

test("R4: allocation by asset class", async ({ app }) => {
  await open(app);
  const c = chart(app, "allocation");
  await expect(c.getByRole("img")).toBeVisible();
  await expect(c.locator("svg path.c1")).toHaveCount(6);
  await expect(c.locator("svg")).toContainText("Real estate");
  await expect(c.locator("svg")).toContainText("₹10.00 lakh · 91.5%");
  expect(await tableRows(app, "allocation")).toEqual([
    "Real estate ₹10,00,000 91.5%", "Metals ₹85,500 7.8%", "Mutual funds ₹5,000 0.5%", "Stocks ₹1,200 0.1%",
    "Bank balances ₹700 0.1%", "Cash reserved ₹300 0.0%", "Total ₹10,92,700",
  ]);
  await expectNoSidewaysScroll(app);
});

test("R4: loans outstanding", async ({ app }) => {
  await open(app);
  const c = chart(app, "loans-outstanding");
  await expect(c.locator("svg path.c1")).toHaveCount(2);
  await expect(c.locator("svg")).toContainText("Home loan");
  expect(await tableRows(app, "loans-outstanding")).toEqual(["Home loan ₹4,00,000 99.3%", "Person X ₹3,000 0.7%", "Total ₹4,03,000"]);
});

test("R4: holdings P&L by script, holdings by owner and by account", async ({ app }) => {
  await showCharts(app, "holdings");
  const pnl = chart(app, "pnl-by-script");
  await expect(pnl.locator("svg path.pos")).toHaveCount(1);
  await expect(pnl.locator("svg")).toContainText("+₹200 gain");
  await expect(pnl).toContainText("Not drawn, because there is no price: BBB.");
  expect(await tableRows(app, "pnl-by-script")).toEqual(["AAA ₹1,000 +₹200 gain", "BBB ₹1,000 No price"]);

  await expect(chart(app, "holdings-by-owner").locator("svg")).toContainText("Asha");
  expect(await tableRows(app, "holdings-by-owner")).toEqual(["Asha ₹1,200 100.0%", "Total ₹1,200"]);
  await expect(chart(app, "holdings-by-account").locator("svg path.c1")).toHaveCount(1);
  expect(await tableRows(app, "holdings-by-account")).toEqual(["Broker One (Asha) ₹1,200 100.0%", "Total ₹1,200"]);
  await expectNoSidewaysScroll(app);
});

test("R4: a loss is drawn to the left of the zero line and named as a loss", async ({ app }) => {
  await open(app, "#/holdings/hol000002");
  await app.getByLabel("Manual price").fill("150");
  await app.getByRole("button", { name: "Save" }).click();
  await app.getByRole("button", { name: "Charts" }).click();
  const pnl = chart(app, "pnl-by-script");
  await expect(pnl.locator("svg path.neg")).toHaveCount(1);
  await expect(pnl.locator("svg")).toContainText("-₹250 loss");
  const gain = await pnl.locator("svg path.pos").boundingBox();
  const loss = await pnl.locator("svg path.neg").boundingBox();
  expect(loss!.x + loss!.width).toBeLessThanOrEqual(gain!.x + 1);
});

test("R4: property value history", async ({ app }) => {
  await showCharts(app, "real-estate");
  const c = chart(app, "property-value-history");
  await expect(c.locator("svg polyline")).toHaveCount(1);
  await expect(c.locator("svg circle.dot")).toHaveCount(3);
  await expect(c.locator("svg")).toContainText("₹8.00 lakh");
  await expect(c.locator("svg")).toContainText("₹10.00 lakh");
  const rows = await tableRows(app, "property-value-history");
  expect(rows.slice(0, 2)).toEqual(["Flat One 15 Jan 2020 Bought ₹8,00,000", "Flat One 15 Jan 2023 History ₹9,00,000"]);
  expect(rows[2]).toMatch(/^Flat One \d+ \w+ \d{4} Current value ₹10,00,000$/);
  await expectNoSidewaysScroll(app);
});

test("R4: metals by item", async ({ app }) => {
  await showCharts(app, "metals");
  await expect(chart(app, "metals-by-item").locator("svg")).toContainText("Chain");
  await expect(chart(app, "metals-by-item").locator("svg")).toContainText("₹85,500");
  expect(await tableRows(app, "metals-by-item")).toEqual(["Chain ₹85,500 100.0%", "Total ₹85,500"]);
});

test("R5: Data to check lists the answer-key hit with a link to the row", async ({ app }) => {
  await open(app);
  await app.getByRole("link", { name: "1 row to check" }).click();
  await expect(app.getByRole("heading", { level: 1 })).toContainText("Data to check (1)");
  const hit = app.locator('[data-check="F8a:hol000002"]');
  await expect(hit).toContainText("BBB has no price");
  await expect(hit).toContainText("Holdings");
  await hit.getByRole("link", { name: "Open row" }).click();
  await expect(app.getByRole("heading", { level: 1 })).toHaveText("Edit holding");
  await expect(app.getByLabel("Script")).toHaveValue("BBB");

  // Fixing the row clears the list.
  await app.getByLabel("Manual price").fill("210");
  await app.getByRole("button", { name: "Save" }).click();
  await expect(app.getByRole("status")).toContainText("Saved");
  await app.goto("/#/checks");
  await expect(app.getByText("All rows passed the six checks.")).toBeVisible();
  await expectNoSidewaysScroll(app);
});

test("R6: no warning when the Summary tab agrees", async ({ app }) => {
  await open(app);
  await expect(app.getByTestId("net-worth-today")).toBeVisible();
  await expect(app.getByTestId("summary-warnings")).toHaveCount(0);
});

test("R6: a Summary line that differs by more than ₹1 is named in a warning", async ({ app, request }) => {
  await demo.summary(request, { label: "Net worth today", amount: 689702 });
  await open(app);
  const warning = app.getByRole("alert");
  await expect(warning).toContainText("The app's totals differ from the Summary tab");
  await expect(app.getByTestId("summary-warnings").locator("li")).toHaveText(["Net worth today: app ₹6,89,700, Summary tab ₹6,89,702."]);
  // The app still shows its own total.
  await expect(app.getByTestId("net-worth-today-exact")).toHaveText("₹6,89,700");
  await expectNoSidewaysScroll(app);
});

test("R6: a difference of exactly ₹1 gives no warning", async ({ app, request }) => {
  await demo.summary(request, { label: "Net worth today", amount: 689701 });
  await open(app);
  await expect(app.getByTestId("net-worth-today")).toBeVisible();
  await expect(app.getByTestId("summary-warnings")).toHaveCount(0);
});

test("R6 and N10: a missing Summary tab is reported and the app keeps working", async ({ app, request }) => {
  await demo.summary(request, { remove: true });
  await open(app);
  await expect(app.getByRole("alert")).toContainText("The Summary tab could not be read");
  await expect(app.getByTestId("net-worth-today-exact")).toHaveText("₹6,89,700");
});
