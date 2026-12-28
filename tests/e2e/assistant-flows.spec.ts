import { randomUUID } from "node:crypto"
import { baseURL } from "./environment"
import { expect, test } from "./fixtures"

test.use({ trace: "off", screenshot: "off" })

const endpoint = "/api/ai/settings"
const defaults = {
  privateNotes: false,
  privateEvents: false,
  sharedNotes: false,
  sharedEvents: false,
}

test("Гостю нужен вход для просмотра ассистента и источника", async ({
  page,
}) => {
  for (const path of ["/assistant", "/assistant/sources/" + randomUUID()]) {
    await page.goto(path)
    await expect(
      page.getByRole("heading", { name: "Вход", exact: true })
    ).toBeVisible()
  }
})

test("Ассистент сообщает об отсутствии доступных записей", async ({
  account,
  otherAccount,
}) => {
  const { page } = account
  await page.setViewportSize({ width: 320, height: 640 })
  await page.goto("/")
  await page.getByRole("button", { name: "Профиль", exact: true }).click()
  await expect(page.getByRole("menuitem", { name: "Настройки" })).toBeVisible()
  await expect(page.getByRole("menuitem", { name: "Ассистент" })).toHaveCount(0)
  await page.keyboard.press("Escape")
  const navigation = page.getByRole("navigation", {
    name: "Основная навигация",
  })
  const assistant = navigation.getByRole("button", { name: "Ассистент" })
  await assistant.click()
  await expect(assistant).toHaveAttribute("aria-current", "page")
  await expect(page).toHaveURL(baseURL + "/assistant")
  const settings = page.getByRole("link", { name: /настройк/i })
  await expect(settings).toHaveAttribute("href", "/settings")
  await expect(settings).toBeInViewport({ ratio: 1 })
  expect(
    await settings.evaluate((link) => link.getBoundingClientRect().bottom)
  ).toBeLessThanOrEqual(
    await navigation.evaluate((nav) => nav.getBoundingClientRect().top)
  )
  await page.getByLabel("Ваш вопрос").fill("Куда сходить?")
  await page.getByRole("button", { name: "Спросить" }).click()
  await expect(
    page.getByText("В доступных записях ничего не найдено")
  ).toBeVisible()
  await otherAccount.page.goto("/assistant")
  await expect(otherAccount.page.getByLabel("Ваш вопрос")).toHaveValue("")
  await navigation.getByRole("button", { name: "События" }).click()
  await expect(page).toHaveURL("/?section=events")
  await expect(
    navigation.getByRole("button", { name: "События" })
  ).toHaveAttribute("aria-current", "page")
  await assistant.click()
  await expect(page.getByText("Куда сходить?", { exact: true })).toBeVisible()
  await account.reauthenticate()
  await page.reload()
  await expect(page.getByRole("log")).toContainText("Куда сходить?")
  await expect(otherAccount.page.getByRole("log")).not.toContainText(
    "Куда сходить?"
  )
  const deleted = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/assistant/history") &&
      response.request().method() === "DELETE"
  )
  await page.getByRole("button", { name: "Новый диалог" }).click()
  expect((await deleted).status()).toBe(204)
  await expect(page.getByLabel("Ваш вопрос")).toBeFocused()
  await page.reload()
  await expect(page.getByText("Чем могу помочь?")).toBeVisible()
  await expect(page.getByRole("log")).not.toContainText("Куда сходить?")
})

