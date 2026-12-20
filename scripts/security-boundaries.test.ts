import assert from "node:assert/strict"
import { beforeEach, test } from "node:test"
// @ts-expect-error registerHooks was added after @types/node 20.
import { registerHooks } from "node:module"

const origin = "https://notes.example.org"
Object.assign(process.env, {
  BETTER_AUTH_URL: origin,
  BETTER_AUTH_SECRET: "synthetic-auth-secret-12345678901234567890",
  DATABASE_URL: "postgresql://127.0.0.1:1/unused_security_test",
  YANDEX_CLIENT_ID: "synthetic-client-id",
  YANDEX_CLIENT_SECRET: "synthetic-client-secret",
})

const authHooks = registerHooks({
  resolve(
    specifier: string,
    context: unknown,
    next: (s: string, c: unknown) => unknown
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
    next: (u: string, c: unknown) => unknown
  ) {
    if (url === "test:server-only")
      return { format: "module", shortCircuit: true, source: "export {}" }
    return next(url, context)
  },
})
const { auth, readJsonBody } = await import("../lib/server/auth.ts")
authHooks.deregister()

function bodyRequest(body: BodyInit, contentType = "application/json") {
  return new Request(origin, {
    method: "POST",
    headers: { "Content-Type": contentType },
    body,
  })
}

test("JSON reader requires application/json and valid JSON", async () => {
  assert.equal(
    (await readJsonBody(bodyRequest("{}", "text/plain"), 64)).status,
    415
  )
  assert.equal((await readJsonBody(bodyRequest("{"), 64)).status, 400)
  assert.deepEqual(await readJsonBody(bodyRequest('{"ok":true}'), 64), {
    status: 200,
    value: { ok: true },
  })
})

test("JSON reader rejects malformed UTF-8 and counts bytes across chunks", async () => {
  assert.equal(
    (
      await readJsonBody(
        bodyRequest(new Uint8Array([0x7b, 0xc3, 0x28, 0x7d])),
        64
      )
    ).status,
    400
  )
  const chunks = [
    new TextEncoder().encode('{"x":"'),
    new TextEncoder().encode('я"}'),
  ]
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(chunk)
      controller.close()
    },
  })
  const request = new Request(origin, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: stream,
    // @ts-expect-error Node requires duplex for a streamed request body.
    duplex: "half",
  })
  assert.equal((await readJsonBody(request, 9)).status, 413)
})

test("real Better Auth rejects missing or forged OAuth state before external requests", async (context) => {
  const fetchMock = context.mock.method(globalThis, "fetch", async () => {
    throw new Error("Unexpected external request")
  })
  const errorLog = context.mock.method(console, "error", () => {})
  const authContext = await auth.$context
  assert.equal(authContext.oauthConfig.storeStateStrategy, "database")
  let stored = false
  const verification = context.mock.method(
    authContext.internalAdapter,
    "findVerificationValue",
    async () =>
      stored
        ? {
            id: "synthetic-id",
            identifier: "synthetic-identifier",
            value: JSON.stringify({
              callbackURL: `${origin}/`,
              codeVerifier: "synthetic-verifier",
              oauthState: "synthetic-state",
              expiresAt: Date.now() + 60_000,
            }),
            expiresAt: new Date(Date.now() + 60_000),
            createdAt: new Date(),
            updatedAt: new Date(),
          }
        : null
  )

  async function callback(query: string, cookie?: string) {
    return auth.handler(
      new Request(
        `${origin}/api/auth/callback/yandex?code=synthetic-code${query}`,
        {
          headers: {
            "x-couples-auth-client-ip": "192.0.2.1",
            ...(cookie ? { cookie } : {}),
          },
        }
      )
    )
  }

  const missing = await callback("")
  assert.equal(missing.status, 302)
  assert.equal(
    missing.headers.get("Location"),
    `${origin}/api/auth/error?error=state_not_found`
  )
  assert.equal(verification.mock.calls.length, 0)

  const forged = await callback("&state=synthetic-state")
  assert.equal(forged.status, 302)
  assert.equal(
    forged.headers.get("Location"),
    `${origin}/api/auth/error?error=state_mismatch`
  )

  stored = true
  const cookieName = authContext.createAuthCookie("state").name
  const badCookie = await callback(
    "&state=synthetic-state",
    `${cookieName}=synthetic-invalid-signature`
  )
  assert.equal(badCookie.status, 302)
  assert.equal(
    badCookie.headers.get("Location"),
    `${origin}/api/auth/error?error=state_mismatch`
  )
  assert.equal(verification.mock.calls.length, 2)
  assert.equal(fetchMock.mock.calls.length, 0)
  assert.doesNotMatch(
    JSON.stringify(errorLog.mock.calls.map((call) => call.arguments)),
    /synthetic-code|synthetic-state/
  )
})

