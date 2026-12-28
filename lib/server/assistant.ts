import "server-only"

import { createHash, timingSafeEqual } from "node:crypto"
import { isDeepStrictEqual } from "node:util"
import { and, eq, lt, or, sql } from "drizzle-orm"

import { dialogVersion } from "@/lib/server/assistant-history"
import {
  sameAssistantAccess,
  type AssistantRequest,
  type AssistantResponse,
  type AssistantTurn,
} from "@/lib/assistant"
import {
  eventsInPeriod,
  findOverlaps,
  resolvePeriod,
  type PeriodEvent,
  type PeriodNote,
} from "@/lib/assistant-period"
import {
  gatewayModel,
  GatewayError,
  requestCompletion,
  requestIntent,
} from "./ai-gateway"
import { db, getVerifiedSession, signAssistantContext } from "./auth"
import { getAssistantSnapshot } from "./notes"
import { aiSettings } from "./schema"

type Identity = NonNullable<
  Awaited<ReturnType<typeof getVerifiedSession>>["identity"]
>

export function assistantContextId(
  identity: Identity,
  snapshot: Awaited<ReturnType<typeof getAssistantSnapshot>>
) {
  // История переживает смену ключа подписи, а продолжение диалога сбрасывается.
  const access = createHash("sha256")
    .update(JSON.stringify(["access", identity.userId, snapshot.settings]))
    .digest("base64url")
  const content = signAssistantContext(
    JSON.stringify(["dialog", access, gatewayModel(), snapshot.notes])
  )
  return `${access}.${content}`
}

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

type Answer = Pick<
  AssistantResponse,
  "answer" | "sources" | "partial" | "empty"
>

function sources(notes: PeriodNote[]) {
  return notes.map(({ id, title }) => ({ id, title }))
}

function calendarAnswer(
  events: PeriodEvent[],
  conflicts: boolean,
  timeZone: string
): Answer {
  const format = new Intl.DateTimeFormat("ru-RU", {
    timeZone,
    dateStyle: "short",
    timeStyle: "short",
  })
  const matches = conflicts ? findOverlaps(events) : events
  const used = new Map<string, PeriodNote>()
  const lines = matches.slice(0, 50).map((match) => {
    const notes =
      "note" in match ? [match.note] : [match.personal, match.shared]
    for (const note of notes) used.set(note.id, note)
    const when =
      "note" in match && match.note.schedule?.kind === "all-day"
        ? match.note.schedule.date + ", весь день"
        : format.formatRange(match.start, match.end)
    return `${when} — ${notes.map((note) => note.title).join(" и ")}`
  })
  return {
    answer:
      lines.join("\n") ||
      (conflicts
        ? "Пересечений личных и общих событий за этот период нет."
        : "За этот период доступных событий нет."),
    sources: sources([...used.values()]),
    partial: matches.length > 50,
    empty: false,
  }
}

function continuationFor(
  turns: AssistantTurn[],
  sign: (turns: AssistantTurn[]) => string
) {
  // История передаётся как JSON внутри строки сообщения шлюза.
  const signature = "x".repeat(43)
  const window = turns.slice(-30)
  while (
    Buffer.byteLength(
      JSON.stringify(JSON.stringify({ turns: window, signature }))
    ) > 8192
  )
    window.shift()
  return {
    continuation: { turns: window, signature: sign(window) },
    historyTruncated: window.length < turns.length,
  }
}

export function signHistory(
  identity: Identity,
  contextId: string,
  version: string,
  timeZone: string,
  turns: AssistantTurn[]
) {
  return signAssistantContext(
    JSON.stringify([
      identity.userId,
      identity.sessionId,
      identity.sessionView,
      contextId,
      version,
      timeZone,
      turns,
    ])
  )
}