test("Конфликт пагинации обновляет диалог и сохраняет черновик", async ({
  account,
}) => {
  const { page } = account
  let conflict = false
  let reloads = 0
  await page.route("**/api/assistant/history*", async (route) => {
    const request = route.request()
    const headers = { "X-Session-View": request.headers()["x-session-view"] }
    const cursor = new URL(request.url()).searchParams.get("before")
    if (cursor !== null) {
      expect(cursor).toBe("1")
      expect(conflict).toBe(false)
      conflict = true
      return route.fulfill({ status: 409, headers })
    }
    if (conflict) reloads++
    await route.fulfill({
      headers: {
        ...headers,
        "X-Dialog-Version": conflict ? "2" : "1",
        "X-Assistant-Context": "access.content",
      },
      json: {
        before: conflict ? null : "1",
        dialog: [
          {
            question: conflict ? "Новый вопрос" : "Старый вопрос",
            result: {
              answer: "Ответ",
              sources: [],
              partial: false,
              empty: false,
              timeZone: "UTC",
              historyTruncated: false,
            },
          },
        ],
      },
    })
  })
  await page.goto("/assistant")
  const input = page.getByLabel("Ваш вопрос")
  await expect(page.getByRole("log")).toContainText("Старый вопрос")
  await input.fill("Черновик")
  await page
    .getByRole("button", { name: "Показать предыдущие сообщения" })
    .click()
  await expect(page.getByRole("log")).toContainText("Новый вопрос")
  await expect(page.getByRole("log")).not.toContainText("Старый вопрос")
  await expect(input).toHaveValue("Черновик")
  expect(reloads).toBe(1)
})

test("Ответ выводится как текст, доступ к источнику проверяется заново", async ({
  account,
  otherAccount,
}) => {
  const { page } = account
  const api = account.context.request
  const settings = await api.get(endpoint)
  const sessionView = settings.headers()["x-session-view"]
  const headers = { Origin: baseURL, "X-Session-View": sessionView }
  const title = "Гончарная мастерская"
  const description = "Слепить кружку вдвоём"
  const created = await api.post("/api/notes", {
    headers,
    data: { title, description, isSecret: false, operationKey: randomUUID() },
  })
  expect(created.status()).toBe(201)
  const { note }: { note: { id: string } } = await created.json()
  expect(
    (await api.patch(endpoint, { headers, data: { privateNotes: true } })).ok()
  ).toBe(true)
  const answer = "<b>Сходите в мастерскую</b>"
  let attempts = 0
  await page.route("/api/assistant", async (route) => {
    const request = route.request()
    expect(request.method()).toBe("POST")
    expect(request.postDataJSON()).toEqual({
      question: "Куда сходить на творческое свидание?",
      timeZone: expect.any(String),
    })
    expect(request.headers()["x-session-view"]).toBe(sessionView)
    attempts++
    await route.fulfill({
      headers: { "X-Session-View": sessionView },
      status: attempts === 1 ? 503 : 200,
      json:
        attempts === 1
          ? { code: "ASSISTANT_UNAVAILABLE" }
          : {
              answer,
              sources: [{ id: note.id, title }],
              partial: true,
              empty: false,
              timeZone: "Europe/Moscow",
              historyTruncated: false,
            },
    })
  })
  await page.goto("/assistant")
  await page
    .getByRole("button", { name: "Куда сходить на творческое свидание?" })
    .click()
  await expect(page.getByLabel("Ваш вопрос")).toHaveValue(
    "Куда сходить на творческое свидание?"
  )
  await page.getByRole("button", { name: "Спросить" }).press("Enter")
  await page.getByRole("button", { name: "Повторить" }).press("Enter")
  await expect(page.getByText(answer, { exact: true })).toBeVisible()
  await expect(page.getByText(/часть доступных записей/i)).toBeVisible()
  expect(attempts).toBe(2)
  const link = page.getByRole("link", { name: title })
  const path = "/assistant/sources/" + note.id
  await expect(link).toHaveAttribute("href", path)
  const popup = page.waitForEvent("popup")
  await link.click()
  const source = await popup
  await expect(source.getByText(description)).toBeVisible()
  await otherAccount.page.goto(path)
  await expect(otherAccount.page.getByText("Запись недоступна")).toBeVisible()
  expect(
    (
      await api.patch("/api/notes/" + note.id, {
        headers,
        data: { aiAllowed: false },
      })
    ).ok()
  ).toBe(true)
  await source.reload()
  await expect(source.getByText("Запись недоступна")).toBeVisible()
  await expect(source.getByText(description)).toHaveCount(0)
  expect(
    (
      await api.patch("/api/notes/" + note.id, {
        headers,
        data: { aiAllowed: true, isSecret: true },
      })
    ).ok()
  ).toBe(true)
  await source.reload()
  await expect(source.getByText("Запись недоступна")).toBeVisible()
  expect(
    (await api.delete("/api/notes/" + note.id, { headers })).status()
  ).toBe(204)
  await source.reload()
  await expect(source.getByText("Запись недоступна")).toBeVisible()
  await page.getByLabel("Ваш вопрос").fill("Незавершённый вопрос")
  await page.getByRole("link", { name: /настройк/i }).click()
  await expect(page).toHaveURL("/settings")
  await page.goBack()
  await expect(page).toHaveURL("/assistant")
  await expect(page.getByLabel("Ваш вопрос")).toHaveValue("")
  await expect(page.getByText(answer)).toHaveCount(0)
  await page.reload()
  await expect(page.getByLabel("Ваш вопрос")).toHaveValue("")
  await expect(page.getByText(answer)).toHaveCount(0)
})

