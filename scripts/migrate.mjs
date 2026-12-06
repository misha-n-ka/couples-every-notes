import { drizzle } from "drizzle-orm/node-postgres"
import { migrate } from "drizzle-orm/node-postgres/migrator"
import { readMigrationFiles } from "drizzle-orm/migrator"
import { Pool } from "pg"

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 1,
  connectionTimeoutMillis: 5000,
  statement_timeout: 60000,
  query_timeout: 65000,
})
pool.on("error", () => console.error("DATABASE_POOL_ERROR"))

try {
  if (!process.env.DATABASE_URL?.trim())
    throw new Error("DATABASE_URL_REQUIRED")
  const client = await pool.connect()
  try {
    await client.query("SET lock_timeout = '15s'")
    // One session holds the lock through the complete Drizzle migration transaction.
    await client.query("SELECT pg_advisory_lock(1732050807)")
    const config = { migrationsFolder: "./drizzle" }
    const migrations = readMigrationFiles(config)
    const { rows: tables } = await client.query(
      "SELECT to_regclass('drizzle.__drizzle_migrations') AS history"
    )
    if (tables[0].history) {
      const { rows } = await client.query(
        "SELECT hash, created_at FROM drizzle.__drizzle_migrations ORDER BY created_at"
      )
      const matches = rows.every(
        (row, index) =>
          migrations[index]?.hash === row.hash &&
          migrations[index]?.folderMillis === Number(row.created_at)
      )
      if (!matches) throw new Error("MIGRATION_HISTORY_MISMATCH")
    }
    await migrate(drizzle(client), config)
    console.log("DATABASE_MIGRATIONS_OK")
  } finally {
    // Closing the dedicated connection releases its advisory lock on every path.
    client.release(true)
  }
} catch (error) {
  console.error(
    error instanceof Error && error.message === "MIGRATION_HISTORY_MISMATCH"
      ? "MIGRATION_HISTORY_MISMATCH: use a new database or prepare a separate migration"
      : "DATABASE_MIGRATION_FAILED: check database access and migration history"
  )
  process.exitCode = 1
} finally {
  await pool.end()
}
