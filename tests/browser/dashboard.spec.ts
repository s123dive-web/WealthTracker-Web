// R1: the dashboard shows the two net-worth figures first. R7: the whole run is in demo mode.
import { expect, expectNoSidewaysScroll, open, test } from "./helpers";

test("R1: dashboard shows net worth today and with projections, from the fixture", async ({ app }) => {
  await open(app);
  await expect(app.getByTestId("net-worth-today")).toHaveText("₹6.90 lakh");
  await expect(app.getByTestId("net-worth-today-exact")).toHaveText("₹6,89,700");
  await expect(app.getByTestId("net-worth-projections")).toHaveText("₹7.40 lakh");
  await expect(app.getByTestId("net-worth-projections-exact")).toHaveText("₹7,39,700");
  await expect(app.getByTestId("assets-held-today")).toHaveText("₹10,92,700");
  await expect(app.getByTestId("liabilities")).toHaveText("₹4,03,000");
  await expectNoSidewaysScroll(app);
});

test("R1: the two figures come first on the screen", async ({ app }) => {
  await open(app);
  const figures = await app.getByRole("region", { name: "Net worth" }).boundingBox();
  const table = await app.getByRole("region", { name: "Assets against liabilities" }).boundingBox();
  expect(figures!.y).toBeLessThan(table!.y);
  expect(figures!.y + figures!.height).toBeLessThan(740); // visible without scrolling at 360 x 740
});

test("the menu opens with the keyboard and lists every screen", async ({ app }) => {
  await open(app);
  await app.getByRole("button", { name: "Menu" }).focus();
  await app.keyboard.press("Enter");
  const menu = app.getByRole("navigation", { name: "Screens" });
  for (const name of ["Dashboard", "Holdings", "Accounts", "Bank and projections", "Personal loans", "Metals", "Real estate", "Rates", "Data to check"]) {
    await expect(menu.getByRole("link", { name: new RegExp(`^${name}`) })).toBeVisible();
  }
});