test("Партнёр отзывает доступ ассистента к общей записи для обоих", async ({
  account: author,
  otherAccount: partner,
  thirdAccount: outsider,
}) => {
  const headersFor = async (account: typeof author) => {
    const response = await account.context.request.get(endpoint)
    expect(response.status()).toBe(200)
    const sessionView = response.headers()["x-session-view"]
    expect(sessionView).toBeTruthy()
    return { Origin: baseURL, "X-Session-View": sessionView }
  }
  const authorHeaders = await headersFor(author)
  const partnerHeaders = await headersFor(partner)
  const invitation = await author.context.request.post("/api/pair/invite", {
    headers: authorHeaders,
    data: {},
  })
  expect(invitation.status()).toBe(200)
  const { link }: { link: string } = await invitation.json()
  const url = new URL(link)
  expect(url.origin).toBe(baseURL)
  expect(url.pathname).toBe("/pair/accept")
  expect(url.hash).toMatch(/^#\/[a-f0-9]{64}$/)
  expect(
    (
      await partner.context.request.post("/api/pair/accept", {
        headers: partnerHeaders,
        data: { token: url.hash.slice(2) },
      })
    ).status()
  ).toBe(200)

  const title = "Совместная прогулка"
  const description = "Синтетический план у озера"
  const created = await author.context.request.post("/api/notes", {
    headers: authorHeaders,
    data: {
      title,
      description,
      visibility: "shared",
      isSecret: false,
      operationKey: randomUUID(),
    },
  })
  expect(created.status()).toBe(201)
  const { note }: { note: { id: string } } = await created.json()
  for (const member of [author, partner, outsider]) {
    await member.page.goto("/settings")
    const setting = member.page.getByRole("switch", { name: "Общие заметки" })
    await expect(setting).not.toBeChecked()
    await setting.click()
    await expect(setting).toBeChecked()
  }
  expect(await (await outsider.context.request.get(endpoint)).json()).toEqual({
    ...defaults,
    sharedNotes: true,
  })

  await author.page.route("/api/assistant", (route) =>
    route.fulfill({
      headers: { "X-Session-View": authorHeaders["X-Session-View"] },
      json: {
        answer: "Прогуляйтесь у озера",
        sources: [{ id: note.id, title }],
        empty: false,
        partial: false,
        timeZone: "Europe/Moscow",
        historyTruncated: false,
      },
    })
  )
  await author.page.goto("/assistant")
  await author.page.getByLabel("Ваш вопрос").fill("Куда сходить?")
  await author.page.getByRole("button", { name: "Спросить" }).click()
  const sourceLink = author.page.getByRole("link", { name: title })
  const path = `/assistant/sources/${note.id}`
  await expect(sourceLink).toHaveAttribute("href", path)
  const popup = author.page.waitForEvent("popup")
  await sourceLink.click()
  const source = await popup
  await expect(source.getByText(description)).toBeVisible()
  await partner.page.goto(path)
  await expect(partner.page.getByText(description)).toBeVisible()
  await outsider.page.goto(path)
  await expect(outsider.page.getByText("Запись недоступна")).toBeVisible()
  await expect(outsider.page.getByText(description)).toHaveCount(0)

  expect(
    (
      await partner.context.request.patch(`/api/notes/${note.id}`, {
        headers: partnerHeaders,
        data: { aiAllowed: false },
      })
    ).status()
  ).toBe(200)
  await author.page.reload()
  await expect(author.page.getByText("Чем могу помочь?")).toBeVisible()
  await expect(author.page.getByText("Прогуляйтесь у озера")).toHaveCount(0)
  for (const page of [source, partner.page]) {
    await page.reload()
    await expect(page.getByText("Запись недоступна")).toBeVisible()
    await expect(page.getByText(description)).toHaveCount(0)
  }
})

test("Продолжение передаётся без изменений и сбрасывается при отзыве", async ({
  account,
}) => {
  const { page } = account
  const continuation = {
    turns: [{ question: "Куда сходить?", answer: "Гончарная мастерская" }],
    signature: "signed-context",
  }
  let attempts = 0
  await page.route("/api/assistant", async (route) => {
    attempts++
    const request = route.request().postDataJSON()
    expect(request.timeZone).toEqual(expect.any(String))
    expect(request.question).toBe(
      attempts === 1 ? "Куда сходить?" : "Что взять с собой?"
    )
    if (attempts === 1) expect(request.continuation).toBeUndefined()
    else expect(request.continuation).toEqual(continuation)
    const headers = {
      "X-Session-View": route.request().headers()["x-session-view"],
    }
    if (attempts === 1) {
      await route.fulfill({
        headers,
        json: {
          answer: "Гончарная мастерская",
          sources: [],
          empty: false,
          partial: false,
          timeZone: request.timeZone,
          historyTruncated: true,
          continuation,
        },
      })
    } else {
      await route.fulfill({
        headers,
        status: 409,
        json: { code: "CONTEXT_CHANGED" },
      })
    }
  })
  await page.goto("/assistant")
  await page.getByLabel("Ваш вопрос").fill("Куда сходить?")
  await page.getByRole("button", { name: "Спросить" }).click()
  await expect(page.getByText("Гончарная мастерская")).toBeVisible()
  await expect(page.getByText(/Контекст диалога сокращён/)).toBeVisible()
  await page.getByLabel("Ваш вопрос").fill("Что взять с собой?")
  await page.getByRole("button", { name: "Спросить" }).click()
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    "Начните новый диалог"
  )
  await expect(page.getByText("Гончарная мастерская")).toHaveCount(0)
  await expect(page.getByText("Куда сходить?", { exact: true })).toHaveCount(0)
  await expect(page.getByLabel("Ваш вопрос")).toHaveValue("")
  expect(attempts).toBe(2)
})

