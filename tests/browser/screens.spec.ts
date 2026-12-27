// R2: list, search, sort, add, edit and delete on the data screens. S4: text stays text. S5: no silent overwrite.
import type { Page } from "@playwright/test";
import { demo, expect, expectNoSidewaysScroll, open, test } from "./helpers";

interface ScreenCase {
  slug: string;
  title: string;
  add: string;
  existing: string;
  /** Label and value typed into the add form. */
  fill: [string, string][];
  select?: [string, string][];
  name: string;
  /** Field changed in the edit step. */
  edit: [string, string];
  /** Text expected on the card after the edit. */
  afterEdit: string;
}

const CASES: ScreenCase[] = [
  {
    slug: "holdings", title: "Holdings", add: "Add holding", existing: "AAA", name: "CCC",
    select: [["Account", "Broker One (Asha)"]],
    fill: [["Script", "CCC"], ["Quantity", "4"], ["Average buy price", "50"], ["Manual price", "75"]],
    edit: ["Manual price", "100"], afterEdit: "₹400",
  },
  {
    slug: "accounts", title: "Accounts", add: "Add account", existing: "Broker One", name: "Broker Two",
    fill: [["Owner", "Asha"], ["Account", "Broker Two"], ["Cash reserved", "250"]],
    edit: ["Cash reserved", "900"], afterEdit: "₹900",
  },
  {
    slug: "entries", title: "Bank and projections", add: "Add entry", existing: "Bank One", name: "Bank Two",
    fill: [["Name", "Bank Two"], ["Current value", "1500"]],
    edit: ["Current value", "2500"], afterEdit: "₹2,500",
  },
  {
    slug: "personal-loans", title: "Personal loans", add: "Add personal loan", existing: "Person X", name: "Person Y",
    fill: [["Person", "Person Y"], ["Taken", "1000"]],
    edit: ["Given", "1500"], afterEdit: "Owed to us ₹500",
  },
  {
    slug: "metals", title: "Metals", add: "Add metal item", existing: "Chain", name: "Coin",
    select: [["Metal", "Silver"]],
    fill: [["Item", "Coin"], ["Weight (g)", "100"]],
    edit: ["Weight (g)", "200"], afterEdit: "₹24,000",
  },
  {
    slug: "real-estate", title: "Real estate", add: "Add property", existing: "Flat One", name: "Plot Two",
    fill: [["Property", "Plot Two"], ["Current value", "250000"]],
    edit: ["Current value", "300000"], afterEdit: "₹3,00,000",
  },
];

const field = (page: Page, label: string) => page.getByLabel(label, { exact: false }).first();
const cards = (page: Page, title: string) => page.getByRole("list", { name: title }).getByRole("link");

for (const c of CASES) {
  test(`R2 ${c.title}: add, edit and delete one row`, async ({ app }) => {
    await open(app, `#/${c.slug}`);
    await expect(app.getByRole("heading", { level: 1 })).toContainText(c.title);
    const before = await cards(app, c.title).count();
    await expect(cards(app, c.title).filter({ hasText: c.existing })).toHaveCount(1);
    await expectNoSidewaysScroll(app);

    // Add
    await app.getByRole("link", { name: c.add }).click();
    await expect(app.getByRole("heading", { level: 1 })).toHaveText(c.add);
    for (const [label, value] of c.select ?? []) await field(app, label).selectOption(value);
    for (const [label, value] of c.fill) await field(app, label).fill(value);
    await expectNoSidewaysScroll(app);
    await app.getByRole("button", { name: "Save" }).click();
    await expect(app.getByRole("status")).toContainText("Saved");
    await expect(cards(app, c.title)).toHaveCount(before + 1);
    const added = cards(app, c.title).filter({ hasText: c.name });
    await expect(added).toHaveCount(1);

    // Edit
    await added.click();
    await expect(app.getByRole("heading", { level: 1 })).toContainText("Edit");
    await field(app, c.edit[0]).fill(c.edit[1]);
    await app.getByRole("button", { name: "Save" }).click();
    await expect(app.getByRole("status")).toContainText("Saved");
    await expect(cards(app, c.title).filter({ hasText: c.name })).toContainText(c.afterEdit);

    // The edit is in the data, not only on screen: it survives a reload.
    await app.reload();
    await expect(cards(app, c.title).filter({ hasText: c.name })).toContainText(c.afterEdit);

    // Delete, with one confirmation
    await cards(app, c.title).filter({ hasText: c.name }).click();
    await app.getByRole("button", { name: /^Delete this/ }).click();
    await app.getByRole("button", { name: "Yes, delete" }).click();
    await expect(app.getByRole("status")).toContainText("Deleted");
    await expect(cards(app, c.title)).toHaveCount(before);
    await expect(cards(app, c.title).filter({ hasText: c.name })).toHaveCount(0);
  });
}

