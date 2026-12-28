import assert from "node:assert/strict"
import { beforeEach, test } from "node:test"
// @ts-expect-error registerHooks was added after @types/node 20.
import { registerHooks } from "node:module"

const origin = "https://notes.example.org"
const identity = { userId: "owner", sessionId: "session", sessionView: "view" }
const note = {
  id: "11111111-1111-4111-8111-111111111111",
  title: "Pottery",
  description: "Make a cup",
  secret: "private-marker",
  url: "https://private.invalid",
}
const state = {
  identity: identity as typeof identity | null,
  notes: [note],
  calls: [] as string[],
  revokeOnRead: 0,
  reserved: true,
  configuration: {
    TIMEWEB_AI_TOKEN: "synthetic-token",
    TIMEWEB_AI_MODEL: "synthetic-model",
  },
}
Object.assign(globalThis, { assistantTest: state })
const hooks = registerHooks({
  resolve(
    specifier: string,
    context: unknown,
    next: (s: string, c: unknown) => unknown
  ) {
    if (
      specifier === "node:process" &&
      (context as { parentURL?: string }).parentURL?.endsWith(
        "/lib/server/ai-gateway.ts"
      )
    )
      return { url: "test:assistant-config", shortCircuit: true }
    if (specifier === "server-only")
      return { url: "test:server-only", shortCircuit: true }
    if (specifier === "@/lib/server/auth" || specifier === "./auth")
      return { url: "test:assistant-auth", shortCircuit: true }
    if (specifier === "./notes")
      return { url: "test:assistant-notes", shortCircuit: true }
    if (specifier.startsWith("@/"))
      return next(
        new URL(`../${specifier.slice(2)}.ts`, import.meta.url).href,
        context
      )
    if (specifier === "./schema" || specifier === "./ai-gateway")
      return next(`${specifier}.ts`, context)
    return next(specifier, context)
  },
  load(
    url: string,
    context: unknown,
    next: (
      u: string,
      c: unknown
    ) => { source?: string | Uint8Array; [key: string]: unknown }
  ) {
    if (url === "test:assistant-config")
      return {
        format: "module",
        shortCircuit: true,
        source: "export const env = globalThis.assistantTest.configuration",
      }
    if (url === "test:server-only")
      return { format: "module", shortCircuit: true, source: "export {}" }
    if (url === "test:assistant-auth")
      return {
        format: "module",
        shortCircuit: true,
        source: `
      const state = globalThis.assistantTest
      export const authOrigin = ${JSON.stringify(origin)}
      export const privateHeaders = () => new Headers({ "Cache-Control": "private, no-store" })
      export const getVerifiedSession = async () => ({ identity: state.identity })
      export const db = { update: () => ({ set: () => ({ where: () => ({ returning: async () => state.reserved ? [{ requestCount: 1 }] : [] }) }) }) }
      export async function readJsonBody(request, limit) {
        if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) return { status: 415 }
        const bytes = new Uint8Array(await request.arrayBuffer())
        if (bytes.length > limit) return { status: 413 }
        try { return { status: 200, value: JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)) } }
        catch { return { status: 400 } }
      }
    `,
      }
    if (url === "test:assistant-notes")
      return {
        format: "module",
        shortCircuit: true,
        source: `
      const state = globalThis.assistantTest
      export async function listAssistantNotes(userId) {
        state.calls.push(userId)
        return state.calls.length === state.revokeOnRead ? [] : structuredClone(state.notes)
      }
    `,
      }
    return next(url, context)
  },
})
const { POST } = await import("../app/api/assistant/route.ts")
hooks.deregister()

beforeEach(() => {
  state.identity = identity
  state.notes = [note]
  state.calls = []
  state.revokeOnRead = 0
  state.reserved = true
  state.configuration.TIMEWEB_AI_MODEL = "synthetic-model"
})

function request(
  body: string = JSON.stringify({ question: "Where?" }),
  headers: Record<string, string> = {}
) {
  return new Request(`${origin}/api/assistant`, {
    method: "POST",
    headers: {
      origin,
      "content-type": "application/json",
      "X-Session-View": "view",
      ...headers,
    },
    body,
  })
}
function completion(answer: string, sources: number[]) {
  return Response.json({
    choices: [{ message: { content: JSON.stringify({ answer, sources }) } }],
  })
}

