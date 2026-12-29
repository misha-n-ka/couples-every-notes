import type { Page, TestInfo } from "@playwright/test"
import type { PrivateNote } from "../../lib/private-note"
import { expect, test } from "./fixtures"

async function expectEditorFits(page: Page) {
  const panel = page.locator(".note-compose form > div").first()
  await expect(panel).toBeVisible()
  const original = page.viewportSize()
  for (const size of [
    { width: 320, height: 560 },
    { width: 1280, height: 800 },
  ]) {
    await page.setViewportSize(size)
    await expect
      .poll(() =>
        panel.evaluate((el) => {
          const bounds = el.getBoundingClientRect()
          return (
            el.scrollWidth <= el.clientWidth &&
            [
              ...el.querySelectorAll(
                'input:not([aria-hidden="true"]),textarea,select'
              ),
            ].every((field) => {
              const rect = field.getBoundingClientRect()
              if (rect.width <= 1) return true // Служебное поле переключателя Base UI.
              return (
                rect.left >= bounds.left - 1 && rect.right <= bounds.right + 1
              )
            })
          )
        })
      )
      .toBe(true)
    if (size.width === 320)
      expect(
        await panel.evaluate((el) => {
          const initial = el.scrollTop
          el.scrollTop = el.scrollHeight
          const ok =
            el.scrollTop > 0 && getComputedStyle(el).overflowY === "auto"
          el.scrollTop = initial
          return ok
        })
      ).toBe(true)
  }
  if (original) await page.setViewportSize(original)
}

async function openSection(
  page: Page,
  section: "home" | "mine" | "secret" | "events"
) {
  const response = page.waitForResponse((candidate) => {
    const url = new URL(candidate.url())
    return (
      url.pathname === "/api/notes" &&
      url.searchParams.get("view") === section &&
      candidate.request().method() === "GET"
    )
  })
  if (section === "home") {
    await page
      .getByRole("navigation", { name: "Основная навигация" })
      .getByRole("button", { name: "Главная" })
      .click()
  } else if (section === "events") {
    await page
      .getByRole("navigation", { name: "Основная навигация" })
      .getByRole("button", { name: "События" })
      .click()
  } else {
    await page
      .getByRole("navigation", { name: "Основная навигация" })
      .getByRole("button", { name: "Заметки" })
      .click()
    if (section === "secret") {
      await page
        .getByRole("group", { name: "Пространства заметок" })
        .getByRole("button", { name: "Секретные" })
        .click()
    }
  }
  expect((await response).status()).toBe(200)
  const heading = {
    home: "Главная",
    mine: "Моё",
    secret: "Секретные",
    events: "События",
  }[section]
  await expect(
    page.getByRole("heading", { name: heading, exact: true })
  ).toBeVisible()
}

