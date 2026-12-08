export const baseURL = "http://127.0.0.1:3200"
export const authSecret = "playwright-test-only-not-a-production-secret"

export function flowDatabaseURL(): string {
  const value = process.env.PLAYWRIGHT_FLOW_DATABASE_URL
  const url = value && URL.parse(value)
  if (
    process.env.PLAYWRIGHT_FLOWS !== "1" ||
    !value ||
    !url ||
    url.protocol !== "postgresql:" ||
    url.hostname !== "127.0.0.1" ||
    !url.port ||
    url.username !== "playwright" ||
    !url.password ||
    url.pathname !== "/couples_e2e_test" ||
    url.search ||
    url.hash
  ) {
    throw new Error("Run browser flows with pnpm test:e2e:flows")
  }
  return value
}
