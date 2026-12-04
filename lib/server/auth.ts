import "server-only"

import { createHash, createHmac } from "node:crypto"
import { isIP } from "node:net"
import { drizzleAdapter } from "@better-auth/drizzle-adapter"
import { betterAuth } from "better-auth"
import { and, eq, sql } from "drizzle-orm"
import { drizzle } from "drizzle-orm/node-postgres"
import { after } from "next/server"
import { createTransport } from "nodemailer"
import { Pool } from "pg"

import * as schema from "./schema"

function required(name: string) {
  const value = process.env[name]
  if (!value?.trim()) throw new Error(`${name} is required`)
  return value
}

const secret = required("BETTER_AUTH_SECRET")
const databaseUrl = required("DATABASE_URL")
const baseUrl = URL.parse(required("BETTER_AUTH_URL"))
if (
  !baseUrl ||
  !["http:", "https:"].includes(baseUrl.protocol) ||
  baseUrl.href !== `${baseUrl.origin}/`
) {
  throw new Error("BETTER_AUTH_URL must be an HTTP(S) origin")
}
export const authOrigin = baseUrl.origin
const loopbackOrigin = ["127.0.0.1", "localhost", "[::1]"].includes(
  baseUrl.hostname
)
const trustedIpHeader = loopbackOrigin
  ? null
  : required("AUTH_TRUSTED_IP_HEADER").trim().toLowerCase()
if (
  trustedIpHeader &&
  (!/^x-[a-z0-9-]+$/.test(trustedIpHeader) ||
    trustedIpHeader === "x-forwarded-for" ||
    baseUrl.protocol !== "https:")
) {
  throw new Error("Public auth requires HTTPS and a trusted client IP header")
}

export const authClientIpHeader = "x-couples-auth-client-ip"

export function getAuthClientIp(headers: Headers) {
  if (!trustedIpHeader) return "127.0.0.1"
  const address = headers.get(trustedIpHeader)
  return address && isIP(address) ? address : null
}

const poolOptions = {
  connectionString: databaseUrl,
  connectionTimeoutMillis: 3000,
  statement_timeout: 4000,
  query_timeout: 5000,
}
const pool = new Pool(poolOptions)
pool.on("error", () => console.error("DATABASE_POOL_ERROR"))
export const db = drizzle({ client: pool, schema })

// Lock holders must leave the auth pool available to complete their operations.
const passwordPool = new Pool({ ...poolOptions, max: 2 })
passwordPool.on("error", () => console.error("DATABASE_POOL_ERROR"))
const passwordLocks = drizzle({ client: passwordPool })

