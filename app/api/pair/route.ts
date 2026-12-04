import { getVerifiedSession, privateHeaders } from "@/lib/server/auth"
import { getPairStatus } from "@/lib/server/pair"

export const runtime = "nodejs"

export async function GET(request: Request) {
  const headers = privateHeaders()
  try {
    const { identity } = await getVerifiedSession(request.headers)
    if (!identity) {
      return Response.json({ code: "AUTH_REQUIRED" }, { status: 401, headers })
    }

    headers.set("X-Session-View", identity.sessionView)
    return Response.json(await getPairStatus(identity.userId), { headers })
  } catch {
    return Response.json(
      { code: "SERVICE_UNAVAILABLE" },
      { status: 503, headers }
    )
  }
}