test("origin, session and strict input are checked before reading notes or contacting the provider", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () => {
    throw Error("unexpected network")
  })
  for (const badOrigin of ["", "https://attacker.invalid"])
    assert.equal(
      (await POST(request(undefined, { origin: badOrigin }))).status,
      403
    )
  state.identity = null
  assert.equal((await POST(request())).status, 401)
  state.identity = identity
  assert.equal(
    (await POST(request(undefined, { "X-Session-View": "old" }))).status,
    409
  )
  for (const body of [
    "{",
    JSON.stringify({ question: "" }),
    JSON.stringify({ question: " ".repeat(4) }),
    JSON.stringify({ question: "a".repeat(1001) }),
    JSON.stringify({ question: "ok", model: "other" }),
    JSON.stringify({ question: 1 }),
  ]) {
    assert.ok((await POST(request(body))).status >= 400)
  }
  assert.equal((await POST(request("x".repeat(32769)))).status, 413)
  assert.equal(
    (await POST(request("{}", { "content-type": "text/plain" }))).status,
    415
  )
  assert.deepEqual(state.calls, [])
  assert.equal(fetch.mock.callCount(), 0)
})

test("empty and oversized selections never reach the provider", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () => {
    throw Error("unexpected network")
  })
  state.notes = []
  let response = await POST(request())
  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), {
    answer: "",
    sources: [],
    partial: false,
    empty: true,
  })
  assert.equal(response.headers.get("cache-control"), "private, no-store")
  state.notes = Array.from({ length: 1001 }, () => note)
  response = await POST(request())
  assert.deepEqual(await response.json(), {
    answer: "",
    sources: [],
    partial: true,
    empty: false,
  })
  assert.equal(fetch.mock.callCount(), 0)
})

test("quota denial returns 429 with Retry-After without network access", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () => {
    throw Error("unexpected network")
  })
  state.reserved = false
  const response = await POST(request())
  assert.equal(response.status, 429)
  assert.equal(response.headers.get("retry-after"), "60")
  assert.equal(fetch.mock.callCount(), 0)
})

test("provider receives bounded fields and server returns only approved sources", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () =>
    completion("Try pottery", [1])
  )
  const response = await POST(request())
  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), {
    answer: "Try pottery",
    sources: [{ id: note.id, title: note.title }],
    partial: false,
    empty: false,
  })
  assert.equal(response.headers.get("cache-control"), "private, no-store")
  assert.equal(fetch.mock.callCount(), 1)
  const [url, options] = fetch.mock.calls[0].arguments
  assert.equal(url, "https://api.timeweb.ai/v1/chat/completions")
  assert.equal(options?.method, "POST")
  assert.equal(options?.redirect, "error")
  assert.equal(options?.cache, "no-store")
  assert.equal(
    new Headers(options?.headers).get("authorization"),
    "Bearer synthetic-token"
  )
  const payload = JSON.parse(String(options?.body))
  assert.equal(payload.model, "synthetic-model")
  assert.deepEqual(
    Object.keys(payload).sort(),
    ["max_completion_tokens", "messages", "model"].sort()
  )
  assert.doesNotMatch(
    JSON.stringify(payload),
    /private-marker|private\.invalid|11111111-1111/
  )
  assert.deepEqual(JSON.parse(payload.messages[1].content), {
    question: "Where?",
    notes: [{ number: 1, title: note.title, description: note.description }],
  })
})

test("invalid provider output, unknown sources and oversized output are rejected", async (t) => {
  const values = [
    "not-json",
    JSON.stringify({ answer: "Found", sources: [] }),
    JSON.stringify({ answer: "Found", sources: [2] }),
    JSON.stringify({ answer: "Found", sources: [1.5] }),
    JSON.stringify({ answer: "Found", sources: [0] }),
    JSON.stringify({ answer: "Found", sources: ["1"] }),
    JSON.stringify({ answer: "a".repeat(65537), sources: [1] }),
  ]
  let content = ""
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({ choices: [{ message: { content } }] })
  )
  for (content of values) {
    const response = await POST(request())
    assert.ok(response.status >= 500)
    assert.doesNotMatch(await response.text(), /Found|private-marker/)
  }
})

test("provider failures do not expose provider data", async (t) => {
  let status = 402
  t.mock.method(
    globalThis,
    "fetch",
    async () => new Response("synthetic-provider-error", { status })
  )
  for (status of [402, 429, 500]) {
    const response = await POST(request())
    assert.ok(response.status >= 500)
    assert.doesNotMatch(await response.text(), /synthetic-provider-error/)
  }
})

