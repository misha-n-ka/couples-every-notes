import { normalizeDisplayName } from "@/lib/display-name"
import {
  auth,
  authClientIpHeader,
  authOrigin,
  getAuthClientIp,
  getVerifiedSession,
  privateHeaders,
  readJsonBody,
  revokeSession,
  withPasswordOperation,
} from "@/lib/server/auth"

export const runtime = "nodejs"

const callbackUrl = new URL("/?account=verified", authOrigin)
const resetCallbackUrl = new URL("/?account=reset", authOrigin)
const requestReset = "/api/auth/request-password-reset"
const reset = "/api/auth/reset-password"
const signOut = "/api/auth/sign-out"
const signIn = "/api/auth/sign-in/email"
const resetTokenPattern = /^[A-Za-z0-9]{24}$/
const postPaths = new Set([
  "/api/auth/sign-up/email",
  signIn,
  signOut,
  "/api/auth/send-verification-email",
  requestReset,
  reset,
])

type ErrorCode =
  | "VERIFY_REQUIRED"
  | "INVALID_CREDENTIALS"
  | "INVALID_INPUT"
  | "INVALID_TOKEN"
  | "INVALID_PASSWORD_LENGTH"
  | "RATE_LIMITED"
  | "AUTH_UNAVAILABLE"
  | "AUTH_REQUIRED"
  | "SESSION_CHANGED"

