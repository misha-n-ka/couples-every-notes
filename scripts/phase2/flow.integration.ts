import assert from "node:assert/strict"
import { createHash, randomUUID } from "node:crypto"
import { test } from "node:test"
import { setTimeout as delay } from "node:timers/promises"
import { isDeepStrictEqual } from "node:util"
import { Client } from "pg"

import type { PrivateNote } from "../../lib/private-note.ts"

const origin = "http://127.0.0.1:3100"
const mailpit = "http://127.0.0.1:18025"
assert(
  process.env.PHASE2_TEST === "1" && process.env.BETTER_AUTH_URL === origin
)
assert(process.env.MAILPIT_URL === mailpit)

function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message)
}

async function waitForLock(db: Client, advisory = false) {
  for (let attempt = 0; attempt < 60; attempt++) {
    await db.query("SELECT pg_stat_clear_snapshot()")
    const { rows } = await db.query<{ waiting: boolean }>(
      `SELECT EXISTS (SELECT 1 FROM pg_stat_activity
       WHERE datname = current_database()
       AND CASE WHEN $1 THEN wait_event = 'advisory'
                ELSE pg_backend_pid() = ANY(pg_blocking_pids(pid)) END) AS waiting`,
      [advisory]
    )
    if (rows[0].waiting) return true
    await delay(20)
  }
  return false
}

class Browser {
  private cookies = new Map<string, string>()

  async request(path: string, init: RequestInit = {}) {
    const headers = new Headers(init.headers)
    if (this.cookies.size)
      headers.set("Cookie", [...this.cookies.values()].join("; "))
    const response = await fetch(new URL(path, origin), {
      ...init,
      headers,
      redirect: "manual",
      signal: AbortSignal.timeout(15000),
    })
    for (const cookie of response.headers.getSetCookie()) {
      const pair = cookie.split(";", 1)[0]
      const name = pair.slice(0, pair.indexOf("="))
      if (/(?:^|;)\s*max-age=0(?:;|$)/i.test(cookie)) this.cookies.delete(name)
      else this.cookies.set(name, pair)
    }
    return response
  }

  post(path: string, body: unknown, options: HeadersInit = {}) {
    const headers = new Headers({
      Origin: origin,
      "Content-Type": "application/json",
    })
    new Headers(options).forEach((value, name) => headers.set(name, value))
    return this.request(path, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    })
  }
}

async function publicJson(response: Response, status: number, body: unknown) {
  assert.equal(response.status, status)
  assert.equal(response.headers.get("cache-control"), "private, no-store")
  const value: unknown = await response.json()
  check(isDeepStrictEqual(value, body), "Unexpected public JSON")
}

async function accountMailLink(
  email: string,
  kind = "verify",
  seen?: Set<string>
) {
  for (let attempt = 0; attempt < 30; attempt++) {
    const search = new URL("/api/v1/search", mailpit)
    const subject =
      kind === "verify"
        ? "Подтверждение электронной почты"
        : "Восстановление пароля"
    search.searchParams.set("query", `to:${email} subject:"${subject}"`)
    const inbox = await fetch(search, { signal: AbortSignal.timeout(3000) })
    check(inbox.ok, "Mailpit search failed")
    const body: { messages: { ID: string }[] } = await inbox.json()
    const entry = body.messages.find(({ ID }) => !seen?.has(ID))
    if (entry) {
      const response = await fetch(`${mailpit}/api/v1/message/${entry.ID}`, {
        signal: AbortSignal.timeout(3000),
      })
      check(response.ok, "Mailpit message fetch failed")
      const message: { Text: string } = await response.json()
      const link = message.Text.match(/https?:\/\/\S+/)?.[0]
      const url = link ? URL.parse(link) : null
      check(
        url?.origin === origin &&
          (kind === "verify"
            ? url.pathname === "/api/auth/verify-email"
            : /^\/api\/auth\/reset-password\/[A-Za-z0-9]{24}$/.test(
                url.pathname
              )),
        "Unexpected account mail URL"
      )
      seen?.add(entry.ID)
      return url
    }
    await delay(200)
  }
  throw new Error("Verification email did not arrive")
}

function verificationRedirect(response: Response, success: boolean) {
  check(
    response.status >= 300 && response.status < 400,
    "Missing verification redirect"
  )
  const location = response.headers.get("location")
  const url = location ? URL.parse(location, origin) : null
  check(
    url?.origin === origin &&
      url.pathname === "/" &&
      url.searchParams.get("account") === "verified" &&
      url.searchParams.has("error") !== success &&
      !url.searchParams.has("token"),
    "Unexpected verification destination"
  )
  assert.equal(response.headers.get("referrer-policy"), "no-referrer")
  assert.equal(response.headers.get("cache-control"), "private, no-store")
}