export async function withPasswordOperation(
  credential: { email: string } | { resetToken: string },
  run: () => Promise<Response>
) {
  const [owner] =
    "email" in credential
      ? await db
          .select({ id: schema.user.id })
          .from(schema.user)
          .where(eq(schema.user.email, credential.email))
          .limit(1)
      : await db
          .select({ id: schema.verification.value })
          .from(schema.verification)
          .where(
            eq(
              schema.verification.identifier,
              createHash("sha256")
                .update(`reset-password:${credential.resetToken}`)
                .digest("base64url")
            )
          )
          .limit(1)

  if (!owner) return run()
  return passwordLocks.transaction(async (transaction) => {
    const key = `couples:password:${owner.id}`
    await transaction.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${key}, 0))`
    )
    return run()
  })
}

const smtpMode = required("SMTP_MODE")
const smtpHost = required("SMTP_HOST")
const smtpPort = Number(required("SMTP_PORT"))
const smtpFrom = required("SMTP_FROM")
if (
  !["mailpit", "smtps", "starttls"].includes(smtpMode) ||
  !Number.isInteger(smtpPort) ||
  smtpPort < 1 ||
  smtpPort > 65535 ||
  (smtpMode === "mailpit" && smtpHost !== "127.0.0.1")
) {
  throw new Error("Invalid SMTP configuration")
}
const mailpit = smtpMode === "mailpit"
const smtp = createTransport({
  host: smtpHost,
  port: smtpPort,
  secure: smtpMode === "smtps",
  requireTLS: smtpMode === "starttls",
  ignoreTLS: mailpit,
  tls: { rejectUnauthorized: true },
  auth: mailpit
    ? undefined
    : { user: required("SMTP_USER"), pass: required("SMTP_PASSWORD") },
  connectionTimeout: 3000,
  greetingTimeout: 3000,
  socketTimeout: 5000,
})

export function scheduleAccountMail(to: string, subject: string, text: string) {
  after(async () => {
    try {
      await smtp.sendMail({ from: smtpFrom, to, subject, text })
    } catch {
      console.error("AUTH_MAIL_DELIVERY_FAILED")
    }
  })
  return Promise.resolve()
}

const databaseTarget = URL.parse(databaseUrl)
const localTest =
  process.env.PHASE2_TEST === "1" &&
  authOrigin === "http://127.0.0.1:3100" &&
  databaseTarget !== null &&
  ["postgres:", "postgresql:"].includes(databaseTarget.protocol) &&
  databaseTarget.hostname === "127.0.0.1" &&
  databaseTarget.port === "55432" &&
  databaseTarget.username === "couples_test" &&
  databaseTarget.pathname === "/couples_test" &&
  !/[?#\s]/u.test(databaseUrl)
const testRate = { window: 60, max: 120 }

export const auth = betterAuth({
  baseURL: authOrigin,
  secret,
  trustedOrigins: [authOrigin],
  database: drizzleAdapter(db, { provider: "pg", schema, transaction: true }),
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: true,
    autoSignIn: false,
    minPasswordLength: 12,
    maxPasswordLength: 128,
    revokeSessionsOnPasswordReset: true,
    resetPasswordTokenExpiresIn: 3600,
    sendResetPassword: ({ user, url }) =>
      scheduleAccountMail(
        user.email,
        "Восстановление пароля",
        `Установите новый пароль по ссылке:\n\n${url}`
      ),
  },
  emailVerification: {
    sendOnSignUp: true,
    autoSignInAfterVerification: false,
    expiresIn: localTest ? 15 : 3600,
    sendVerificationEmail: ({ user, url }) =>
      scheduleAccountMail(
        user.email,
        "Подтверждение электронной почты",
        `Подтвердите адрес электронной почты по ссылке:\n\n${url}`
      ),
  },
  verification: { storeIdentifier: "hashed" },
  session: { cookieCache: { enabled: false }, disableSessionRefresh: true },
  advanced: {
    useSecureCookies: baseUrl.protocol === "https:",
    ipAddress: { ipAddressHeaders: [authClientIpHeader] },
  },
  rateLimit: {
    enabled: true,
    customRules: localTest
      ? {
          "/sign-up/email": testRate,
          "/sign-in/email": testRate,
          "/sign-out": testRate,
          "/send-verification-email": testRate,
          "/request-password-reset": testRate,
          "/reset-password": testRate,
        }
      : undefined,
  },
  logger: {
    level: "error",
    log: () => console.error("AUTH_LIBRARY_ERROR"),
  },
})

export async function getVerifiedSession(headers: Headers) {
  const session = await auth.api.getSession({ headers })
  return {
    identity: session?.user.emailVerified
      ? {
          userId: session.user.id,
          sessionId: session.session.id,
          sessionView: createHmac("sha256", secret)
            .update("couples:session-view:v1:")
            .update(session.session.id)
            .digest("base64url"),
        }
      : null,
  }
}

export async function revokeSession(userId: string, sessionId: string) {
  await db
    .delete(schema.session)
    .where(
      and(eq(schema.session.id, sessionId), eq(schema.session.userId, userId))
    )
}

export function privateHeaders(source?: Headers) {
  const headers = new Headers({ "Cache-Control": "private, no-store" })
  for (const cookie of source?.getSetCookie() ?? []) {
    headers.append("Set-Cookie", cookie)
  }
  return headers
}

export async function readJsonBody(request: Request, limit: number) {
  const mime = request.headers.get("content-type")?.split(";", 1)[0]
  if (mime?.trim().toLowerCase() !== "application/json") {
    return { status: 415 } as const
  }
  const reader = request.body?.getReader()
  if (!reader) return { status: 400 } as const

  const decoder = new TextDecoder("utf-8", { fatal: true })
  let size = 0
  let text = ""
  try {
    while (true) {
      const chunk = await reader.read()
      if (chunk.done) break
      size += chunk.value.byteLength
      if (size > limit) {
        void reader.cancel().catch(() => {})
        return { status: 413 } as const
      }
      text += decoder.decode(chunk.value, { stream: true })
    }
    const value: unknown = JSON.parse(text + decoder.decode())
    return { status: 200, value } as const
  } catch {
    return { status: 400 } as const
  } finally {
    reader.releaseLock()
  }
}