const identity = { userId: "owner", sessionId: "session", sessionView: "view" }
const state = {
  identity: identity as typeof identity | null,
  calls: [] as string[],
  fail: false,
}
Object.assign(globalThis, {
  securityBoundaryTest: state,
  securityReadJsonBody: readJsonBody,
})
const routeHooks = registerHooks({
  resolve(
    specifier: string,
    context: unknown,
    next: (s: string, c: unknown) => unknown
  ) {
    if (specifier === "@/lib/server/auth")
      return { url: "test:boundary-auth", shortCircuit: true }
    if (specifier === "@/lib/server/notes")
      return { url: "test:boundary-notes", shortCircuit: true }
    if (specifier === "@/lib/server/pair")
      return { url: "test:boundary-pair", shortCircuit: true }
    if (specifier === "@/lib/private-note")
      return next(
        new URL("../lib/private-note.ts", import.meta.url).href,
        context
      )
    if (specifier === "@/lib/display-name")
      return next(
        new URL("../lib/display-name.ts", import.meta.url).href,
        context
      )
    if (specifier === "@/lib/server/schema")
      return next(
        new URL("../lib/server/schema.ts", import.meta.url).href,
        context
      )
    return next(specifier, context)
  },
  load(
    url: string,
    context: unknown,
    next: (u: string, c: unknown) => unknown
  ) {
    if (url === "test:boundary-auth")
      return {
        format: "module",
        shortCircuit: true,
        source: `
        const state = globalThis.securityBoundaryTest
        export const authOrigin = ${JSON.stringify(origin)}
        export const getVerifiedSession = async () => ({ identity: state.identity })
        export const privateHeaders = () => new Headers({ 'Cache-Control': 'private, no-store' })
        export const readJsonBody = globalThis.securityReadJsonBody
        export const scheduleAccountMail = (to, subject, text) => { state.calls.push(to, text.split('\\n').at(-1)) }
        export const db = { select: () => { throw Error('synthetic-secret-database-error') }, transaction: () => { throw Error('synthetic-secret-database-error') } }
      `,
      }
    if (url === "test:boundary-notes")
      return {
        format: "module",
        shortCircuit: true,
        source: `
        const state = globalThis.securityBoundaryTest
        const call = name => { state.calls.push(name); if (state.fail) throw Error('synthetic-secret-database-error') }
        export const listNotes = async () => { call('list'); return [] }
        export const getNote = async () => { call('get'); return undefined }
        export const createNote = async () => { call('create'); return { status: 201, note: {} } }
        export const updateNote = async () => { call('update'); return { status: 404 } }
        export const deleteNote = async () => { call('delete'); return { status: 404 } }
      `,
      }
    if (url === "test:boundary-pair")
      return {
        format: "module",
        shortCircuit: true,
        source: `
        const state = globalThis.securityBoundaryTest
        export const getPairStatus = async () => { state.calls.push('pair'); throw Error('synthetic-secret-database-error') }
        export const requestOwnerConfirmation = async () => { state.calls.push('request-owner'); return { status: 200, email: 'owner@example.invalid', token: 'a'.repeat(64) } }
        export const confirmPairOwner = async () => { state.calls.push('confirm-owner'); return { status: 200 } }
        export const createPairInvitation = async () => { state.calls.push('invite'); return { status: 200, token: 'b'.repeat(64) } }
        export const acceptPairInvitation = async () => { state.calls.push('accept'); throw Error('synthetic-secret-database-error') }
      `,
      }
    return next(url, context)
  },
})
const notes = await import("../app/api/notes/route.ts")
const note = await import("../app/api/notes/[id]/route.ts")
const pair = await import("../app/api/pair/route.ts")
const pairAction = await import("../app/api/pair/[action]/route.ts")
const profile = await import("../app/api/profile/route.ts")
routeHooks.deregister()

beforeEach(() => {
  state.identity = identity
  state.calls = []
  state.fail = false
})