const paths = {
  signUp: "/api/auth/sign-up/email",
  signIn: "/api/auth/sign-in/email",
  verify: "/api/auth/verify-email",
  resend: "/api/auth/send-verification-email",
  signOut: "/api/auth/sign-out",
  session: "/api/auth/get-session",
  requestReset: "/api/auth/request-password-reset",
  reset: "/api/auth/reset-password",
}

async function createAccount(browser: Browser) {
  const email = `phase2-${randomUUID()}@example.invalid`
  const password = `Test-${randomUUID()}`
  await publicJson(await browser.post(paths.signUp, { email, password }), 200, {
    ok: true,
  })
  return { email, password }
}

async function signIn(
  browser: Browser,
  credentials: { email: string; password: string }
) {
  const response = await browser.post(paths.signIn, credentials)
  check(
    response.headers
      .getSetCookie()
      .some(
        (cookie) =>
          /(?:^|;)\s*HttpOnly(?:;|$)/i.test(cookie) &&
          /(?:^|;)\s*SameSite=Lax(?:;|$)/i.test(cookie)
      ),
    "Session cookie is missing required attributes"
  )
  await publicJson(response, 200, { ok: true })
}

async function getSessionView(browser: Browser) {
  const response = await browser.request(paths.session)
  assert.equal(response.status, 200)
  assert.equal(response.headers.get("cache-control"), "private, no-store")
  assert.equal(response.headers.has("set-cookie"), false)
  const value: { signedIn?: unknown; sessionView?: unknown } =
    await response.json()
  check(
    JSON.stringify(Object.keys(value).sort()) ===
      '["sessionView","signedIn"]' &&
      value.signedIn === true &&
      typeof value.sessionView === "string" &&
      /^[A-Za-z0-9_-]{43}$/.test(value.sessionView),
    "Unexpected confirmed session DTO"
  )
  return value.sessionView
}

async function signOut(browser: Browser, sessionView: string) {
  const response = await browser.post(
    paths.signOut,
    {},
    {
      "X-Session-View": sessionView,
    }
  )
  assert.equal(response.headers.has("set-cookie"), false)
  await publicJson(response, 200, { ok: true })
}

test("registration, SMTP verification and database session", async () => {
  const browser = new Browser()
  const guest = await browser.request("/")
  assert.equal(guest.status, 200)
  assert.equal(guest.headers.get("referrer-policy"), "no-referrer")
  check(
    (await guest.text()).includes("Электронная почта"),
    "Guest account form was not rendered"
  )
  await publicJson(await browser.request(paths.session), 200, {
    signedIn: false,
  })
  await publicJson(await browser.post("/api/auth/delete-user", {}), 404, {
    code: "INVALID_INPUT",
  })
  const credentials = await createAccount(browser)
  await publicJson(await browser.post(paths.signIn, credentials), 403, {
    code: "VERIFY_REQUIRED",
  })
  await publicJson(await browser.request(paths.session), 200, {
    signedIn: false,
  })
  const seenMail = new Set<string>()
  await accountMailLink(credentials.email, "verify", seenMail)
  await publicJson(
    await browser.post(paths.resend, { email: credentials.email }),
    200,
    { ok: true }
  )

  const link = await accountMailLink(credentials.email, "verify", seenMail)
  link.searchParams.set("callbackURL", "https://example.invalid/")
  verificationRedirect(
    await browser.request(`${link.pathname}${link.search}`),
    true
  )
  verificationRedirect(
    await browser.request(`${paths.verify}?token=invalid`),
    false
  )
  await publicJson(await browser.request(paths.session), 200, {
    signedIn: false,
  })
  await publicJson(
    await browser.post(paths.signIn, {
      ...credentials,
      password: "Wrong-password",
    }),
    401,
    { code: "INVALID_CREDENTIALS" }
  )
  await publicJson(
    await browser.post(paths.signIn, {
      ...credentials,
      email: `absent-${randomUUID()}@example.invalid`,
    }),
    401,
    { code: "INVALID_CREDENTIALS" }
  )

  await signIn(browser, credentials)
  const view = await getSessionView(browser)
  const home = await browser.request("/")
  check(
    (await home.text()).includes("Главная"),
    "Personal home page was not rendered"
  )
  const locker = new Client({ connectionString: process.env.DATABASE_URL })
  await locker.connect()
  try {
    await locker.query("BEGIN")
    const held = await locker.query(
      `SELECT s.id FROM session s JOIN "user" u ON s.user_id = u.id
       WHERE u.email = $1 FOR KEY SHARE OF s`,
      [credentials.email]
    )
    assert.equal(held.rowCount, 1)
    const blocked = await browser.post(
      paths.signOut,
      {},
      {
        "X-Session-View": view,
      }
    )
    assert.equal(blocked.headers.has("set-cookie"), false)
    await publicJson(blocked, 503, { code: "AUTH_UNAVAILABLE" })
  } finally {
    await locker.query("ROLLBACK").finally(() => locker.end())
  }
  assert.equal(await getSessionView(browser), view)
  await signOut(browser, view)
  const revoked = await browser.request(paths.session)
  assert.equal(revoked.headers.has("set-cookie"), false)
  await publicJson(revoked, 200, {
    signedIn: false,
  })
})

