import { validateNoteInput } from "@/lib/private-note"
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
    const view = new URL(request.url).searchParams.get("view") ?? "mine"
    if (
      view !== "home" &&
      view !== "mine" &&
      view !== "secret" &&
      view !== "shared" &&
      view !== "events"
    ) {
      return json({ code: "INVALID_NOTE_VIEW" }, 400, sessionView)
    }
    const before = new URL(request.url).searchParams.get("before")
    if (
      before !== null &&
      !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(before)
    )
      return json({ code: "INVALID_CURSOR" }, 422, sessionView)
    const notes = await listNotes(identity.userId, view, before ?? undefined)
    const more = notes.length > 1000
    if (more) notes.pop()
    return json(
      { notes, before: more ? notes.at(-1)?.id : undefined },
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
