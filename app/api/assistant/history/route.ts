import { sameAssistantAccess, type Dialog } from "@/lib/assistant"
import { assistantContextId, signHistory } from "@/lib/server/assistant"
import {
  dialogVersion,
  readDialogPage,
  writeDialog,
} from "@/lib/server/assistant-history"
import {
  authOrigin,
  getVerifiedSession,
  privateHeaders,
} from "@/lib/server/auth"
import { getAssistantSnapshot } from "@/lib/server/notes"

export async function GET(request: Request) {
  const headers = privateHeaders()
  const fail = (status: number) => new Response(null, { status, headers })
  try {
    const { identity } = await getVerifiedSession(request.headers)
    if (!identity) return fail(401)
    headers.set("X-Session-View", identity.sessionView)
    if (request.headers.get("X-Session-View") !== identity.sessionView)
      return fail(409)
    const cursor = new URL(request.url).searchParams.get("before")
    if (
      cursor !== null &&
      (!/^[1-9]\d{0,18}$/.test(cursor) ||
        BigInt(cursor) > BigInt("9223372036854775807"))
    )
      return fail(422)
    const version = await dialogVersion(identity)
    if (!version) return fail(401)
    if (cursor && request.headers.get("X-Dialog-Version") !== version)
      return fail(409)
    const rows = await readDialogPage(
      identity.userId,
      cursor ? BigInt(cursor) : undefined
    )
    const snapshot = await getAssistantSnapshot(identity.userId)
    const contextId = assistantContextId(identity, snapshot)
    const confirmed = await dialogVersion(identity)
    if (!confirmed) return fail(401)
    if (confirmed !== version) return fail(409)
    headers.set("X-Dialog-Version", version)
    headers.set("X-Assistant-Context", contextId)
    if (cursor && rows[0]?.id.toString() !== cursor) return fail(409)
    let newer = cursor ? rows.shift()!.contextId : contextId
    if (
      rows.some(
        (row) =>
          row.contextId !== "archived" &&
          !sameAssistantAccess(row.contextId, contextId)
      )
    )
      return fail(409)
    const page = rows.slice(0, 30)
    const before = rows.length > 30 ? page.at(-1)!.id.toString() : null
    const count = page[0]?.result.turnCount
    const dialog: Dialog = page
      .map((row) => {
        const contextReset = row.contextId !== newer
        newer = row.contextId
        const { turnCount, ...result } = row.result
        if (turnCount < 0 || turnCount > 30)
          throw new Error("INVALID_TURN_COUNT")
        return { question: row.question, result, contextReset }
      })
      .reverse()
    const last = dialog.at(-1)
    if (!cursor && last && !last.contextReset && count) {
      // Переписка до выхода доступна только для чтения.
      const window = page.slice(0, count)
      if (
        window.length !== count ||
        window.some((row) => row.contextId !== contextId)
      )
        return fail(409)
      const turns = dialog.slice(-count).map((item) => ({
        question: item.question,
        answer: item.result.answer || "Совпадений не найдено.",
      }))
      last.result.continuation = {
        turns,
        signature: signHistory(
          identity,
          contextId,
          version,
          last.result.timeZone,
          turns
        ),
      }
    }
    return Response.json({ dialog, before }, { headers })
  } catch {
    return fail(503)
  }
}

export async function DELETE(request: Request) {
  const headers = privateHeaders()
  const finish = (status: number) => new Response(null, { status, headers })
  if (request.headers.get("origin") !== authOrigin) return finish(403)
  try {
    const { identity } = await getVerifiedSession(request.headers)
    if (!identity) return finish(401)
    headers.set("X-Session-View", identity.sessionView)
    if (request.headers.get("X-Session-View") !== identity.sessionView)
      return finish(409)
    const version = request.headers.get("X-Dialog-Version")
    if (!version || version !== (await dialogVersion(identity)))
      return finish(409)
    const result = await writeDialog(identity, version, null)
    if (result.status !== 200) return finish(result.status)
    headers.set("X-Dialog-Version", result.version)
    return finish(204)
  } catch {
    return finish(503)
  }
}
