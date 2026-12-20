import {
  authOrigin,
  getVerifiedSession,
  privateHeaders,
  readJsonBody,
  scheduleAccountMail,
} from "@/lib/server/auth"
import {
  acceptPairInvitation,
  confirmPairOwner,
  createPairInvitation,
  requestOwnerConfirmation,
} from "@/lib/server/pair"

export const runtime = "nodejs"

export async function POST(
  request: Request,
  { params }: { params: Promise<{ action: string }> }
) {
  const headers = privateHeaders()
  const { action } = await params
  if (
    !["invite", "accept", "request-owner", "confirm-owner"].includes(action)
  ) {
    return Response.json({ code: "NOT_FOUND" }, { status: 404, headers })
  }
  if (request.headers.get("Origin") !== authOrigin) {
    return Response.json({ code: "INVALID_ORIGIN" }, { status: 403, headers })
  }

  const parsed = await readJsonBody(request, 1024)
  if (parsed.status !== 200) {
    return Response.json(
      { code: "INVALID_INPUT" },
      { status: parsed.status, headers }
    )
  }
  if (
    !parsed.value ||
    typeof parsed.value !== "object" ||
    Array.isArray(parsed.value)
  ) {
    return Response.json({ code: "INVALID_INPUT" }, { status: 422, headers })
  }

  const payload = parsed.value as Record<string, unknown>
  const ownerRequest = action === "request-owner"
  const value = ownerRequest
    ? ""
    : action === "invite"
      ? payload.email
      : payload.token
  if (
    typeof value !== "string" ||
    Object.keys(payload).length !== (ownerRequest ? 0 : 1)
  ) {
    return Response.json({ code: "INVALID_INPUT" }, { status: 422, headers })
  }

  const email = action === "invite" ? value.trim().toLowerCase() : ""
  if (
    action === "invite" &&
    (email.length > 254 ||
      !email.isWellFormed() ||
      email.includes("\0") ||
      !/^[^\s@,;:<>()[\]"\\]+@[^\s@,;:<>()[\]"\\]+\.[^\s@,;:<>()[\]"\\]+$/u.test(
        email
      ))
  ) {
    return Response.json({ code: "INVALID_EMAIL" }, { status: 422, headers })
  }
  if (
    (action === "accept" || action === "confirm-owner") &&
    !/^[a-f\d]{64}$/u.test(value)
  ) {
    return Response.json(
      { code: "INVITE_UNAVAILABLE" },
      { status: 404, headers }
    )
  }

  try {
    const { identity } = await getVerifiedSession(request.headers)
    if (!identity) {
      return Response.json({ code: "AUTH_REQUIRED" }, { status: 401, headers })
    }
    headers.set("X-Session-View", identity.sessionView)
    if (request.headers.get("X-Session-View") !== identity.sessionView) {
      return Response.json(
        { code: "SESSION_CHANGED" },
        { status: 409, headers }
      )
    }

    if (action === "request-owner") {
      const result = await requestOwnerConfirmation(identity)
      if (result.status !== 200)
        return Response.json(
          { code: result.code },
          { status: result.status, headers }
        )
      const link = new URL("/pair/accept", authOrigin)
      link.hash = `owner=${result.token}`
      scheduleAccountMail(
        result.email,
        "Подтверждение владельца Couples Dashboard",
        `Подтвердите адрес владельца. Ссылка действует 24 часа.\n\n${link.href}`
      )
      return Response.json({ ok: true }, { headers })
    }

    if (action === "confirm-owner" || action === "accept") {
      const result =
        action === "confirm-owner"
          ? await confirmPairOwner(identity, value)
          : await acceptPairInvitation(identity, value)
      if (result.status !== 200) {
        return Response.json(
          { code: result.code },
          { status: result.status, headers }
        )
      }
      return Response.json({ ok: true }, { headers })
    }

    const result = await createPairInvitation(identity, email)
    if (result.status !== 200) {
      return Response.json(
        { code: result.code },
        { status: result.status, headers }
      )
    }

    const link = new URL("/pair/accept", authOrigin)
    link.hash = new URLSearchParams({ token: result.token }).toString()
    scheduleAccountMail(
      email,
      "Приглашение в Couples Dashboard",
      `Вас пригласили в общее пространство. Ссылка действует 24 часа.\n\n${link.href}`
    )
    return Response.json({ ok: true }, { headers })
  } catch {
    return Response.json(
      { code: "SERVICE_UNAVAILABLE" },
      { status: 503, headers }
    )
  }
}
