import assert from "node:assert/strict"
import { test, beforeEach } from "node:test"
// Node 24 provides loader hooks. The project still uses the Node 20 type package.
// @ts-expect-error registerHooks was added after @types/node 20.
import { registerHooks } from "node:module"

const origin = "https://notes.example.org"
const state = {
  identity: null as null | {
    userId: string
    sessionId: string
    sessionView: string
  },
  forwarded: null as Request | null,
  clientIp: "192.0.2.1" as string | null,
  response: Response.json({
    url: "https://oauth.yandex.com/authorize?state=test",
  }),
  revoked: false,
}
Object.assign(globalThis, { oauthRouteTest: state })

const hooks = registerHooks({
  resolve(
    specifier: string,
    context: unknown,
    nextResolve: (specifier: string, context: unknown) => unknown
  ) {
    if (specifier === "@/lib/server/auth")
      return { url: "test:auth", shortCircuit: true }
    return nextResolve(specifier, context)
  },
  load(
    url: string,
    context: unknown,
    nextLoad: (url: string, context: unknown) => unknown
  ) {
    if (url !== "test:auth") return nextLoad(url, context)
    return {
      format: "module",
      shortCircuit: true,
      source: `
        const state = globalThis.oauthRouteTest
        export const authOrigin = ${JSON.stringify(origin)}
        export const authClientIpHeader = 'x-couples-auth-client-ip'
        export const auth = { handler: async request => { state.forwarded = request; return state.response } }
        export const getAuthClientIp = () => state.clientIp
        export const getVerifiedSession = async (headers) => ({ identity: headers.get("cookie")==="session=synthetic" ? {...state.identity,sessionId:"new"} : state.identity })
        export const revokeSession = async () => { state.revoked = true }
        export const privateHeaders = source => {
          const headers = new Headers({ 'Cache-Control': 'private, no-store' })
          for (const cookie of source?.getSetCookie() ?? []) headers.append('Set-Cookie', cookie)
          return headers
        }
        export const readJsonBody = async request => ({ status: 200, value: await request.json() })
      `,
    }
  },
})
const { GET, POST } = await import("../app/api/auth/[...path]/route.ts")
hooks.deregister()

beforeEach(() => {
  state.identity = null
  state.forwarded = null
  state.clientIp = "192.0.2.1"
  state.revoked = false
  state.response = Response.json({
    url: "https://oauth.yandex.com/authorize?state=test",
  })
})

function forwardedRequest(): Request {
  assert.ok(state.forwarded)
  return state.forwarded
}