async function verifiedAccount(browser: Browser) {
  const credentials = await createAccount(browser)
  const link = await accountMailLink(credentials.email)
  verificationRedirect(
    await browser.request(`${link.pathname}${link.search}`),
    true
  )
  await signIn(browser, credentials)
  return { credentials, sessionView: await getSessionView(browser) }
}

test("password reset mail, expiry, single-use transaction and revoked sessions", async () => {
  const browser = new Browser()
  const { credentials, sessionView } = await verifiedAccount(browser)
  const secondSession = new Browser()
  await signIn(secondSession, credentials)
  const guest = new Browser()
  const noteResult = await browser.post(
    "/api/notes",
    {
      title: "Запись до восстановления",
      description: "Сохраняется после смены пароля",
      operationKey: randomUUID(),
    },
    { "X-Session-View": sessionView }
  )
  assert.equal(noteResult.status, 201)
  const originalNote: { note: { id: string } } = await noteResult.json()

  await publicJson(
    await guest.post(paths.requestReset, {
      email: `absent-${randomUUID()}@example.invalid`,
    }),
    200,
    { ok: true }
  )
  const seenMail = new Set<string>()
  async function requestLetter() {
    await publicJson(
      await guest.post(paths.requestReset, {
        email: credentials.email,
        redirectTo: "https://example.invalid/",
      }),
      200,
      { ok: true }
    )
    const link = await accountMailLink(credentials.email, "reset", seenMail)
    check(
      link.searchParams.get("callbackURL") === `${origin}/?account=reset`,
      "Wrong reset mail callback"
    )
    link.searchParams.set("callbackURL", "https://example.invalid/")
    return link
  }
  async function follow(link: URL, valid: boolean) {
    const response = await browser.request(`${link.pathname}${link.search}`)
    check(
      response.status >= 300 && response.status < 400,
      "Missing reset redirect"
    )
    assert.equal(response.headers.get("cache-control"), "private, no-store")
    assert.equal(response.headers.get("referrer-policy"), "no-referrer")
    const destination = URL.parse(response.headers.get("location") ?? "")
    check(
      destination?.origin === origin &&
        destination.pathname === "/" &&
        destination.searchParams.get("account") === "reset",
      "Unsafe reset redirect"
    )
    check(
      !destination.searchParams.has("token"),
      "Reset token would reach the server-rendered page"
    )
    const token = new URLSearchParams(destination.hash.slice(1)).get("token")
    check(
      valid
        ? token === link.pathname.split("/").at(-1) &&
            !destination.searchParams.has("error")
        : !token && destination.searchParams.get("error") === "INVALID_TOKEN",
      "Wrong reset redirect result"
    )
    return { destination, token }
  }

  const db = new Client({ connectionString: process.env.DATABASE_URL })
  await db.connect()
  try {
    const expiredLink = await requestLetter()
    const raw = `reset-password:${expiredLink.pathname.split("/").at(-1)}`
    const hash = createHash("sha256").update(raw).digest("base64url")
    const expired = await db.query(
      "UPDATE verification SET expires_at = now() - interval '1 minute' WHERE identifier = $1",
      [hash]
    )
    assert.equal(expired.rowCount, 1)
    const unhashed = await db.query(
      "SELECT 1 FROM verification WHERE identifier = $1",
      [raw]
    )
    assert.equal(unhashed.rowCount, 0)
    await follow(expiredLink, false)
    await publicJson(
      await guest.post(paths.reset, {
        token: expiredLink.pathname.split("/").at(-1),
        newPassword: `Test-${randomUUID()}`,
      }),
      400,
      { code: "INVALID_TOKEN" }
    )

    const validLink = await requestLetter()
    const { destination, token } = await follow(validLink, true)
    check(token, "Missing valid reset token")
    const page = await browser.request(
      `${destination.pathname}${destination.search}`
    )
    const html = await page.text()
    check(
      html.includes("Новый пароль") && !html.includes(token),
      "Reset screen did not keep its token client-side"
    )
    const passwords = [`Test-${randomUUID()}`, `Test-${randomUUID()}`]
    await publicJson(
      await browser.post(`${paths.reset}?token=${token}`, {
        newPassword: passwords[0],
      }),
      400,
      { code: "INVALID_TOKEN" }
    )
    await db.query("BEGIN")
    await db.query(
      `SELECT a.id FROM account a JOIN "user" u ON u.id = a.user_id
       WHERE u.email = $1 AND a.provider_id = 'credential' FOR UPDATE OF a`,
      [credentials.email]
    )
    const firstReset = guest.post(paths.reset, {
      token,
      newPassword: passwords[0],
    })
    const resetWaited = await waitForLock(db)
    const racingBrowser = new Browser()
    const racingSignIn = racingBrowser.post(paths.signIn, credentials)
    const signInWaited = await waitForLock(db, true)
    const secondReset = guest.post(paths.reset, {
      token,
      newPassword: passwords[1],
    })
    await db.query("COMMIT")

    const results = await Promise.all([firstReset, secondReset])
    const oldPassword = await racingSignIn
    check(
      resetWaited && signInWaited,
      "Sign-in did not wait for password reset"
    )
    await publicJson(oldPassword, 401, { code: "INVALID_CREDENTIALS" })
    assert.equal(oldPassword.headers.has("set-cookie"), false)
    const winner = results.findIndex((response) => response.status === 200)
    check(winner >= 0, "Neither reset succeeded")
    await publicJson(results[winner], 200, { ok: true })
    await publicJson(results[1 - winner], 400, { code: "INVALID_TOKEN" })
    await follow(validLink, false)
    await publicJson(
      await guest.post(paths.reset, { token, newPassword: passwords[winner] }),
      400,
      { code: "INVALID_TOKEN" }
    )
    for (const stale of [browser, secondSession]) {
      await publicJson(await stale.request("/api/notes"), 401, {
        code: "AUTH_REQUIRED",
      })
    }
    const { rows } = await db.query<{ password: string; sessions: number }>(
      `SELECT a.password, (SELECT count(*)::int FROM session s WHERE s.user_id = u.id) AS sessions
       FROM account a JOIN "user" u ON a.user_id = u.id
       WHERE u.email = $1 AND a.provider_id = 'credential'`,
      [credentials.email]
    )
    check(
      rows.length === 1 &&
        rows[0].sessions === 0 &&
        ![credentials.password, ...passwords].includes(rows[0].password),
      "Password or session storage did not meet the reset contract"
    )
    for (const password of [credentials.password, passwords[1 - winner]]) {
      await publicJson(
        await guest.post(paths.signIn, { email: credentials.email, password }),
        401,
        { code: "INVALID_CREDENTIALS" }
      )
    }
    await signIn(guest, {
      email: credentials.email,
      password: passwords[winner],
    })
    await publicJson(await guest.request("/api/notes"), 200, {
      notes: [originalNote.note],
    })
  } finally {
    await db.end()
  }
})

