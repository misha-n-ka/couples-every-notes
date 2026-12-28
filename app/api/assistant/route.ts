import { questionLimit } from "@/lib/assistant"
import { GatewayError } from "@/lib/server/ai-gateway"
import { askAssistant } from "@/lib/server/assistant"
import {
  authOrigin,
  getVerifiedSession,
  privateHeaders,
  readJsonBody,
} from "@/lib/server/auth"

export const runtime = "nodejs"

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
      Object.keys(value).length !== 1 ||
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

    const result = await askAssistant(identity, request.headers, question)
    if (result.status === 200) return Response.json(result.body, { headers })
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
