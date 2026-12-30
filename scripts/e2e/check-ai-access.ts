import assert from "node:assert/strict"
import { createHmac, randomUUID } from "node:crypto"
// @ts-expect-error registerHooks was added after @types/node 20.
import { registerHooks } from "node:module"
import { mock } from "node:test"
import { PgDialect } from "drizzle-orm/pg-core"
import { getCookies } from "better-auth/cookies"

import type {
  AssistantContinuation,
  AssistantResponse,
} from "../../lib/assistant.ts"
import type { PrivateNoteInput } from "../../lib/private-note.ts"
import { authSecret, baseURL, flowDatabaseURL } from "./environment.ts"

async function loadServer() {
  const hooks = registerHooks({
    resolve(
      specifier: string,
      context: unknown,
      next: (s: string, c: unknown) => unknown
    ) {
      if (specifier === "server-only")
        return { url: "data:text/javascript,export {}", shortCircuit: true }
      if (specifier.startsWith("@/lib/"))
        return next(
          new URL("../../" + specifier.slice(2) + ".ts", import.meta.url).href,
          context
        )
      if (["./auth", "./schema", "./notes", "./ai-gateway"].includes(specifier))
        return next(specifier + ".ts", context)
      return next(specifier, context)
    },
  })
  try {
    const { leavePair } = await import("../../lib/server/pair.ts")
    const notes = await import("../../lib/server/notes.ts")
    const { GET: callback } =
      await import("../../app/api/auth/[...path]/route.ts")
    const { auth, db, getVerifiedSession } =
      await import("../../lib/server/auth.ts")
    const { POST } = await import("../../app/api/assistant/route.ts")
    return {
      ...notes,
      leavePair,
      auth,
      callback,
      client: db.$client,
      getVerifiedSession,
      POST,
    }
  } finally {
    hooks.deregister()
  }
}

