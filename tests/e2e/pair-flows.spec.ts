import { randomUUID } from "node:crypto"
import { Pool } from "pg"
import { baseURL, flowDatabaseURL } from "./environment"
import { expect, test, withAccount, type TestAccount } from "./fixtures"

test.use({ trace: "off", screenshot: "off" })

async function sessionHeaders(account: TestAccount) {
  const response = await account.context.request.get("/api/auth/get-session")
  const session: { sessionView: string } = await response.json()
  expect(session.sessionView).toBeTruthy()
  return { Origin: baseURL, "X-Session-View": session.sessionView }
}

function tokenFrom(link: string) {
  const url = new URL(link)
  const token = url.hash.slice(2)
  if (
    url.origin !== baseURL ||
    url.pathname !== "/pair/accept" ||
    url.search ||
    !url.hash.startsWith("#/") ||
    !/^[a-f0-9]{64}$/.test(token)
  )
    throw new Error("Invalid invitation URL")
  return token
}

async function issue(account: TestAccount) {
  const response = await account.context.request.post("/api/pair/invite", {
    headers: await sessionHeaders(account),
    data: {},
  })
  expect(response.status()).toBe(200)
  expect(response.headers()["cache-control"]).toContain("no-store")
  const { link }: { link: string } = await response.json()
  tokenFrom(link)
  return link
}

async function accept(account: TestAccount, link: string) {
  const response = await account.context.request.post("/api/pair/accept", {
    headers: await sessionHeaders(account),
    data: { token: tokenFrom(link) },
  })
  return response.status()
}

async function status(account: TestAccount) {
  const response = await account.context.request.get("/api/pair")
  expect(response.status()).toBe(200)
  const result: { pair: { id: string } | null; hasInvitation: boolean } =
    await response.json()
  return result
}

async function createNote(account: TestAccount, shared = true) {
  const response = await account.context.request.post("/api/notes", {
    headers: await sessionHeaders(account),
    data: {
      title: "План",
      description: "Запись для проверки прав",
      visibility: shared ? "shared" : "private",
      isSecret: false,
      operationKey: randomUUID(),
    },
  })
  expect(response.status()).toBe(201)
  const { note }: { note: { id: string } } = await response.json()
  return note.id
}

async function denied(account: TestAccount, id: string) {
  const api = account.context.request
  const headers = await sessionHeaders(account)
  const url = `/api/notes/${id}`
  expect((await api.get(url)).status()).toBe(404)
  expect(
    (await api.patch(url, { headers, data: { title: "Чужое" } })).status()
  ).toBe(404)
  expect((await api.delete(url, { headers })).status()).toBe(404)
  for (const view of ["home", "shared", "mine", "secret", "events"]) {
    const response = await api.get(`/api/notes?view=${view}`)
    expect(response.status()).toBe(200)
    const { notes }: { notes: { id: string }[] } = await response.json()
    expect(notes.some((note) => note.id === id)).toBe(false)
  }
}

