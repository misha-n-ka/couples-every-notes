import assert from "node:assert/strict"
import { readMigrationFiles } from "drizzle-orm/migrator"
import { Client } from "pg"

// Called only by the disposable runner, before its regular migration from scratch.
export async function checkPairMigration(databaseURL) {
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
    for (const migration of migrations.slice(0, 3)) {
      for (const statement of migration.sql) await client.query(statement)
    }
    await client.query(`INSERT INTO "user" (id,name,email)
      SELECT id,id,id || '@example.invalid' FROM unnest(ARRAY['a','b','c']) AS id;
      INSERT INTO profile (auth_user_id) SELECT id FROM "user";`)
    for (const full of [true, false]) {
      await client.query("SAVEPOINT legacy")
      const {
        rows: [pair],
      } = await client.query(
        `INSERT INTO pair(owner_profile_id,partner_profile_id)
        SELECT a.id,CASE WHEN $1 THEN b.id ELSE NULL END FROM profile a,profile b
        WHERE a.auth_user_id='a' AND b.auth_user_id='b' RETURNING *`,
        [full]
      )
      await client.query(
        "INSERT INTO pair_invitation VALUES ($1,'old@example.invalid','obsolete',now())",
        [pair.id]
      )
      const {
        rows: [note],
      } = await client.query(
        `INSERT INTO note(author_profile_id,pair_id,operation_key,title,description,visibility,is_secret)
        VALUES ($1,$2,gen_random_uuid(),'Old','Description','shared',false) RETURNING *`,
        [pair.owner_profile_id, pair.id]
      )
      for (const statement of migrations[3].sql) await client.query(statement)
      assert.deepEqual((await client.query("SELECT * FROM note")).rows, [
        full ? note : { ...note, pair_id: null, visibility: "private" },
      ])
      assert.equal(
        (await client.query("SELECT id FROM pair WHERE id=$1", [pair.id]))
          .rowCount,
        full ? 1 : 0
      )
      assert.equal(
        (await client.query("SELECT 1 FROM pair_invitation")).rowCount,
        0
      )
      assert.equal(
        (await client.query("SELECT 1 FROM pair_member")).rowCount,
        full ? 2 : 0
      )
      if (full) {
        await assert.rejects(
          client.query(
            `INSERT INTO pair(owner_profile_id,partner_profile_id)
          SELECT id,$1 FROM profile WHERE auth_user_id='c'`,
            [pair.owner_profile_id]
          ),
          { code: "23505" }
        )
      }
      await client.query("ROLLBACK TO SAVEPOINT legacy")
    }
  } finally {
    try {
      await client.query("ROLLBACK")
    } finally {
      await client.end()
    }
  }
}