test("Два ответа остаются в диалоге до истечения сессии", async ({
  account,
}) => {
  const { page } = account
  const turns: { question: string; answer: string }[] = []
  await page.route("/api/assistant", async (route) => {
    const request = route.request()
    const { question, continuation } = request.postDataJSON()
    if (turns.length) expect(continuation.turns).toEqual(turns)
    if (turns.length === 2) {
      await route.fulfill({ status: 401, json: { code: "AUTH_REQUIRED" } })
      return
    }
    const answer = turns.length
      ? "Захватите фартук"
      : "Попробуйте гончарную мастерскую"
    turns.push({ question, answer })
    await route.fulfill({
      headers: { "X-Session-View": request.headers()["x-session-view"] },
      json: {
        answer,
        sources: [],
        empty: false,
        partial: false,
        timeZone: request.postDataJSON().timeZone,
        historyTruncated: false,
        continuation: { turns, signature: "synthetic" },
      },
    })
  })
  await page.goto("/assistant")
  const displayName = page.getByText("E2E User", { exact: true })
  await expect(displayName).toBeVisible()
  const log = page.getByRole("log", { name: "Диалог с ассистентом" })
  const replies = log.getByRole("region", { name: "Ответ ассистента" })
  for (const [index, question] of [
    "Куда сходить?",
    "Что взять?",
    "Когда?",
  ].entries()) {
    const input = page.getByLabel("Ваш вопрос")
    await input.fill(question)
    if (index === 0) {
      await input.press("Shift+Enter")
      await expect(input).toHaveValue(question + "\n")
    }
    await input.press("Enter")
    if (index < 2) {
      await expect(replies).toHaveCount(index + 1)
      await expect(log.getByText(question, { exact: true })).toBeVisible()
      await expect(input).toHaveValue("")
      await expect(input).toBeFocused()
    }
  }
  await expect(
    page.getByRole("button", { name: "Перезагрузить страницу" })
  ).toBeVisible()
  await expect(replies).toHaveCount(0)
  await expect(displayName).toHaveCount(0)
})