test("A–B: ссылка, отмена, две независимые пары и совместные заметки", async ({
  account: a,
  otherAccount: b,
  thirdAccount: c,
  fourthAccount: d,
}) => {
  test.setTimeout(90_000)
  const page = a.page
  const second = b.page
  await page.setViewportSize({ width: 320, height: 720 })
  await page.goto("/")
  await page.getByRole("button", { name: "Открыть общее пространство" }).click()
  await page.getByRole("button", { name: "Создать ссылку" }).press("Enter")
  const field = page.getByLabel("Ссылка для приглашения")
  await expect(field).toBeVisible()
  await expect(page.getByText(/Ждём подтверждения/)).toBeVisible()
  const link = await field.inputValue()
  tokenFrom(link)
  await a.context.grantPermissions(["clipboard-read", "clipboard-write"], {
    origin: baseURL,
  })
  await page.getByRole("button", { name: "Скопировать ссылку" }).click()
  await expect(page.getByText(/Ссылка скопирована/)).toBeVisible()
  expect(
    await page.evaluate(
      async (value) => (await navigator.clipboard.readText()) === value,
      link
    )
  ).toBe(true)
  await page.evaluate(() =>
    Object.defineProperty(navigator, "clipboard", { value: undefined })
  )
  await page.getByRole("button", { name: "Скопировать ссылку" }).click()
  await expect(page.getByText(/вручную/)).toBeVisible()
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth
    )
  ).toBe(true)
  expect((await c.context.request.get(link)).status()).toBe(200)
  expect((await status(a)).pair).toBeNull()
  await second.setViewportSize({ width: 320, height: 720 })
  await second.goto(link)
  const dialog = second.getByRole("dialog", {
    name: "Создать общее пространство?",
  })
  await expect(dialog).toBeVisible()
  await expect(second).toHaveURL(baseURL + "/pair/accept")
  await expect(dialog.getByText(/приглашает вас/)).toContainText("E2E User")
  expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
    true
  )
  await dialog.getByRole("button", { name: "Отмена" }).click()
  await expect(second).toHaveURL(baseURL + "/")
  expect((await status(b)).pair).toBeNull()
  await second.goto(link)
  await dialog
    .getByRole("button", { name: "Создать пространство" })
    .press("Enter")
  await expect(second).toHaveURL(baseURL + "/?section=shared")
  await expect(
    second.getByText("Общие заметки доступны обоим участникам.")
  ).toBeVisible()
  await page.getByRole("button", { name: "Проверить статус" }).click()
  await expect(
    page.getByText("Общие заметки доступны обоим участникам.")
  ).toBeVisible()
  await expect(field).toHaveCount(0)
  const space = (await status(a)).pair
  expect(space).toBeTruthy()
  expect((await status(b)).pair).toEqual(space)
  expect(await accept(c, link)).toBe(404)
  const noAccess = await c.context.request.post("/api/notes", {
    headers: await sessionHeaders(c),
    data: {
      title: "Нет",
      description: "Нет",
      visibility: "shared",
      operationKey: randomUUID(),
    },
  })
  expect(noAccess.status()).toBe(409)
  expect(await accept(d, await issue(c))).toBe(200)
  expect((await status(c)).pair).not.toEqual(space)
  expect((await status(c)).pair).toEqual((await status(d)).pair)

  await page.reload()
  await page.getByRole("button", { name: "Добавить заметку" }).click()
  const editor = page.getByRole("dialog", { name: "Новая заметка" })
  await expect(editor.getByRole("button", { name: "Общая" })).toHaveAttribute(
    "aria-pressed",
    "true"
  )
  await editor.getByLabel("Название").fill("Вместе")
  await editor.getByLabel("Описание").fill("Планы на выходные")
  const created = page.waitForResponse(
    (r) => r.request().method() === "POST" && r.url() === baseURL + "/api/notes"
  )
  await editor.getByRole("button", { name: "Сохранить заметку" }).click()
  const saved = await created
  expect(saved.status()).toBe(201)
  const { note }: { note: { id: string } } = await saved.json()
  const url = `/api/notes/${note.id}`
  const personal = await createNote(a, false)
  const foreign = await createNote(c)
  await denied(b, personal)
  await denied(c, note.id)
  await denied(a, foreign)
  const db = new Pool({ connectionString: flowDatabaseURL(), max: 1 })
  try {
    const snapshot = async () =>
      (
        await db.query(
          "SELECT id,title,pair_id,author_profile_id FROM note WHERE id=ANY($1::uuid[]) ORDER BY id",
          [[personal, foreign, note.id]]
        )
      ).rows
    const initial = await snapshot()
    expect(initial.map((row) => row.title).sort()).toEqual([
      "Вместе",
      "План",
      "План",
    ])
    expect(
      (
        await b.context.request.patch(url, {
          headers: await sessionHeaders(b),
          data: { visibility: "private" },
        })
      ).status()
    ).toBe(422)
    await second.reload()
    await second
      .getByRole("button", { name: "Редактировать заметку «Вместе»" })
      .click()
    const edit = second.getByRole("dialog", { name: "Редактировать заметку" })
    await expect(
      edit.getByRole("switch", { name: "Разрешить ассистенту" })
    ).toBeChecked()
    await expect(edit.getByText(/Действует для обоих участников/)).toBeVisible()
    const revoked = await a.context.request.patch(url, {
      headers: await sessionHeaders(a),
      data: {
        aiAllowed: false,
        schedule: { kind: "all-day", date: "2026-12-28" },
      },
    })
    expect(revoked.status()).toBe(200)
    await edit.getByLabel("Название").fill("Наш план")
    await edit.getByRole("button", { name: "Сохранить заметку" }).click()
    await expect(edit).toBeHidden()
    await a.reauthenticate()
    await b.reauthenticate()
    for (const member of [a, b]) {
      const current = await member.context.request.get(url)
      expect((await current.json()).note).toMatchObject({
        aiAllowed: false,
        schedule: { kind: "all-day", date: "2026-12-28" },
      })
      await member.page.goto("/")
      await expect(
        member.page
          .getByRole("region", { name: "Общие заметки" })
          .getByText("Наш план", { exact: true })
      ).toBeVisible()
      expect((await status(member)).pair).toEqual(space)
    }
    expect(await snapshot()).toEqual(
      initial.map((row) =>
        row.id === note.id ? { ...row, title: "Наш план" } : row
      )
    )
    await second
      .getByRole("button", { name: "Редактировать заметку «Наш план»" })
      .click()
    await edit.getByRole("button", { name: "Удалить заметку" }).click()
    await second
      .getByRole("alertdialog")
      .getByRole("button", { name: "Удалить заметку" })
      .click()
    await expect(
      second.getByText("Заметка удалена", { exact: true })
    ).toBeVisible()
    expect((await a.context.request.get(url)).status()).toBe(404)
    const reverse = "/api/notes/" + (await createNote(b))
    const headers = await sessionHeaders(a)
    expect(
      (
        await a.context.request.patch(reverse, {
          headers,
          data: { title: "Изменено" },
        })
      ).status()
    ).toBe(200)
    expect(
      (await a.context.request.delete(reverse, { headers })).status()
    ).toBe(204)
  } finally {
    await db.end()
  }
})

