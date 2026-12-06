export function validateDeploymentEnvironment(env: NodeJS.ProcessEnv): void {
  const required = [
    "DATABASE_URL",
    "BETTER_AUTH_URL",
    "BETTER_AUTH_SECRET",
    "YANDEX_CLIENT_ID",
    "YANDEX_CLIENT_SECRET",
  ] as const

  for (const name of required) {
    const value = env[name]
    if (!value?.trim()) throw new Error(`${name} is required`)
    if (
      value !== value.trim() ||
      /[\r\n]/.test(value) ||
      /build-only|placeholder|change[-_]?me/i.test(value)
    ) {
      throw new Error(`${name} must contain a real deployment value`)
    }
  }

  if (env.BETTER_AUTH_SECRET!.length < 32) {
    throw new Error("BETTER_AUTH_SECRET must contain at least 32 characters")
  }

  const origin = URL.parse(env.BETTER_AUTH_URL!)
  if (
    !origin ||
    origin.protocol !== "https:" ||
    origin.href !== `${origin.origin}/` ||
    ["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname)
  ) {
    throw new Error("BETTER_AUTH_URL must be the public HTTPS origin")
  }

  const database = URL.parse(env.DATABASE_URL!)
  if (
    !database ||
    !["postgres:", "postgresql:"].includes(database.protocol) ||
    !database.hostname ||
    !database.username ||
    !database.password ||
    database.pathname.length < 2
  ) {
    throw new Error(
      "DATABASE_URL must contain PostgreSQL connection credentials"
    )
  }

  const ipHeader = env.AUTH_TRUSTED_IP_HEADER?.trim().toLowerCase()
  if (
    ipHeader &&
    (!/^x-[a-z0-9-]+$/.test(ipHeader) || ipHeader === "x-forwarded-for")
  ) {
    throw new Error(
      "AUTH_TRUSTED_IP_HEADER must identify one trusted client IP"
    )
  }
  if (env.PHASE2_TEST) {
    throw new Error("PHASE2_TEST must be unset in the deployment environment")
  }
}