test("R2 Rates: edit a rate; USDINR cannot be edited", async ({ app }) => {
  await open(app, "#/rates");
  await expect(app.getByTestId("rate-Silver")).toHaveText("₹120");
  await expect(app.getByRole("button", { name: "Edit USDINR" })).toHaveCount(0);
  await expect(app.locator('[data-rate="USDINR"]')).toContainText("Set by the Sheet");

  await app.getByRole("button", { name: "Edit Silver" }).click();
  await app.getByLabel("Silver rate (₹)").fill("0");
  await app.getByRole("button", { name: "Save" }).click();
  await expect(app.locator("#rate-error")).toBeVisible();
  await expect(app.getByLabel("Silver rate (₹)")).toHaveValue("0");

  await app.getByLabel("Silver rate (₹)").fill("125.5");
  await app.getByRole("button", { name: "Save" }).click();
  await expect(app.getByRole("status")).toContainText("Saved");
  await expect(app.getByTestId("rate-Silver")).toHaveText("₹125.5");
  await expectNoSidewaysScroll(app);

  // A gold rate change moves the dashboard: 10 g of 22 carat at 5% reduction.
  await app.getByRole("button", { name: "Edit Gold22" }).click();
  await app.getByLabel("Gold22 rate (₹)").fill("10000");
  await app.getByRole("button", { name: "Save" }).click();
  await expect(app.getByTestId("rate-Gold22")).toHaveText("₹10,000");
  await app.goto("/#/");
  await expect(app.getByTestId("net-worth-today-exact")).toHaveText("₹6,99,200");
});

test("R2: search and sort the list", async ({ app }) => {
  await open(app, "#/entries");
  const list = cards(app, "Bank and projections");
  await expect(list).toHaveCount(3);
  await app.getByLabel("Search").fill("loan");
  await expect(list).toHaveCount(1);
  await expect(list.first()).toContainText("Home loan");
  await app.getByLabel("Search").fill("zzz");
  await expect(app.getByText("Nothing matches “zzz”")).toBeVisible();
  await app.getByRole("button", { name: "Clear search" }).click();
  await expect(list).toHaveCount(3);

  await app.getByLabel("Sort by").selectOption({ label: "Current value" });
  await expect(list.first()).toContainText("Bank One");
  await app.getByRole("button", { name: /Change order/ }).click();
  await expect(list.first()).toContainText("Home loan");
});

test("holdings show the price source, a loss in words, and No price instead of 0", async ({ app }) => {
  await open(app, "#/holdings");
  const aaa = cards(app, "Holdings").filter({ hasText: "AAA" });
  await expect(aaa).toContainText("Live");
  await expect(aaa).toContainText("+₹200 (20.0%) gain");
  const bbb = cards(app, "Holdings").filter({ hasText: "BBB" });
  await expect(bbb).toContainText("No price");
  await expect(bbb).not.toContainText("₹0");

  // A manual price below the buy price is a loss, shown with a minus sign and the word.
  await bbb.click();
  await app.getByLabel("Manual price").fill("150");
  await app.getByRole("button", { name: "Save" }).click();
  await expect(cards(app, "Holdings").filter({ hasText: "BBB" })).toContainText("Manual");
  await expect(cards(app, "Holdings").filter({ hasText: "BBB" })).toContainText("-₹250 (-25.0%) loss");
});

test("S4: text that looks like HTML or a formula is shown as text", async ({ app }) => {
  const script = '<script>window.hacked=1</script><img src=x onerror="window.hacked=1">';
  await open(app, "#/personal-loans/new");
  await app.getByLabel("Person").fill(script);
  await app.getByLabel("Comment").fill("=1+1");
  await app.getByRole("button", { name: "Save" }).click();
  await expect(app.getByRole("status")).toContainText("Saved");
  const card = cards(app, "Personal loans").filter({ hasText: "<script>" });
  await expect(card).toContainText(script);
  await expect(card).toContainText("=1+1");
  expect(await app.evaluate(() => (window as unknown as { hacked?: number }).hacked)).toBeUndefined();
  expect(await app.locator("main script, main img").count()).toBe(0);
  await card.click();
  await expect(app.getByRole("textbox", { name: "Person", exact: true })).toHaveValue(script);
  await expect(app.getByLabel("Comment")).toHaveValue("=1+1");
});

