import assert from "node:assert/strict"
import { beforeEach, test } from "node:test"
// @ts-expect-error registerHooks was added after @types/node 20.
import { registerHooks } from "node:module"

const origin = "https://notes.example.org"
const noteId = "11111111-1111-4111-8111-111111111111"
const identity = { userId: "owner", sessionId: "session", sessionView: "view" }
const state = {
  identity: identity as typeof identity | null,
  status: 204,
  fail: false,
  calls: [] as { identity: typeof identity; id: string }[],
}
Object.assign(globalThis, { notesDeleteTest: state })

const hooks = registerHooks({
  resolve(
    specifier: string,
    context: unknown,
    next: (s: string, c: unknown) => unknown
  ) {
    if (specifier === "@/lib/private-note")
      return next(
        new URL("../lib/private-note.ts", import.meta.url).href,
        context
      )
    if (specifier === "@/lib/server/auth")
      return { url: "test:delete-auth", shortCircuit: true }
    if (specifier === "@/lib/server/notes")
      return { url: "test:delete-notes", shortCircuit: true }
    return next(specifier, context)
  },
  load(
    url: string,
    context: unknown,
    next: (u: string, c: unknown) => unknown
  ) {
    if (url === "test:delete-auth")
      return {
        format: "module",
        shortCircuit: true,
        source: `
          export const authOrigin = ${JSON.stringify(origin)}
          export const getVerifiedSession = async () => ({ identity: globalThis.notesDeleteTest.identity })
          export const privateHeaders = () => new Headers({ 'Cache-Control': 'private, no-store' })
          export const readJsonBody = async request => ({ status: 200, value: await request.json() })
        `,
      }
    if (url === "test:delete-notes")
      return {
        format: "module",
        shortCircuit: true,
        source: `
          export const getNote = async () => undefined
          export const updateNote = async () => undefined
          export const deleteNote = async (identity, id) => {
            const state = globalThis.notesDeleteTest
            state.calls.push({ identity, id })
            if (state.fail) throw new Error('database unavailable')
            return { status: state.status }
          }
        `,
      }
    return next(url, context)
  },
})
const { DELETE } = await import("../app/api/notes/[id]/route.ts")
hooks.deregister()

beforeEach(() => {
  state.identity = identity
  state.status = 204
  state.fail = false
  state.calls = []
})

function remove(id = noteId, headers: Record<string, string> = {}) {
  return DELETE(
    new Request(`${origin}/api/notes/${id}`, {
      method: "DELETE",
      headers: {
        Origin: origin,
        "X-Session-View": identity.sessionView,
        ...headers,
      },
    }),
    { params: Promise.resolve({ id }) }
  )
}

test("DELETE removes exactly the requested note and returns an empty private response", async () => {
  const response = await remove()
  assert.equal(response.status, 204)
  assert.equal(await response.text(), "")
  assert.equal(response.headers.get("Cache-Control"), "private, no-store")
  assert.equal(response.headers.get("X-Session-View"), identity.sessionView)
  assert.deepEqual(state.calls, [{ identity, id: noteId }])
})

test("DELETE rejects foreign and missing origins without changing notes", async () => {
  for (const Origin of ["https://attacker.example.org", ""]) {
    const response = await remove(noteId, { Origin })
    assert.equal(response.status, 403)
    assert.deepEqual(await response.json(), { code: "INVALID_ORIGIN" })
  }
  assert.equal(state.calls.length, 0)
})

test("DELETE requires authentication", async () => {
  state.identity = null
  const response = await remove()
  assert.equal(response.status, 401)
  assert.deepEqual(await response.json(), { code: "AUTH_REQUIRED" })
  assert.equal(state.calls.length, 0)
})

test("DELETE rejects a stale or missing session view before accessing notes", async () => {
  for (const view of ["old-view", ""]) {
    const response = await remove(noteId, { "X-Session-View": view })
    assert.equal(response.status, 409)
    assert.deepEqual(await response.json(), { code: "SESSION_CHANGED" })
  }
  assert.equal(state.calls.length, 0)
})

test("DELETE rejects malformed note IDs before accessing the database", async () => {
  const response = await remove("not-a-uuid")
  assert.equal(response.status, 404)
  assert.deepEqual(await response.json(), { code: "NOTE_NOT_FOUND" })
  assert.equal(state.calls.length, 0)
})

test("DELETE does not disclose a missing or inaccessible note", async () => {
  state.status = 404
  const response = await remove()
  assert.equal(response.status, 404)
  assert.deepEqual(await response.json(), { code: "NOTE_NOT_FOUND" })
})

test("DELETE rejects a session revoked during the transaction", async () => {
  state.status = 401
  const response = await remove()
  assert.equal(response.status, 401)
  assert.deepEqual(await response.json(), { code: "AUTH_REQUIRED" })
})

test("DELETE reports database failure without exposing details", async () => {
  state.fail = true
  const response = await remove()
  assert.equal(response.status, 503)
  assert.deepEqual(await response.json(), { code: "NOTE_DELETE_FAILED" })
  assert.equal(response.headers.get("Cache-Control"), "private, no-store")
})