function error(status: number, code: ErrorCode, source?: Headers) {
  const headers = privateHeaders()
  const retry = source?.get("x-retry-after")
  if (status === 429 && retry && /^\d+$/.test(retry)) {
    headers.set("Retry-After", retry)
  }
  return Response.json({ code }, { status, headers })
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

async function authFailure(response: Response, path: string) {
  if (response.status >= 500) {
    return error(503, "AUTH_UNAVAILABLE", response.headers)
  }
  if (response.status === 429) {
    return error(429, "RATE_LIMITED", response.headers)
  }
  const body: { code?: unknown } | null = await response
    .json()
    .catch(() => null)
  if (path === signIn) {
    if (body?.code === "EMAIL_NOT_VERIFIED") {
      return error(403, "VERIFY_REQUIRED", response.headers)
    }
    if (body?.code === "INVALID_EMAIL_OR_PASSWORD") {
      return error(401, "INVALID_CREDENTIALS", response.headers)
    }
    if (body?.code === "FAILED_TO_CREATE_SESSION") {
      return error(503, "AUTH_UNAVAILABLE", response.headers)
    }
  }
  if (path === reset) {
    if (body?.code === "INVALID_TOKEN" || body?.code === "USER_NOT_FOUND") {
      return error(400, "INVALID_TOKEN", response.headers)
    }
    if (
      body?.code === "PASSWORD_TOO_SHORT" ||
      body?.code === "PASSWORD_TOO_LONG"
    ) {
      return error(400, "INVALID_PASSWORD_LENGTH", response.headers)
    }
  }
  if (
    path === "/api/auth/send-verification-email" &&
    (body?.code === "EMAIL_MISMATCH" || body?.code === "EMAIL_ALREADY_VERIFIED")
  ) {
    return Response.json({ ok: true }, { headers: privateHeaders() })
  }
  return error(400, "INVALID_INPUT", response.headers)
}

export async function POST(request: Request) {
  const { pathname } = new URL(request.url)
  if (!postPaths.has(pathname)) return error(404, "INVALID_INPUT")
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

  const input = parsed.value as Record<string, unknown>
  if (pathname === signOut) {
    try {
      const { identity } = await getVerifiedSession(request.headers)
      if (!identity) return error(401, "AUTH_REQUIRED")
      if (request.headers.get("X-Session-View") !== identity.sessionView) {
        return error(409, "SESSION_CHANGED")
      }
      await revokeSession(identity.userId, identity.sessionId)
      // An older response must not clear a newer sign-in cookie.
      return Response.json({ ok: true }, { headers: privateHeaders() })
    } catch {
      return error(503, "AUTH_UNAVAILABLE")
    }
  }
  const body: Record<string, string> = {}
  if (pathname === reset) {
    if (
      typeof input.token !== "string" ||
      !resetTokenPattern.test(input.token)
    ) {
      return error(400, "INVALID_TOKEN")
    }
    if (typeof input.newPassword !== "string")
      return error(400, "INVALID_INPUT")
    body.token = input.token
    body.newPassword = input.newPassword
  } else {
    if (typeof input.email !== "string") return error(400, "INVALID_INPUT")
    body.email = input.email.trim().toLowerCase()
  }
  if (pathname === "/api/auth/sign-up/email" || pathname === signIn) {
    if (typeof input.password !== "string") return error(400, "INVALID_INPUT")
    body.password = input.password
  }
  if (pathname === "/api/auth/sign-up/email") {
    const name =
      input.name === undefined
        ? "Пользователь"
        : normalizeDisplayName(input.name)
    if (!name) return error(400, "INVALID_INPUT")
    body.name = name
  }
  if (pathname === requestReset) body.redirectTo = resetCallbackUrl.href
  if (
    pathname === "/api/auth/sign-up/email" ||
    pathname === "/api/auth/send-verification-email"
  ) {
    body.callbackURL = callbackUrl.href
  }

  const forwarded = forwardedHeaders(request)
  if (!forwarded) return error(503, "AUTH_UNAVAILABLE")
  try {
    const handle = () =>
      auth.handler(
        new Request(new URL(pathname, authOrigin), {
          method: "POST",
          headers: forwarded,
          body: JSON.stringify(body),
        })
      )
    const credential =
      pathname === signIn
        ? { email: body.email }
        : pathname === reset
          ? { resetToken: body.token }
          : null
    const response = credential
      ? await withPasswordOperation(credential, handle)
      : await handle()
    if (!response.ok) return await authFailure(response, pathname)
    return Response.json(
      { ok: true },
      {
        headers: privateHeaders(
          pathname === signIn ? response.headers : undefined
        ),
      }
    )
  } catch {
    return error(503, "AUTH_UNAVAILABLE")
  }
}

function redirect(destination: URL, status: number) {
  const headers = privateHeaders()
  headers.set("Location", destination.href)
  return new Response(null, { status, headers })
}

export async function GET(request: Request) {
  const url = new URL(request.url)
  try {
    if (url.pathname === "/api/auth/get-session") {
      const { identity } = await getVerifiedSession(request.headers)
      const body = identity
        ? { signedIn: true, sessionView: identity.sessionView }
        : { signedIn: false }
      return Response.json(body, { headers: privateHeaders() })
    }
    const forwarded = forwardedHeaders(request)
    if (!forwarded) return error(503, "AUTH_UNAVAILABLE")
    const resetToken = /^\/api\/auth\/reset-password\/([^/]+)$/.exec(
      url.pathname
    )?.[1]
    if (resetToken) {
      if (!resetTokenPattern.test(resetToken)) {
        const destination = new URL(resetCallbackUrl)
        destination.searchParams.set("error", "INVALID_TOKEN")
        return redirect(destination, 302)
      }
      const forwardedUrl = new URL(url.pathname, authOrigin)
      forwardedUrl.searchParams.set("callbackURL", resetCallbackUrl.href)
      const response = await auth.handler(
        new Request(forwardedUrl, { headers: forwarded })
      )
      if (response.status >= 300 && response.status < 400) {
        const destination = new URL(resetCallbackUrl)
        const location = URL.parse(response.headers.get("location") ?? "")
        if (location?.searchParams.get("token") === resetToken) {
          destination.searchParams.set("token", resetToken)
        } else {
          destination.searchParams.set("error", "INVALID_TOKEN")
        }
        if (location?.href === destination.href) {
          // Next.js serializes the request query into its document payload.
          if (destination.searchParams.has("token")) {
            destination.searchParams.delete("token")
            destination.hash = new URLSearchParams({
              token: resetToken,
            }).toString()
          }
          return redirect(destination, response.status)
        }
        return error(503, "AUTH_UNAVAILABLE", response.headers)
      }
      return await authFailure(response, url.pathname)
    }
    if (url.pathname !== "/api/auth/verify-email")
      return error(404, "INVALID_INPUT")

    const verification = new URL(url.pathname, authOrigin)
    verification.searchParams.set("token", url.searchParams.get("token") ?? "")
    verification.searchParams.set("callbackURL", callbackUrl.href)
    const response = await auth.handler(
      new Request(verification, { headers: forwarded })
    )
    const location = response.headers.get("location")
    const destination = location ? URL.parse(location, authOrigin) : null
    if (
      response.status >= 300 &&
      response.status < 400 &&
      destination?.origin === authOrigin &&
      destination.pathname === "/" &&
      destination.hash === "" &&
      destination.searchParams.get("account") === "verified" &&
      [...destination.searchParams.keys()].every(
        (key) => key === "account" || key === "error"
      )
    ) {
      return redirect(destination, response.status)
    }
    return await authFailure(response, url.pathname)
  } catch {
    return error(503, "AUTH_UNAVAILABLE")
  }
}
