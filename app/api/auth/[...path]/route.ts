import {
  auth,
  authClientIpHeader,
  authOrigin,
  getAuthClientIp,
  getVerifiedSession,
  privateHeaders,
  readJsonBody,
  revokeSession,
} from "@/lib/server/auth"

export const runtime = "nodejs"

function error(status: number, code: string) {
  return Response.json({ code }, { status, headers: privateHeaders() })
}

function forwardedHeaders(request: Request) {
  const clientIp = getAuthClientIp(request.headers)
  if (!clientIp) return null
  const headers = new Headers()
  headers.set(authClientIpHeader, clientIp)
  for (const name of ["cookie", "origin", "content-type"]) {
    const value = request.headers.get(name)
    if (value !== null) headers.set(name, value)
  }
  return headers
}

function oauthFailure() {
  const headers = privateHeaders()
  headers.set("Location", new URL("/?error=oauth", authOrigin).href)
  return new Response(null, { status: 302, headers })
}

export async function POST(request: Request) {
  const { pathname } = new URL(request.url)
  const linking = pathname === "/api/auth/link-social"
  const signingOut = pathname === "/api/auth/sign-out"
  if (!linking && !signingOut && pathname !== "/api/auth/sign-in/social") {
    return error(404, "INVALID_INPUT")
  }
  if (request.headers.get("origin") !== authOrigin) {
    return error(403, "INVALID_INPUT")
  }
  const parsed = await readJsonBody(request, 4096)
  if (parsed.status !== 200) return error(parsed.status, "INVALID_INPUT")
  if (
    !parsed.value ||
    typeof parsed.value !== "object" ||
    Array.isArray(parsed.value)
  ) {
    return error(400, "INVALID_INPUT")
  }

  if (pathname === "/api/auth/sign-in/social") {
    // Temporary proxy diagnostics; remove after checking Timeweb headers.
    console.info(
      "PROXY_HEADERS",
      JSON.stringify({
        names: [...request.headers.keys()].sort(),
        realIp: request.headers.get("x-real-ip"),
        forwardedFor: request.headers.get("x-forwarded-for"),
        forwarded: request.headers.get("forwarded"),
      })
    )
  }

  try {
    if (signingOut || linking) {
      const { identity } = await getVerifiedSession(request.headers)
      if (!identity) return error(401, "AUTH_REQUIRED")
      if (request.headers.get("X-Session-View") !== identity.sessionView) {
        return error(409, "SESSION_CHANGED")
      }
      if (signingOut) {
        await revokeSession(identity.userId, identity.sessionId)
        // An older response must not clear a newer sign-in cookie.
        return Response.json({ ok: true }, { headers: privateHeaders() })
      }
    }
    const forwarded = forwardedHeaders(request)
    if (!forwarded) return error(503, "AUTH_UNAVAILABLE")
    const response = await auth.handler(
      new Request(new URL(pathname, authOrigin), {
        method: "POST",
        headers: forwarded,
        body: JSON.stringify({
          provider: "yandex",
          callbackURL: new URL(linking ? "/profile" : "/", authOrigin).href,
          errorCallbackURL: new URL("/?error=oauth", authOrigin).href,
          disableRedirect: true,
        }),
      })
    )
    if (!response.ok)
      return error(response.status === 429 ? 429 : 503, "AUTH_UNAVAILABLE")
    const result: { url?: unknown } = await response.json()
    if (typeof result.url !== "string") return error(503, "AUTH_UNAVAILABLE")
    return Response.json(
      { url: result.url },
      { headers: privateHeaders(response.headers) }
    )
  } catch {
    return error(503, "AUTH_UNAVAILABLE")
  }
}

export async function GET(request: Request) {
  const url = new URL(request.url)
  if (
    url.pathname !== "/api/auth/get-session" &&
    url.pathname !== "/api/auth/callback/yandex"
  ) {
    return error(404, "INVALID_INPUT")
  }
  try {
    if (url.pathname === "/api/auth/get-session") {
      const { identity } = await getVerifiedSession(request.headers)
      return Response.json(
        identity
          ? { signedIn: true, sessionView: identity.sessionView }
          : { signedIn: false },
        { headers: privateHeaders() }
      )
    }
    const forwarded = forwardedHeaders(request)
    if (!forwarded) return oauthFailure()
    const callback = new URL(url.pathname + url.search, authOrigin)
    const response = await auth.handler(
      new Request(callback, { headers: forwarded })
    )
    if (response.status < 300 || response.status >= 400) return oauthFailure()
    const headers = privateHeaders(response.headers)
    const location = response.headers.get("Location")
    const destination = location ? new URL(location, authOrigin) : null
    if (!destination || destination.origin !== authOrigin) return oauthFailure()
    headers.set("Location", destination.href)
    return new Response(null, { status: response.status, headers })
  } catch {
    return url.pathname === "/api/auth/callback/yandex"
      ? oauthFailure()
      : error(503, "AUTH_UNAVAILABLE")
  }
}