test("Смена сессии без оповещения скрывает имя и чат", async ({ account }) => {
  const { page } = account
  await page.goto("/assistant")
  const displayName = page.getByText("E2E User", { exact: true })
  await expect(displayName).toBeVisible()
  const question = page.getByLabel("Ваш вопрос")
  await expect(question).toBeEditable()
  await account.reauthenticate()
  await question.fill("Какие планы на завтра?")
  const response = page.waitForResponse("/api/assistant")
  await question.press("Enter")
  const changed = await response
  expect(changed.status()).toBe(409)
  const previousView = changed.request().headers()["x-session-view"]
  const currentView = changed.headers()["x-session-view"]
  expect(
    Boolean(previousView && currentView && previousView !== currentView)
  ).toBe(true)
  await expect(
    page.getByRole("button", { name: "Перезагрузить страницу" })
  ).toBeVisible()
  await expect(displayName).toHaveCount(0)
  await expect(question).toHaveCount(0)
})

test("В горизонтальной ориентации многострочный вопрос не закрывает настройки", async ({
  account,
}) => {
  const { page } = account
  await page.setViewportSize({ width: 640, height: 320 })
  await page.goto("/assistant")
  const question = page.getByLabel("Ваш вопрос")
  await question.fill("Планы на день\n".repeat(8))
  await expect(question).toHaveCSS("height", "128px")
  const settings = page.getByRole("link", { name: "Настройки доступа" })
  await settings.scrollIntoViewIfNeeded()
  const navigation = page.getByRole("navigation", {
    name: "Основная навигация",
  })
  await expect(settings).toBeInViewport({ ratio: 1 })
  expect(
    await settings.evaluate((link) => link.getBoundingClientRect().bottom)
  ).toBeLessThanOrEqual(
    await navigation.evaluate((nav) => nav.getBoundingClientRect().top)
  )
  await settings.click()
  await expect(page).toHaveURL("/settings")
})

