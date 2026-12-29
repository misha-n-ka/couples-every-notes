import {
  authOrigin,
  getVerifiedSession,
  privateHeaders,
  readJsonBody,
} from "@/lib/server/auth"
import {
  acceptPairInvitation,
  createPairInvitation,
  leavePair,
  previewPairInvitation,
} from "@/lib/server/pair"

export const runtime = "nodejs"

export async function POST(
  request: Request,
  { params }: { params: Promise<{ action: string }> }
) {
  const headers = privateHeaders()
  const error = (status: number, code: string) =>
    Response.json({ code }, { status, headers })
  const { action } = await params
  if (
    action !== "invite" &&
    action !== "accept" &&
    action !== "preview" &&
    action !== "leave"
  )
    return error(404, "NOT_FOUND")
  if (request.headers.get("Origin") !== authOrigin)
    return error(403, "INVALID_ORIGIN")

  const parsed = await readJsonBody(request, 1024)
  if (parsed.status !== 200) return error(parsed.status, "INVALID_INPUT")
  if (
    !parsed.value ||
    typeof parsed.value !== "object" ||
    Array.isArray(parsed.value) ||
    Object.keys(parsed.value).length !== (action === "invite" ? 0 : 1)
  ) {
    return error(422, "INVALID_INPUT")
  }

  try {
    const { identity } = await getVerifiedSession(request.headers)
    if (!identity) return error(401, "AUTH_REQUIRED")
    headers.set("X-Session-View", identity.sessionView)
    if (request.headers.get("X-Session-View") !== identity.sessionView)
      return error(409, "SESSION_CHANGED")

    if (action === "invite") {
      const result = await createPairInvitation(identity)
      if (result.status !== 200) return error(result.status, result.code)
      const link = new URL("/pair/accept", authOrigin)
      link.hash = "/" + result.token
      return Response.json({ link: link.href }, { headers })
    }

    if (action === "leave") {
      const pairId = "pairId" in parsed.value ? parsed.value.pairId : undefined
      if (
        typeof pairId !== "string" ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu.test(
          pairId
        )
      )
        return error(422, "INVALID_INPUT")
      const result = await leavePair(identity, pairId)
      if (result.status !== 200) return error(result.status, result.code)
      return Response.json({ ok: true }, { headers })
    }

    const token = "token" in parsed.value ? parsed.value.token : undefined
    if (typeof token !== "string" || !/^[a-f\d]{64}$/u.test(token))
      return error(404, "INVITE_UNAVAILABLE")
    if (action === "preview") {
      const result = await previewPairInvitation(identity, token)
      if (result.status !== 200) return error(result.status, result.code)
      return Response.json(
        {
          inviterName: result.inviterName,
          recipientName: result.recipientName,
        },
        { headers }
      )
    }
    const result = await acceptPairInvitation(identity, token)
    if (result.status !== 200) return error(result.status, result.code)
    return Response.json({ ok: true }, { headers })
  } catch {
    return error(503, "SERVICE_UNAVAILABLE")
  }
}
