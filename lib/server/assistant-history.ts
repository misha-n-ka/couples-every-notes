import "server-only"

import { and, desc, eq, gt, inArray, lte, sql } from "drizzle-orm"

import type { AssistantResponse } from "@/lib/assistant"
import { db, type getVerifiedSession } from "./auth"
import { assistantMessages as messages, session, user } from "./schema"

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0]
type Identity = NonNullable<
  Awaited<ReturnType<typeof getVerifiedSession>>["identity"]
>

export async function dialogVersion(identity: Identity) {
  const [row] = await db
    .select({ version: user.assistantVersion })
    .from(user)
    .innerJoin(session, eq(session.userId, user.id))
    .where(
      and(
        eq(user.id, identity.userId),
        eq(session.id, identity.sessionId),
        gt(session.expiresAt, sql`clock_timestamp()`)
      )
    )
  return row?.version
}

export async function eraseDialogs(tx: Transaction, owners: string[]) {
  if (!owners.length) return
  await tx
    .update(user)
    .set({ assistantVersion: sql`gen_random_uuid()` })
    .where(inArray(user.id, owners))
  await tx.delete(messages).where(inArray(messages.userId, owners))
}

export async function writeDialog(
  identity: Identity,
  version: string,
  entry: {
    question: string
    result: AssistantResponse
    contextId: string
  } | null
) {
  return db.transaction(async (tx) => {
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
    if (!active) return { status: 401 } as const
    // Ответы без вызова модели обходят её квоту, но теперь тоже занимают место.
    if (entry && !entry.result.continuation) {
      const [sixth] = await tx
        .select({
          recent: sql<boolean>`${messages.createdAt} > clock_timestamp() - interval '1 minute'`,
        })
        .from(messages)
        .where(eq(messages.userId, identity.userId))
        .orderBy(desc(messages.id))
        .offset(5)
        .limit(1)
      if (sixth?.recent) return { status: 429 } as const
    }
    // Не даём запоздалому ответу восстановить удалённый или уже изменённый диалог.
    const [updated] = await tx
      .update(user)
      .set({ assistantVersion: sql`gen_random_uuid()` })
      .where(
        and(eq(user.id, identity.userId), eq(user.assistantVersion, version))
      )
      .returning({ version: user.assistantVersion })
    if (!updated) return { status: 409 } as const
    if (entry) {
      const { continuation, ...result } = entry.result
      await tx.insert(messages).values({
        userId: identity.userId,
        question: entry.question,
        contextId: entry.contextId,
        result: { ...result, turnCount: continuation?.turns.length ?? 0 },
      })
    } else {
      await tx.delete(messages).where(eq(messages.userId, identity.userId))
    }
    return { status: 200, version: updated.version } as const
  })
}

export async function readDialogPage(userId: string, before?: bigint) {
  return db
    .select({
      id: messages.id,
      question: messages.question,
      result: messages.result,
      contextId: messages.contextId,
    })
    .from(messages)
    .where(
      and(
        eq(messages.userId, userId),
        before === undefined ? undefined : lte(messages.id, before)
      )
    )
    .orderBy(desc(messages.id))
    .limit(before ? 32 : 31)
}