test("Смена сессии скрывает вопрос и поздний ответ", async ({ account }) => {
  const { page } = account
  let attempts = 0
  const pending = Promise.withResolvers<void>()
  const release = Promise.withResolvers<void>()
  await page.route("/api/assistant", async (route) => {
    attempts++
    pending.resolve()
    await release.promise
    await route.fulfill({
      headers: {
        "X-Session-View": route.request().headers()["x-session-view"],
      },
      json: {
        answer: "Поздний ответ",
        sources: [],
        empty: false,
        partial: false,
        timeZone: "Europe/Moscow",
        historyTruncated: false,
      },
    })
  })
  await page.goto("/assistant")
  await page.getByLabel("Ваш вопрос").fill("Куда сходить?")
  const submit = page.getByRole("button", { name: "Спросить" })
  await submit.click()
  await pending.promise
  await expect(
    page.getByRole("log").getByText("Куда сходить?", { exact: true })
  ).toBeVisible()
  await expect(page.getByText("Ищем ответ…")).toBeVisible()
  await expect(submit).toBeDisabled()
  await submit.evaluate((button) => button.closest("form")?.requestSubmit())
  await page.evaluate(() => {
    const channel = new BroadcastChannel("couples-session")
    channel.postMessage("recheck")
    channel.close()
  })
  await expect(
    page.getByRole("button", { name: "Перезагрузить страницу" })
  ).toBeVisible()
  await expect(page.getByLabel("Ваш вопрос")).toHaveCount(0)
  release.resolve()
  await page.unrouteAll({ behavior: "wait" })
  await expect(page.getByText("Поздний ответ")).toHaveCount(0)
  expect(attempts).toBe(1)
})

test("Пустой результат поиска по части записей отличается от отказа до отправки", async ({
  account,
}) => {
  const { page } = account
  let empty = true
  await page.route("/api/assistant", (route) =>
    route.fulfill({
      headers: {
        "X-Session-View": route.request().headers()["x-session-view"],
      },
      json: {
        answer: "",
        sources: [],
        empty,
        partial: true,
        timeZone: "Europe/Moscow",
        historyTruncated: false,
      },
    })
  )
  await page.goto("/assistant")
  await page.getByLabel("Ваш вопрос").fill("Куда сходить?")
  const submit = page.getByRole("button", { name: "Спросить" })
  await submit.click()
  await expect(
    page.getByText("В проверенной части записей совпадений нет.")
  ).toBeVisible()
  await expect(page.getByText(/Запрос к модели не отправлен/)).toHaveCount(0)
  empty = false
  await page.getByLabel("Ваш вопрос").fill("Уточните")
  await submit.click()
  await expect(page.getByText(/Запрос к модели не отправлен/)).toBeVisible()
  await expect(page.getByText(/совпадений нет/)).toBeVisible()
})

test("Разрешение записи сохраняется отдельно от секретности", async ({
  account,
}) => {
  const { page } = account
  await page.goto("/?section=mine")
  await page.getByRole("button", { name: "Добавить заметку" }).click()
  const dialog = page.getByRole("dialog")
  const permission = dialog.getByRole("switch", {
    name: "Разрешить ассистенту",
  })
  const secret = dialog.getByRole("checkbox", { name: "Секретная заметка" })
  await expect(permission).toBeChecked()
  await secret.check()
  await expect(permission).toBeDisabled()
  await expect(permission).not.toBeChecked()
  await secret.uncheck()
  await expect(permission).toBeChecked()
  await permission.click()
  await dialog.getByLabel("Название").fill("Прогулка")
  await dialog.getByLabel("Описание").fill("У озера")
  await dialog.getByRole("button", { name: "Сохранить заметку" }).click()
  await expect(dialog).toBeHidden()
  await page.reload()
  await page
    .getByRole("button", { name: "Редактировать заметку «Прогулка»" })
    .click()
  await expect(permission).not.toBeChecked()
  await permission.click()
  const saved = page.waitForResponse(
    (response) =>
      response.request().method() === "PATCH" &&
      response.url().includes("/api/notes/")
  )
  await dialog.getByRole("button", { name: "Сохранить заметку" }).click()
  const response = await saved
  expect(response.status()).toBe(200)
  expect(response.request().postDataJSON()).toEqual({ aiAllowed: true })
})

