import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { spawnSync } from "node:child_process"
// @ts-expect-error registerHooks is newer than the project's Node 20 types.
import { registerHooks } from "node:module"
import { drizzle } from "drizzle-orm/node-postgres"
import { readMigrationFiles } from "drizzle-orm/migrator"
import { Pool } from "pg"
import type { PrivateNoteInput } from "../lib/private-note.ts"

const connectionString = process.env.PUBLICATION_TEST_DATABASE_URL
const url = connectionString && URL.parse(connectionString)
if (
  !url ||
  !["postgres:", "postgresql:"].includes(url.protocol) ||
  !["127.0.0.1", "localhost"].includes(url.hostname) ||
  url.pathname !== "/couples_deploy_test" ||
  url.search ||
  url.hash
) {
  throw new Error(
    "PUBLICATION_TEST_DATABASE_URL must point to local couples_deploy_test"
  )
}
const pool = new Pool({ connectionString })
const db = drizzle(pool)
Object.assign(globalThis, { publicationTestDb: db })
const hooks = registerHooks({
  resolve(
    specifier: string,
    context: unknown,
    next: (s: string, c: unknown) => unknown
  ) {
    if (specifier === "server-only")
      return { url: "test:server-only", shortCircuit: true }
    if (specifier === "./auth")
      return { url: "test:auth-db", shortCircuit: true }
    if (specifier === "@/lib/server/assistant-history")
      return next("./assistant-history.ts", context)
    if (specifier === "./schema") return next("./schema.ts", context)
    return next(specifier, context)
  },
  load(
    url: string,
    context: unknown,
    next: (u: string, c: unknown) => unknown
  ) {
    if (url === "test:server-only")
      return { format: "module", shortCircuit: true, source: "export {}" }
    if (url === "test:auth-db")
      return {
        format: "module",
        shortCircuit: true,
        source: "export const db = globalThis.publicationTestDb",
      }
    return next(url, context)
  },
})
const { createNote, deleteNote, getNote, listNotes, updateNote } =
  await import("../lib/server/notes.ts")
hooks.deregister()

