import { expect, test as base, type Page } from "@playwright/test";

/** Every test starts from the untouched sample data and fails on any console error (for example a CSP block). */
export const test = base.extend<{ app: Page }>({
  app: async ({ page, request }, use) => {
    await request.post("/__demo/reset");
    const problems: string[] = [];
    page.on("console", (message) => {
      // A refused or failed API call is logged by the browser itself; tests of those cases expect it.
      if (message.type() === "error" && !message.text().startsWith("Failed to load resource: the server responded")) problems.push(message.text());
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

type Api = { post(url: string, options?: { data?: unknown }): Promise<unknown> };

/** Test hooks of the local demo server (see vite.config.ts). */
export const demo = {
  /** Acts as someone else editing a row straight in the Sheet. */
  edit: (request: Api, tab: string, id: string, values: Record<string, unknown>) => request.post("/__demo/edit", { data: { tab, id, values } }),
  /** Makes the next API calls fail as if Google Sheets were unreachable. */
  fail: (request: Api, count: number, status = 503) => request.post("/__demo/fail", { data: { count, status } }),
  summary: (request: Api, data: { label?: string; amount?: number; remove?: boolean }) => request.post("/__demo/summary", { data }),
};

/** Opens a data screen and waits for its list. */
export async function openList(page: Page, slug: string): Promise<void> {
  await open(page, `#/${slug}`);
}
