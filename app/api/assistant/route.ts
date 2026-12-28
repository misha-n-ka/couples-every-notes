import { questionLimit, type AssistantContinuation } from "@/lib/assistant"
import { GatewayError } from "@/lib/server/ai-gateway"
import { dialogVersion, writeDialog } from "@/lib/server/assistant-history"
import { askAssistant, signHistory } from "@/lib/server/assistant"
import {
  authOrigin,
  getVerifiedSession,
  privateHeaders,
  readJsonBody,
} from "@/lib/server/auth"

export const runtime = "nodejs"

function validContinuation(value: unknown): value is AssistantContinuation {
  return Boolean(
    value &&
    typeof value === "object" &&
    Object.keys(value).length === 2 &&
    "signature" in value &&
    typeof value.signature === "string" &&
    "turns" in value &&
    Array.isArray(value.turns) &&
    value.turns.every(
      (turn) =>
        turn &&
        typeof turn === "object" &&
        Object.keys(turn).length === 2 &&
        typeof turn.question === "string" &&
        typeof turn.answer === "string"
    ) &&
    Buffer.byteLength(JSON.stringify(value)) <= 8192
  )
}

export async function POST(request: Request) {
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
    if (parsed.status !== 200) return error("INVALID_INPUT", parsed.status)
    const { value } = parsed
    if (
      !value ||
      typeof value !== "object" ||
      Object.keys(value).some(
        (key) => !["question", "timeZone", "continuation"].includes(key)
      ) ||
      !("question" in value) ||
      typeof value.question !== "string"
    )
      return error("INVALID_INPUT", 422)
    const question = value.question.trim()
    if (
      !question ||
      question.length > questionLimit ||
      !question.isWellFormed() ||
      question.includes("\0")
    )
      return error("INVALID_INPUT", 422)

    const zone = "timeZone" in value ? value.timeZone : "Europe/Moscow"
    if (typeof zone !== "string" || !/^[a-z][a-z\d_./+-]{0,63}$/i.test(zone))
      return error("INVALID_TIME_ZONE", 422)
    let timeZone: string
    try {
      timeZone = new Intl.DateTimeFormat("en", {
        timeZone: zone,
      }).resolvedOptions().timeZone
    } catch {
      return error("INVALID_TIME_ZONE", 422)
    }

    const continuation =
      "continuation" in value ? value.continuation : undefined
    if (continuation !== undefined && !validContinuation(continuation))
      return error("INVALID_INPUT", 422)
    const version = await dialogVersion(identity)
    if (!version) return error("AUTH_REQUIRED", 401)
    const expected = request.headers.get("X-Dialog-Version")
    if (expected && expected !== version) return error("DIALOG_CHANGED", 409)
    const result = await askAssistant(
      identity,
      request.headers,
      version,
      { question, timeZone, continuation },
      request.signal
    )
    if (result.status === 200) {
      if (request.signal.aborted) return error("ASSISTANT_UNAVAILABLE", 503)
      const saved = await writeDialog(identity, version, {
        question,
        result: result.body,
        contextId: result.contextId,
      })
      if (saved.status === 429) {
        headers.set("Retry-After", "60")
        return error("ASSISTANT_RATE_LIMITED", 429)
      }
      if (saved.status === 401) return error("AUTH_REQUIRED", 401)
      if (saved.status === 409) return error("DIALOG_CHANGED", 409)
      headers.set("X-Dialog-Version", saved.version)
      const next = result.body.continuation
      if (next)
        next.signature = signHistory(
          identity,
          result.contextId,
          saved.version,
          timeZone,
          next.turns
        )
      headers.set("X-Assistant-Context", result.contextId)
      return Response.json(result.body, { headers })
    }
    if (result.status === 409 && "contextId" in result)
      headers.set("X-Assistant-Context", result.contextId)
    if (result.status === 409) headers.set("X-Session-View", result.sessionView)
    if (result.status === 429) headers.set("Retry-After", "60")
    return error(result.code, result.status)
  } catch (failure) {
    return error(
      "ASSISTANT_UNAVAILABLE",
      failure instanceof GatewayError ? failure.status : 503
    )
  }
}
