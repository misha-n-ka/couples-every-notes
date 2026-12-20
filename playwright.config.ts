import { defineConfig, devices } from "@playwright/test"

import { authSecret, baseURL, flowDatabaseURL } from "./tests/e2e/environment"

const flows = process.env.PLAYWRIGHT_FLOWS === "1"
const production = process.env.PLAYWRIGHT_PRODUCTION === "1"

export default defineConfig({
  testDir: "./tests/e2e",
  testMatch: flows ? "**/*-flows.spec.ts" : undefined,
  testIgnore: flows ? [] : ["**/*-flows.spec.ts"],
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: flows || process.env.CI ? 1 : undefined,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL,
    trace: flows ? "on" : "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: production
    ? undefined
    : {
        command: "pnpm dev --hostname 127.0.0.1 --port 3200",
        url: baseURL,
        reuseExistingServer: false,
        timeout: 120_000,
        env: {
          PLAYWRIGHT_TEST: "1",
          BETTER_AUTH_URL: baseURL,
          // Flow tests use only the disposable database supplied by the runner.
          DATABASE_URL: flows
            ? flowDatabaseURL()
            : "postgresql://playwright:playwright@127.0.0.1:1/playwright",
          BETTER_AUTH_SECRET: authSecret,
          YANDEX_CLIENT_ID: "playwright-test-only",
          YANDEX_CLIENT_SECRET: "playwright-test-only",
          PHASE2_TEST: "0",
        },
      },
})