function post(path: string, body = {}, headers: Record<string, string> = {}) {
  return new Request(origin + "/api/auth/" + path, {
    method: "POST",
    headers: { origin, "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  })
}

test("password routes are closed", async () => {
  for (const path of [
    "sign-in/email",
    "sign-up/email",
    "reset-password",
    "send-verification-email",
  ]) {
    assert.equal((await POST(post(path))).status, 404)
  }
  assert.equal(state.forwarded, null)
})

test("OAuth start rejects a foreign origin", async () => {
  assert.equal(
    (
      await POST(
        post("sign-in/social", {}, { origin: "https://attacker.example" })
      )
    ).status,
    403
  )
  assert.equal(state.forwarded, null)
})

test("OAuth start still rejects a missing trusted IP without logging headers", async (context) => {
  const log = context.mock.method(console, "info", () => {})
  state.clientIp = null
  const request = post(
    "sign-in/social",
    {},
    {
      cookie: "session=synthetic-session-secret",
      authorization: "Bearer synthetic-token-secret",
      "x-forwarded-for": "192.0.2.2, 192.0.2.3",
    }
  )

  assert.equal((await POST(request)).status, 503)
  assert.equal(state.forwarded, null)

  assert.equal(log.mock.calls.length, 0)
})

test("OAuth start fixes provider and redirects and preserves the state cookie", async () => {
  state.response.headers.append(
    "Set-Cookie",
    "oauth_state=test; HttpOnly; Secure"
  )
  const response = await POST(
    post("sign-in/social", {
      provider: "attacker",
      callbackURL: "https://attacker.example",
    })
  )
  assert.equal(response.status, 200)
  assert.ok(state.forwarded)
  assert.deepEqual(await forwardedRequest().json(), {
    provider: "yandex",
    callbackURL: origin + "/",
    errorCallbackURL: origin + "/?error=oauth",
    disableRedirect: true,
  })
  assert.equal(response.headers.getSetCookie().length, 1)
})

test("account linking requires the current session view", async () => {
  assert.equal((await POST(post("link-social"))).status, 401)
  state.identity = { userId: "user", sessionId: "session", sessionView: "view" }
  assert.equal((await POST(post("link-social"))).status, 409)
  assert.equal(state.forwarded, null)
  assert.equal(
    (await POST(post("link-social", {}, { "X-Session-View": "view" }))).status,
    200
  )
  assert.ok(state.forwarded)
  assert.equal(
    (await forwardedRequest().json()).callbackURL,
    origin + "/profile"
  )
})

test("callback passes code and state to Better Auth and preserves session cookies", async () => {
  state.response = new Response(null, {
    status: 302,
    headers: {
      Location: origin + "/",
      "Set-Cookie": "session=test; HttpOnly; Secure",
    },
  })
  const response = await GET(
    new Request(origin + "/api/auth/callback/yandex?code=code&state=state")
  )
  assert.equal(response.status, 302)
  assert.equal(
    state.forwarded?.url,
    origin + "/api/auth/callback/yandex?code=code&state=state"
  )
  assert.equal(response.headers.getSetCookie().length, 1)
  assert.equal(response.headers.get("Cache-Control"), "private, no-store")
})

test("successful OAuth replaces only the incoming session, cancellation preserves it", async () => {
  state.identity = { userId: "owner", sessionId: "old", sessionView: "view" }
  const callback = () =>
    GET(
      new Request(origin + "/api/auth/callback/yandex?code=synthetic", {
        headers: { cookie: "session=old" },
      })
    )
  for (const cookie of ["state=; Max-Age=0", "session=; Max-Age=0"]) {
    state.response = new Response(null, {
      status: 302,
      headers: { Location: origin + "/?error=oauth", "Set-Cookie": cookie },
    })
    await callback()
    assert.equal(state.revoked, false)
  }
  state.response = new Response(null, {
    status: 302,
    headers: {
      Location: origin + "/",
      "Set-Cookie": "session=synthetic; HttpOnly; Secure",
    },
  })
  assert.equal((await callback()).status, 302)
  assert.equal(state.revoked, true)
})

test("callback refuses an external redirect and shows an error for a failed exchange", async () => {
  for (const response of [
    Response.redirect("https://attacker.example"),
    new Response(null, { status: 400 }),
  ]) {
    state.response = response
    const result = await GET(
      new Request(origin + "/api/auth/callback/yandex?error=access_denied")
    )
    assert.equal(result.headers.get("Location"), origin + "/?error=oauth")
    assert.equal(result.headers.get("Set-Cookie"), null)
  }
})

test("sign-out revokes only the matching session", async () => {
  state.identity = { userId: "user", sessionId: "session", sessionView: "view" }
  assert.equal((await POST(post("sign-out"))).status, 409)
  assert.equal(state.revoked, false)
  assert.equal(
    (await POST(post("sign-out", {}, { "X-Session-View": "view" }))).status,
    200
  )
  assert.equal(state.revoked, true)
})

test("invitation sign-in only selects a fixed return path, without the invitation", async () => {
  const response = await POST(
    post("sign-in/social", {
      returnTo: "pair",
      token: "not-forwarded",
      callbackURL: "https://elsewhere.invalid",
    })
  )
  assert.equal(response.status, 200)
  assert.deepEqual(await forwardedRequest().json(), {
    provider: "yandex",
    callbackURL: origin + "/pair/accept?resume=1",
    errorCallbackURL: origin + "/pair/accept?resume=1&error=oauth",
    disableRedirect: true,
  })
  await POST(post("sign-in/social", { returnTo: "https://elsewhere.invalid" }))
  assert.equal((await forwardedRequest().json()).callbackURL, origin + "/")
})
