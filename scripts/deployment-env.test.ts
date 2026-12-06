import assert from "node:assert/strict"
import { test } from "node:test"
import { validateDeploymentEnvironment } from "../lib/server/deployment-env.ts"
import { GET } from "../app/api/health/route.ts"

const valid: NodeJS.ProcessEnv = {
  NODE_ENV: "production",
  DATABASE_URL:
    "postgresql://user:synthetic-db-password@db.example.org:5432/notes",
  BETTER_AUTH_URL: "https://notes.example.org",
  BETTER_AUTH_SECRET: "synthetic-auth-secret-12345678901234567890",
  YANDEX_CLIENT_ID: "synthetic-client-id",
  YANDEX_CLIENT_SECRET: "synthetic-client-secret",
}

function rejects(env: NodeJS.ProcessEnv, name: string) {
  assert.throws(
    () => validateDeploymentEnvironment(env),
    (error: Error) => {
      assert.match(error.message, new RegExp(name))
      for (const secret of [
        valid.BETTER_AUTH_SECRET,
        valid.YANDEX_CLIENT_SECRET,
        valid.DATABASE_URL,
      ]) {
        assert.ok(secret && !error.message.includes(secret))
      }
      return true
    }
  )
}

test("accepts a complete HTTPS deployment environment", () => {
  for (const header of [undefined, "x-forwarded-for", "x-real-ip"]) {
    assert.doesNotThrow(() =>
      validateDeploymentEnvironment({
        ...valid,
        AUTH_TRUSTED_IP_HEADER: header,
      })
    )
  }
})

test("rejects missing, empty and placeholder required values", () => {
  for (const name of [
    "DATABASE_URL",
    "BETTER_AUTH_URL",
    "BETTER_AUTH_SECRET",
    "YANDEX_CLIENT_ID",
    "YANDEX_CLIENT_SECRET",
  ]) {
    for (const value of [undefined, "", "   ", "placeholder"]) {
      rejects({ ...valid, [name]: value }, name)
    }
  }
})

test("rejects unsafe deployment configuration without disclosing secrets", () => {
  for (const [name, values] of Object.entries({
    BETTER_AUTH_SECRET: ["short"],
    BETTER_AUTH_URL: [
      "http://notes.example.org",
      "https://notes.example.org/path",
      "https://notes.example.org/?a=1",
      "https://localhost",
    ],
    DATABASE_URL: [
      "postgres://user@db.example.org/notes",
      "postgres://:pass@db.example.org/notes",
      "https://user:pass@db.example.org/notes",
      "postgres://user:pass@db.example.org/",
    ],
    AUTH_TRUSTED_IP_HEADER: ["forwarded", "x-bad header"],
    PHASE2_TEST: ["1"],
  })) {
    for (const value of values) rejects({ ...valid, [name]: value }, name)
  }
})

test("health response is not cached", async () => {
  const response = GET()
  assert.equal(response.status, 200)
  assert.equal(response.headers.get("cache-control"), "no-store")
  assert.deepEqual(await response.json(), { ok: true })
})
