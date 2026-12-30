import { randomUUID } from "node:crypto"
import { Pool } from "pg"
import { baseURL, flowDatabaseURL } from "./environment"
import { expect, test, type TestAccount } from "./fixtures"

test.use({ trace: "off", screenshot: "off" })

async function noteWriter(account: TestAccount) {
  const api = account.context.request
  const session = await api.get("/api/auth/get-session")
  const headers = {
    Origin: baseURL,
    "X-Session-View": (await session.json()).sessionView,
    "Content-Type": "application/json",
  }
  return (size?: number) => {
    const json = JSON.stringify({
      title: "План",
      isSecret: false,
      visibility: "private",
      operationKey: randomUUID(),
    })
    return api.post("/api/notes", {
      headers,
      data: size ? json + " ".repeat(size - Buffer.byteLength(json)) : json,
    })
  }
}

test("SEC-02: границы тела, квоты и восстановление окна создания", async ({
  account,
  otherAccount,
}) => {
  const create = await noteWriter(account)
  const pool = new Pool({ connectionString: flowDatabaseURL(), max: 1 })
  try {
    expect((await create(32769)).status()).toBe(413)
    expect((await create(32768)).status()).toBe(201)
    const owner = (
      await pool.query("SELECT id FROM profile WHERE auth_user_id=$1", [
        account.userId,
      ])
    ).rows[0].id as string
    const count = async () =>
      (
        await pool.query(
          "SELECT count(*)::int AS n FROM note WHERE author_profile_id=$1",
          [owner]
        )
      ).rows[0].n
    expect(await count()).toBe(1)
    await pool.query(
      "INSERT INTO note_creation_rate(author_profile_id,created_at) SELECT $1,now() FROM generate_series(1,28)",
      [owner]
    )
    expect((await create()).status()).toBe(201)
    const blocked = await create()
    expect(blocked.status()).toBe(429)
    expect(blocked.headers()["retry-after"]).toBeTruthy()
    expect(await count()).toBe(2)
    expect((await (await noteWriter(otherAccount))()).status()).toBe(201)
    await pool.query(
      "UPDATE note_creation_rate SET created_at=now()-interval '61 seconds' WHERE author_profile_id=$1",
      [owner]
    )
    expect((await create()).status()).toBe(201)
    await pool.query(
      "INSERT INTO note(author_profile_id,operation_key,title,description,is_secret,visibility) SELECT $1,gen_random_uuid(),'План','',false,'private' FROM generate_series(1,496)",
      [owner]
    )
    expect((await create()).status()).toBe(201)
    const full = await create()
    expect(full.status()).toBe(409)
    expect((await full.json()).code).toBe("NOTE_LIMIT_REACHED")
    expect(await count()).toBe(500)
  } finally {
    await pool.end()
  }
})

for (const fault of ["тайм-аут", "разрыв соединения"] as const)
  test(`SEC-02: ${fault} PostgreSQL не теряет черновик, повтор сохраняет один раз`, async ({
    account,
  }) => {
    const { page } = account
    await page.goto("/?section=mine")
    await page.getByRole("button", { name: "Добавить заметку" }).click()
    const dialog = page.getByRole("dialog", { name: "Новая заметка" })
    const title = dialog.getByLabel("Название")
    const save = dialog.getByRole("button", { name: "Сохранить заметку" })
    await title.fill("Сохранившийся черновик")
    const pool = new Pool({ connectionString: flowDatabaseURL(), max: 1 })
    const db = await pool.connect()
    try {
      await db.query("BEGIN")
      await db.query("SET LOCAL idle_in_transaction_session_timeout='15s'")
      await db.query("LOCK TABLE note IN ACCESS EXCLUSIVE MODE")
      const failed = page.waitForResponse(
        (r) =>
          r.url().endsWith("/api/notes") && r.request().method() === "POST",
        { timeout: 10000 }
      )
      await save.click()
      if (fault === "разрыв соединения") {
        // Только запрос, ожидающий нашу блокировку note в одноразовой БД.
        await expect
          .poll(
            async () => {
              const { rows } = await db.query(`SELECT pid FROM pg_locks
          WHERE database=(SELECT oid FROM pg_database WHERE datname=current_database())
          AND current_database()='couples_e2e_test' AND relation='note'::regclass
          AND NOT granted AND pg_backend_pid()=ANY(pg_blocking_pids(pid))`)
              if (rows.length !== 1) return false
              const result = await db.query(
                "SELECT pg_terminate_backend($1) AS stopped WHERE pg_backend_pid()=ANY(pg_blocking_pids($1))",
                [rows[0].pid]
              )
              return result.rows[0]?.stopped
            },
            { timeout: 3000 }
          )
          .toBe(true)
      }
      const res = await failed
      expect(res.status()).toBe(503)
      expect(await res.json()).toEqual({ code: "NOTE_CREATE_FAILED" })
      await expect(dialog.getByRole("alert")).toBeVisible()
      await expect(title).toHaveValue("Сохранившийся черновик")
    } finally {
      try {
        await db.query("ROLLBACK")
      } finally {
        db.release()
        await pool.end()
      }
    }
    await save.click()
    await expect(dialog).toBeHidden()
    await page.reload()
    await expect(
      page.getByRole("button", {
        name: "Открыть заметку «Сохранившийся черновик»",
      })
    ).toHaveCount(1)
  })
