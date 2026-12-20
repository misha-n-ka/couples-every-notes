import { randomUUID } from "node:crypto"
import { Pool } from "pg"
import { baseURL, flowDatabaseURL, pairOwnerEmail } from "./environment"
import { expect, test, type TestAccount } from "./fixtures"

async function sessionHeaders(account: TestAccount) {
  const response = await account.context.request.get("/api/auth/get-session")
  const session: { sessionView: string } = await response.json()
  expect(session.sessionView).toBeTruthy()
  return { Origin: baseURL, "X-Session-View": session.sessionView }
}

async function pairAction(
  account: TestAccount,
  action: string,
  data: Record<string, string>
) {
  const response = await account.context.request.post(`/api/pair/${action}`, {
    headers: await sessionHeaders(account),
    data,
  })
  return response.status()
}

async function nextLetter(
  email: string,
  kind: "owner" | "token",
  seen: Set<string>
) {
  const port = process.env.PLAYWRIGHT_MAIL_PORT
  if (!port || !/^\d+$/.test(port))
    throw new Error("Missing isolated Mailpit port")
  const mailbox = `http://127.0.0.1:${port}/api/v1`
  let id: string | undefined
  await expect
    .poll(
      async () => {
        const response = await fetch(
          `${mailbox}/search?query=${encodeURIComponent("to:" + email)}`,
          { signal: AbortSignal.timeout(3000) }
        )
        if (!response.ok) throw new Error("Mailpit search failed")
        const inbox: { messages: { ID: string }[] } = await response.json()
        id = inbox.messages.find((entry) => !seen.has(entry.ID))?.ID
        return Boolean(id)
      },
      { timeout: 10000 }
    )
    .toBe(true)
  if (!id) throw new Error("Missing letter")
  seen.add(id)
  const response = await fetch(`${mailbox}/message/${id}`, {
    signal: AbortSignal.timeout(3000),
  })
  const message: { Text: string } = await response.json()
  const link = URL.parse(message.Text.match(/https?:\/\/\S+/)?.[0] ?? "")
  const token = link && new URLSearchParams(link.hash.slice(1)).get(kind)
  if (
    !link ||
    link.origin !== baseURL ||
    link.pathname !== "/pair/accept" ||
    link.search ||
    !token ||
    !/^[a-f0-9]{64}$/.test(token)
  )
    throw new Error("Unexpected pair link")
  return { href: link.href, token }
}

