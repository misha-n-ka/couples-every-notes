import { validateNotePatch } from "@/lib/private-note"
import {
  authOrigin,
  getVerifiedSession,
  privateHeaders,
  readJsonBody,
} from "@/lib/server/auth"
import { deleteNote, getNote, updateNote } from "@/lib/server/notes"

export const runtime = "nodejs"

const uuid = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const headers = privateHeaders()
  try {
    const { identity } = await getVerifiedSession(request.headers)
    if (!identity)
      return Response.json({ code: "AUTH_REQUIRED" }, { status: 401, headers })
    headers.set("X-Session-View", identity.sessionView)

    const { id } = await params
    const note = uuid.test(id) ? await getNote(identity.userId, id) : undefined
    if (!note)
      return Response.json({ code: "NOTE_NOT_FOUND" }, { status: 404, headers })
    return Response.json({ note }, { headers })
  } catch {
    return Response.json(
      { code: "SERVICE_UNAVAILABLE" },
      { status: 503, headers }
    )
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const headers = privateHeaders()
  const error = (code: string, status: number) =>
    Response.json({ code }, { status, headers })
  if (request.headers.get("origin") !== authOrigin)
    return error("INVALID_ORIGIN", 403)
  const parsed = await readJsonBody(request, 32 * 1024)
  try {
    const { identity } = await getVerifiedSession(request.headers)
    if (!identity) return error("AUTH_REQUIRED", 401)
    headers.set("X-Session-View", identity.sessionView)
    if (request.headers.get("X-Session-View") !== identity.sessionView)
      return error("SESSION_CHANGED", 409)
    const { id } = await params
    if (!uuid.test(id)) return error("NOTE_NOT_FOUND", 404)
    if (parsed.status !== 200) return error("INVALID_INPUT", parsed.status)
    const input = validateNotePatch(parsed.value)
    if (!input.value) {
      return Response.json(
        { code: input.code ?? "INVALID_INPUT", fields: input.fields },
        { status: 422, headers }
      )
    }

    const revision = request.headers.get("X-Copy-Source-Revision")
    if (
      revision !== null &&
      (!/^(0|[1-9]\d{0,9})$/.test(revision) || Number(revision) > 2147483647)
    )
      return error("INVALID_INPUT", 422)
    const result = await updateNote(
      identity,
      id,
      input.value,
      revision === null ? undefined : Number(revision)
    )
    if (result.status === 409) return error(result.code, 409)
    if (result.status === 401) return error("AUTH_REQUIRED", 401)
    if (result.status === 403) return error("NOTE_EDIT_FORBIDDEN", 403)
    if (result.status === 404) return error("NOTE_NOT_FOUND", 404)
    if (result.status === 422) return error(result.code, result.status)
    return Response.json({ note: result.note }, { headers })
  } catch {
    return error("NOTE_UPDATE_FAILED", 503)
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const headers = privateHeaders()
  const error = (code: string, status: number) =>
    Response.json({ code }, { status, headers })
  if (request.headers.get("origin") !== authOrigin)
    return error("INVALID_ORIGIN", 403)
  try {
    const { identity } = await getVerifiedSession(request.headers)
    if (!identity) return error("AUTH_REQUIRED", 401)
    headers.set("X-Session-View", identity.sessionView)
    if (request.headers.get("X-Session-View") !== identity.sessionView)
      return error("SESSION_CHANGED", 409)
    const { id } = await params
    if (!uuid.test(id)) return error("NOTE_NOT_FOUND", 404)

    const result = await deleteNote(identity, id)
    if (result.status === 401) return error("AUTH_REQUIRED", 401)
    if (result.status === 404) return error("NOTE_NOT_FOUND", 404)
    return new Response(null, { status: 204, headers })
  } catch {
    return error("NOTE_DELETE_FAILED", 503)
  }
}
