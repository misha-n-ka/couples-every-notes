import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
// @ts-expect-error registerHooks was added after @types/node 20.
import { registerHooks } from "node:module"
import { drizzle } from "drizzle-orm/node-postgres"
import { Pool } from "pg"

import type { AssistantContinuation } from "../../lib/assistant.ts"
import type { PrivateNoteInput } from "../../lib/private-note.ts"

async function loadNotes(client: Pool) {
  Object.assign(globalThis, { aiTestDb: drizzle(client) })
  const hooks = registerHooks({
    resolve(
      specifier: string,
      context: unknown,
      next: (s: string, c: unknown) => unknown
    ) {
      if (specifier === "server-only")
        return { url: "data:text/javascript,export {}", shortCircuit: true }
      if (specifier === "./auth")
        return {
          url:
            "data:text/javascript," +
            encodeURIComponent(`
            import {createHmac, randomBytes} from 'node:crypto'
            const key = randomBytes(32)
            export const db = globalThis.aiTestDb
            export const getVerifiedSession = async headers => ({identity:{sessionView:headers.get('X-Session-View')}})
            export const signAssistantContext = payload => createHmac('sha256',key).update(payload).digest('base64url')
          `),
          shortCircuit: true,
        }
      if (specifier === "./ai-gateway")
        return {
          url:
            "data:text/javascript," +
            encodeURIComponent(`
            export class GatewayError extends Error {}
            export const gatewayModel = () => 'synthetic'
            export const requestIntent = async () => ({intent:'ideas'})
            export const requestCompletion = async () => ({answer:'ok',sources:[1],empty:false,partial:false})
          `),
          shortCircuit: true,
        }
      if (specifier === "@/lib/assistant-period")
        return next(
          new URL("../../lib/assistant-period.ts", import.meta.url).href,
          context
        )
      if (specifier === "./schema" || specifier === "./notes")
        return next(specifier + ".ts", context)
      return next(specifier, context)
    },
  })
  try {
    const notes = await import("../../lib/server/notes.ts")
    const { askAssistant } = await import("../../lib/server/assistant.ts")
    return { ...notes, askAssistant }
  } finally {
    hooks.deregister()
    Reflect.deleteProperty(globalThis, "aiTestDb")
  }
}