test("Автор видит уведомление, а партнёр может принять ту же ссылку", async ({
  account: a,
  otherAccount: b,
}) => {
  const link = await issue(a)
  await a.page.goto(link)
  await expect(a.page.getByRole("main").getByRole("status")).toContainText(
    "Вы открыли свою ссылку"
  )
  await expect(a.page.getByRole("dialog")).toHaveCount(0)
  await expect(a.page).toHaveURL(baseURL + "/pair/accept")
  expect(await accept(a, link)).toBe(404)
  expect(await status(a)).toEqual({ pair: null, hasInvitation: true })
  await b.page.goto(link)
  await b.page.getByRole("button", { name: "Создать пространство" }).click()
  await expect(b.page).toHaveURL(baseURL + "/?section=shared")
  expect((await status(a)).pair).toBeTruthy()
})

test("Восстановление ссылки без фрагмента и после потери вкладки при входе", async ({
  account: a,
  otherAccount: b,
}) => {
  const link = await issue(a)
  const page = b.page
  await page.goto("/pair/accept")
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    "Ссылка открылась не полностью"
  )
  await page.goto("/pair/accept?resume=1")
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    "не удалось восстановить приглашение"
  )
  await page.getByRole("textbox").fill(link)
  await page.getByRole("button", { name: "Проверить приглашение" }).click()
  await expect(page.getByRole("dialog")).toBeVisible()
  await expect(page).toHaveURL(baseURL + "/pair/accept")
  expect((await status(a)).hasInvitation).toBe(true)
  await page.keyboard.press("Escape")
  await expect(page).toHaveURL(baseURL + "/")
  await page.goto(link.replace("#/", "#token%3D"))
  await expect(page.getByRole("dialog")).toBeVisible()
})

