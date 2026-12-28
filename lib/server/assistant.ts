import "server-only"

import { isDeepStrictEqual } from "node:util"
import { and, eq, lt, or, sql } from "drizzle-orm"

import type { AssistantResponse } from "@/lib/assistant"
import { isGatewayConfigured, requestCompletion } from "./ai-gateway"
import { db, getVerifiedSession } from "./auth"
import { listAssistantNotes } from "./notes"
import { aiSettings } from "./schema"

type Identity = NonNullable<
  Awaited<ReturnType<typeof getVerifiedSession>>["identity"]
>

async function reserveQuestion(userId: string) {
  // Условие и счётчик меняются одним UPDATE даже при одновременных запросах.
  const reset = sql`(${aiSettings.windowStartedAt} is null or ${aiSettings.windowStartedAt} <= statement_timestamp() - interval '60 seconds')`
  const [reserved] = await db
    .update(aiSettings)
    .set({
      windowStartedAt: sql`case when ${reset} then statement_timestamp() else ${aiSettings.windowStartedAt} end`,
      requestCount: sql`case when ${reset} then 1 else ${aiSettings.requestCount} + 1 end`,
    })
    .where(
      and(
        eq(aiSettings.userId, userId),
        or(reset, lt(aiSettings.requestCount, 6))
      )
    )
    .returning({ requestCount: aiSettings.requestCount })
  return Boolean(reserved)
}

export async function askAssistant(
  identity: Identity,
  headers: Headers,
  question: string
) {
  const notes = await listAssistantNotes(identity.userId)
  if (notes.length === 0 || notes.length > 1000) {
    return {
      status: 200,
      body: {
        answer: "",
        sources: [],
        partial: notes.length > 1000,
        empty: notes.length === 0,
      },
    } as const
  }
  if (!isGatewayConfigured())
    return { status: 503, code: "ASSISTANT_UNAVAILABLE" } as const
  if (!(await reserveQuestion(identity.userId)))
    return { status: 429, code: "ASSISTANT_RATE_LIMITED" } as const

  async function checkContext() {
    const current = await getVerifiedSession(headers)
    if (!current.identity)
      return { status: 401, code: "AUTH_REQUIRED" } as const
    if (current.identity.sessionView !== identity.sessionView)
      return {
        status: 409,
        code: "SESSION_CHANGED",
        sessionView: current.identity.sessionView,
      } as const
    const latest = await listAssistantNotes(identity.userId)
    if (!isDeepStrictEqual(notes, latest))
      return {
        status: 409,
        code: "CONTEXT_CHANGED",
        sessionView: identity.sessionView,
      } as const
  }

  const before = await checkContext()
  if (before) return before
  const result = await requestCompletion(question, notes)
  const after = await checkContext()
  if (after) return after

  const body: AssistantResponse = {
    ...result,
    sources: result.sources.map((number) => {
      const { id, title } = notes[number - 1]
      return { id, title }
    }),
  }
  return { status: 200, body } as const
}
