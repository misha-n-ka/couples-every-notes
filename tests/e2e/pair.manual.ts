import { baseURL } from "./environment"
import { expect, test, type TestAccount } from "./fixtures"

async function openProfile({ context, page }: TestAccount, name: string) {
  const profile = await context.request.get("/api/profile")
  expect(profile.ok()).toBe(true)
  const updated = await context.request.patch("/api/profile", {
    headers: {
      Origin: baseURL,
      "X-Session-View": profile.headers()["x-session-view"],
    },
    data: { name },
  })
  expect(updated.ok()).toBe(true)
  await page.goto("/?section=shared")
  await expect(
    page.getByRole("button", { name: "Создать ссылку" })
  ).toBeVisible()
}

test("Два тестовых профиля без входа через Яндекс", async ({
  account,
  otherAccount,
  headless,
}) => {
  await openProfile(account, "Алексей")
  await openProfile(otherAccount, "Саша")
  if (headless) return

  test.setTimeout(0)
  console.log(
    "Профили готовы. Закройте оба окна, чтобы удалить тестовые данные."
  )
  await Promise.all(
    [account.page, otherAccount.page].map((page) =>
      page.isClosed() ? undefined : page.waitForEvent("close", { timeout: 0 })
    )
  )
})