test("expired email verification JWT requires another letter", async () => {
  const browser = new Browser()
  const credentials = await createAccount(browser)
  const seenMail = new Set<string>()
  const link = await accountMailLink(credentials.email, "verify", seenMail)
  const encoded = link.searchParams.get("token")?.split(".")[1]
  check(encoded, "Verification JWT is missing")
  const { exp }: { exp?: number } = JSON.parse(
    Buffer.from(encoded, "base64url").toString()
  )
  const remaining = (exp ?? 0) * 1000 - Date.now()
  check(
    remaining > 0 && remaining <= 15000,
    "Verification expiry is not in the isolated test range"
  )
  await delay(remaining + 1000)
  verificationRedirect(
    await browser.request(`${link.pathname}${link.search}`),
    false
  )
  await publicJson(
    await browser.post(paths.resend, { email: credentials.email }),
    200,
    { ok: true }
  )
  const fresh = await accountMailLink(credentials.email, "verify", seenMail)
  verificationRedirect(
    await browser.request(`${fresh.pathname}${fresh.search}`),
    true
  )
  await signIn(browser, credentials)
  await getSessionView(browser)
})

test("private notes are scoped to the verified session and first writes are atomic", async () => {
  const path = "/api/notes"
  const guest = new Browser()
  await publicJson(await guest.request(path), 401, { code: "AUTH_REQUIRED" })
  const browserA = new Browser()
  const browserB = new Browser()
  const accountA = await verifiedAccount(browserA)
  const accountB = await verifiedAccount(browserB)
  const markerA = `private-${randomUUID()}`
  const db = new Client({
    connectionString: process.env.DATABASE_URL,
    connectionTimeoutMillis: 3000,
    query_timeout: 5000,
  })
  await db.connect()
  try {
    const counts = async () => {
      const result = await db.query<{
        email: string
        profiles: number
        notes: number
      }>(
        `SELECT u.email, count(DISTINCT p.id)::int AS profiles, count(n.id)::int AS notes
         FROM "user" u LEFT JOIN profile p ON p.auth_user_id = u.id
         LEFT JOIN note n ON n.author_profile_id = p.id
         WHERE u.email = ANY($1::text[]) GROUP BY u.email`,
        [[accountA.credentials.email, accountB.credentials.email]]
      )
      return [accountA.credentials.email, accountB.credentials.email].map(
        (email) => {
          const row = result.rows.find((entry) => entry.email === email)
          check(row, "Test user is missing from PostgreSQL")
          return [row.profiles, row.notes]
        }
      )
    }

    await publicJson(await browserA.request(path), 200, { notes: [] })
    await publicJson(await browserB.request(path), 200, { notes: [] })
    assert.deepEqual(await counts(), [
      [0, 0],
      [0, 0],
    ])
    const draft = {
      title: ` ${markerA} `,
      description: " Личный текст ",
      operationKey: randomUUID(),
    }
    const sessionA = { "X-Session-View": accountA.sessionView }
    const unchanged = async (
      response: Response,
      status: number,
      body: unknown
    ) => {
      await publicJson(response, status, body)
      assert.deepEqual(await counts(), [
        [0, 0],
        [0, 0],
      ])
    }
    await unchanged(await guest.post(path, draft, sessionA), 401, {
      code: "AUTH_REQUIRED",
    })
    await unchanged(await browserA.post(path, draft), 409, {
      code: "SESSION_CHANGED",
    })
    await unchanged(await browserB.post(path, draft, sessionA), 409, {
      code: "SESSION_CHANGED",
    })
    await unchanged(await browserB.post(paths.signOut, {}, sessionA), 409, {
      code: "SESSION_CHANGED",
    })
    assert.equal(await getSessionView(browserB), accountB.sessionView)
    await unchanged(
      await browserA.post(path, draft, {
        ...sessionA,
        Origin: "https://example.invalid",
      }),
      403,
      { code: "INVALID_ORIGIN" }
    )
    await unchanged(
      await browserA.request(path, {
        method: "POST",
        headers: { ...sessionA, "Content-Type": "application/json" },
        body: JSON.stringify(draft),
      }),
      403,
      { code: "INVALID_ORIGIN" }
    )
    await unchanged(
      await browserA.post(
        path,
        { ...draft, title: " ", description: " " },
        sessionA
      ),
      422,
      {
        code: "INVALID_INPUT",
        fields: { title: "REQUIRED", description: "REQUIRED" },
      }
    )
    await unchanged(
      await browserA.post(
        path,
        { ...draft, link: "ftp://example.invalid/" },
        sessionA
      ),
      422,
      { code: "INVALID_INPUT", fields: { link: "INVALID_URL" } }
    )
    await unchanged(
      await browserA.post(
        path,
        { ...draft, authorProfileId: randomUUID() },
        sessionA
      ),
      422,
      { code: "INVALID_INPUT" }
    )
    await unchanged(
      await browserA.post(path, { ...draft, visibility: "shared" }, sessionA),
      409,
      { code: "PAIR_REQUIRED" }
    )
    const invalidBodies = [
      { mime: "text/plain", body: "{}", status: 415 },
      { mime: "application/json", body: "{", status: 400 },
    ]
    for (const { mime, body, status } of invalidBodies) {
      const response = await browserA.request(path, {
        method: "POST",
        headers: { ...sessionA, Origin: origin, "Content-Type": mime },
        body,
      })
      await unchanged(response, status, { code: "INVALID_INPUT" })
    }
    const encoder = new TextEncoder()
    const oversized = new ReadableStream({
      start(controller) {
        controller.enqueue(encoder.encode(`"${"☀".repeat(6000)}`))
        controller.enqueue(encoder.encode(`${"☀".repeat(6000)}"`))
        controller.close()
      },
    })
    // Node fetch needs half-duplex to send a stream without Content-Length.
    const streamRequest = {
      method: "POST",
      headers: {
        ...sessionA,
        Origin: origin,
        "Content-Type": "application/json",
      },
      body: oversized,
      duplex: "half",
    }
    await unchanged(await browserA.request(path, streamRequest), 413, {
      code: "INVALID_INPUT",
    })

    const linked = {
      ...draft,
      title: "Вторая личная заметка",
      link: " https://example.invalid ",
      operationKey: randomUUID(),
    }
    const [first, second] = await Promise.all([
      browserA.post(path, draft, sessionA),
      browserA.post(path, linked, sessionA),
    ])
    async function readCreated(
      response: Response,
      title: string,
      link: string | null
    ) {
      assert.equal(response.status, 201)
      assert.equal(response.headers.get("cache-control"), "private, no-store")
      const { note }: { note: { id: string } } = await response.json()
      check(
        typeof note.id === "string" && /^[\da-f-]{36}$/i.test(note.id),
        "Note ID is missing"
      )
      const expected = {
        id: note.id,
        title,
        description: "Личный текст",
        link,
        visibility: "private",
        isSecret: true,
        aiAllowed: true,
        schedule: null,
        canEdit: true,
      }
      check(
        JSON.stringify(note) === JSON.stringify(expected),
        "Unexpected note DTO"
      )
      return expected
    }
    const firstNote = await readCreated(first, draft.title.trim(), null)
    const secondNote = await readCreated(
      second,
      linked.title,
      "https://example.invalid/"
    )
    assert.deepEqual(await counts(), [
      [1, 2],
      [0, 0],
    ])
    const detailPath = `${path}/${firstNote.id}`
    const owned = await browserA.request(detailPath)
    check(
      owned.headers.get("x-session-view") === accountA.sessionView,
      "Detail session did not match"
    )
    await publicJson(owned, 200, { note: firstNote })
    await publicJson(await guest.request(detailPath), 401, {
      code: "AUTH_REQUIRED",
    })
    for (const id of [firstNote.id, randomUUID(), "not-a-uuid"]) {
      const missing = await browserB.request(`${path}/${id}`)
      check(
        missing.headers.get("x-session-view") === accountB.sessionView,
        "Missing detail tied to the wrong session"
      )
      await publicJson(missing, 404, { code: "NOTE_NOT_FOUND" })
    }
    await db.query("BEGIN")
    try {
      await db.query("LOCK TABLE note IN ACCESS EXCLUSIVE MODE")
      await publicJson(await browserA.request(detailPath), 503, {
        code: "SERVICE_UNAVAILABLE",
      })
    } finally {
      await db.query("ROLLBACK")
    }
    await publicJson(await browserA.request(detailPath), 200, {
      note: firstNote,
    })
    await publicJson(
      await browserA.post(
        path,
        { ...draft, link: " ", operationKey: draft.operationKey.toUpperCase() },
        sessionA
      ),
      200,
      { note: firstNote }
    )
    await publicJson(
      await browserA.post(
        path,
        { ...draft, description: "Другой текст" },
        sessionA
      ),
      409,
      { code: "NOTE_OPERATION_CONFLICT" }
    )
    await publicJson(await browserB.request(path), 200, { notes: [] })

    const unconfirmed = { ...draft, operationKey: randomUUID() }
    const discardedResponse = await browserA.post(path, unconfirmed, sessionA)
    await discardedResponse.body?.cancel()
    const persisted = await db.query<{ id: string }>(
      "SELECT id FROM note WHERE operation_key = $1",
      [unconfirmed.operationKey]
    )
    assert.equal(persisted.rowCount, 1)
    const retried = await browserA.post(path, unconfirmed, sessionA)
    const once = { ...firstNote, id: persisted.rows[0].id }
    await publicJson(retried, 200, { note: once })
    await publicJson(
      await browserA.post(
        path,
        { ...unconfirmed, description: "Другая заметка" },
        sessionA
      ),
      409,
      { code: "NOTE_OPERATION_CONFLICT" }
    )
    assert.deepEqual(await counts(), [
      [1, 3],
      [0, 0],
    ])
    const independentDraft = {
      ...unconfirmed,
      title: "Личная заметка второго аккаунта",
    }
    const independent = await browserB.post(path, independentDraft, {
      "X-Session-View": accountB.sessionView,
    })
    const independentNote = await readCreated(
      independent,
      independentDraft.title,
      null
    )
    check(independentNote.id !== once.id, "A note ID was reused across owners")

    const readMine = async (browser: Browser) => {
      const response = await browser.request(path)
      assert.equal(response.status, 200)
      assert.equal(response.headers.get("cache-control"), "private, no-store")
      const data: { notes: { id: string }[] } = await response.json()
      assert.deepEqual(
        data.notes.sort((a, b) => a.id.localeCompare(b.id)),
        [firstNote, secondNote, once].sort((a, b) => a.id.localeCompare(b.id))
      )
    }
    await readMine(browserA)
    await publicJson(await browserA.request(`${path}?view=home`), 200, {
      notes: [],
    })
    const home = await (await browserA.request("/")).text()
    check(
      !home.includes(firstNote.title) && !home.includes(secondNote.title),
      "Private note rendered on home"
    )
    await signOut(browserA, accountA.sessionView)
    await publicJson(await browserA.request(path), 401, {
      code: "AUTH_REQUIRED",
    })
    await signIn(browserA, accountA.credentials)
    check(
      (await getSessionView(browserA)) !== accountA.sessionView,
      "Session view was reused after sign-in"
    )
    await readMine(browserA)
    await publicJson(await browserA.request(detailPath), 200, {
      note: firstNote,
    })
    assert.deepEqual(await counts(), [
      [1, 3],
      [1, 1],
    ])

    for (const [browser, knownText] of [
      [guest, "Электронная почта"],
      [browserB, "Главная"],
    ] as const) {
      for (const [url, headers, contentType] of [
        ["/", {}, "text/html"],
        ["/?_rsc", { RSC: "1" }, "text/x-component"],
      ] as const) {
        const response = await browser.request(url, { headers })
        assert.equal(response.status, 200)
        assert.ok(response.headers.get("content-type")?.startsWith(contentType))
        const cacheControl = response.headers.get("cache-control") ?? ""
        assert.match(cacheControl, /\bno-store\b/)
        assert.doesNotMatch(cacheControl, /\bpublic\b/)
        const body = await response.text()
        check(
          !body.includes(markerA),
          "Private marker was present in HTML or RSC"
        )
        if (contentType === "text/html")
          check(body.includes(knownText), "Wrong account page rendered")
      }
    }
    await publicJson(await guest.request(path), 401, { code: "AUTH_REQUIRED" })
    await publicJson(await browserB.request(path), 200, {
      notes: [independentNote],
    })
    await publicJson(await browserB.request(detailPath), 404, {
      code: "NOTE_NOT_FOUND",
    })

    const updatedCredentials = {
      ...accountA.credentials,
      email: `renamed-${randomUUID()}@example.invalid`,
    }
    await verifyStableIdentity(
      db,
      [accountA.credentials.email, accountB.credentials.email],
      updatedCredentials.email,
      [[firstNote.id, secondNote.id, once.id], [independentNote.id]]
    )
    await publicJson(
      await new Browser().post(paths.signIn, accountA.credentials),
      401,
      { code: "INVALID_CREDENTIALS" }
    )
    await signOut(browserA, await getSessionView(browserA))
    const freshA = new Browser()
    const freshB = new Browser()
    await signIn(freshA, updatedCredentials)
    await signIn(freshB, accountB.credentials)
    await readMine(freshA)
    await publicJson(await freshB.request(path), 200, {
      notes: [independentNote],
    })
    await publicJson(await freshA.request(detailPath), 200, { note: firstNote })
    await publicJson(
      await freshB.request(`${path}/${independentNote.id}`),
      200,
      { note: independentNote }
    )
    await publicJson(
      await freshA.request(`${path}/${independentNote.id}`),
      404,
      { code: "NOTE_NOT_FOUND" }
    )
    await publicJson(await freshB.request(detailPath), 404, {
      code: "NOTE_NOT_FOUND",
    })

    const freshView = await getSessionView(freshA)
    await db.query("BEGIN")
    const revoked = await db.query(
      `DELETE FROM session s USING "user" u
       WHERE s.user_id = u.id AND u.email = $1`,
      [updatedCredentials.email]
    )
    assert.equal(revoked.rowCount, 1)
    const writer = freshA.post(
      path,
      { ...draft, operationKey: randomUUID() },
      { "X-Session-View": freshView }
    )
    const writingWaited = await waitForLock(db)
    await db.query("COMMIT")
    const denied = await writer
    check(writingWaited, "Note transaction did not wait for session revocation")
    await publicJson(denied, 401, { code: "AUTH_REQUIRED" })
    await signIn(freshA, updatedCredentials)
    await readMine(freshA)
  } finally {
    await db.end()
  }
})

