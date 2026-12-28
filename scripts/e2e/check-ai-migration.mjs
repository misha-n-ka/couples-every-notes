import assert from "node:assert/strict"
import { readMigrationFiles } from "drizzle-orm/migrator"
import { Client } from "pg"

export async function checkAiMigration(databaseURL) {
  const url = new URL(databaseURL)
  if (url.hostname !== "127.0.0.1" || url.pathname !== "/couples_e2e_test") {
    throw new Error("E2E_DATABASE_URL_INVALID")
  }
  const client = new Client({
    connectionString: databaseURL,
    statement_timeout: 15000,
  })
  const migrations = readMigrationFiles({ migrationsFolder: "./drizzle" })
  await client.connect()
  try {
    await client.query("BEGIN")
    for (const migration of migrations.slice(0, 4)) {
      for (const statement of migration.sql) await client.query(statement)
    }
    await client.query(`INSERT INTO "user" (id,name,email)
      SELECT id,id,id || '@example.invalid' FROM unnest(ARRAY['a','b']) AS id;
      INSERT INTO profile (auth_user_id) SELECT id FROM "user";
      INSERT INTO pair (owner_profile_id, partner_profile_id)
      SELECT a.id, b.id FROM profile a, profile b
      WHERE a.auth_user_id='a' AND b.auth_user_id='b';
      INSERT INTO note (author_profile_id,pair_id,operation_key,title,description,visibility,is_secret,schedule)
      SELECT owner_profile_id, CASE WHEN visibility = 'shared' THEN id END,
        gen_random_uuid(), title, 'Description', visibility, secret, schedule
      FROM pair CROSS JOIN (VALUES
        ('Private','private',false,NULL::jsonb),
        ('Shared','shared',false,NULL),
        ('Secret','private',true,NULL),
        ('Event','shared',false,'{"kind":"all-day","date":"2026-12-28"}')
      ) AS records(title,visibility,secret,schedule)`)
    const notes = "SELECT * FROM note ORDER BY id"
    const before = await client.query(notes)
    assert.equal(before.rowCount, 4)
    for (const statement of migrations[4].sql) await client.query(statement)
    assert.deepEqual(
      (await client.query(notes)).rows,
      before.rows.map((note) => ({ ...note, ai_allowed: true }))
    )
    assert.equal((await client.query("SELECT 1 FROM ai_settings")).rowCount, 0)
    const { rows } =
      await client.query(`INSERT INTO ai_settings (user_id) VALUES ('a')
      RETURNING private_notes, private_events, shared_notes, shared_events, request_count, window_started_at`)
    assert.deepEqual(rows, [
      {
        private_notes: false,
        private_events: false,
        shared_notes: false,
        shared_events: false,
        request_count: 0,
        window_started_at: null,
      },
    ])
    for (const statement of migrations[5].sql) await client.query(statement)
    assert.deepEqual(
      (await client.query("SELECT access_revision FROM ai_settings")).rows,
      [{ access_revision: 0 }]
    )
    for (const statement of migrations[6].sql) await client.query(statement)
    assert.equal(
      (await client.query('SELECT DISTINCT assistant_version FROM "user"'))
        .rowCount,
      2
    )
    assert.equal(
      (await client.query("SELECT 1 FROM assistant_messages")).rowCount,
      0
    )
    const grants = await client.query(`SELECT
      has_column_privilege('couples_notes_rls','note','ai_allowed','UPDATE') AS flag,
      has_column_privilege('couples_notes_rls','note','author_profile_id','UPDATE') AS author,
      has_any_column_privilege('couples_notes_rls','ai_settings','SELECT') AS settings`)
    assert.deepEqual(grants.rows, [
      { flag: true, author: false, settings: false },
    ])
  } finally {
    try {
      await client.query("ROLLBACK")
    } finally {
      await client.end()
    }
  }
}