test("E–F: замена, подмена, истечение, своя ссылка и изменение членства", async ({
  account: a,
  otherAccount: b,
  thirdAccount: c,
}) => {
  const old = await issue(a)
  const link = await issue(a)
  expect(await accept(b, old)).toBe(404)
  await a.page.goto(old)
  await expect(a.page.getByRole("main").getByRole("alert")).toContainText(
    "Ссылка больше не действует"
  )
  expect(
    await accept(
      b,
      link.replace(/.$/, (v) => (v === "0" ? "1" : "0"))
    )
  ).toBe(404)
  const db = new Pool({ connectionString: flowDatabaseURL(), max: 1 })
  try {
    const updated = await db.query(
      `UPDATE pair_invitation SET expires_at=now() WHERE inviter_profile_id=(SELECT id FROM profile WHERE auth_user_id=$1)
    AND expires_at BETWEEN now()+interval '23 hours 59 minutes' AND now()+interval '24 hours 1 minute'`,
      [a.userId]
    )
    expect(updated.rowCount).toBe(1)
  } finally {
    await db.end()
  }
  expect(await accept(b, link)).toBe(404)
  await b.page.goto(link)
  await expect(b.page.getByRole("main").getByRole("alert")).toContainText(
    "Ссылка больше не действует"
  )
  const active = await issue(a)
  await b.page.goto(active)
  const confirm = b.page.getByRole("button", { name: "Создать пространство" })
  await expect(confirm).toBeVisible()
  expect(await accept(a, await issue(c))).toBe(200)
  const rejected = b.page.waitForResponse("**/api/pair/accept")
  await confirm.click()
  expect((await rejected).status()).toBe(404)
  await expect(b.page.getByRole("main").getByRole("alert")).toContainText(
    "Ссылка больше не действует"
  )
  expect((await status(b)).pair).toBeNull()
  expect(
    (
      await a.context.request.post("/api/pair/invite", {
        headers: await sessionHeaders(a),
        data: {},
      })
    ).status()
  ).toBe(409)
  expect(await accept(a, await issue(b))).toBe(409)
})

test("G: два получателя одной ссылки", async ({
  account: a,
  otherAccount: b,
  thirdAccount: c,
}) => {
  const link = await issue(a)
  const results = await Promise.all([accept(b, link), accept(c, link)])
  expect(results.sort()).toEqual([200, 404])
  const members = await Promise.all([status(a), status(b), status(c)])
  expect(
    members.filter((s) => s.pair?.id === members[0].pair?.id)
  ).toHaveLength(2)
  expect(members.filter((s) => s.pair === null)).toHaveLength(1)
})

test("G: один получатель двух ссылок", async ({
  account: a,
  otherAccount: b,
  thirdAccount: c,
}) => {
  const links = await Promise.all([issue(a), issue(c)])
  const results = await Promise.all(links.map((link) => accept(b, link)))
  expect(results.sort()).toEqual([200, 409])
  const members = await Promise.all([status(a), status(b), status(c)])
  expect(
    members.filter((s) => s.pair?.id === members[1].pair?.id)
  ).toHaveLength(2)
  expect(members.filter((s) => s.pair === null)).toHaveLength(1)
})

