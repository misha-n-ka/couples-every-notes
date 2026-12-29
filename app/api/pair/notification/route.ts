import { and, eq, sql } from "drizzle-orm"
import {
  authOrigin,
  db,
  getVerifiedSession,
  privateHeaders,
  readJsonBody,
} from "@/lib/server/auth"
import { pairCloseNotifications as notices } from "@/lib/server/schema"

export async function POST(request: Request) {
  const headers = privateHeaders()
  const finish = (status: number) => new Response(null, { status, headers })
  if (request.headers.get("origin") !== authOrigin) return finish(403)
  const body = await readJsonBody(request, 256)
  if (body.status !== 200) return finish(body.status)
  const data = body.value
  if (!data || typeof data !== "object" || Array.isArray(data))
    return finish(422)
  try {
    const { identity } = await getVerifiedSession(request.headers)
    if (!identity) return finish(401)
    headers.set("X-Session-View", identity.sessionView)
    if (request.headers.get("X-Session-View") !== identity.sessionView)
      return finish(409)
    if ("seen" in data) {
      if (
        Object.keys(data).length !== 1 ||
        typeof data.seen !== "string" ||
        !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(data.seen)
      )
        return finish(422)
      await db
        .delete(notices)
        .where(
          and(eq(notices.userId, identity.userId), eq(notices.id, data.seen))
        )
      return finish(204)
    }
    if (Object.keys(data).length) return finish(422)
    // Резервируем показ одной вкладке. Потерянный ответ не удаляет уведомление.
    const [notice] = await db
      .update(notices)
      .set({ reservedUntil: sql`clock_timestamp()+interval '30 seconds'` })
      .where(
        sql`${notices.id} = (
 SELECT id FROM pair_close_notification WHERE user_id=${identity.userId}
 ORDER BY created_at,id LIMIT 1 FOR UPDATE
 ) AND (${notices.reservedUntil} IS NULL OR ${notices.reservedUntil} < clock_timestamp())`
      )
      .returning({ id: notices.id })
    return notice ? Response.json(notice, { headers }) : finish(204)
  } catch {
    return finish(503)
  }
}
