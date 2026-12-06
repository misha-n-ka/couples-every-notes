import { and, eq, gt, sql } from "drizzle-orm"

import { normalizeDisplayName } from "@/lib/display-name"
import {
  authOrigin,
  db,
  getVerifiedSession,
  privateHeaders,
  readJsonBody,
} from "@/lib/server/auth"
import { session, user } from "@/lib/server/schema"

export const runtime = "nodejs"

export async function GET(request: Request) {
  const headers = privateHeaders()
  try {
    const { identity } = await getVerifiedSession(request.headers)
    if (!identity)
      return Response.json({ code: "AUTH_REQUIRED" }, { status: 401, headers })

    headers.set("X-Session-View", identity.sessionView)
    const [profile] = await db
      .select({ name: user.name })
      .from(user)
      .where(eq(user.id, identity.userId))
      .limit(1)
    if (!profile)
      return Response.json({ code: "AUTH_REQUIRED" }, { status: 401, headers })

    return Response.json(profile, { headers })
  } catch {
    return Response.json(
      { code: "PROFILE_UNAVAILABLE" },
      { status: 503, headers }
    )
  }
}

export async function PATCH(request: Request) {
  const headers = privateHeaders()
  if (request.headers.get("origin") !== authOrigin)
    return Response.json({ code: "INVALID_ORIGIN" }, { status: 403, headers })

  const body = await readJsonBody(request, 2048)
  if (body.status !== 200)
    return Response.json(
      { code: "INVALID_INPUT" },
      { status: body.status, headers }
    )

  const value = body.value
  const name =
    value &&
    typeof value === "object" &&
    "name" in value &&
    Object.keys(value).length === 1
      ? normalizeDisplayName(value.name)
      : null
  if (!name)
    return Response.json({ code: "INVALID_INPUT" }, { status: 422, headers })

  try {
    const { identity } = await getVerifiedSession(request.headers)
    if (!identity)
      return Response.json({ code: "AUTH_REQUIRED" }, { status: 401, headers })

    headers.set("X-Session-View", identity.sessionView)
    if (request.headers.get("X-Session-View") !== identity.sessionView)
      return Response.json(
        { code: "SESSION_CHANGED" },
        { status: 409, headers }
      )

    const profile = await db.transaction(async (tx) => {
      const [activeSession] = await tx
        .select({ id: session.id })
        .from(session)
        .where(
          and(
            eq(session.id, identity.sessionId),
            eq(session.userId, identity.userId),
            gt(session.expiresAt, sql`clock_timestamp()`)
          )
        )
        .for("key share")
      if (!activeSession) return

      const [updated] = await tx
        .update(user)
        .set({ name, updatedAt: new Date() })
        .where(eq(user.id, identity.userId))
        .returning({ name: user.name })
      return updated
    })
    if (!profile)
      return Response.json({ code: "AUTH_REQUIRED" }, { status: 401, headers })

    return Response.json(profile, { headers })
  } catch {
    return Response.json(
      { code: "PROFILE_UNAVAILABLE" },
      { status: 503, headers }
    )
  }
}
