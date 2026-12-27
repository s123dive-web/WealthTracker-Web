// Re-creates the screenshots in docs/screens from demo mode: npm run screenshots
import { defineConfig } from "@playwright/test";
import base from "./playwright.config";

export default defineConfig({
  ...base,
  testDir: "tests/screens",
  testMatch: "**/*.shots.ts",
  use: { ...base.use, viewport: { width: 360, height: 740 }, deviceScaleFactor: 2 },
});
