import { defineConfig, devices } from "@playwright/test"

const baseURL = "http://127.0.0.1:3200"

export default defineConfig({
  testDir: "./tests/e2e",
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: "pnpm dev --hostname 127.0.0.1 --port 3200",
    url: baseURL,
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      PLAYWRIGHT_TEST: "1",
      BETTER_AUTH_URL: baseURL,
      // Guest tests need no database or OAuth credentials; prevent using local ones.
      DATABASE_URL: "postgresql://playwright:playwright@127.0.0.1:1/playwright",
      BETTER_AUTH_SECRET: "playwright-test-only-not-a-production-secret",
      YANDEX_CLIENT_ID: "playwright-test-only",
      YANDEX_CLIENT_SECRET: "playwright-test-only",
    },
  },
})