async function createNote(
  account: TestAccount,
  title: string,
  shared: boolean
) {
  const response = await account.context.request.post("/api/notes", {
    headers: await sessionHeaders(account),
    data: {
      title,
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

async function assertDenied(account: TestAccount, id: string) {
  const api = account.context.request
  const url = `/api/notes/${id}`
  const headers = await sessionHeaders(account)
  expect((await api.get(url)).status()).toBe(404)
  expect(
    (await api.patch(url, { headers, data: { title: "Чужое" } })).status()
  ).toBe(404)
  expect((await api.delete(url, { headers })).status()).toBe(404)
  for (const view of ["home", "shared", "mine", "secret"]) {
    const response = await api.get(`/api/notes?view=${view}`)
    expect(response.status()).toBe(200)
    const { notes }: { notes: { id: string }[] } = await response.json()
    expect(notes.some((note) => note.id === id)).toBe(false)
  }
}

test("приглашение и общие заметки доступны только двум участникам", async ({
  account: owner,
  otherAccount: partner,
  thirdAccount: outsider,
}) => {
  test.setTimeout(90_000)
  const db = new Pool({ connectionString: flowDatabaseURL(), max: 1 })
  const email = `${partner.userId}@example.invalid`
  const page = owner.page
  let second = partner.page
  try {
    await db.query('UPDATE "user" SET email = $1 WHERE id = $2', [
      pairOwnerEmail,
      owner.userId,
    ])
    await page.setViewportSize({ width: 320, height: 720 })
    await page.goto("/")
    await page
      .getByRole("button", { name: "Открыть общее пространство" })
      .click()
    await expect(
      page.getByRole("button", { name: "Добавить заметку" })
    ).toHaveCount(0)
    expect(await pairAction(owner, "invite", { email })).toBe(403)
    expect(await pairAction(outsider, "request-owner", {})).toBe(403)
    await page.getByRole("button", { name: "Получить письмо" }).press("Enter")
    await expect(page.getByText(/Откройте письмо на своей почте/)).toBeVisible()
    expect(await pairAction(owner, "request-owner", {})).toBe(429)

    const seen = new Set<string>()
    const proof = await nextLetter(pairOwnerEmail, "owner", seen)
    const challenge = await db.query(
      "SELECT id FROM verification WHERE id = $1 AND expires_at BETWEEN now() + interval '23 hours 59 minutes' AND now() + interval '24 hours 1 minute'",
      [`pair-owner:${owner.userId}`]
    )
    expect(challenge.rowCount).toBe(1)
    expect(
      await pairAction(outsider, "confirm-owner", { token: proof.token })
    ).toBe(404)
    await page.goto(proof.href)
    await page.getByRole("button", { name: "Подтвердить адрес" }).press("Enter")
    await expect(page).toHaveURL(`${baseURL}/pair/accept`)
    await page.getByRole("link", { name: "Открыть общее пространство" }).click()
    expect(
      await pairAction(owner, "confirm-owner", { token: proof.token })
    ).toBe(404)
    expect(await pairAction(outsider, "invite", { email })).toBe(403)
    await page
      .getByLabel("Электронная почта партнёра")
      .fill(email.toUpperCase())
    await page
      .getByRole("button", { name: "Пригласить партнёра" })
      .press("Enter")
    await expect(page.getByText(/Запрос принят/)).toBeVisible()
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth
      )
    ).toBe(true)

    const expired = await nextLetter(email, "token", seen)
    const invitation = await db.query(
      "UPDATE pair_invitation SET expires_at = now() - interval '1 second' WHERE email = $1 AND expires_at BETWEEN now() + interval '23 hours 59 minutes' AND now() + interval '24 hours 1 minute'",
      [email]
    )
    expect(invitation.rowCount).toBe(1)
    expect(await pairAction(partner, "accept", { token: expired.token })).toBe(
      404
    )
    expect(await pairAction(owner, "invite", { email })).toBe(200)
    const old = await nextLetter(email, "token", seen)
    expect(await pairAction(owner, "invite", { email })).toBe(200)
    expect(await pairAction(partner, "accept", { token: old.token })).toBe(404)
    const invite = await nextLetter(email, "token", seen)
    expect(await pairAction(outsider, "accept", { token: invite.token })).toBe(
      404
    )
    expect(
      (await db.query("SELECT partner_profile_id FROM pair")).rows
    ).toEqual([{ partner_profile_id: null }])

    const tabs = [second, await partner.context.newPage()]
    const statuses = await Promise.all(
      tabs.map(async (tab) => {
        await tab.goto(invite.href)
        const button = tab.getByRole("button", { name: "Принять приглашение" })
        await expect(button).toBeVisible()
        await expect(tab).toHaveURL(`${baseURL}/pair/accept`)
        const response = tab.waitForResponse("**/api/pair/accept")
        await button.press("Enter")
        return (await response).status()
      })
    )
    expect([...statuses].sort()).toEqual([200, 404])
    second = tabs[statuses.indexOf(200)]
    await tabs[statuses.indexOf(404)].close()
    await expect(
      second.getByText("Вы подключились к общему пространству.")
    ).toBeVisible()
    await second
      .getByRole("link", { name: "Открыть общее пространство" })
      .click()
    await expect(second.getByText("Партнёр подключён.")).toBeVisible()
    expect(await pairAction(partner, "accept", { token: invite.token })).toBe(
      404
    )
    expect(
      await pairAction(owner, "invite", {
        email: `${outsider.userId}@example.invalid`,
      })
    ).toBe(409)
    expect(await pairAction(partner, "invite", { email: pairOwnerEmail })).toBe(
      403
    )
    expect(
      (await db.query("SELECT count(*)::int AS total FROM pair_invitation"))
        .rows[0].total
    ).toBe(0)

    await page.getByRole("button", { name: "Добавить заметку" }).click()
    const editor = page.getByRole("dialog", { name: "Новая заметка" })
    await expect(editor.getByRole("button", { name: "Общая" })).toHaveAttribute(
      "aria-pressed",
      "true"
    )
    await editor.getByLabel("Название").fill("Вместе")
    await editor.getByLabel("Описание").fill("Текст общей заметки")
    const created = page.waitForResponse(
      (response) =>
        response.request().method() === "POST" &&
        response.url() === baseURL + "/api/notes"
    )
    await editor.getByRole("button", { name: "Сохранить заметку" }).click()
    const saved = await created
    expect(saved.status()).toBe(201)
    const { note }: { note: { id: string; visibility: string } } =
      await saved.json()
    expect(note.visibility).toBe("shared")
    const firstId = note.id
    async function membership() {
      const result = await db.query(
        `SELECT p.id, p.owner_profile_id, p.partner_profile_id, n.author_profile_id
         FROM pair p JOIN note n ON n.pair_id = p.id
         JOIN profile a ON a.id = p.owner_profile_id
         JOIN profile b ON b.id = p.partner_profile_id
         WHERE a.auth_user_id = $1 AND b.auth_user_id = $2 AND n.id = $3`,
        [owner.userId, partner.userId, firstId]
      )
      expect(result.rowCount).toBe(1)
      expect(result.rows[0].author_profile_id).toBe(
        result.rows[0].owner_profile_id
      )
      return result.rows[0]
    }
    const initial = await membership()
    expect(
      (
        await db.query(
          'SELECT id FROM "user" WHERE id IN ($1,$2) AND email_verified',
          [owner.userId, partner.userId]
        )
      ).rowCount
    ).toBe(0)
    const personal = await createNote(owner, "Личная", false)
    await assertDenied(partner, personal)
    await assertDenied(outsider, firstId)
    expect(
      (
        await db.query(
          "SELECT title FROM note WHERE id IN ($1,$2) ORDER BY title",
          [personal, firstId]
        )
      ).rows
        .map((row) => row.title)
        .sort()
    ).toEqual(["Вместе", "Личная"])
    const blocked = await outsider.context.request.post("/api/notes", {
      headers: await sessionHeaders(outsider),
      data: {
        title: "Запрещено",
        description: "Тест",
        visibility: "shared",
        operationKey: randomUUID(),
      },
    })
    expect(blocked.status()).toBe(409)
    const url = `/api/notes/${firstId}`
    expect(
      (
        await partner.context.request.patch(url, {
          headers: await sessionHeaders(partner),
          data: { visibility: "private" },
        })
      ).status()
    ).toBe(422)

    await second.reload()
    await second
      .getByRole("button", { name: "Редактировать заметку «Вместе»" })
      .click()
    const dialog = second.getByRole("dialog", { name: "Редактировать заметку" })
    await dialog.getByLabel("Название").fill("Общий план")
    await dialog.getByRole("button", { name: "Сохранить заметку" }).click()
    await expect(dialog).toBeHidden()
    await owner.reauthenticate()
    await partner.reauthenticate()
    for (const member of [page, second]) {
      await member.goto("/")
      await expect(
        member
          .getByRole("region", { name: "Общие заметки" })
          .getByText("Общий план", { exact: true })
      ).toBeVisible()
    }
    expect(await membership()).toEqual(initial)
    await second
      .getByRole("button", { name: "Редактировать заметку «Общий план»" })
      .click()
    await dialog.getByRole("button", { name: "Удалить заметку" }).click()
    await second
      .getByRole("alertdialog")
      .getByRole("button", { name: "Удалить заметку" })
      .click()
    await expect(
      second.getByText("Заметка удалена", { exact: true })
    ).toBeVisible()
    expect((await owner.context.request.get(url)).status()).toBe(404)
    const reverse = await createNote(partner, "Ещё идея", true)
    const headers = await sessionHeaders(owner)
    expect(
      (
        await owner.context.request.patch(`/api/notes/${reverse}`, {
          headers,
          data: { title: "Изменено" },
        })
      ).status()
    ).toBe(200)
    expect(
      (
        await owner.context.request.delete(`/api/notes/${reverse}`, { headers })
      ).status()
    ).toBe(204)
  } finally {
    await db.end()
  }
})