test("a failed save says what to fix and keeps what was typed", async ({ app }) => {
  await open(app, "#/metals/new");
  await app.getByLabel("Item").fill("Bangle");
  await app.getByLabel("Weight (g)").fill("abc");
  await app.getByLabel("Buy date").fill("2031-01-01");
  await app.getByRole("button", { name: "Save" }).click();
  await expect(app.getByRole("alert")).toContainText("fields need a change");
  await expect(app.locator("#f-weight-error")).toBeVisible();
  await expect(app.locator("#f-buyDate-error")).toBeVisible();
  await expect(app.locator("#f-carat-error")).toHaveText("Choose the carat for gold.");
  await expect(app.getByLabel("Item")).toHaveValue("Bangle");
  await expect(app.getByLabel("Weight (g)")).toHaveValue("abc");
  await expect(app.getByLabel("Weight (g)")).toHaveAttribute("aria-invalid", "true");
  await expectNoSidewaysScroll(app);
});

test("S5: an edit made by someone else is not overwritten", async ({ app, request }) => {
  await open(app, "#/entries/ent000001");
  await demo.edit(request, "entries", "ent000001", { currentValue: 999 });
  await app.getByLabel("Current value").fill("1234");
  await app.getByRole("button", { name: "Save" }).click();
  await expect(app.getByRole("alert")).toContainText("Changed by someone else. Reload and try again.");
  await expect(app.getByLabel("Current value")).toHaveValue("1234"); // typed input is kept
  await app.getByRole("button", { name: "Reload" }).click();
  await expect(app.getByLabel("Current value")).toHaveValue("999");
  await app.getByLabel("Current value").fill("1234");
  await app.getByRole("button", { name: "Save" }).click();
  await expect(cards(app, "Bank and projections").filter({ hasText: "Bank One" })).toContainText("₹1,234");
});

test("deleting an account that still has holdings is refused", async ({ app }) => {
  await open(app, "#/accounts/acc000001");
  await app.getByRole("button", { name: /^Delete this/ }).click();
  await app.getByRole("button", { name: "Yes, delete" }).click();
  await expect(app.getByRole("alert")).toContainText("holding");
  await app.goto("/#/accounts");
  await expect(cards(app, "Accounts")).toHaveCount(2);
});

test("deleting a property says its history goes too, and asks once", async ({ app }) => {
  await open(app, "#/real-estate/rea000001");
  await app.getByRole("button", { name: /^Delete this/ }).click();
  await expect(app.getByText("It also deletes 1 value history row of this property.")).toBeVisible();
  await app.getByRole("button", { name: "Yes, delete" }).click();
  await expect(app.getByRole("status")).toContainText("Deleted");
  await expect(app.getByText("No real estate yet")).toBeVisible();
  await app.goto("/#/");
  await expect(app.getByTestId("net-worth-today-exact")).toHaveText("-₹3,10,300");
});

test("N10: when Google Sheets cannot be reached, typed input stays and editing is turned off", async ({ app, request }) => {
  await open(app, "#/entries/ent000001");
  await app.getByLabel("Current value").fill("4321");
  await demo.fail(request, 5);
  await app.getByRole("button", { name: "Save" }).click();
  await expect(app.getByText("Could not reach Google Sheets")).toBeVisible();
  await expect(app.getByLabel("Current value")).toHaveValue("4321");
  await expect(app.getByRole("button", { name: "Save" })).toBeDisabled();
  await expect(app.getByRole("button", { name: /^Delete this/ })).toBeDisabled();

  // Once Sheets answers again, a refresh turns editing back on. The typed value is still there.
  await demo.fail(request, 0);
  await app.getByRole("button", { name: "Retry" }).click();
  await expect(app.getByText("Could not reach Google Sheets")).toHaveCount(0);
  await expect(app.getByLabel("Current value")).toHaveValue("4321");
  await app.getByRole("button", { name: "Save" }).click();
  await expect(cards(app, "Bank and projections").filter({ hasText: "Bank One" })).toContainText("₹4,321");
});

test("N10: first load fails, then Retry works", async ({ app, request }) => {
  await demo.fail(request, 1);
  await app.goto("/#/");
  await expect(app.getByRole("alert")).toContainText("The data could not be loaded");
  await app.getByRole("button", { name: "Retry" }).click();
  await expect(app.getByTestId("net-worth-today")).toHaveText("₹6.90 lakh");
});
