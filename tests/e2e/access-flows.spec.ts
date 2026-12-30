import { randomUUID } from "node:crypto"
import { Pool } from "pg"
import { baseURL, flowDatabaseURL } from "./environment"
import { expect, test, type TestAccount } from "./fixtures"

test.use({ trace: "off", screenshot: "off" })

async function headers(account: TestAccount) {
  const response = await account.context.request.get("/api/auth/get-session")
  const session: { sessionView: string } = await response.json()
  expect(session.sessionView).toBeTruthy()
  return { Origin: baseURL, "X-Session-View": session.sessionView }
}

async function invite(account: TestAccount) {
  const response = await account.context.request.post("/api/pair/invite", {
    headers: await headers(account),
    data: {},
  })
  expect(response.status()).toBe(200)
  const { link }: { link: string } = await response.json()
  return link
}

async function pair(a: TestAccount, b: TestAccount) {
  const link = await invite(a)
  const token = new URL(link).hash.slice(2)
  const response = await b.context.request.post("/api/pair/accept", {
    headers: await headers(b),
    data: { token },
  })
  expect(response.status()).toBe(200)
}

async function create(
  account: TestAccount,
  visibility: "private" | "shared",
  isSecret: boolean,
  title: string
) {
  const response = await account.context.request.post("/api/notes", {
    headers: await headers(account),
    data: {
      title,
      description: "Данные проверки доступа",
      visibility,
      isSecret,
      schedule: { kind: "all-day", date: "2031-02-03" },
      operationKey: randomUUID(),
    },
  })
  expect(response.status()).toBe(201)
  const { note }: { note: { id: string } } = await response.json()
  return note.id
}

test("SEC-01: пары, одиночка, гость и бывший партнёр изолированы по типу записи", async ({
  account: a,
  otherAccount: b,
  thirdAccount: c,
  fourthAccount: d,
  playwright,
}) => {
  test.setTimeout(60_000)
  await pair(a, b)
  const singleId = await create(c, "private", false, "До пары")
  expect((await c.context.request.get("/api/notes/" + singleId)).status()).toBe(
    200
  )
  expect(
    (
      await c.context.request.post("/api/notes", {
        headers: await headers(c),
        data: {
          title: "Общая",
          visibility: "shared",
          isSecret: false,
          operationKey: randomUUID(),
        },
      })
    ).status()
  ).toBe(409)

  const unicodeTitle = `Запись «план» — O'Brien ${randomUUID()}`
  const privateId = await create(a, "private", false, "Личная запись")
  const sharedId = await create(a, "shared", false, "Общая запись")
  const secretId = await create(a, "private", true, "Секретная запись")
  const unicodeId = await create(a, "shared", false, unicodeTitle)

  const ids = [privateId, sharedId, secretId, unicodeId, singleId]
  const pool = new Pool({ connectionString: flowDatabaseURL(), max: 1 })
  const guest = await playwright.request.newContext({ baseURL })
  try {
    const snapshot = async () =>
      (
        await pool.query(
          "SELECT id,title,description,schedule,visibility,is_secret,pair_id,author_profile_id FROM note WHERE id=ANY($1::uuid[]) ORDER BY id",
          [ids]
        )
      ).rows
    const initial = await snapshot()
    expect(initial).toHaveLength(ids.length)
    expect(
      (await a.context.request.get(`/api/notes/${unicodeId}`)).status()
    ).toBe(200)
    const unicode = await a.context.request.get(`/api/notes/${unicodeId}`)
    expect((await unicode.json()).note.title).toBe(unicodeTitle)

    const checkDenied = async (account: TestAccount, id: string) => {
      const before = await snapshot()
      const url = `/api/notes/${id}`
      expect((await account.context.request.get(url)).status()).toBe(404)
      expect(
        (
          await account.context.request.patch(url, {
            headers: await headers(account),
            data: {
              title: `Изменение «O'Brien» ${randomUUID()}`,
              schedule: null,
            },
          })
        ).status()
      ).toBe(404)
      expect(
        (
          await account.context.request.delete(url, {
            headers: await headers(account),
          })
        ).status()
      ).toBe(404)
      expect(await snapshot()).toEqual(before)
    }

    for (const id of [privateId, sharedId, secretId]) await checkDenied(c, id)
    await pair(c, d)
    const otherPairId = await create(c, "shared", false, "Другая пара")
    ids.push(otherPairId)
    await checkDenied(d, singleId)
    for (const member of [a, b, c, d]) {
      const list = await member.context.request.get("/api/notes?view=events")
      expect(list.headers()["cache-control"]).toContain("no-store")
      const actual = (await list.json()).notes.map((n: { id: string }) => n.id)
      const allowed =
        member === a
          ? [sharedId, unicodeId, privateId]
          : member === b
            ? [sharedId, unicodeId]
            : member === c
              ? [singleId, otherPairId]
              : [otherPairId]
      expect(actual.sort()).toEqual(allowed.sort())
    }
    // Partner sees shared notes, while private and secret entries remain hidden.
    expect(
      (await b.context.request.get(`/api/notes/${sharedId}`)).status()
    ).toBe(200)
    for (const id of [privateId, secretId]) await checkDenied(b, id)
    // A separate pair is an outsider to both source and shared notes.
    for (const id of [privateId, sharedId, secretId, unicodeId])
      await checkDenied(c, id)
    await checkDenied(a, otherPairId)

    // Anonymous requests cannot read or mutate a note.
    const guestBefore = await snapshot()
    for (const id of [privateId, secretId, sharedId]) {
      const url = "/api/notes/" + id
      expect((await guest.get(url)).status()).toBe(401)
      expect(
        (await guest.delete(url, { headers: { Origin: baseURL } })).status()
      ).toBe(401)
      expect(
        (
          await guest.patch(url, {
            headers: { Origin: baseURL },
            data: { title: "Гость" },
          })
        ).status()
      ).toBe(401)
      expect(await snapshot()).toEqual(guestBefore)
    }

    // Leaving converts the former partner's access; its prior shared source becomes inaccessible.
    const pairStatus = await a.context.request.get("/api/pair")
    const { pair: currentPair }: { pair: { id: string } } =
      await pairStatus.json()
    expect(
      (
        await a.context.request.post("/api/pair/leave", {
          headers: await headers(a),
          data: { pairId: currentPair.id },
        })
      ).status()
    ).toBe(200)
    await checkDenied(b, sharedId)
    const personal = await b.context.request.get(`/api/notes?view=mine`)
    expect(personal.status()).toBe(200)
    const copies = (await personal.json()).notes as {
      id: string
      title: string
    }[]
    expect(copies.map((n) => n.title).sort()).toEqual(
      ["Общая запись", unicodeTitle].sort()
    )
    for (const { id } of copies) {
      ids.push(id)
      await checkDenied(a, id)
    }
    for (const id of [privateId, secretId]) await checkDenied(b, id)
  } finally {
    await guest.dispose()
    await pool.end()
  }
})