export async function checkAiAccess(databaseURL: string) {
  const url = new URL(databaseURL)
  if (
    url.hostname !== "127.0.0.1" ||
    url.pathname !== "/couples_e2e_test" ||
    url.search ||
    url.hash
  )
    throw new Error("E2E_DATABASE_URL_INVALID")

  const client = new Pool({
    connectionString: databaseURL,
    statement_timeout: 15000,
  })
  const {
    createNote,
    updateNote,
    listAssistantNotes,
    getNote,
    listNotes,
    askAssistant,
  } = await loadNotes(client)
  const users = Array.from({ length: 5 }, () => randomUUID())
  const [a, b, c, d, solo] = users
  const identity = (userId: string) => ({ userId, sessionId: userId })
  const event = { kind: "all-day", date: "2026-12-28" } as const
  const input = (
    title: string,
    extra: Partial<PrivateNoteInput> = {}
  ): PrivateNoteInput => ({
    title,
    description: title,
    link: "https://example.invalid/",
    visibility: "private",
    isSecret: false,
    aiAllowed: true,
    schedule: null,
    operationKey: randomUUID(),
    ...extra,
  })

  async function add(user: string, values: PrivateNoteInput) {
    const result = await createNote(identity(user), values)
    assert.ok(result.status === 201)
    return result.note.id
  }

  async function categories(user: string, mask: number) {
    await client.query(
      `INSERT INTO ai_settings (user_id,private_notes,private_events,shared_notes,shared_events)
      VALUES ($1,$2,$3,$4,$5) ON CONFLICT (user_id) DO UPDATE SET
      private_notes=$2, private_events=$3, shared_notes=$4, shared_events=$5`,
      [user, ...[1, 2, 4, 8].map((bit) => Boolean(mask & bit))]
    )
  }

  async function expectNotes(user: string, titles: string[]) {
    const rows = await listAssistantNotes(user)
    assert.deepEqual(rows.map((row) => row.title).sort(), titles.sort())
    const ids = rows.map((row) => row.id)
    assert.deepEqual(ids, [...ids].sort())
    for (const row of rows)
      assert.deepEqual(Object.keys(row).sort(), [
        "description",
        "id",
        "schedule",
        "title",
        "visibility",
      ])
  }

  try {
    await client.query(
      `INSERT INTO "user" (id,name,email)
      SELECT id,id,id || '@example.invalid' FROM unnest($1::text[]) AS id`,
      [users]
    )
    await client.query(
      `INSERT INTO session (id,user_id,token,expires_at,updated_at)
      SELECT id,id,gen_random_uuid()::text,now()+interval '1 hour',now() FROM unnest($1::text[]) AS id`,
      [users]
    )
    await client.query(
      "INSERT INTO profile (id,auth_user_id) SELECT id::uuid,id FROM unnest($1::text[]) AS id",
      [users]
    )
    await client.query(
      "INSERT INTO pair (owner_profile_id,partner_profile_id) VALUES ($1,$2),($3,$4)",
      [a, b, c, d]
    )

    const personal = await add(a, input("personal"))
    await add(a, input("appointment", { schedule: event }))
    const secret = await add(a, input("secret", { isSecret: true }))
    await add(a, input("secret event", { isSecret: true, schedule: event }))
    await add(a, input("excluded", { aiAllowed: false }))
    await add(b, input("partner"))
    await add(b, input("partner event", { schedule: event }))
    const shared = input("shared", { visibility: "shared" })
    const sharedId = await add(b, shared)
    assert.equal((await createNote(identity(b), shared)).status, 200)
    assert.equal(
      (await createNote(identity(b), { ...shared, aiAllowed: false })).status,
      409
    )
    await add(a, input("date", { visibility: "shared", schedule: event }))
    await add(c, input("foreign", { visibility: "shared" }))
    await add(solo, input("solo"))

    await expectNotes(a, [])
    await categories(b, 15)
    await expectNotes(a, [])
    for (let mask = 0; mask < 16; mask++) {
      await categories(a, mask)
      await expectNotes(
        a,
        ["personal", "appointment", "shared", "date"].filter(
          (_, bit) => mask & (1 << bit)
        )
      )
    }
    await expectNotes(b, ["partner", "partner event", "shared", "date"])
    await categories(d, 15)
    await expectNotes(d, ["foreign"])
    await categories(solo, 15)
    await expectNotes(solo, ["solo"])

    const ask = (userId: string, continuation?: AssistantContinuation) =>
      askAssistant(
        { ...identity(userId), sessionView: userId },
        new Headers({ "X-Session-View": userId }),
        {
          question: "Какие есть идеи?",
          timeZone: "Europe/Moscow",
          continuation,
        }
      )
    const attempts = await Promise.all(Array.from({ length: 12 }, () => ask(a)))
    assert.equal(attempts.filter((result) => result.status === 200).length, 6)
    assert.equal(attempts.filter((result) => result.status === 429).length, 6)
    const first = await ask(b)
    assert.ok(first.status === 200 && first.body.continuation)
    const next = await ask(b, first.body.continuation)
    assert.ok(next.status === 200 && next.body.continuation)
    assert.equal((await ask(a)).status, 429)
    await client.query(
      "UPDATE ai_settings SET window_started_at = now() - interval '61 seconds' WHERE user_id = $1",
      [a]
    )
    assert.equal((await ask(a)).status, 200)

    assert.equal((await getNote(a, secret))?.title, "secret")
    assert.equal((await listNotes(a, "secret")).length, 2)
    assert.equal(
      (await updateNote(identity(c), sharedId, { aiAllowed: false })).status,
      404
    )
    assert.equal(
      (await updateNote(identity(a), sharedId, { aiAllowed: false })).status,
      200
    )
    assert.equal(
      (await updateNote(identity(b), sharedId, { title: "edited" })).status,
      200
    )
    assert.equal((await getNote(b, sharedId))?.aiAllowed, false)
    const stale = await ask(b, next.body.continuation)
    assert.ok(stale.status === 409 && stale.code === "CONTEXT_CHANGED")
    await expectNotes(a, ["personal", "appointment", "date"])
    await expectNotes(b, ["partner", "partner event", "date"])
    await categories(a, 2)
    await expectNotes(a, ["appointment"])
    await updateNote(identity(a), personal, { schedule: event })
    await expectNotes(a, ["appointment", "personal"])
    await updateNote(identity(a), personal, { isSecret: true })
    await expectNotes(a, ["appointment"])

    await client.query(
      "DELETE FROM note WHERE author_profile_id=ANY($1::uuid[])",
      [users]
    )
    await client.query(
      "DELETE FROM note_creation_rate WHERE author_profile_id=ANY($1::uuid[])",
      [users]
    )
    await client.query(
      "DELETE FROM pair WHERE owner_profile_id=ANY($1::uuid[])",
      [users]
    )
    await client.query("DELETE FROM profile WHERE id=ANY($1::uuid[])", [users])
    await client.query('DELETE FROM "user" WHERE id=ANY($1::text[])', [users])
  } finally {
    await client.end()
  }
}
