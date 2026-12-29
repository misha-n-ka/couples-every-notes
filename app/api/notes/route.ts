import { parseDate, validateNoteInput } from "@/lib/private-note"
import {
  authOrigin,
  getVerifiedSession,
  privateHeaders,
  readJsonBody,
} from "@/lib/server/auth"
import { createNote, listNotes } from "@/lib/server/notes"

export const runtime = "nodejs"

function json(body: unknown, status = 200, sessionView?: string) {
  const headers = privateHeaders()
  if (sessionView) headers.set("X-Session-View", sessionView)
  return Response.json(body, { status, headers })
}

export async function GET(request: Request) {
  let sessionView: string | undefined
  try {
    const { identity } = await getVerifiedSession(request.headers)
    if (!identity) return json({ code: "AUTH_REQUIRED" }, 401)
    sessionView = identity.sessionView
    const { searchParams } = new URL(request.url)
    const view = searchParams.get("view") ?? "mine"
    if (
      view !== "home" &&
      view !== "mine" &&
      view !== "secret" &&
      view !== "shared" &&
      view !== "events"
    ) {
      return json({ code: "INVALID_NOTE_VIEW" }, 400, sessionView)
    }
    const before = searchParams.get("before")
    let cursor: { createdAt: string; id: string } | undefined
    if (before !== null) {
      const [createdAt, id, extra] = before.split("_")
      if (
        extra !== undefined ||
        !parseDate(createdAt.slice(0, 10)) ||
        !/^T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d\.\d{6}Z$/.test(
          createdAt.slice(10)
        ) ||
        !id ||
        !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)
      )
        return json({ code: "INVALID_CURSOR" }, 422, sessionView)
      cursor = { createdAt, id }
    }
    const rows = await listNotes(identity.userId, view, cursor)
    const more = rows.length > 1000
    if (more) rows.pop()
    const last = more ? rows.at(-1) : undefined
    const notes = rows.map(({ note }) => note)
    return json(
      { notes, before: last ? `${last.createdAt}_${last.note.id}` : undefined },
      200,
      identity.sessionView
    )
  } catch {
    return json({ code: "SERVICE_UNAVAILABLE" }, 503, sessionView)
  }
}

export async function POST(request: Request) {
  if (request.headers.get("origin") !== authOrigin) {
    return json({ code: "INVALID_ORIGIN" }, 403)
  }
  const parsed = await readJsonBody(request, 32 * 1024)
  const session = await getVerifiedSession(request.headers).catch(
    () => undefined
  )
  if (!session) return json({ code: "NOTE_CREATE_FAILED" }, 503)
  const { identity } = session
  if (!identity) return json({ code: "AUTH_REQUIRED" }, 401)
  if (request.headers.get("X-Session-View") !== identity.sessionView) {
    return json({ code: "SESSION_CHANGED" }, 409, identity.sessionView)
  }

  if (parsed.status !== 200) {
    return json({ code: "INVALID_INPUT" }, parsed.status, identity.sessionView)
  }
  const input = validateNoteInput(parsed.value)
  if (!input.value) {
    return json(
      { code: input.code ?? "INVALID_INPUT", fields: input.fields },
      422,
      identity.sessionView
    )
  }

  try {
    const result = await createNote(
      identity,
      input.value,
      request.headers.get("X-Pair-Id") ?? undefined
    )
    if (result.status === 401) return json({ code: "AUTH_REQUIRED" }, 401)
    if (result.status === 429) {
      const response = json({ code: result.code }, 429, identity.sessionView)
      response.headers.set("Retry-After", "60")
      return response
    }
    if (result.status === 409) {
      return json({ code: result.code }, 409, identity.sessionView)
    }
    return json({ note: result.note }, result.status, identity.sessionView)
  } catch {
    return json({ code: "NOTE_CREATE_FAILED" }, 503, identity.sessionView)
  }
}
