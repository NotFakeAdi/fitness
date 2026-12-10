import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end smoke tests. Every test gets a fresh browser context, so its IndexedDB starts
 * empty and the app seeds itself; nothing touches a real profile's data.
 * Locally the running dev server on :3101 is reused; in CI one is started.
 */
const baseURL = process.env.E2E_BASE_URL ?? "http://localhost:3101";

export default defineConfig({
  testDir: "e2e",
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    serviceWorkers: "block",
    locale: "en-GB",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 900 } } }],
  webServer: {
    command: "npm run dev -- -p 3101",
    url: baseURL,
    reuseExistingServer: true,
    timeout: 180_000,
  },
});
