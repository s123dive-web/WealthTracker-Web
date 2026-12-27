import { expect, test as base, type Page } from "@playwright/test";

/** Every test starts from the untouched sample data and fails on any console error (for example a CSP block). */
export const test = base.extend<{ app: Page }>({
  app: async ({ page, request }, use) => {
    await request.post("/__demo/reset");
    const problems: string[] = [];
    page.on("console", (message) => {
      if (message.type() === "error") problems.push(message.text());
    });
    page.on("pageerror", (error) => problems.push(String(error)));
    await use(page);
    expect(problems, "browser console errors").toEqual([]);
  },
});

export { expect };

export async function open(page: Page, hash = "#/"): Promise<void> {
  await page.goto(`/${hash}`);
  await expect(page.getByText("Demo mode: made-up numbers")).toBeVisible();
}

/** No part of the page may be wider than the 360 px screen. */
export async function expectNoSidewaysScroll(page: Page): Promise<void> {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow, "page is wider than the screen").toBeLessThanOrEqual(0);
}