async function createNote(
  page: Page,
  title: string,
  secret = false,
  event = false
) {
  await page
    .getByRole("button", {
      name: event ? "Добавить событие" : "Добавить заметку",
    })
    .click()
  const dialog = page.getByRole("dialog", {
    name: event ? "Новое событие" : "Новая заметка",
  })
  await expectEditorFits(page)
  await dialog.getByLabel("Название").fill(title)
  await dialog.getByLabel("Описание").fill("Текст тестовой заметки")
  if (secret)
    await dialog.getByRole("checkbox", { name: "Секретная заметка" }).check()
  let eventDate: string | undefined
  if (event) {
    await dialog.getByRole("button", { name: "Дата" }).click()
    eventDate = await page.evaluate(() => {
      const date = new Date()
      return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`
    })
    await page
      .locator('[data-slot="popover-content"]')
      .locator(`button[data-day="${eventDate}"]`)
      .click()
  }
  const response = page.waitForResponse(
    (candidate) =>
      new URL(candidate.url()).pathname === "/api/notes" &&
      candidate.request().method() === "POST"
  )
  await dialog.getByRole("button", { name: "Сохранить заметку" }).click()
  const saved = await response
  expect(saved.status()).toBe(201)
  const result: { note: PrivateNote } = await saved.json()
  if (eventDate) {
    expect(result.note.schedule).toEqual({ kind: "all-day", date: eventDate })
    const stored = await page
      .context()
      .request.get(`/api/notes/${result.note.id}`)
    expect(stored.status()).toBe(200)
    const storedResult: { note: PrivateNote } = await stored.json()
    expect(storedResult.note.schedule).toEqual({
      kind: "all-day",
      date: eventDate,
    })
  }
  await expect(dialog).toBeHidden()
  return result.note.id
}

async function capture(page: Page, testInfo: TestInfo, name: string) {
  const path = testInfo.outputPath(`${name}.png`)
  await page.screenshot({ path, fullPage: true })
  await testInfo.attach(name, { path, contentType: "image/png" })
}

test("личная заметка: создание, просмотр, изменение и удаление", async ({
  account,
}, testInfo) => {
  const { page } = account
  await page.goto("/")
  await expect(
    page.getByRole("heading", { name: "Главная", exact: true })
  ).toBeVisible()
  const title = "План прогулки"
  const updated = "План вечерней прогулки"

  await test.step("Создать и открыть заметку", async () => {
    await createNote(page, title)
    await openSection(page, "mine")
    await page
      .getByRole("button", { name: `Открыть заметку «${title}»` })
      .click()
    const details = page.getByRole("dialog", { name: title })
    await expect(details.getByText("Текст тестовой заметки")).toBeVisible()
    await details.getByRole("button", { name: "Закрыть" }).click()
  })

  await test.step("Изменить и проверить после обновления страницы", async () => {
    await page
      .getByRole("button", { name: `Редактировать заметку «${title}»` })
      .click()
    const dialog = page.getByRole("dialog", { name: "Редактировать заметку" })
    await expectEditorFits(page)
    await dialog.getByLabel("Название").fill(updated)
    const response = page.waitForResponse(
      (candidate) =>
        candidate.request().method() === "PATCH" &&
        /\/api\/notes\//.test(new URL(candidate.url()).pathname)
    )
    await dialog.getByRole("button", { name: "Сохранить заметку" }).click()
    expect((await response).status()).toBe(200)
    await expect(dialog).toBeHidden()
    await expect(
      page.getByRole("button", { name: `Открыть заметку «${updated}»` })
    ).toBeVisible()
    await page.reload()
    await expect(
      page.getByRole("button", { name: `Открыть заметку «${updated}»` })
    ).toBeVisible()
  })

  await test.step("Подтвердить удаление", async () => {
    await page
      .getByRole("button", { name: `Редактировать заметку «${updated}»` })
      .click()
    await page
      .getByRole("dialog", { name: "Редактировать заметку" })
      .getByRole("button", { name: "Удалить заметку" })
      .click()
    const warning = page.getByRole("alertdialog", { name: "Удалить заметку?" })
    const response = page.waitForResponse(
      (candidate) =>
        candidate.request().method() === "DELETE" &&
        /\/api\/notes\//.test(new URL(candidate.url()).pathname)
    )
    await warning.getByRole("button", { name: "Удалить заметку" }).click()
    expect((await response).status()).toBe(204)
    await expect(
      page.getByText("Заметка удалена", { exact: true })
    ).toBeVisible()
    await expect(page.getByText("У вас пока нет заметок")).toBeVisible()
    await expect(
      page.getByRole("button", { name: `Открыть заметку «${updated}»` })
    ).toHaveCount(0)
    await capture(page, testInfo, "note-deleted")
  })
})

test("событие без описания сохраняет выбранную зону и ручное окончание", async ({
  account,
}) => {
  const { page } = account
  await page.goto("/")
  await expect(
    page.getByRole("heading", { name: "Главная", exact: true })
  ).toBeVisible()
  await openSection(page, "events")
  await page.getByRole("button", { name: "Добавить событие" }).click()
  const dialog = page.getByRole("dialog", { name: "Новое событие" })
  await page.setViewportSize({ width: 320, height: 680 })
  await dialog.getByLabel("Название").fill("Прогулка")
  await dialog.getByLabel("Расписание").selectOption("timed")
  await expectEditorFits(page)
  const zone = dialog.getByLabel("Часовой пояс")
  const device = await page.evaluate(
    () => Intl.DateTimeFormat().resolvedOptions().timeZone
  )
  expect(await zone.inputValue()).toContain(device.replaceAll("_", " "))
  await zone.fill("Красноярск")
  await page.getByRole("option", { name: /Asia\/Krasnoyarsk/ }).click()
  await dialog.getByRole("button", { name: "Дата начала" }).click()
  await page
    .locator('[data-slot="popover-content"] button[data-day]')
    .first()
    .click()
  const start = dialog.getByLabel("Время начала")
  const end = dialog.getByLabel("Время окончания")
  await start.fill("1800")
  await expect(end).toHaveValue("19:00")
  await start.fill("1830")
  await expect(end).toHaveValue("19:30")
  await end.fill("2100")
  await start.fill("1900")
  await expect(end).toHaveValue("21:00")
  const saved = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === "/api/notes" &&
      response.request().method() === "POST"
  )
  await dialog.getByRole("button", { name: "Сохранить заметку" }).click()
  const response = await saved
  expect(response.status()).toBe(201)
  const { note }: { note: PrivateNote } = await response.json()
  expect(note.description).toBe("")
  expect(note.schedule).toMatchObject({
    kind: "timed",
    timeZone: "Asia/Krasnoyarsk",
    end: expect.stringMatching(/T21:00$/),
  })
  await expect(dialog).toBeHidden()
  await openSection(page, "mine")
  await page.getByRole("button", { name: "Открыть заметку «Прогулка»" }).click()
  const details = page.getByRole("dialog", { name: "Прогулка" })
  await expect(details).toContainText(/\d+ [а-я]+ \d{4}, 19:00–21:00/)
  await details.getByRole("button", { name: "Закрыть" }).click()
  await page
    .getByRole("button", { name: "Редактировать заметку «Прогулка»" })
    .click()
  const editor = page.getByRole("dialog")
  await expectEditorFits(page)
  await editor.getByLabel("Время начала").fill("1700")
  await expect(editor.getByLabel("Время окончания")).toHaveValue("21:00")
  await expect(editor.getByLabel("Часовой пояс")).toHaveValue(/Krasnoyarsk/)
})

test("секретная заметка доступна только автору и скрыта из других разделов", async ({
  account,
  otherAccount,
}, testInfo) => {
  const { page } = account
  const title = "Секретный сюрприз"
  await page.goto("/")
  await expect(
    page.getByRole("heading", { name: "Главная", exact: true })
  ).toBeVisible()
  await openSection(page, "events")
  const id =
    await test.step("Создать секретную заметку с событием на сегодня", async () =>
      createNote(page, title, true, true))

  await test.step("Проверить видимость только в секретном разделе", async () => {
    await expect(page.getByText("На этот день событий нет")).toBeVisible()
    await expect(
      page.getByRole("button", { name: `Открыть заметку «${title}»` })
    ).toHaveCount(0)
    await openSection(page, "home")
    await expect(page.getByText("Личных заметок пока нет")).toBeVisible()
    await expect(
      page.getByRole("button", { name: `Открыть заметку «${title}»` })
    ).toHaveCount(0)
    await openSection(page, "mine")
    await expect(page.getByText("У вас пока нет заметок")).toBeVisible()
    await expect(
      page.getByRole("button", { name: `Открыть заметку «${title}»` })
    ).toHaveCount(0)
    await openSection(page, "events")
    await expect(page.getByText("На этот день событий нет")).toBeVisible()
    await expect(
      page.getByRole("button", { name: `Открыть заметку «${title}»` })
    ).toHaveCount(0)
    await openSection(page, "secret")
    await expect(
      page.getByRole("button", { name: `Открыть заметку «${title}»` })
    ).toBeVisible()
    await capture(page, testInfo, "secret-visible-to-owner")
  })

  await test.step("Другой пользователь не видит и не читает заметку", async () => {
    const other = otherAccount.page
    await other.goto("/")
    await expect(other.getByText("Личных заметок пока нет")).toBeVisible()
    await openSection(other, "secret")
    await expect(other.getByText("Секретных заметок пока нет")).toBeVisible()
    await expect(
      other.getByRole("button", { name: `Открыть заметку «${title}»` })
    ).toHaveCount(0)
    const response = await otherAccount.context.request.get(`/api/notes/${id}`)
    expect(response.status()).toBe(404)
    expect(await response.text()).not.toContain(title)
  })
})

test("выход отзывает сессию, заметка сохраняется для повторного входа", async ({
  account,
}, testInfo) => {
  const { page, context } = account
  const title = "Заметка после входа"
  await page.goto("/")
  await expect(
    page.getByRole("heading", { name: "Главная", exact: true })
  ).toBeVisible()
  await createNote(page, title)
  await openSection(page, "mine")
  await expect(
    page.getByRole("button", { name: `Открыть заметку «${title}»` })
  ).toBeVisible()

  await test.step("Выйти и проверить отзыв сессии", async () => {
    await page.getByRole("button", { name: "Профиль" }).click()
    await page.getByRole("menuitem", { name: "Профиль" }).click()
    const response = page.waitForResponse(
      (candidate) =>
        new URL(candidate.url()).pathname === "/api/auth/sign-out" &&
        candidate.request().method() === "POST"
    )
    await page.getByRole("button", { name: "Выйти из аккаунта" }).click()
    expect((await response).status()).toBe(200)
    await expect(
      page.getByRole("heading", { name: "Вход", exact: true })
    ).toBeVisible()
    expect((await context.request.get("/api/notes?view=mine")).status()).toBe(
      401
    )
    await page.reload()
    await expect(
      page.getByRole("heading", { name: "Вход", exact: true })
    ).toBeVisible()
  })

  await test.step("Восстановить тестовую сессию и проверить сохранность", async () => {
    await account.reauthenticate()
    await page.goto("/")
    await expect(
      page.getByRole("heading", { name: "Главная", exact: true })
    ).toBeVisible()
    await openSection(page, "mine")
    await expect(
      page.getByRole("button", { name: `Открыть заметку «${title}»` })
    ).toBeVisible()
    await capture(page, testInfo, "note-after-reauthentication")
  })
})

test("полоски событий под 5 и 15 числом одинаковой ширины", async ({
  account: { page },
}) => {
  await page.route("**/api/notes?view=events", async (route) => {
    const response = await route.fetch()
    const notes = ["05", "15"].map((day) => ({
      id: crypto.randomUUID(),
      title: day,
      description: "",
      link: null,
      visibility: "private",
      isSecret: false,
      aiAllowed: true,
      canEdit: true,
      schedule: { kind: "all-day", date: "2026-08-" + day },
    }))
    await route.fulfill({ response, json: { notes } })
  })
  await page.goto("/?section=events&date=2026-08-05")
  const days = page.locator(
    'button[data-day="2026-08-05"],button[data-day="2026-08-15"]'
  )
  await expect(days).toHaveCount(2)
  expect(
    await days.evaluateAll((buttons) =>
      buttons.every((button) => {
        const style = getComputedStyle(button, "::after")
        return (
          style.translate.startsWith("-50%") &&
          Math.abs(parseFloat(style.left) - button.clientWidth / 2) < 1
        )
      })
    )
  ).toBe(true)
  const widths = await days.evaluateAll((buttons) =>
    buttons.map((b) => parseFloat(getComputedStyle(b, "::after").width))
  )
  expect(widths[0]).toBeGreaterThan(10)
  expect(widths[1]).toBe(widths[0])
})