test("access lost before sending cancels the provider call", async (t) => {
  state.revokeOnRead = 2
  const fetch = t.mock.method(globalThis, "fetch", async () => {
    throw Error("unexpected network")
  })
  const response = await POST(request())
  assert.equal(response.status, 409)
  assert.deepEqual(await response.json(), { code: "CONTEXT_CHANGED" })
  assert.equal(fetch.mock.callCount(), 0)
})

test("a partial search with no match still reports the limited scope", async (t) => {
  state.notes = [{ ...note, description: "🪴".repeat(1900) }]
  const fetch = t.mock.method(globalThis, "fetch", async () =>
    completion("", [])
  )
  const response = await POST(request())
  assert.deepEqual(await response.json(), {
    answer: "",
    sources: [],
    partial: true,
    empty: true,
  })
  assert.equal(fetch.mock.callCount(), 1)
})

test("a provider output cut short is rejected even when it parses", async (t) => {
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({
      choices: [
        {
          finish_reason: "length",
          message: {
            content: JSON.stringify({ answer: "Incomplete", sources: [1] }),
          },
        },
      ],
    })
  )
  assert.equal((await POST(request())).status, 502)
})

test("revoking a note while the request is in flight discards the answer", async (t) => {
  t.mock.method(globalThis, "fetch", async () => {
    state.notes = []
    return completion("Try pottery", [1])
  })
  const response = await POST(request())
  assert.equal(response.status, 409)
  assert.equal((await response.json()).code, "CONTEXT_CHANGED")
  assert.equal(response.headers.get("X-Session-View"), "view")
})

test("only numbers from the sent portion can be cited", async (t) => {
  state.notes = Array.from({ length: 30 }, (_, index) => ({
    ...note,
    title: `Note ${index}`,
    description: "я".repeat(1800),
  }))
  let sentCount = 0
  t.mock.method(
    globalThis,
    "fetch",
    async (_url: string | URL | Request, options?: RequestInit) => {
      const payload = JSON.parse(String(options?.body))
      const input = JSON.parse(payload.messages[1].content)
      sentCount = input.notes.length
      assert.ok(
        new TextEncoder().encode(String(options?.body)).length <= 24 * 1024
      )
      return completion("Hidden note", [state.notes.length])
    }
  )
  const response = await POST(request())
  assert.ok(sentCount > 0 && sentCount < state.notes.length)
  assert.equal(response.status, 502)
})

test("missing model configuration fails without a network request", async (t) => {
  state.configuration.TIMEWEB_AI_MODEL = ""
  const fetch = t.mock.method(globalThis, "fetch", async () => {
    throw Error("unexpected network")
  })
  assert.equal((await POST(request())).status, 503)
  assert.equal(fetch.mock.callCount(), 0)
})

test("an aborted provider request returns a safe timeout", async (t) => {
  t.mock.method(globalThis, "setTimeout", ((callback: () => void) => {
    callback()
    return 0
  }) as typeof setTimeout)
  t.mock.method(
    globalThis,
    "fetch",
    async (_url: string | URL | Request, options?: RequestInit) => {
      assert.equal(options?.signal?.aborted, true)
      throw new Error("synthetic-provider-error")
    }
  )
  const response = await POST(request())
  assert.equal(response.status, 504)
  assert.doesNotMatch(await response.text(), /synthetic-provider-error/)
})

test("a changed session during the provider request hides the answer", async (t) => {
  t.mock.method(globalThis, "fetch", async () => {
    state.identity = { ...identity, sessionView: "new-view" }
    return completion("Try pottery", [1])
  })
  const response = await POST(request())
  assert.equal(response.status, 409)
  assert.equal(response.headers.get("X-Session-View"), "new-view")
  assert.doesNotMatch(await response.text(), /Try pottery/)
})

test("an answer longer than 2000 characters is rejected", async (t) => {
  t.mock.method(globalThis, "fetch", async () =>
    completion("x".repeat(2001), [1])
  )
  assert.equal((await POST(request())).status, 502)
})

test("an empty answer with sources is rejected", async (t) => {
  t.mock.method(globalThis, "fetch", async () => completion("", [1]))
  assert.equal((await POST(request())).status, 502)
})

test("a truncated input selection reports partial on a valid answer", async (t) => {
  state.notes = Array.from({ length: 30 }, (_, index) => ({
    ...note,
    title: `Note ${index}`,
    description: "я".repeat(1800),
  }))
  t.mock.method(globalThis, "fetch", async () => completion("Found", [1]))
  const response = await POST(request())
  assert.equal(response.status, 200)
  assert.equal((await response.json()).partial, true)
})
