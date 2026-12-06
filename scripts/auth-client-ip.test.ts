import assert from "node:assert/strict"
import { test } from "node:test"
// @ts-expect-error registerHooks was added after @types/node 20.
import { registerHooks } from "node:module"

Object.assign(process.env, {
  BETTER_AUTH_URL: "https://notes.example.org",
  BETTER_AUTH_SECRET: "synthetic-auth-secret-12345678901234567890",
  DATABASE_URL: "postgresql://127.0.0.1:5432/unused_auth_test",
  YANDEX_CLIENT_ID: "synthetic-client-id",
  YANDEX_CLIENT_SECRET: "synthetic-client-secret",
})
delete process.env.AUTH_TRUSTED_IP_HEADER

const hooks = registerHooks({
  resolve(
    specifier: string,
    context: unknown,
    next: (specifier: string, context: unknown) => unknown
  ) {
    if (specifier === "server-only")
      return { url: "test:server-only", shortCircuit: true }
    if (specifier === "./schema") return next("./schema.ts", context)
    if (specifier === "next/server") return next("next/server.js", context)
    return next(specifier, context)
  },
  load(
    url: string,
    context: unknown,
    next: (url: string, context: unknown) => unknown
  ) {
    if (url === "test:server-only")
      return { format: "module", shortCircuit: true, source: "export {}" }
    return next(url, context)
  },
})
const { getAuthClientIp } = await import("../lib/server/auth.ts")
hooks.deregister()

test("Timeweb auth uses a single X-Forwarded-For IPv4 or IPv6 by default", () => {
  for (const address of ["192.0.2.1", "2001:db8::1"]) {
    assert.equal(
      getAuthClientIp(new Headers({ "x-forwarded-for": address })),
      address
    )
  }
})

test("auth rejects missing, invalid and chained proxy IPs", () => {
  assert.equal(getAuthClientIp(new Headers()), null)
  for (const address of ["", "not-an-ip", "192.0.2.1, 192.0.2.2"]) {
    assert.equal(
      getAuthClientIp(new Headers({ "x-forwarded-for": address })),
      null
    )
  }
})

test("untrusted client IP headers cannot replace the Timeweb address", () => {
  const headers = new Headers({
    "x-real-ip": "192.0.2.2",
    "x-couples-auth-client-ip": "192.0.2.3",
  })
  assert.equal(getAuthClientIp(headers), null)
  headers.set("x-forwarded-for", "192.0.2.1")
  assert.equal(getAuthClientIp(headers), "192.0.2.1")
})
