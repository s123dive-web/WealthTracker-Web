// D5 and N6: every screen works at 360 px, every control has a label, a touch target and keyboard access.
import type { Page } from "@playwright/test";
import { demo, expect, expectNoSidewaysScroll, open, test } from "./helpers";

const SCREENS = [
  "#/", "#/holdings", "#/holdings/hol000001", "#/holdings/new", "#/accounts", "#/accounts/acc000002", "#/entries", "#/entries/ent000003",
  "#/personal-loans", "#/personal-loans/per000001", "#/metals", "#/metals/met000001", "#/real-estate", "#/real-estate/rea000001",
  "#/rates", "#/checks", "#/nothing-here",
];

/** Controls with no accessible name, or smaller than a 44 px touch target. */
async function controlProblems(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const problems: string[] = [];
    const visible = (el: Element) => {
      const box = el.getBoundingClientRect();
      return box.width > 0 && box.height > 0 && getComputedStyle(el).visibility !== "hidden";
    };
    for (const el of Array.from(document.querySelectorAll("input, select, textarea, button, a[href], summary")).filter(visible)) {
      const control = el as HTMLElement;
      const labelled =
        control.getAttribute("aria-label") ||
        (control.id && document.querySelector(`label[for="${control.id}"]`)?.textContent) ||
        control.textContent?.trim();
      const what = `${control.tagName.toLowerCase()}${control.id ? `#${control.id}` : ""} "${(control.textContent ?? "").trim().slice(0, 30)}"`;
      if (!labelled) problems.push(`no label: ${what}`);
      const inText = control.tagName === "A" && !control.classList.contains("button") && !control.classList.contains("item") && !control.closest("nav");
      if (!inText && control.getBoundingClientRect().height < 44) problems.push(`shorter than 44 px: ${what} (${Math.round(control.getBoundingClientRect().height)} px)`);
    }
    for (const svg of Array.from(document.querySelectorAll("svg"))) {
      if (svg.getAttribute("role") !== "img" || !svg.getAttribute("aria-label")) problems.push("chart without a text label");
    }
    return problems;
  });
}

for (const hash of SCREENS) {
  test(`D5 ${hash}: fits 360 px; controls are labelled and large enough`, async ({ app }) => {
    await open(app, hash);
    await expect(app.getByRole("heading", { level: 1 })).toBeVisible();
    await expectNoSidewaysScroll(app);
    expect(await controlProblems(app)).toEqual([]);
    expect(await app.getByRole("heading", { level: 1 }).count()).toBe(1);
    if (await app.getByRole("button", { name: "Charts" }).count()) {
      await app.getByRole("button", { name: "Charts" }).click();
      await expectNoSidewaysScroll(app);
      expect(await controlProblems(app)).toEqual([]);
    }
  });
}

test("D5: long names and large amounts do not break the 360 px layout", async ({ app, request }) => {
  const long = "Averyveryverylongnamewithoutanyspaces ".repeat(4).trim();
  await demo.edit(request, "holdings", "hol000001", { script: long, qty: 99999999, liveQuote: 99999 });
  await demo.edit(request, "entries", "ent000001", { name: long, currentValue: 99_99_99_99_999 });
  await demo.edit(request, "realEstate", "rea000001", { property: long });
  for (const hash of ["#/", "#/holdings", "#/entries", "#/real-estate", "#/holdings/hol000001", "#/checks"]) {
    await open(app, hash);
    await expect(app.getByRole("heading", { level: 1 })).toBeVisible();
    await expectNoSidewaysScroll(app);
  }
  await app.goto("/#/holdings");
  await app.getByRole("button", { name: "Charts" }).click();
  await expectNoSidewaysScroll(app);
});

test("N6: a row can be added with the keyboard alone", async ({ app }) => {
  await open(app, "#/personal-loans");
  await app.getByRole("link", { name: "Add personal loan" }).focus();
  await app.keyboard.press("Enter");
  await expect(app.getByRole("heading", { level: 1 })).toHaveText("Add personal loan");
  await app.getByRole("textbox", { name: "Person", exact: true }).focus();
  await app.keyboard.type("Keyboard Person");
  for (let i = 0; i < 3; i++) await app.keyboard.press("Tab"); // Type, Relation, then Taken
  await app.keyboard.type("750");
  await app.keyboard.press("Enter"); // Enter in a field saves the form
  await expect(app.getByRole("status")).toContainText("Saved");
  await expect(app.getByRole("list", { name: "Personal loans" })).toContainText("We owe ₹750");
});

test("N6: focus is visible and follows the page order", async ({ app }) => {
  await open(app);
  await app.keyboard.press("Tab");
  const first = await app.evaluate(() => document.activeElement?.textContent);
  expect(first).toBe("WealthTracker");
  const outline = await app.evaluate(() => getComputedStyle(document.activeElement!).outlineStyle);
  expect(outline).toBe("solid");
});

test("N10: an expired login shows the sign-in screen, not data", async ({ app, request }) => {
  await open(app, "#/entries/ent000001");
  await app.getByLabel("Current value").fill("5");
  await demo.fail(request, 1, 401);
  await app.getByRole("button", { name: "Save" }).click();
  await expect(app.getByRole("heading", { level: 1 })).toHaveText("You are not signed in");
  await expect(app.getByRole("button", { name: "Try again" })).toBeVisible();
  await expect(app.getByText("Bank One")).toHaveCount(0);
});

test("N10: an account that is not allowed sees the sign-in screen on load", async ({ app, request }) => {
  await demo.fail(request, 1, 403);
  await app.goto("/#/");
  await expect(app.getByRole("heading", { level: 1 })).toHaveText("This account is not allowed");
  await expect(app.getByTestId("net-worth-today")).toHaveCount(0);
});

test("N2: the browser stores nothing and talks to no other site", async ({ app }) => {
  const hosts = new Set<string>();
  app.on("request", (r) => hosts.add(new URL(r.url()).host));
  await open(app);
  await app.goto("/#/holdings");
  await expect(app.getByRole("list", { name: "Holdings" })).toBeVisible();
  const stored = await app.evaluate(async () => ({
    local: localStorage.length,
    session: sessionStorage.length,
    cookies: document.cookie,
    databases: (await indexedDB.databases()).length,
    workers: (await navigator.serviceWorker.getRegistrations()).length,
    caches: (await caches.keys()).length,
  }));
  expect(stored).toEqual({ local: 0, session: 0, cookies: "", databases: 0, workers: 0, caches: 0 });
  expect([...hosts]).toEqual(["localhost:4173"]);
});