test("Назад из Яндекса и переход на главную не расходуют приглашение", async ({
  account: a,
  otherAccount: b,
}) => {
  const link = await issue(a)
  const { page, context } = b
  await context.clearCookies()
  await page.route("**/api/auth/sign-in/social", (route) =>
    route.fulfill({
      json: { url: "https://oauth.yandex.com/authorize?state=synthetic" },
    })
  )
  await page.route("https://oauth.yandex.com/**", (route) =>
    route.fulfill({
      contentType: "text/html; charset=utf-8",
      body: "<p>Ввод кода</p>",
    })
  )
  await page.goto(link)
  const login = page.getByRole("button", { name: "Войти через Яндекс" })
  await login.click()
  await expect(page.getByText("Ввод кода")).toBeVisible()
  await page.goBack()
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    "Вход не завершён"
  )
  await expect(login).toBeEnabled()
  await page.getByRole("link", { name: "На главную" }).click()
  await expect(page).toHaveURL(baseURL + "/")
  expect(await status(a)).toEqual({ pair: null, hasInvitation: true })
  await b.reauthenticate()
  await page.goto(link)
  await expect(page.getByRole("dialog")).toBeVisible()
})

test("C–D: возврат после Яндекса, отмена и повторный вход существующего пользователя", async ({
  account: a,
  otherAccount: b,
}) => {
  const link = await issue(a)
  const { page, context } = b
  await context.clearCookies()
  let cancelled = true
  await page.route("**/api/auth/sign-in/social", async (route) => {
    expect(route.request().postDataJSON()).toEqual({ returnTo: "pair" })
    await route.fulfill({
      json: { url: "https://oauth.yandex.com/authorize?state=synthetic" },
    })
  })
  await page.route("https://oauth.yandex.com/**", async (route) => {
    expect(route.request().url().includes(tokenFrom(link))).toBe(false)
    if (!cancelled) await b.reauthenticate()
    await route.fulfill({
      status: 302,
      headers: {
        Location:
          baseURL + "/pair/accept?resume=1" + (cancelled ? "&error=oauth" : ""),
      },
    })
  })
  await page.goto(link)
  const login = page.getByRole("button", { name: "Войти через Яндекс" })
  await login.click()
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    "Вход не завершён"
  )
  expect((await status(a)).pair).toBeNull()
  cancelled = false
  await login.click()
  await expect(page.getByRole("dialog")).toBeVisible()
  expect((await status(a)).pair).toBeNull()
  await page.keyboard.press("Escape")
  await expect(page).toHaveURL(baseURL + "/")
  await expect(page.getByRole("dialog")).toHaveCount(0)
  expect((await status(a)).hasInvitation).toBe(true)
})

test("C: первый вход из приглашения создаёт аккаунт до диалога", async ({
  account: a,
  browser,
}) => {
  const context = await browser.newContext({ baseURL })
  try {
    const page = await context.newPage()
    await page.route("**/api/auth/sign-in/social", (route) =>
      route.fulfill({
        json: { url: "https://oauth.yandex.com/authorize?state=signup" },
      })
    )
    await page.route("https://oauth.yandex.com/**", async (route) => {
      // Model the provider callback with a new test account, without an external identity.
      await withAccount(context, page, async () => {
        await route.fulfill({
          status: 302,
          headers: { Location: baseURL + "/pair/accept?resume=1" },
        })
      })
    })
    await page.goto(await issue(a))
    await page.getByRole("button", { name: "Войти через Яндекс" }).click()
    await expect(page.getByRole("dialog")).toBeVisible()
    expect((await status(a)).pair).toBeNull()
    await page.getByRole("button", { name: "Создать пространство" }).click()
    await expect(page).toHaveURL(baseURL + "/?section=shared")
    expect((await status(a)).pair).toBeTruthy()
  } finally {
    await context.close()
  }
})

test("H: смена аккаунта аннулирует старое согласие", async ({
  account: a,
  otherAccount: b,
  thirdAccount: c,
}) => {
  const link = await issue(a)
  const page = b.page
  await page.goto(link)
  const confirm = page.getByRole("button", { name: "Создать пространство" })
  await expect(confirm).toBeVisible()
  await b.context.clearCookies()
  await b.context.addCookies(await c.context.cookies(baseURL))
  const rejected = page.waitForResponse("**/api/pair/accept")
  await confirm.click()
  expect((await rejected).status()).toBe(409)
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    "Аккаунт изменился"
  )
  expect((await status(c)).pair).toBeNull()
  expect((await status(a)).hasInvitation).toBe(true)
  await page.getByRole("button", { name: "Проверить приглашение" }).click()
  await expect(confirm).toBeVisible()
  expect((await status(c)).pair).toBeNull()
})