async function checkAiAccess() {
  assert.ok(process.env.DATABASE_URL === flowDatabaseURL())
  const {
    client,
    auth,
    callback,
    leavePair,
    getVerifiedSession,
    POST,
    createNote,
    updateNote,
    deleteNote,
    listAssistantNotes,
    getAssistantSnapshot,
    getNote,
    listNotes,
  } = await loadServer()
  const users = Array.from({ length: 5 }, () => randomUUID())
  const [a, b, c, d, solo] = users
  const identity = (userId: string) => ({ userId, sessionId: userId })
  const event = { kind: "all-day", date: "2026-12-28" } as const
  const timeZone = "Europe/Moscow"
  const question = "Куда сходить на творческое свидание?"
  const followUp = "Что взять с собой?"
  const overlap = "Есть ли пересечения 28 декабря?"
  const workshop = "Гончарная мастерская"
  const answer = "Возьмите фартук в мастерскую."
  const cookies = new Map<string, Headers>()
  async function login(user: string, sessionId = user) {
    const signature = createHmac("sha256", authSecret)
      .update(sessionId)
      .digest("base64")
    const headers = new Headers({
      "Content-Type": "application/json",
      origin: baseURL,
      cookie:
        getCookies({ baseURL }).sessionToken.name +
        "=" +
        encodeURIComponent(sessionId + "." + signature),
    })
    const { identity } = await getVerifiedSession(headers)
    assert.ok(identity && identity.userId === user)
    headers.set("X-Session-View", identity.sessionView)
    if (sessionId === user) cookies.set(user, headers)
    return headers
  }
  async function ask(
    user: string,
    text = question,
    continuation?: AssistantContinuation
  ) {
    const response = await POST(
      new Request(baseURL + "/api/assistant", {
        method: "POST",
        headers: cookies.get(user),
        body: JSON.stringify({ question: text, timeZone, continuation }),
      })
    )
    const body: AssistantResponse & { code?: string } = await response.json()
    return { status: response.status, body }
  }

  type SentNote = { number: number; title: string; description: string }
  type Payload = {
    question: string
    turns: AssistantContinuation["turns"]
    notes?: SentNote[]
    today?: string
    timeZone?: string
  }
  const calls: { url: string; options?: RequestInit }[] = []
  const markers = new Set([
    answer,
    question,
    followUp,
    overlap,
    "edited",
    "я".repeat(20),
  ])
  let duringIntent: (() => Promise<void>) | undefined
  const originalFetch = globalThis.fetch
  globalThis.fetch = async (url, options) => {
    calls.push({ url: String(url), options })
    const { messages } = JSON.parse(String(options?.body))
    const input: Payload = JSON.parse(messages[1].content)
    if (!input.notes) await duringIntent?.()
    const source = input.notes?.find((n) => n.title === workshop)
    const result = input.notes
      ? source
        ? { answer, sources: [source.number] }
        : { answer: "", sources: [] }
      : input.question === overlap
        ? { intent: "overlap", start: event.date, end: event.date }
        : { intent: "ideas", start: null, end: null }
    return Response.json({
      choices: [{ message: { content: JSON.stringify(result) } }],
    })
  }
  function checkCalls(
    titles: string[],
    text = question,
    continuation?: AssistantContinuation,
    minCompleted = 1,
    maxIntents = minCompleted
  ) {
    const turns = continuation?.turns ?? []
    // Проверяем вне fetch, иначе обработчик ошибок шлюза может скрыть нарушение.
    const requests = calls.splice(0).map(({ url, options }) => {
      assert.equal(url, "https://api.timeweb.ai/v1/chat/completions")
      assert.equal(options?.method, "POST")
      assert.equal(options?.redirect, "error")
      const raw = options?.body
      assert.ok(typeof raw === "string")
      assert.doesNotMatch(
        raw,
        /example\.invalid|PRIVATE_MARKER|2099-12-31|[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}/i
      )
      const payload = JSON.parse(raw)
      const [system, user] = payload.messages
      assert.equal(typeof system.content, "string")
      for (const marker of markers) assert.ok(!system.content.includes(marker))
      const input: Payload = JSON.parse(user.content)
      const format = payload.response_format
      assert.equal(
        format.json_schema.name,
        input.notes ? "assistant_recommendation" : "assistant_intent"
      )
      assert.equal(format.json_schema.strict, true)
      assert.deepEqual(payload, {
        response_format: {
          type: "json_schema",
          json_schema: format.json_schema,
        },
        model: "synthetic",
        max_completion_tokens: 800,
        messages: [
          { role: "system", content: system.content },
          { role: "user", content: JSON.stringify(input) },
        ],
      })
      return input
    })
    const intents = requests.filter((r) => !r.notes)
    // Конфликт версии может остановить запрос до первого или второго вызова.
    assert.ok(intents.length >= minCompleted && intents.length <= maxIntents)
    for (const request of intents) {
      assert.match(request.today ?? "", /^\d{4}-\d{2}-\d{2}$/)
      assert.deepEqual(request, {
        question: text,
        turns,
        timeZone,
        today: request.today,
      })
    }
    const completions = requests.filter((r) => r.notes)
    if (titles.length)
      assert.ok(
        completions.length >= minCompleted &&
          completions.length <= intents.length
      )
    else assert.equal(completions.length, 0)
    for (const request of completions) {
      const notes = request.notes!
      assert.deepEqual(notes.map((n) => n.title).sort(), [...titles].sort())
      assert.deepEqual(request, {
        question: text,
        turns,
        notes: notes.map(({ title }, i) => ({
          title,
          number: i + 1,
          description: title === "solo" ? "я".repeat(1800) : title,
        })),
      })
    }
  }
  const timed = (hour: number) =>
    ({
      kind: "timed",
      timeZone,
      start: event.date + "T" + hour + ":00",
      end: event.date + "T" + (hour + 2) + ":00",
    }) as const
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
    markers.add(values.title)
    markers.add(values.description)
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
      SELECT id,id,id,now()+interval '1 hour',now() FROM unnest($1::text[]) AS id`,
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

    await client.query(
      `INSERT INTO account (id,account_id,provider_id,user_id,updated_at)
      SELECT id,id,'yandex',id,now() FROM unnest($1::text[]) AS id`,
      [users]
    )
    for (const user of users) await login(user)
    // Сверяем только синтетическую метку и ID без вывода текста запросов.
    const marker = "Встреча «O’Brien» 'вечером' " + randomUUID()
    const compile = PgDialect.prototype.sqlToQuery
    let writeBound = false
    let readBound = false
    let insertedId: string | undefined
    const spy = mock.method(
      PgDialect.prototype,
      "sqlToQuery",
      function (this: PgDialect, ...args: Parameters<typeof compile>) {
        const query = compile.apply(this, args)
        assert.ok(!query.sql.includes(marker))
        if (query.params.includes(marker) && query.sql.startsWith("insert"))
          writeBound = true
        if (
          insertedId &&
          query.sql.startsWith("select") &&
          query.params.includes(insertedId)
        ) {
          assert.ok(!query.sql.includes(insertedId))
          readBound = true
        }
        return query
      }
    )
    try {
      insertedId = await add(a, input(marker))
      assert.equal((await getNote(a, insertedId))?.title, marker)
      assert.ok(writeBound && readBound)
    } finally {
      spy.mock.restore()
    }
    assert.equal((await deleteNote(identity(a), insertedId)).status, 204)
    const personal = await add(a, input("personal"))
    const training = await add(a, input("Тренировка", { schedule: timed(18) }))
    const secret = await add(a, input("secret", { isSecret: true }))
    await add(
      a,
      input("secret event", {
        isSecret: true,
        description: "PRIVATE_MARKER",
        schedule: { ...event, date: "2099-12-31" },
      })
    )
    await add(a, input("excluded", { aiAllowed: false }))
    await add(b, input("partner"))
    await add(
      b,
      input("partner event", { schedule: { ...event, date: "2026-12-29" } })
    )
    const shared = input(workshop, { visibility: "shared" })
    const sharedId = await add(b, shared)
    assert.equal((await createNote(identity(b), shared)).status, 200)
    assert.equal(
      (await createNote(identity(b), { ...shared, aiAllowed: false })).status,
      409
    )
    await add(a, input("Кино", { visibility: "shared", schedule: timed(19) }))
    await add(c, input("foreign", { visibility: "shared" }))
    await add(solo, input("solo", { description: "я".repeat(2000) }))

    await expectNotes(a, [])
    await categories(b, 15)
    await expectNotes(a, [])
    for (let mask = 0; mask < 16; mask++) {
      await categories(a, mask)
      await expectNotes(
        a,
        ["personal", "Тренировка", workshop, "Кино"].filter(
          (_, bit) => mask & (1 << bit)
        )
      )
    }
    await expectNotes(b, ["partner", "partner event", workshop, "Кино"])
    await categories(d, 15)
    await expectNotes(d, ["foreign"])
    await categories(solo, 15)
    await expectNotes(solo, ["solo"])

    await categories(a, 0)
    // POST должен повторить ту же фильтрацию при каждом обращении к шлюзу.
    const noData = await ask(a)
    assert.equal(noData.status, 200)
    assert.equal(noData.body.empty, true)
    assert.deepEqual(noData.body.sources, [])
    assert.equal(calls.length, 0)
    await categories(a, 15)
    const allowedA = ["personal", "Тренировка", workshop, "Кино"]
    const allowedB = ["partner", "partner event", workshop, "Кино"]
    const attempts = await Promise.all(Array.from({ length: 12 }, () => ask(a)))
    const written = attempts.filter((result) => result.status === 200).length
    assert.ok(written >= 1)
    assert.equal(
      written +
        attempts.filter(
          (result) =>
            result.status === 409 && result.body.code === "DIALOG_CHANGED"
        ).length,
      6
    )
    assert.equal(attempts.filter((result) => result.status === 429).length, 6)
    assert.equal((await ask(a)).status, 429)
    checkCalls(allowedA, question, undefined, written, 6)
    await client.query(
      "UPDATE ai_settings SET window_started_at = now() - interval '61 seconds' WHERE user_id = $1",
      [a]
    )
    for (const user of [a, b]) {
      const calendar = await ask(user, overlap)
      assert.equal(calendar.status, 200)
      if (user === a) {
        assert.match(calendar.body.answer, /19:00.*20:00/)
        assert.deepEqual(
          calendar.body.sources.map((note) => note.title).sort(),
          ["Кино", "Тренировка"]
        )
      } else {
        assert.deepEqual(calendar.body.sources, [])
        assert.doesNotMatch(calendar.body.answer, /Тренировка/)
      }
      checkCalls([], overlap)
    }

    async function dialogue(user: string, titles: string[]) {
      const first = await ask(user)
      assert.ok(first.status === 200 && first.body.continuation)
      assert.deepEqual(first.body.sources, [{ id: sharedId, title: workshop }])
      checkCalls(titles)
      const next = await ask(user, followUp, first.body.continuation)
      assert.ok(next.status === 200 && next.body.continuation)
      assert.equal(next.body.answer, answer)
      checkCalls(titles, followUp, first.body.continuation)
      return next.body.continuation
    }
    const historyCount = async () =>
      (
        await client.query(
          "SELECT DISTINCT user_id FROM assistant_messages WHERE user_id = ANY($1::text[])",
          [[a, b]]
        )
      ).rowCount
    const historyA = await dialogue(a, allowedA)
    const historyB = await dialogue(b, allowedB)
    assert.equal(await historyCount(), 2)
    const partial = await ask(solo)
    assert.equal(partial.body.partial, true)
    checkCalls(["solo"])
    await client.query("DELETE FROM session WHERE user_id=$1", [solo])
    assert.equal((await ask(solo)).status, 401)
    assert.equal(calls.length, 0)
    assert.equal((await getNote(a, secret))?.title, "secret")
    assert.equal((await listNotes(a, "secret")).length, 2)
    assert.equal(
      (await updateNote(identity(c), sharedId, { aiAllowed: false })).status,
      404
    )
    duringIntent = async () => {
      assert.equal(
        (await updateNote(identity(a), sharedId, { aiAllowed: false })).status,
        200
      )
    }
    const changed = await ask(b, followUp, historyB)
    duringIntent = undefined
    assert.equal(changed.status, 409)
    assert.equal(changed.body.code, "DIALOG_CHANGED")
    checkCalls([], followUp, historyB)
    assert.equal(await historyCount(), 0)
    for (const user of [a, b]) {
      assert.equal(
        (await getAssistantSnapshot(user)).settings?.accessRevision,
        1
      )
    }
    assert.equal(
      (await updateNote(identity(b), sharedId, { title: "edited" })).status,
      200
    )
    assert.equal((await getNote(b, sharedId))?.aiAllowed, false)
    async function expectRevoked(
      user: string,
      history?: AssistantContinuation
    ) {
      assert.ok(history)
      const stale = await ask(user, followUp, history)
      assert.equal(stale.status, 409)
      assert.equal(stale.body.code, "CONTEXT_CHANGED")
      assert.equal(calls.length, 0)
    }
    await expectRevoked(a, historyA)
    await expectRevoked(b, historyB)
    assert.equal((await ask(b)).status, 200)
    checkCalls(["partner", "partner event", "Кино"])
    await expectNotes(a, ["personal", "Тренировка", "Кино"])
    await expectNotes(b, ["partner", "partner event", "Кино"])
    const beforeCategory = await ask(a)
    checkCalls(["personal", "Тренировка", "Кино"])
    await categories(a, 2)
    await expectRevoked(a, beforeCategory.body.continuation)
    await expectNotes(a, ["Тренировка"])
    await updateNote(identity(a), personal, { schedule: event })
    await expectNotes(a, ["Тренировка", "personal"])
    const beforeSecret = await ask(a)
    checkCalls(["Тренировка", "personal"])
    await updateNote(identity(a), personal, { isSecret: true })
    await expectRevoked(a, beforeSecret.body.continuation)
    await expectNotes(a, ["Тренировка"])

    const beforeDelete = await ask(a)
    checkCalls(["Тренировка"])
    assert.equal((await deleteNote(identity(a), training)).status, 204)
    await expectRevoked(a, beforeDelete.body.continuation)

    const pairId = (
      await client.query("SELECT id FROM pair WHERE owner_profile_id=$1", [a])
    ).rows[0].id as string
    await categories(a, 15)
    await categories(b, 12)
    await client.query(
      "UPDATE ai_settings SET request_count=0 WHERE user_id=$1",
      [a]
    )
    const beforeExit = await ask(a)
    assert.equal(beforeExit.status, 200)
    calls.length = 0
    duringIntent = async () => {
      assert.equal((await leavePair(identity(b), pairId)).status, 200)
    }
    const interrupted = await ask(a)
    duringIntent = undefined
    assert.equal(interrupted.status, 409)
    assert.equal(calls.length, 1)
    calls.length = 0
    for (const user of [a, b]) {
      const { settings } = await getAssistantSnapshot(user)
      assert.equal(settings?.sharedNotes, false)
      assert.equal(settings?.sharedEvents, false)
      assert.equal(settings?.privateNotes, user === a)
    }
    assert.ok(
      (
        await client.query(
          "SELECT 1 FROM assistant_messages WHERE user_id=$1 AND context_id='archived'",
          [a]
        )
      ).rowCount
    )
    assert.equal(
      (await ask(a, followUp, beforeExit.body.continuation)).status,
      409
    )
    assert.equal(calls.length, 0)
    await expectNotes(b, [])
    await expectNotes(a, ["Кино"])
    await client.query(
      "INSERT INTO pair (owner_profile_id,partner_profile_id) VALUES ($1,$2)",
      [a, solo]
    )
    await expectRevoked(a, beforeExit.body.continuation)
    assert.equal((await ask(a)).status, 200)
    checkCalls(["Кино"])

    // Реальные сессии одной тестовой учётной записи, обмен с Яндексом подменён.
    const phoneId = randomUUID(),
      renewedId = randomUUID()
    await client.query(
      "INSERT INTO session (id,user_id,token,expires_at,updated_at) SELECT id,$1,id,now()+interval '1 hour',now() FROM unnest($2::text[]) AS id",
      [a, [phoneId, renewedId]]
    )
    const phone = await login(a, phoneId)
    const renewed = await login(a, renewedId)
    const old = cookies.get(a)!
    const exchange = mock.method(
      auth,
      "handler",
      async () =>
        new Response(null, {
          status: 302,
          headers: {
            Location: baseURL + "/",
            "Set-Cookie": renewed.get("cookie") + "; HttpOnly; Path=/",
          },
        })
    )
    try {
      const response = await callback(
        new Request(baseURL + "/api/auth/callback/yandex?code=synthetic", {
          headers: old,
        })
      )
      assert.equal(response.status, 302)
      assert.ok(!(await getVerifiedSession(old)).identity)
      assert.equal(
        (await getVerifiedSession(phone)).identity?.sessionId,
        phoneId
      )
      assert.equal(
        (await getVerifiedSession(renewed)).identity?.sessionId,
        renewedId
      )
    } finally {
      exchange.mock.restore()
    }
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
    globalThis.fetch = originalFetch
    await client.end()
  }
}

await checkAiAccess()