test("edit and schedule an existing note with owner-only home and secret views", async () => {
  const browser = new Browser()
  const outsider = new Browser()
  const owner = await verifiedAccount(browser)
  const other = await verifiedAccount(outsider)
  const path = "/api/notes"
  const create = await browser.post(
    path,
    {
      title: "Личная",
      description: "План на выходные",
      isSecret: false,
      operationKey: randomUUID(),
    },
    { "X-Session-View": owner.sessionView }
  )
  assert.equal(create.status, 201)
  const { note }: { note: PrivateNote } = await create.json()
  const detail = `${path}/${note.id}`
  const patch = (client: Browser, view: string, values: unknown) =>
    client.request(detail, {
      method: "PATCH",
      headers: {
        Origin: origin,
        "Content-Type": "application/json",
        "X-Session-View": view,
      },
      body: JSON.stringify(values),
    })
  await publicJson(await browser.request(`${path}?view=home`), 200, {
    notes: [note],
  })
  await publicJson(await outsider.request(`${path}?view=home`), 200, {
    notes: [],
  })
  await publicJson(
    await patch(outsider, other.sessionView, { title: "Чужая правка" }),
    404,
    { code: "NOTE_NOT_FOUND" }
  )
  await publicJson(
    await patch(browser, other.sessionView, { title: "Старая сессия" }),
    409,
    { code: "SESSION_CHANGED" }
  )
  await publicJson(
    await patch(browser, owner.sessionView, {
      schedule: { kind: "all-day", date: "2026-11-31" },
    }),
    422,
    { code: "INVALID_SCHEDULE" }
  )
  await publicJson(
    await patch(browser, owner.sessionView, { visibility: "partner" }),
    409,
    { code: "PAIR_REQUIRED" }
  )
  await publicJson(
    await patch(browser, owner.sessionView, { visibility: "shared" }),
    422,
    { code: "INVALID_VISIBILITY" }
  )
  await publicJson(await browser.request(detail), 200, { note })

  const schedule = {
    kind: "timed",
    start: "2026-11-29T23:00",
    end: "2026-11-30T01:00",
    timeZone: "Europe/Moscow",
  } as const
  const updated = { ...note, title: "Личная с расписанием", schedule }
  await publicJson(
    await patch(browser, owner.sessionView, { title: updated.title, schedule }),
    200,
    { note: updated }
  )
  await publicJson(await browser.request(`${path}?view=events`), 200, {
    notes: [updated],
  })
  await publicJson(await outsider.request(`${path}?view=events`), 200, {
    notes: [],
  })
  const secret = { ...updated, isSecret: true }
  await publicJson(
    await patch(browser, owner.sessionView, { isSecret: true }),
    200,
    { note: secret }
  )
  await publicJson(await browser.request(`${path}?view=home`), 200, {
    notes: [],
  })
  await publicJson(await browser.request(`${path}?view=mine`), 200, {
    notes: [secret],
  })
  await publicJson(await browser.request(detail), 200, { note: secret })
  await publicJson(await outsider.request(detail), 404, {
    code: "NOTE_NOT_FOUND",
  })
})