function request(
  path: string,
  method = "GET",
  body?: unknown,
  headers: Record<string, string> = {}
) {
  return new Request(origin + path, {
    method,
    headers: {
      origin,
      "Content-Type": "application/json",
      "X-Session-View": "view",
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
}
const noteParams = {
  params: Promise.resolve({ id: "11111111-1111-4111-8111-111111111111" }),
}
const inviteParams = { params: Promise.resolve({ action: "invite" }) }

test("private read routes reject anonymous requests without touching storage", async () => {
  state.identity = null
  for (const response of [
    await notes.GET(request("/api/notes")),
    await note.GET(request("/api/notes/id"), noteParams),
    await pair.GET(request("/api/pair")),
    await profile.GET(request("/api/profile")),
  ]) {
    assert.equal(response.status, 401)
    assert.equal(response.headers.get("Cache-Control"), "private, no-store")
  }
  assert.deepEqual(state.calls, [])
})

test("mutations reject a foreign or absent Origin before writes", async () => {
  for (const badOrigin of ["https://attacker.example", ""]) {
    const headers = { origin: badOrigin }
    assert.equal(
      (await notes.POST(request("/api/notes", "POST", {}, headers))).status,
      403
    )
    assert.equal(
      (
        await note.PATCH(
          request("/api/notes/id", "PATCH", {}, headers),
          noteParams
        )
      ).status,
      403
    )
    assert.equal(
      (
        await pairAction.POST(
          request(
            "/api/pair/invite",
            "POST",
            { email: "test@example.org" },
            headers
          ),
          inviteParams
        )
      ).status,
      403
    )
    assert.equal(
      (
        await profile.PATCH(
          request("/api/profile", "PATCH", { name: "Test" }, headers)
        )
      ).status,
      403
    )
  }
  assert.deepEqual(state.calls, [])
})

test("mutations reject stale session view before writing", async () => {
  const headers = { "X-Session-View": "old-view" }
  assert.equal(
    (await notes.POST(request("/api/notes", "POST", {}, headers))).status,
    409
  )
  assert.equal(
    (
      await note.PATCH(
        request("/api/notes/id", "PATCH", {}, headers),
        noteParams
      )
    ).status,
    409
  )
  assert.equal(
    (
      await pairAction.POST(
        request(
          "/api/pair/invite",
          "POST",
          { email: "test@example.org" },
          headers
        ),
        inviteParams
      )
    ).status,
    409
  )
  assert.equal(
    (
      await profile.PATCH(
        request("/api/profile", "PATCH", { name: "Test" }, headers)
      )
    ).status,
    409
  )
  assert.deepEqual(state.calls, [])
})

test("invalid note views and IDs are rejected before storage access", async () => {
  assert.equal((await notes.GET(request("/api/notes?view=all"))).status, 400)
  const invalid = { params: Promise.resolve({ id: "not-a-uuid" }) }
  assert.equal((await note.GET(request("/api/notes/id"), invalid)).status, 404)
  assert.equal(
    (await note.PATCH(request("/api/notes/id", "PATCH", {}, {}), invalid))
      .status,
    404
  )
  assert.deepEqual(state.calls, [])
})

test("pair endpoints reject unexpected fields and malformed invitation tokens", async () => {
  const extra = await pairAction.POST(
    request("/api/pair/invite", "POST", {
      email: "test@example.org",
      role: "admin",
    }),
    inviteParams
  )
  const badToken = await pairAction.POST(
    request("/api/pair/accept", "POST", { token: "../../bad" }),
    { params: Promise.resolve({ action: "accept" }) }
  )
  const multiple = await pairAction.POST(
    request("/api/pair/invite", "POST", {
      email: "alias,recipient@example.org",
    }),
    inviteParams
  )
  assert.equal(multiple.status, 422)
  assert.equal(extra.status, 422)
  assert.equal(badToken.status, 404)
  assert.deepEqual(state.calls, [])
})

test("backend errors do not expose database details", async () => {
  state.fail = true
  for (const response of [
    await notes.GET(request("/api/notes")),
    await note.GET(request("/api/notes/id"), noteParams),
    await pair.GET(request("/api/pair")),
    await profile.GET(request("/api/profile")),
  ]) {
    assert.equal(response.status, 503)
    assert.equal(response.headers.get("Cache-Control"), "private, no-store")
    assert.doesNotMatch(
      await response.text(),
      /synthetic-secret-database-error/
    )
  }
})

test("pair mail links target one address and keep the proof in the fragment", async () => {
  for (const [action, body, address, key, letter] of [
    ["request-owner", {}, "owner@example.invalid", "owner", "a"],
    [
      "invite",
      { email: "Partner@Example.invalid" },
      "partner@example.invalid",
      "token",
      "b",
    ],
  ] as const) {
    state.calls = []
    const response = await pairAction.POST(
      request(`/api/pair/${action}`, "POST", body),
      { params: Promise.resolve({ action }) }
    )
    assert.deepEqual(await response.json(), { ok: true })
    assert.deepEqual(state.calls, [
      action,
      address,
      `${origin}/pair/accept#${key}=${letter.repeat(64)}`,
    ])
  }
})

test("owner actions require the current session, expected origin and exact payload", async () => {
  for (const [action, body] of [
    ["request-owner", {}],
    ["confirm-owner", { token: "a".repeat(64) }],
  ] as const) {
    const post = (data: unknown, headers: Record<string, string> = {}) =>
      pairAction.POST(request(`/api/pair/${action}`, "POST", data, headers), {
        params: Promise.resolve({ action }),
      })
    state.identity = identity
    assert.equal(
      (await post({ ...body, email: "other@example.invalid" })).status,
      422
    )
    assert.equal(
      (await post(body, { origin: "https://elsewhere.invalid" })).status,
      403
    )
    assert.equal((await post(body, { "X-Session-View": "wrong" })).status, 409)
    state.identity = null
    assert.equal((await post(body)).status, 401)
  }
  assert.deepEqual(state.calls, [])
})