test("D: внутренняя ошибка callback возвращает к приглашению только в исходной вкладке", async ({
  account: a,
  otherAccount: b,
}) => {
  await b.context.clearCookies()
  const page = b.page
  await page.route("**/api/auth/sign-in/social", (route) =>
    route.fulfill({
      json: { url: "https://oauth.yandex.com/authorize?state=error" },
    })
  )
  await page.route("https://oauth.yandex.com/**", (route) =>
    route.fulfill({
      status: 302,
      headers: { Location: baseURL + "/?error=oauth" },
    })
  )
  await page.goto(await issue(a))
  await page.getByRole("button", { name: "Войти через Яндекс" }).click()
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    "Вход не завершён"
  )
  await expect(page).toHaveURL(baseURL + "/pair/accept")
  await page.getByRole("link", { name: "На главную" }).click()
  await page.goto("/?error=oauth")
  await expect(page.getByRole("status")).toContainText(
    "Вход через Яндекс не завершён"
  )
  expect((await status(a)).hasInvitation).toBe(true)
})

test("ACC-06: отказ постороннему, одновременный выход, копии, повтор после новой пары", async ({
  account: a,
  otherAccount: b,
  thirdAccount: c,
}) => {
  expect(await accept(b, await issue(a))).toBe(200)
  const pairId = (await status(a)).pair!.id
  const settings = "/api/ai/settings"
  const headers = await sessionHeaders(a)
  const oldSettings = await a.context.request.get(settings)
  expect(oldSettings.headers()["x-pair-id"]).toBe(pairId)
  const enable = (key: string) =>
    a.context.request.patch(settings, {
      headers: { ...headers, "X-Pair-Id": key },
      data: { sharedNotes: true },
    })
  expect((await enable(pairId)).status()).toBe(200)
  const original = await createNote(a)
  const personal = await createNote(b, false)
  const schedules = [
    { kind: "all-day", date: "2026-12-30" },
    {
      kind: "timed",
      start: "2026-12-30T23:30",
      end: "2026-12-31T01:00",
      timeZone: "Asia/Krasnoyarsk",
    },
  ]
  for (const schedule of schedules) {
    const res = await a.context.request.post("/api/notes", {
      headers,
      data: {
        operationKey: randomUUID(),
        title: schedule.kind,
        visibility: "shared",
        isSecret: false,
        aiAllowed: false,
        schedule,
      },
    })
    expect(res.status()).toBe(201)
  }
  const leave = async (member: TestAccount) =>
    member.context.request.post("/api/pair/leave", {
      headers: await sessionHeaders(member),
      data: { pairId },
    })
  expect((await leave(c)).status()).toBe(409)
  const results = await Promise.all([leave(a), leave(b)])
  expect(results.map((r) => r.status()).sort()).toEqual([200, 409])
  expect((await enable(pairId)).status()).toBe(409)
  expect((await enable("none")).status()).toBe(200)
  const copies: string[] = []
  for (const member of [a, b]) {
    expect((await status(member)).pair).toBeNull()
    await denied(member, original)
    const { notes } = await (
      await member.context.request.get("/api/notes?view=mine")
    ).json()
    expect(notes).toHaveLength(member === a ? 3 : 4)
    for (const schedule of schedules)
      expect(notes).toContainEqual(
        expect.objectContaining({
          schedule,
          visibility: "private",
          aiAllowed: false,
          isSecret: false,
        })
      )
    const copy = notes.find(
      (n: { id: string; title: string }) =>
        n.id !== personal && n.title === "План"
    )
    expect(copy).toMatchObject({
      title: "План",
      isSecret: false,
      visibility: "private",
    })
    copies.push(copy.id)
  }
  expect(copies[0]).not.toBe(copies[1])
  await denied(a, copies[1])
  await denied(b, copies[0])
  expect(await accept(c, await issue(a))).toBe(200)
  expect((await leave(a)).status()).toBe(409)
  expect((await enable(pairId)).status()).toBe(409)
  expect(
    (await (await a.context.request.get(settings)).json()).sharedNotes
  ).toBe(false)
  expect((await status(a)).pair?.id).toBe((await status(c)).pair?.id)
  expect(
    (await (await a.context.request.get("/api/notes?view=shared")).json()).notes
  ).toEqual([])
})