export async function askAssistant(
  identity: Identity,
  headers: Headers,
  version: string,
  { question, timeZone, continuation }: AssistantRequest & { timeZone: string },
  requestSignal?: AbortSignal
) {
  const snapshot = await getAssistantSnapshot(identity.userId)
  const { notes } = snapshot
  const model = gatewayModel()
  const contextId = assistantContextId(identity, snapshot)
  const previous = headers.get("X-Assistant-Context")
  const changed = {
    status: 409,
    code: "CONTEXT_CHANGED",
    contextId,
    sessionView: identity.sessionView,
  } as const
  const sign = (turns: AssistantTurn[]) =>
    signHistory(identity, contextId, version, timeZone, turns)
  if (previous && previous !== contextId) {
    if (!sameAssistantAccess(previous, contextId)) return changed
    continuation = undefined
  }
  const turns = continuation?.turns ?? []
  if (continuation) {
    if (
      notes.length > 1000 ||
      !model ||
      !/^[\w-]{43}$/.test(continuation.signature) ||
      !timingSafeEqual(
        Buffer.from(continuation.signature),
        Buffer.from(sign(turns))
      )
    )
      return changed
  }
  if (!notes.length || notes.length > 1000) {
    const body: AssistantResponse = {
      answer: "",
      sources: [],
      partial: notes.length > 1000,
      empty: !notes.length,
      timeZone,
      historyTruncated: false,
    }
    return { status: 200, body, contextId } as const
  }
  if (!model) return { status: 503, code: "ASSISTANT_UNAVAILABLE" } as const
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
    const latest = await getAssistantSnapshot(identity.userId)
    const currentVersion = await dialogVersion(identity)
    if (!currentVersion) return { status: 401, code: "AUTH_REQUIRED" } as const
    if (currentVersion !== version)
      return {
        status: 409,
        code: "DIALOG_CHANGED",
        sessionView: identity.sessionView,
      } as const
    if (gatewayModel() !== model || !isDeepStrictEqual(snapshot, latest))
      return { ...changed, contextId: assistantContextId(identity, latest) }
  }

  const before = await checkContext()
  if (before) return before
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 20_000)
  const signal = requestSignal
    ? AbortSignal.any([requestSignal, controller.signal])
    : controller.signal
  try {
    const today = new Intl.DateTimeFormat("sv-SE", { timeZone }).format(
      new Date()
    )
    const intent = await requestIntent(
      model,
      { question, timeZone, today, turns },
      signal
    )
    const period =
      intent.start !== undefined
        ? resolvePeriod(intent.start, intent.end, timeZone)
        : undefined
    let response: Answer
    if (
      intent.intent === "clarify" ||
      (intent.start !== undefined && !period)
    ) {
      response = {
        answer: "Уточните даты начала и окончания периода в пределах 31 дня.",
        sources: [],
        empty: false,
        partial: false,
      }
    } else if (intent.intent === "notes") {
      const unscheduled = notes.filter((note) => note.schedule === null)
      const listed = sources(unscheduled.slice(0, 50))
      response = {
        answer:
          listed.map(({ title }) => `• ${title}`).join("\n") ||
          "Доступных заметок нет.",
        sources: listed,
        partial: unscheduled.length > listed.length,
        empty: false,
      }
    } else {
      const events = period ? eventsInPeriod(notes, period, timeZone) : []
      if (intent.intent === "ideas") {
        const candidates = period ? events.map((event) => event.note) : notes
        if (candidates.length) {
          const between = await checkContext()
          if (between) return between
          if (signal.aborted) throw new GatewayError(504)
          const result = await requestCompletion(
            model,
            question,
            turns,
            candidates,
            signal
          )
          response = {
            ...result,
            sources: sources(
              result.sources.map((number) => candidates[number - 1])
            ),
          }
        } else {
          response = { answer: "", sources: [], empty: true, partial: false }
        }
      } else {
        response = calendarAnswer(events, intent.intent === "overlap", timeZone)
      }
    }
    const after = await checkContext()
    if (after) return after
    if (signal.aborted) throw new GatewayError(504)
    const answer = response.answer || "Совпадений не найдено."
    const body: AssistantResponse = {
      ...response,
      timeZone,
      ...continuationFor([...turns, { question, answer }], sign),
    }
    return { status: 200, body, contextId } as const
  } finally {
    clearTimeout(timeout)
  }
}
