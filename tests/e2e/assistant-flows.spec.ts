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