test("ACC-06: настройки, отмена, уведомление после офлайна и сохранение открытого черновика", async ({
  account: a,
  otherAccount: b,
}) => {
  expect(await accept(b, await issue(a))).toBe(200)
  await createNote(a)
  await a.page.goto("/?section=shared")
  await a.page
    .getByRole("button", { name: "Редактировать заметку «План»" })
    .click()
  await a.page.getByLabel("Название").fill("Личный черновик")
  await b.page.goto("/settings")
  await expect(b.page.getByText("Партнёр — E2E User")).toBeVisible()
  const leave = b.page.getByRole("button", { name: "Выйти из пары" })
  await leave.click()
  const confirm = b.page.getByRole("alertdialog")
  await confirm.getByRole("button", { name: "Отмена" }).click()
  await expect(confirm).toBeHidden()
  expect((await status(a)).pair).toBeTruthy()
  await leave.click()
  await confirm.getByRole("button", { name: "Выйти из пары" }).click()
  await expect(b.page.getByText(/Вы вышли из пары/)).toBeVisible()
  await a.page.evaluate(() => window.dispatchEvent(new Event("focus")))
  await a.page.getByRole("button", { name: "Сохранить в личную копию" }).click()
  await expect(a.page.getByRole("dialog")).toHaveCount(0)
  await expect(
    a.page.getByRole("button", { name: "Создать ссылку" })
  ).toBeVisible()
  await expect(a.page.getByText(/Общее пространство закрыто/)).toBeVisible()
  await a.page.reload()
  await expect(
    a.page.getByRole("button", { name: "Создать ссылку" })
  ).toBeVisible()
  await expect(a.page.getByText(/Общее пространство закрыто/)).toHaveCount(0)
  for (const member of [a, b]) {
    const { notes } = await (
      await member.context.request.get("/api/notes?view=mine")
    ).json()
    expect(notes).toHaveLength(1)
    expect(notes[0].title).toBe(member === a ? "Личный черновик" : "План")
  }
})

test("ACC-06: черновик с главной сохраняется при сбое загрузки статуса пары", async ({
  account: a,
  otherAccount: b,
}) => {
  expect(await accept(b, await issue(a))).toBe(200)
  await createNote(b)
  await a.page.route("**/api/pair", (route) => route.fulfill({ status: 503 }))
  await a.page.goto("/")
  await a.page
    .getByRole("button", { name: "Редактировать заметку «План»" })
    .click()
  await a.page.getByLabel("Название").fill("Личный черновик")
  const pairId = (await status(b)).pair!.id
  const leave = await b.context.request.post("/api/pair/leave", {
    headers: await sessionHeaders(b),
    data: { pairId },
  })
  expect(leave.status()).toBe(200)
  await a.page.unroute("**/api/pair")
  await a.page.evaluate(() => window.dispatchEvent(new Event("focus")))
  await a.page.getByRole("button", { name: "Сохранить в личную копию" }).click()
  await expect(a.page.getByRole("dialog")).toHaveCount(0)
  const { notes } = await (
    await a.context.request.get("/api/notes?view=mine")
  ).json()
  expect(notes).toMatchObject([
    { title: "Личный черновик", visibility: "private" },
  ])
})

