import { existsSync } from "node:fs";
import { defineConfig } from "@playwright/test";

// Uses a Chromium that is already on the machine when there is one; otherwise Playwright's own (npx playwright install chromium).
const localChromium = process.env.CHROMIUM_PATH ?? "/opt/pw-browsers/chromium";

export default defineConfig({
  testDir: "tests/browser",
  testMatch: "**/*.spec.ts",
  fullyParallel: false,
  workers: 1, // the demo data is one shared in-memory copy
  retries: 0,
  reporter: [["list"]],
  timeout: 30_000,
  use: {
    baseURL: "http://localhost:4173",
    viewport: { width: 360, height: 740 },
    trace: "off",
    launchOptions: existsSync(localChromium) && !process.env.PW_DEFAULT_BROWSER ? { executablePath: localChromium } : {},
  },
  webServer: {
    command: "npm run -s build && npx vite preview",
    url: "http://localhost:4173",
    reuseExistingServer: false,
    timeout: 120_000,
    env: { VITE_CONFIG_NATIVE_IGNORE_WARNING: "true" },
  },
});
