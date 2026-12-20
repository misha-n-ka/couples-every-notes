import { defineConfig } from "@playwright/test"

import config from "./playwright.config"

export default defineConfig(config, {
  testMatch: "**/pair.manual.ts",
  reporter: "list",
  use: { trace: "off", screenshot: "off", video: "off" },
})
