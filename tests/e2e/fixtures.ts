import { createHmac, randomBytes, randomUUID } from "node:crypto"
import {
  test as base,
  expect,
  type Browser,
  type BrowserContext,
  type Page,
} from "@playwright/test"
import { getCookies } from "better-auth/cookies"
import { Pool } from "pg"

import { authSecret, baseURL, flowDatabaseURL } from "./environment"

export type TestAccount = {
  page: Page
  context: BrowserContext
  userId: string
  reauthenticate: () => Promise<void>
}

export async function withAccount(
  context: BrowserContext,
  page: Page,
  runTest: (account: TestAccount) => Promise<void>
) {
  const pool = new Pool({
    connectionString: flowDatabaseURL(),
    max: 1,
    connectionTimeoutMillis: 3000,
    statement_timeout: 5000,
  })
  const userId = randomUUID()
  try {
    await pool.query(
      'INSERT INTO "user" (id, name, email) VALUES ($1, $2, $3)',
      [userId, "E2E User", `${userId}@example.invalid`]
    )
    await pool.query(
      "INSERT INTO account (id, account_id, provider_id, user_id, updated_at) VALUES ($1, $2, $3, $4, now())",
      [randomUUID(), userId, "yandex", userId]
    )

    async function reauthenticate() {
      const token = randomBytes(32).toString("hex")
      await pool.query(
        "INSERT INTO session (id, token, user_id, expires_at, updated_at) VALUES ($1, $2, $3, now() + interval '1 hour', now())",
        [randomUUID(), token, userId]
      )
      // Better Call signs the token with HMAC-SHA256 and URL-encodes the value.
      const signature = createHmac("sha256", authSecret)
        .update(token)
        .digest("base64")
      await context.addCookies([
        {
          name: getCookies({ baseURL }).sessionToken.name,
          value: encodeURIComponent(`${token}.${signature}`),
          url: baseURL,
          httpOnly: true,
          secure: false,
          sameSite: "Lax",
        },
      ])
    }

    await reauthenticate()
    await runTest({ page, context, userId, reauthenticate })
  } finally {
    // Accounts have unique IDs; the runner removes the whole disposable database.
    await pool.end()
  }
}

async function separateAccount(
  { browser }: { browser: Browser },
  use: (account: TestAccount) => Promise<void>
) {
  const context = await browser.newContext({ baseURL })
  try {
    await withAccount(context, await context.newPage(), use)
  } finally {
    await context.close()
  }
}

export const test = base.extend<{
  account: TestAccount
  otherAccount: TestAccount
  thirdAccount: TestAccount
  fourthAccount: TestAccount
}>({
  account: async ({ context, page }, use) => {
    await withAccount(context, page, use)
  },
  otherAccount: separateAccount,
  thirdAccount: separateAccount,
  fourthAccount: separateAccount,
})

export { expect }
