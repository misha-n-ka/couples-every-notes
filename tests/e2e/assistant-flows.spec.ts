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
  await page.goto("/")
  await page.getByRole("button", { name: "Профиль", exact: true }).click()
  await page.getByRole("menuitem", { name: "Ассистент" }).click()
  await expect(page).toHaveURL(baseURL + "/assistant")
  await expect(page.getByRole("link", { name: /настройк/i })).toHaveAttribute(
    "href",
    "/settings"
  )
  await page.getByLabel("Ваш вопрос").fill("Куда сходить?")
  await page.getByRole("button", { name: "Спросить" }).click()
  await expect(
    page.getByText("В доступных записях ничего не найдено")
  ).toBeVisible()
  await otherAccount.page.goto("/assistant")
  await expect(otherAccount.page.getByLabel("Ваш вопрос")).toHaveValue("")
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
  await page.reload()
  await expect(page.getByLabel("Ваш вопрос")).toHaveValue("")
  await expect(page.getByText(answer)).toHaveCount(0)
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
      },
    })
  })
  await page.goto("/assistant")
  await page.getByLabel("Ваш вопрос").fill("Куда сходить?")
  const submit = page.getByRole("button", { name: "Спросить" })
  await submit.click()
  await pending.promise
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
      json: { answer: "", sources: [], empty, partial: true },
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
  await submit.click()
  await expect(page.getByText(/Запрос к модели не отправлен/)).toBeVisible()
  await expect(page.getByText(/совпадений нет/)).toHaveCount(0)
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
  await account.reauthenticate()
  expect(
    (
      await request.patch(endpoint, { headers, data: { privateNotes: false } })
    ).status()
  ).toBe(409)
})