async function verifyStableIdentity(
  db: Client,
  emails: readonly [string, string],
  renamedEmail: string,
  expectedNotes: readonly [string[], string[]]
) {
  type Identity = { authUserId: string; profileId: string }
  async function byEmail(email: string) {
    const match = await db.query<Identity>(
      `SELECT u.id AS "authUserId", p.id AS "profileId"
       FROM "user" u JOIN profile p ON p.auth_user_id = u.id WHERE u.email = $1`,
      [email]
    )
    assert.equal(match.rowCount, 1)
    return match.rows[0]
  }
  async function authoredNotes(identity: Identity) {
    const { rows } = await db.query<{
      id: string
      authorProfileId: string
      visibility: string
    }>(
      `SELECT id, author_profile_id AS "authorProfileId", visibility
       FROM note WHERE author_profile_id = $1 ORDER BY id`,
      [identity.profileId]
    )
    return rows
  }
  const identities = await Promise.all(emails.map(byEmail))
  assert.notEqual(identities[0].authUserId, identities[1].authUserId)
  assert.notEqual(identities[0].profileId, identities[1].profileId)
  const notesBefore = await Promise.all(identities.map(authoredNotes))
  for (const [index, identity] of identities.entries()) {
    assert.deepEqual(
      notesBefore[index],
      [...expectedNotes[index]].sort().map((id) => ({
        id,
        authorProfileId: identity.profileId,
        visibility: "private",
      }))
    )
  }

  // Pair entities belong to the contract fixture until their tables exist.
  const spaceId = randomUUID()
  const outsider = randomUUID()
  const pair = {
    id: spaceId,
    memberships: identities.map(({ profileId }) => ({ spaceId, profileId })),
    records: [
      {
        kind: "note",
        id: randomUUID(),
        spaceId,
        authorProfileId: identities[0].profileId,
      },
      {
        kind: "event",
        id: randomUUID(),
        spaceId,
        authorProfileId: identities[1].profileId,
      },
    ],
  }
  function pairSnapshot(profileIds: string[]) {
    return {
      ...pair,
      access: [...profileIds, outsider].map((profileId) =>
        pair.records.map((record) => {
          const isMember = pair.memberships.some(
            (member) =>
              member.spaceId === record.spaceId &&
              member.profileId === profileId
          )
          return { read: isMember, write: isMember }
        })
      ),
    }
  }
  const before = structuredClone(
    pairSnapshot(identities.map(({ profileId }) => profileId))
  )
  assert.deepEqual(before.access, [
    [
      { read: true, write: true },
      { read: true, write: true },
    ],
    [
      { read: true, write: true },
      { read: true, write: true },
    ],
    [
      { read: false, write: false },
      { read: false, write: false },
    ],
  ])

  const providerId = `phase2-fixture-${randomUUID()}`
  const accountIds = identities.map(() => randomUUID())
  await db.query("BEGIN")
  try {
    for (const [index, identity] of identities.entries()) {
      await db.query(
        `INSERT INTO account (id, user_id, provider_id, account_id, updated_at)
         VALUES ($1, $2, $3, $4, now())`,
        [randomUUID(), identity.authUserId, providerId, accountIds[index]]
      )
    }
    const renamed = await db.query(
      `UPDATE "user" SET email = $1, updated_at = now() WHERE id = $2`,
      [renamedEmail, identities[0].authUserId]
    )
    assert.equal(renamed.rowCount, 1)
    await db.query("COMMIT")
  } catch (error) {
    await db.query("ROLLBACK")
    throw error
  }

  const byPassword = await Promise.all([renamedEmail, emails[1]].map(byEmail))
  const byProvider = await Promise.all(
    accountIds.map(async (accountId) => {
      const match = await db.query<Identity>(
        `SELECT a.user_id AS "authUserId", p.id AS "profileId"
       FROM account a JOIN "user" u ON u.id = a.user_id
       JOIN profile p ON p.auth_user_id = u.id WHERE a.provider_id = $1 AND a.account_id = $2`,
        [providerId, accountId]
      )
      assert.equal(match.rowCount, 1)
      return match.rows[0]
    })
  )
  for (const resolved of [byPassword, byProvider]) {
    assert.deepEqual(resolved, identities)
    assert.deepEqual(
      await Promise.all(resolved.map(authoredNotes)),
      notesBefore
    )
    assert.deepEqual(
      pairSnapshot(resolved.map(({ profileId }) => profileId)),
      before
    )
  }
}
