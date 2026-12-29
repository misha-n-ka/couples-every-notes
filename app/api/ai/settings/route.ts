import { and, eq, gt, sql } from "drizzle-orm"

import {
  aiCategories,
  type AiCategory,
  type AiSettings,
} from "@/lib/ai-settings"
import { eraseDialogs } from "@/lib/server/assistant-history"
import {
  authOrigin,
  db,
  getVerifiedSession,
  privateHeaders,
  readJsonBody,
} from "@/lib/server/auth"
import { lockAccounts } from "@/lib/server/pair"
import { aiSettings, session, pairMembers, profiles } from "@/lib/server/schema"

export const runtime = "nodejs"

const fields = {
  privateNotes: aiSettings.privateNotes,
  privateEvents: aiSettings.privateEvents,
  sharedNotes: aiSettings.sharedNotes,
  sharedEvents: aiSettings.sharedEvents,
}

const disabled: AiSettings = {
  privateNotes: false,
  privateEvents: false,
  sharedNotes: false,
  sharedEvents: false,
}

function error(code: string, status: number, headers = privateHeaders()) {
  return Response.json({ code }, { status, headers })
}

export async function GET(request: Request) {
  const headers = privateHeaders()
  try {
    const { identity } = await getVerifiedSession(request.headers)
    if (!identity) return error("AUTH_REQUIRED", 401)

    headers.set("X-Session-View", identity.sessionView)
    const [membership] = await db
      .select({ id: pairMembers.pairId })
      .from(pairMembers)
      .innerJoin(profiles, eq(profiles.id, pairMembers.profileId))
      .where(eq(profiles.authUserId, identity.userId))
    headers.set("X-Pair-Id", membership?.id ?? "none")
    const [settings] = await db
      .select(fields)
      .from(aiSettings)
      .where(eq(aiSettings.userId, identity.userId))
    return Response.json(settings ?? disabled, { headers })
  } catch {
    return error("AI_SETTINGS_UNAVAILABLE", 503, headers)
  }
}

export async function PATCH(request: Request) {
  if (request.headers.get("origin") !== authOrigin)
    return error("INVALID_ORIGIN", 403)

  const body = await readJsonBody(request, 2048)
  if (body.status !== 200) return error("INVALID_INPUT", body.status)

  const { value } = body
  if (!value || typeof value !== "object" || Array.isArray(value))
    return error("INVALID_INPUT", 422)
  const entries = Object.entries(value)
  if (entries.length !== 1) return error("INVALID_INPUT", 422)
  const [category, enabled] = entries[0]
  if (
    !aiCategories.some((key) => key === category) ||
    typeof enabled !== "boolean"
  )
    return error("INVALID_INPUT", 422)

  const headers = privateHeaders()
  try {
    const { identity } = await getVerifiedSession(request.headers)
    if (!identity) return error("AUTH_REQUIRED", 401)

    headers.set("X-Session-View", identity.sessionView)
    if (request.headers.get("X-Session-View") !== identity.sessionView)
      return error("SESSION_CHANGED", 409, headers)

    const settings = await db.transaction(async (tx) => {
      const [active] = await tx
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
      if (!active || !(await lockAccounts(tx, [identity.userId]))) return
      if (category === "sharedNotes" || category === "sharedEvents") {
        const [membership] = await tx
          .select({ id: pairMembers.pairId })
          .from(pairMembers)
          .innerJoin(profiles, eq(profiles.id, pairMembers.profileId))
          .where(eq(profiles.authUserId, identity.userId))
        if (
          (request.headers.get("X-Pair-Id") ?? "none") !==
          (membership?.id ?? "none")
        )
          return "PAIR_CHANGED" as const
      }

      const change = { [category]: enabled }
      const field = fields[category as AiCategory]
      const [saved] = enabled
        ? await tx
            .insert(aiSettings)
            .values({ userId: identity.userId, ...change })
            .onConflictDoUpdate({
              target: aiSettings.userId,
              setWhere: eq(field, false),
              set: change,
            })
            .returning(fields)
        : await tx
            .update(aiSettings)
            .set({
              ...change,
              accessRevision: sql`${aiSettings.accessRevision} + 1`,
            })
            .where(and(eq(aiSettings.userId, identity.userId), eq(field, true)))
            .returning(fields)
      if (!saved) {
        const [current] = await tx
          .select(fields)
          .from(aiSettings)
          .where(eq(aiSettings.userId, identity.userId))
        return current ?? disabled
      }
      await eraseDialogs(tx, [identity.userId])
      return saved
    })
    if (settings === "PAIR_CHANGED") return error("PAIR_CHANGED", 409, headers)
    if (!settings) return error("AUTH_REQUIRED", 401)
    return Response.json(settings, { headers })
  } catch {
    return error("AI_SETTINGS_UNAVAILABLE", 503, headers)
  }
}
