import { expect, test } from "@playwright/test"

test("гость видит экран входа через Яндекс", async ({ page }) => {
  await page.goto("/")

  await expect(
    page.getByRole("heading", { name: "Вход", exact: true })
  ).toBeVisible()
  await expect(
    page.getByRole("button", { name: "Войти через Яндекс" })
  ).toBeEnabled()
  await expect(
    page.getByText("При первом входе аккаунт создастся автоматически.", {
      exact: false,
    })
  ).toBeVisible()
})

test("после ошибки OAuth показана причина незавершённого входа", async ({
  page,
}) => {
  await page.goto("/?error=oauth")

  await expect(page.getByRole("status")).toContainText(
    "Вход через Яндекс не завершён. Попробуйте ещё раз."
  )
  await expect(
    page.getByRole("button", { name: "Войти через Яндекс" })
  ).toBeEnabled()
})

test("при истёкшей сессии предлагается войти снова", async ({ page }) => {
  await page.goto("/?account=expired")

  await expect(page.getByRole("status")).toHaveText(
    "Войдите снова, чтобы открыть свои заметки"
  )
})

test("после сбоя запроса входа можно повторить попытку", async ({ page }) => {
  let attempts = 0
  await page.route("**/api/auth/sign-in/social", async (route) => {
    expect(route.request().method()).toBe("POST")
    attempts += 1
    await route.fulfill({ status: 503, json: { error: "Unavailable" } })
  })
  await page.goto("/")

  const signIn = page.getByRole("button", { name: "Войти через Яндекс" })
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    await signIn.click()
    await expect(
      page.getByRole("alert").filter({
        hasText: "Не удалось открыть вход через Яндекс. Попробуйте ещё раз.",
      })
    ).toBeVisible()
    await expect(signIn).toBeEnabled()
    await expect.poll(() => attempts).toBe(attempt)
  }
})