function migrate(databaseUrl = connectionString) {
  return spawnSync(process.execPath, ["scripts/migrate.mjs"], {
    encoding: "utf8",
    env: {
      NODE_ENV: "test",
      PATH: process.env.PATH,
      DATABASE_URL: databaseUrl,
    },
  })
}
const input = (extra: Partial<PrivateNoteInput> = {}): PrivateNoteInput => ({
  operationKey: randomUUID(),
  title: "Test",
  description: "Test",
  link: null,
  visibility: "private",
  isSecret: false,
  aiAllowed: true,
  schedule: null,
  ...extra,
})
try {
  const existingTables = await pool.query(
    "SELECT 1 FROM information_schema.tables WHERE table_schema IN ('public', 'drizzle') AND table_type = 'BASE TABLE' LIMIT 1"
  )
  if (existingTables.rowCount) {
    throw new Error("PUBLICATION_TEST_DATABASE_NOT_EMPTY")
  }
  const [previousMigration] = readMigrationFiles({
    migrationsFolder: "./drizzle",
  })
  assert.ok(previousMigration)
  for (const statement of previousMigration.sql) await pool.query(statement)
  await pool.query("CREATE SCHEMA drizzle")
  await pool.query(
    "CREATE TABLE drizzle.__drizzle_migrations (id SERIAL PRIMARY KEY, hash text NOT NULL, created_at bigint)"
  )
  await pool.query(
    "INSERT INTO drizzle.__drizzle_migrations (hash, created_at) VALUES ($1, $2)",
    [previousMigration.hash, previousMigration.folderMillis]
  )
  await pool.query(
    `INSERT INTO "user" (id, name, email) VALUES ('migration-user', 'migration-user', 'migration@example.org')`
  )
  await pool.query(
    "INSERT INTO profile (auth_user_id) VALUES ('migration-user')"
  )
  await pool.query(
    "INSERT INTO note (author_profile_id, operation_key, title, description, visibility, is_secret) SELECT id, gen_random_uuid(), 'preserved', 'preserved', 'private', false FROM profile WHERE auth_user_id = 'migration-user'"
  )
  const first = migrate()
  assert.equal(first.status, 0, first.stderr)
  assert.equal(
    (await pool.query("SELECT id FROM \"user\" WHERE id = 'migration-user'"))
      .rowCount,
    1
  )
  assert.equal(
    (await pool.query("SELECT id FROM note WHERE title = 'preserved'"))
      .rowCount,
    1
  )
  const before = await pool.query(
    "SELECT * FROM drizzle.__drizzle_migrations ORDER BY id"
  )
  assert.equal(migrate().status, 0)
  assert.deepEqual(
    (await pool.query("SELECT * FROM drizzle.__drizzle_migrations ORDER BY id"))
      .rows,
    before.rows
  )
  await pool.query(
    "UPDATE drizzle.__drizzle_migrations SET hash = 'old-history'"
  )
  const schemaBefore = await pool.query(
    "SELECT table_schema, table_name FROM information_schema.tables WHERE table_schema IN ('public', 'drizzle') ORDER BY 1, 2"
  )
  const conflict = migrate()
  assert.notEqual(conflict.status, 0)
  assert.match(conflict.stderr, /MIGRATION_HISTORY_MISMATCH/)
  assert.ok(
    !conflict.stderr.includes(connectionString!) &&
      !conflict.stderr.includes(url.password)
  )
  assert.deepEqual(
    (
      await pool.query(
        "SELECT table_schema, table_name FROM information_schema.tables WHERE table_schema IN ('public', 'drizzle') ORDER BY 1, 2"
      )
    ).rows,
    schemaBefore.rows
  )
  const badUrl = new URL(connectionString!)
  badUrl.port = "1"
  const failure = migrate(badUrl.href)
  assert.notEqual(failure.status, 0)
  assert.ok(
    !failure.stderr.includes(badUrl.href) &&
      !failure.stderr.includes(url.password)
  )

  for (const id of ["alice", "bob"]) {
    await pool.query(
      'INSERT INTO "user" (id, name, email) VALUES ($1, $1, $2)',
      [id, `${id}@example.org`]
    )
    await pool.query(
      "INSERT INTO session (id, user_id, token, expires_at, updated_at) VALUES ($1, $2, $3, now() + interval '1 day', now())",
      [`${id}-session`, id, `${id}-token`]
    )
  }
  const alice = { userId: "alice", sessionId: "alice-session" }
  const bob = { userId: "bob", sessionId: "bob-session" }
  const secretInput = input({
    isSecret: true,
    schedule: { kind: "all-day", date: "2030-01-01" },
  })
  const secret = await createNote(alice, secretInput)
  assert.equal(secret.status, 201)
  if (secret.status !== 201) throw new Error("Secret creation failed")
  const privateNote = await createNote(alice, input())
  assert.equal(privateNote.status, 201)
  if (privateNote.status !== 201) throw new Error("Private creation failed")
  for (const id of [secret.note.id, privateNote.note.id]) {
    assert.equal(await getNote(bob.userId, id), undefined)
    assert.equal((await updateNote(bob, id, { title: "no" })).status, 404)
    assert.equal((await deleteNote(bob, id)).status, 404)
    assert.ok(await getNote(alice.userId, id))
  }
  assert.ok(
    !(await listNotes(alice.userId, "events")).some(
      ({ note }) => note.id === secret.note.id
    )
  )
  const concurrent = await Promise.all(
    Array.from({ length: 35 }, () => createNote(alice, input()))
  )
  assert.equal(concurrent.filter((result) => result.status === 201).length, 28)
  assert.equal(concurrent.filter((result) => result.status === 429).length, 7)
  assert.equal((await createNote(alice, secretInput)).status, 200)
  assert.equal((await createNote(alice, input())).status, 429)
  await pool.query(
    "UPDATE note_creation_rate SET created_at = now() - interval '2 minutes'"
  )
  await pool.query(
    "INSERT INTO note (author_profile_id, operation_key, title, description, visibility, is_secret, created_at) SELECT p.id, gen_random_uuid(), 'bulk', 'bulk', 'private', false, now() - interval '2 minutes' FROM profile p CROSS JOIN generate_series(1, 470) WHERE p.auth_user_id = 'alice'"
  )
  assert.equal((await createNote(alice, input())).status, 409)
  assert.equal((await createNote(alice, secretInput)).status, 200)
  assert.equal((await deleteNote(alice, secret.note.id)).status, 204)
  assert.equal(await getNote(alice.userId, secret.note.id), undefined)
  assert.equal((await deleteNote(alice, secret.note.id)).status, 404)
  assert.equal((await deleteNote(alice, privateNote.note.id)).status, 204)
  assert.ok(
    !(await listNotes(alice.userId, "mine")).some(
      ({ note }) => note.id === privateNote.note.id
    )
  )

  await pool.query("INSERT INTO profile (auth_user_id) VALUES ('bob')")
  const shared = await pool.query<{ id: string }>(
    `WITH created_pair AS (
      INSERT INTO pair (owner_profile_id, partner_profile_id)
      SELECT a.id, b.id FROM profile a, profile b
      WHERE a.auth_user_id = 'alice' AND b.auth_user_id = 'bob'
      RETURNING id, owner_profile_id
    )
    INSERT INTO note (author_profile_id, pair_id, operation_key, title, description, visibility, is_secret)
    SELECT owner_profile_id, id, gen_random_uuid(), 'shared', 'shared', 'shared', false FROM created_pair
    RETURNING id`
  )
  const sharedId = shared.rows[0].id
  assert.equal(
    (await updateNote(bob, sharedId, { title: "Shared edit" })).status,
    200
  )
  await pool.query(
    "UPDATE pair SET partner_profile_id = (SELECT id FROM profile WHERE auth_user_id = 'migration-user')"
  )
  assert.equal((await deleteNote(bob, sharedId)).status, 404)
  assert.ok(await getNote(alice.userId, sharedId))
  await pool.query(
    "UPDATE pair SET partner_profile_id = (SELECT id FROM profile WHERE auth_user_id = 'bob')"
  )
  assert.equal((await deleteNote(bob, sharedId)).status, 204)
  assert.equal(await getNote(alice.userId, sharedId), undefined)

  const remaining = (await listNotes(alice.userId, "mine"))[0]?.note
  assert.ok(remaining)
  assert.equal(
    (await deleteNote({ ...alice, sessionId: "revoked-session" }, remaining.id))
      .status,
    401
  )
  assert.ok(await getNote(alice.userId, remaining.id))

  await pool.query('INSERT INTO "user" (id, name, email) VALUES ($1, $1, $2)', [
    "charlie",
    "charlie@example.org",
  ])
  await pool.query(
    "INSERT INTO session (id, user_id, token, expires_at, updated_at) VALUES ($1, $2, $3, now() + interval '1 day', now())",
    ["charlie-session", "charlie", "charlie-token"]
  )
  const charlie = { userId: "charlie", sessionId: "charlie-session" }
  const repeatedInput = input()
  const initial = await createNote(charlie, repeatedInput)
  assert.equal(initial.status, 201)
  if (initial.status !== 201) throw new Error("Initial creation failed")
  assert.equal((await createNote(charlie, repeatedInput)).status, 200)
  assert.equal(
    (await createNote(charlie, { ...repeatedInput, title: "Different" }))
      .status,
    409
  )
  await assert.rejects(
    createNote(charlie, { ...input(), title: null as unknown as string })
  )
  const rolledBackInput = input()
  await pool.query(
    "ALTER TABLE note_creation_rate ADD CONSTRAINT test_reject_event CHECK (false) NOT VALID"
  )
  await assert.rejects(createNote(charlie, rolledBackInput))
  await pool.query(
    "ALTER TABLE note_creation_rate DROP CONSTRAINT test_reject_event"
  )
  assert.equal(
    (
      await pool.query("SELECT id FROM note WHERE operation_key = $1", [
        rolledBackInput.operationKey,
      ])
    ).rowCount,
    0
  )
  assert.equal((await deleteNote(charlie, initial.note.id)).status, 204)
  const recreated = await createNote(charlie, repeatedInput)
  assert.equal(recreated.status, 201)
  if (recreated.status !== 201) throw new Error("Recreation failed")
  assert.notEqual(recreated.note.id, initial.note.id)
  assert.equal((await deleteNote(charlie, recreated.note.id)).status, 204)
  for (let i = 0; i < 28; i++) {
    const created = await createNote(charlie, input())
    assert.equal(created.status, 201)
    if (created.status !== 201) throw new Error("Creation failed")
    assert.equal((await deleteNote(charlie, created.note.id)).status, 204)
  }
  assert.equal((await listNotes(charlie.userId, "mine")).length, 0)
  assert.equal((await createNote(charlie, input())).status, 429)
  assert.equal(
    (await createNote({ ...charlie, sessionId: "revoked" }, input())).status,
    401
  )
  const rateCount = async () =>
    Number(
      (
        await pool.query(
          "SELECT count(*) FROM note_creation_rate r JOIN profile p ON p.id = r.author_profile_id WHERE p.auth_user_id = $1",
          [charlie.userId]
        )
      ).rows[0].count
    )
  assert.equal(await rateCount(), 30)
  const other = await createNote(bob, input())
  assert.equal(other.status, 201)
  assert.equal(await rateCount(), 30)
  await pool.query(
    "UPDATE note_creation_rate SET created_at = now() - interval '2 minutes' WHERE author_profile_id = (SELECT id FROM profile WHERE auth_user_id = $1)",
    [charlie.userId]
  )
  assert.equal((await createNote(charlie, input())).status, 201)
  assert.equal(await rateCount(), 1)
  console.log("PUBLICATION_INTEGRATION_OK")
} finally {
  await pool.end()
}