test("Настройки AI сохраняются до создания первой заметки и не влияют на другой аккаунт", async ({
  account,
  otherAccount,
}) => {
  const { page } = account
  await page.goto("/settings")
  const category = page.getByRole("switch", { name: "Общие события" })
  await expect(page.getByRole("switch")).toHaveCount(4)
  await expect(category).not.toBeChecked()
  await category.click()
  await expect(category).toBeChecked()
  await page.reload()
  await expect(category).toBeChecked()
  const darkTheme = page.getByRole("radio", { name: "Тёмная" })
  await darkTheme.click()
  await expect(darkTheme).toBeChecked()
  await expect(category).toBeChecked()
  const response = await page.request.get(endpoint)
  expect(response.headers()["cache-control"]).toContain("no-store")
  expect(await response.json()).toEqual({ ...defaults, sharedEvents: true })
  expect(
    await (await otherAccount.context.request.get(endpoint)).json()
  ).toEqual(defaults)

  await page.route(endpoint, (route) => route.fulfill({ status: 503 }))
  await category.click()
  await expect(page.getByText(/Не удалось сохранить настройки/)).toBeVisible()
  await expect(category).toBeChecked()
  await page.unroute(endpoint)
  await account.reauthenticate()
  await category.click()
  await expect(page.getByRole("switch")).toHaveCount(0)
  await expect(
    page.getByRole("button", { name: "Перезагрузить страницу" })
  ).toBeVisible()
})

test("Настройки AI проверяют сессию и обновляют только переданную категорию", async ({
  account,
  request: guest,
}) => {
  const { request } = account.context
  const response = await request.get(endpoint)
  expect(await response.json()).toEqual(defaults)
  const headers = {
    Origin: baseURL,
    "X-Session-View": response.headers()["x-session-view"],
  }
  expect(headers["X-Session-View"]).toBeTruthy()
  const data = { privateNotes: true }
  expect((await guest.get(endpoint)).status()).toBe(401)
  expect((await guest.patch(endpoint, { headers, data })).status()).toBe(401)
  expect(
    (
      await request.patch(endpoint, {
        headers: { ...headers, Origin: "https://other.invalid" },
        data,
      })
    ).status()
  ).toBe(403)
  expect(
    (
      await request.patch(endpoint, {
        headers: { ...headers, "X-Session-View": "stale" },
        data,
      })
    ).status()
  ).toBe(409)
  for (const invalid of [
    {},
    { userId: true },
    { privateNotes: "true" },
    { ...data, sharedEvents: true },
  ]) {
    expect(
      (await request.patch(endpoint, { headers, data: invalid })).status()
    ).toBe(422)
  }
  expect(
    (
      await request.patch(endpoint, {
        headers,
        data: { privateNotes: "x".repeat(2048) },
      })
    ).status()
  ).toBe(413)
  expect(await (await request.get(endpoint)).json()).toEqual(defaults)
  const updates = await Promise.all([
    request.patch(endpoint, { headers, data }),
    request.patch(endpoint, { headers, data: { sharedNotes: true } }),
  ])
  expect(updates.map((update) => update.status())).toEqual([200, 200])
  expect(await (await request.get(endpoint)).json()).toEqual({
    ...defaults,
    privateNotes: true,
    sharedNotes: true,
  })
  const history = () => request.get("/api/assistant/history", { headers })
  expect(
    (
      await request.post("/api/assistant", {
        headers,
        data: { question: "Планы?" },
      })
    ).status()
  ).toBe(200)
  expect((await request.patch(endpoint, { headers, data })).status()).toBe(200)
  expect((await (await history()).json()).dialog).toHaveLength(1)
  expect(
    (
      await request.patch(endpoint, { headers, data: { sharedNotes: false } })
    ).status()
  ).toBe(200)
  expect((await (await history()).json()).dialog).toHaveLength(0)
  await account.reauthenticate()
  expect(
    (
      await request.patch(endpoint, { headers, data: { privateNotes: false } })
    ).status()
  ).toBe(409)
})
