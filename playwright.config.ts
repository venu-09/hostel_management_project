import { defineConfig, devices } from "@playwright/test";
import { config } from "dotenv";

/**
 * End-to-end tests run a production build against the separate test database
 * (.env.test), freshly seeded with the demo organization by global setup.
 * Run `npm run build` first; `npm run test:e2e` does both.
 */
const testEnv = config({ path: ".env.test", override: false, processEnv: {} }).parsed ?? {};
const PORT = 3200;

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"], ["html", { open: "never" }]],
  globalSetup: "./tests/e2e/global-setup.ts",
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  // PW_CHANNEL=msedge (or chrome) uses an installed browser instead of `npx playwright install chromium`.
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], channel: process.env.PW_CHANNEL || undefined } }],
  webServer: {
    command: `npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    timeout: 120_000,
    env: { ...testEnv, NODE_ENV: "production" },
  },
});