test("ACC-06: сбой до фиксации, квота, пагинация и защита версии личной копии", async ({
  account: a,
  otherAccount: b,
  thirdAccount: c,
}) => {
  test.setTimeout(60_000)
  expect(await accept(b, await issue(a))).toBe(200)
  const pairId = (await status(a)).pair!.id
  const id = await createNote(b)
  const headers = await sessionHeaders(a)
  const leave = () =>
    a.context.request.post("/api/pair/leave", { headers, data: { pairId } })
  const pool = new Pool({ connectionString: flowDatabaseURL(), max: 1 })
  try {
    await pool.query(
      `INSERT INTO note(author_profile_id,operation_key,title,description,is_secret,visibility)
 SELECT profile.id,gen_random_uuid(),'Запись '||n,'',false,'private' FROM profile CROSS JOIN generate_series(1,1000) n WHERE auth_user_id=$1`,
      [a.userId]
    )
    await pool.query(
      `ALTER TABLE pair_close_notification ADD CONSTRAINT phase5_simulate_failure CHECK (user_id <> '${b.userId}')`
    )
    try {
      expect((await leave()).status()).toBe(503)
      expect((await status(a)).pair?.id).toBe(pairId)
      expect((await a.context.request.get("/api/notes/" + id)).status()).toBe(
        200
      )
      expect(
        (
          await pool.query(
            "select count(*)::int as n from note_copy_origin where source_note_id=$1",
            [id]
          )
        ).rows[0].n
      ).toBe(0)
    } finally {
      await pool.query(
        "ALTER TABLE pair_close_notification DROP CONSTRAINT phase5_simulate_failure"
      )
    }
    expect((await leave()).status()).toBe(200)
    const first = await (
      await a.context.request.get("/api/notes?view=mine")
    ).json()
    expect(first.notes).toHaveLength(1000)
    expect(first.before).toBeTruthy()
    const boundary = first.notes.at(-1)
    expect(boundary.title).toMatch(/^Запись /)
    const deleted = await a.context.request.delete(
      "/api/notes/" + boundary.id,
      { headers }
    )
    expect(deleted.status()).toBe(204)
    const second = await (
      await a.context.request.get("/api/notes?view=mine&before=" + first.before)
    ).json()
    expect(second.notes).toHaveLength(1)
    const all = [...first.notes, ...second.notes]
    expect(new Set(all.map((n) => n.id)).size).toBe(1001)
    const copy = all.find((n) => n.title === "План")
    const patch = async (member: TestAccount) =>
      member.context.request.patch("/api/notes/" + id, {
        headers: {
          ...(await sessionHeaders(member)),
          "X-Copy-Source-Revision": "0",
        },
        data: { title: "Старый текст" },
      })
    expect((await patch(c)).status()).toBe(404)
    expect(
      (
        await a.context.request.patch("/api/notes/" + copy.id, {
          headers,
          data: { title: "Другая версия" },
        })
      ).status()
    ).toBe(200)
    expect((await patch(a)).status()).toBe(409)
    expect(
      (
        await a.context.request.delete("/api/notes/" + copy.id, { headers })
      ).status()
    ).toBe(204)
    expect((await patch(a)).status()).toBe(404)
  } finally {
    await pool.end()
  }
})

test("ACC-06: нажатие устаревшей карточки обновляет активную вкладку", async ({
  account: a,
  otherAccount: b,
}) => {
  expect(await accept(b, await issue(a))).toBe(200)
  await createNote(b)
  await a.page.goto("/?section=shared")
  const button = a.page.getByRole("button", { name: "Открыть заметку «План»" })
  await expect(button).toBeVisible()
  const pairId = (await status(b)).pair!.id
  expect(
    (
      await b.context.request.post("/api/pair/leave", {
        headers: await sessionHeaders(b),
        data: { pairId },
      })
    ).status()
  ).toBe(200)
  await button.click()
  await a.page.keyboard.press("Escape")
  await expect(button).toHaveCount(0)
  await expect(
    a.page.getByRole("button", { name: "Создать ссылку" })
  ).toBeVisible()
})
