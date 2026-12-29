import "server-only"

import { isDeepStrictEqual } from "node:util"
import {
  and,
  desc,
  eq,
  exists,
  gt,
  inArray,
  isNotNull,
  isNull,
  lte,
  or,
  sql,
} from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"

import type { NotePatch, NoteView, PrivateNoteInput } from "@/lib/private-note"
import { eraseDialogs } from "@/lib/server/assistant-history"
import { db } from "./auth"
import { lockAccounts } from "@/lib/server/pair"
import {
  aiSettings,
  noteCreationRate,
  noteCopyOrigins,
  notes,
  pairs,
  profiles,
  session,
} from "./schema"

const noteFields = {
  revision: notes.revision,
  pairId: notes.pairId,
  id: notes.id,
  title: notes.title,
  description: notes.description,
  link: notes.link,
  visibility: notes.visibility,
  isSecret: notes.isSecret,
  aiAllowed: notes.aiAllowed,
  schedule: notes.schedule,
}

function access(userId: string) {
  const reader = alias(profiles, "reader")
  // Личные заметки автора; секретные скрыты из общих списков, но читаются автором.
  const mine = and(
    eq(profiles.authUserId, userId),
    eq(notes.visibility, "private")
  )
  const pairRead = and(
    eq(notes.isSecret, false),
    eq(notes.visibility, "shared"),
    or(
      eq(notes.authorProfileId, pairs.ownerProfileId),
      eq(notes.authorProfileId, pairs.partnerProfileId)
    ),
    exists(
      db
        .select({ id: reader.id })
        .from(reader)
        .where(
          and(
            eq(reader.authUserId, userId),
            or(
              eq(reader.id, pairs.ownerProfileId),
              eq(reader.id, pairs.partnerProfileId)
            )
          )
        )
    )
  )
  const shared = and(eq(notes.visibility, "shared"), pairRead)
  return { mine, shared, read: or(mine, shared), edit: or(mine, shared) }
}

function readableNotes(
  tx: Transaction,
  canEdit: ReturnType<typeof access>["edit"]
) {
  return tx
    .select({
      note: {
        ...noteFields,
        canEdit: sql<boolean>`coalesce(${canEdit}, false)`,
      },
      // JavaScript Date would truncate the microseconds used by PostgreSQL ordering.
      createdAt: sql<string>`to_char(${notes.createdAt} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`,
    })
    .from(notes)
    .innerJoin(profiles, eq(notes.authorProfileId, profiles.id))
    .leftJoin(pairs, eq(notes.pairId, pairs.id))
}

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0]
type Identity = { userId: string; sessionId: string }

async function setNoteAccess(tx: Transaction, userId: string) {
  // Both settings expire before this connection returns to the pool.
  await tx.execute(sql`set local role couples_notes_rls`)
  await tx.execute(
    sql`select set_config('couples.auth_user_id', ${userId}, true)`
  )
}

export function listNotes(
  userId: string,
  view: NoteView,
  before?: { createdAt: string; id: string }
) {
  const accessRules = access(userId)
  const filter = {
    mine: and(accessRules.mine, eq(notes.isSecret, false)),
    secret: and(accessRules.mine, eq(notes.isSecret, true)),
    shared: accessRules.shared,
    home: and(accessRules.read, eq(notes.isSecret, false)),
    events: and(
      accessRules.read,
      eq(notes.isSecret, false),
      isNotNull(notes.schedule)
    ),
  }[view]
  return db.transaction(async (tx) => {
    await setNoteAccess(tx, userId)
    return readableNotes(tx, accessRules.edit)
      .where(
        and(
          filter,
          before
            ? sql`(${notes.createdAt},${notes.id}) < (${before.createdAt}::timestamptz, ${before.id}::uuid)`
            : undefined
        )
      )
      .orderBy(desc(notes.createdAt), desc(notes.id))
      .limit(1001)
  })
}

export async function listAssistantNotes(userId: string) {
  return (await getAssistantSnapshot(userId)).notes
}

export function getAssistantSnapshot(userId: string) {
  return db.transaction(
    async (tx) => {
      const [settings] = await tx
        .select({
          accessRevision: aiSettings.accessRevision,
          privateNotes: aiSettings.privateNotes,
          privateEvents: aiSettings.privateEvents,
          sharedNotes: aiSettings.sharedNotes,
          sharedEvents: aiSettings.sharedEvents,
        })
        .from(aiSettings)
        .where(eq(aiSettings.userId, userId))
      if (!settings) return { settings: null, notes: [] }

      const personal = eq(notes.visibility, "private")
      const shared = eq(notes.visibility, "shared")
      const allowed = or(
        settings.privateNotes
          ? and(personal, isNull(notes.schedule))
          : undefined,
        settings.privateEvents
          ? and(personal, isNotNull(notes.schedule))
          : undefined,
        settings.sharedNotes ? and(shared, isNull(notes.schedule)) : undefined,
        settings.sharedEvents
          ? and(shared, isNotNull(notes.schedule))
          : undefined
      )
      if (!allowed) return { settings, notes: [] }

      await setNoteAccess(tx, userId)
      const rows = await tx
        .select({
          id: notes.id,
          title: notes.title,
          description: notes.description,
          visibility: notes.visibility,
          schedule: notes.schedule,
        })
        .from(notes)
        .innerJoin(profiles, eq(notes.authorProfileId, profiles.id))
        .leftJoin(pairs, eq(notes.pairId, pairs.id))
        .where(
          and(
            access(userId).read,
            eq(notes.isSecret, false),
            eq(notes.aiAllowed, true),
            allowed
          )
        )
        .orderBy(notes.id)
        .limit(1001)
      return { settings, notes: rows }
    },
    { isolationLevel: "repeatable read", accessMode: "read only" }
  )
}

export function getNote(userId: string, id: string) {
  const accessRules = access(userId)
  return db.transaction(async (tx) => {
    await setNoteAccess(tx, userId)
    const [row] = await readableNotes(tx, accessRules.edit)
      .where(and(eq(notes.id, id), accessRules.read))
      .limit(1)
    return row?.note
  })
}

async function lockSession(tx: Transaction, { userId, sessionId }: Identity) {
  // Keep revocation ordered with note writes on the same session row.
  const [activeSession] = await tx
    .select({ id: session.id })
    .from(session)
    .where(
      and(
        eq(session.id, sessionId),
        eq(session.userId, userId),
        gt(session.expiresAt, sql`clock_timestamp()`)
      )
    )
    .for("key share")
  return activeSession !== undefined
}

async function getProfile(tx: Transaction, userId: string) {
  const [profile] = await tx
    .select({ id: profiles.id })
    .from(profiles)
    .where(eq(profiles.authUserId, userId))
  return profile
}

async function lockPair(tx: Transaction, profileId: string) {
  // A membership change cannot race a grant or mutation of a shared note.
  const [pair] = await tx
    .select()
    .from(pairs)
    .where(
      or(
        eq(pairs.ownerProfileId, profileId),
        eq(pairs.partnerProfileId, profileId)
      )
    )
    .for("share")
  return pair
}

const pairRequired = { status: 409, code: "PAIR_REQUIRED" } as const

export function createNote(
  identity: Identity,
  input: PrivateNoteInput,
  expectedPairId?: string
) {
  return db.transaction(async (tx) => {
    if (!(await lockSession(tx, identity))) return { status: 401 } as const

    let profile: { id: string } | undefined
    let pairId: string | null = null
    if (input.visibility === "shared") {
      profile = await getProfile(tx, identity.userId)
      const pair = profile ? await lockPair(tx, profile.id) : undefined
      if (!pair || (expectedPairId !== undefined && expectedPairId !== pair.id))
        return pairRequired
      pairId = pair.id
    }

    if (!profile) {
      const [createdProfile] = await tx
        .insert(profiles)
        .values({ authUserId: identity.userId })
        .onConflictDoNothing({ target: profiles.authUserId })
        .returning({ id: profiles.id })
      profile = createdProfile ?? (await getProfile(tx, identity.userId))
    }
    if (!profile) throw new Error("PROFILE_WRITE_UNCONFIRMED")

    await tx
      .select({ id: profiles.id })
      .from(profiles)
      .where(eq(profiles.id, profile.id))
      .for("update")

    await setNoteAccess(tx, identity.userId)
    const [note] = await tx
      .select(noteFields)
      .from(notes)
      .where(
        and(
          eq(notes.authorProfileId, profile.id),
          eq(notes.operationKey, input.operationKey)
        )
      )
    if (note) {
      if (
        note.pairId !== pairId ||
        note.title !== input.title ||
        note.description !== input.description ||
        note.link !== input.link ||
        note.visibility !== input.visibility ||
        note.isSecret !== input.isSecret ||
        note.aiAllowed !== input.aiAllowed ||
        !isDeepStrictEqual(note.schedule, input.schedule)
      ) {
        return { status: 409, code: "NOTE_OPERATION_CONFLICT" } as const
      }
      return { status: 200, note: { ...note, canEdit: true } } as const
    }

    await tx
      .delete(noteCreationRate)
      .where(
        and(
          eq(noteCreationRate.authorProfileId, profile.id),
          lte(
            noteCreationRate.createdAt,
            sql`clock_timestamp() - interval '1 minute'`
          )
        )
      )

    const [counts] = await tx
      .select({
        total: sql<number>`count(*)::int`,
      })
      .from(notes)
      .where(eq(notes.authorProfileId, profile.id))
    if (counts.total >= 500)
      return { status: 409, code: "NOTE_LIMIT_REACHED" } as const
    const [recent] = await tx
      .select({ total: sql<number>`count(*)::int` })
      .from(noteCreationRate)
      .where(
        and(
          eq(noteCreationRate.authorProfileId, profile.id),
          gt(
            noteCreationRate.createdAt,
            sql`clock_timestamp() - interval '1 minute'`
          )
        )
      )
    if (recent.total >= 30)
      return { status: 429, code: "NOTE_RATE_LIMITED" } as const

    const [created] = await tx
      .insert(notes)
      .values({
        ...input,
        authorProfileId: profile.id,
        pairId,
        createdAt: sql`clock_timestamp()`,
      })
      .returning(noteFields)
    if (!created) throw new Error("NOTE_WRITE_UNCONFIRMED")
    await tx.insert(noteCreationRate).values({
      authorProfileId: profile.id,
      createdAt: sql`clock_timestamp()`,
    })
    return { status: 201, note: { ...created, canEdit: true } } as const
  })
}

export function updateNote(
  identity: Identity,
  id: string,
  input: NotePatch,
  sourceRevision?: number
) {
  return db.transaction(async (tx) => {
    if (!(await lockSession(tx, identity))) return { status: 401 } as const
    const profile = await getProfile(tx, identity.userId)
    if (!profile) return { status: 404 } as const

    const pair = await lockPair(tx, profile.id)
    await setNoteAccess(tx, identity.userId)
    let targetId = id
    let expectedRevision: number | undefined
    if (sourceRevision !== undefined) {
      // Связь с исходником читается под RLS только владельцем копии.
      const [copy] = await tx
        .select()
        .from(noteCopyOrigins)
        .where(
          and(
            eq(noteCopyOrigins.sourceNoteId, id),
            eq(noteCopyOrigins.ownerProfileId, profile.id)
          )
        )
      if (!copy) return { status: 404 } as const
      if (copy.sourceRevision !== sourceRevision)
        return { status: 409, code: "COPY_CHANGED" } as const
      targetId = copy.copyNoteId
      expectedRevision = copy.copyRevision
    }
    const [existing] = await tx
      .select({
        ...noteFields,
        authorProfileId: notes.authorProfileId,
      })
      .from(notes)
      .where(and(eq(notes.id, targetId), mutationAccess(profile.id, pair)))
      .for("update")
    if (!existing) return { status: 404 } as const
    if (
      existing.visibility !== "shared" &&
      existing.authorProfileId !== profile.id
    )
      return { status: 403 } as const

    if (
      expectedRevision !== undefined &&
      (existing.visibility !== "private" ||
        existing.authorProfileId !== profile.id ||
        existing.revision !== expectedRevision)
    )
      return { status: 409, code: "COPY_CHANGED" } as const
    const isSecret = input.isSecret ?? existing.isSecret
    const visibility = input.visibility ?? existing.visibility
    // Режим доступа фиксирован при создании: личная заметка не становится общей
    // и наоборот; секретным может быть только личная заметка.
    if (
      (isSecret && visibility !== "private") ||
      (existing.visibility === "shared") !== (visibility === "shared")
    ) {
      return { status: 422, code: "INVALID_VISIBILITY" } as const
    }

    const { title, description, link, schedule, aiAllowed } = input
    const [note] = await tx
      .update(notes)
      .set({
        title,
        description,
        link,
        schedule,
        isSecret,
        aiAllowed,
        revision: sql`${notes.revision} + 1`,
      })
      .where(eq(notes.id, targetId))
      .returning(noteFields)
    if (!note) throw new Error("NOTE_WRITE_UNCONFIRMED")
    if (
      existing.aiAllowed &&
      !existing.isSecret &&
      (!note.aiAllowed || note.isSecret)
    ) {
      // После записи под RLS возвращаем роль приложения для отзыва доступа и удаления истории.
      await tx.execute(sql`set local role none`)
      const readers =
        existing.visibility === "shared" && pair
          ? [pair.ownerProfileId, pair.partnerProfileId]
          : [profile.id]
      const owners = (
        await tx
          .select({ id: profiles.authUserId })
          .from(profiles)
          .where(inArray(profiles.id, readers))
      ).map((row) => row.id)
      if (!(await lockAccounts(tx, owners)))
        throw new Error("ACCOUNT_UNAVAILABLE")
      await tx
        .update(aiSettings)
        .set({ accessRevision: sql`${aiSettings.accessRevision} + 1` })
        .where(inArray(aiSettings.userId, owners))
      await eraseDialogs(tx, owners)
    }
    return { status: 200, note: { ...note, canEdit: true } } as const
  })
}

function mutationAccess(
  profileId: string,
  pair: Awaited<ReturnType<typeof lockPair>>
) {
  const mine = and(
    eq(notes.authorProfileId, profileId),
    eq(notes.visibility, "private")
  )
  const shared = pair
    ? and(
        eq(notes.pairId, pair.id),
        eq(notes.isSecret, false),
        eq(notes.visibility, "shared"),
        or(
          eq(notes.authorProfileId, pair.ownerProfileId),
          pair.partnerProfileId
            ? eq(notes.authorProfileId, pair.partnerProfileId)
            : undefined
        )
      )
    : undefined
  return or(mine, shared)
}

export function deleteNote(identity: Identity, id: string) {
  return db.transaction(async (tx) => {
    if (!(await lockSession(tx, identity))) return { status: 401 } as const
    const profile = await getProfile(tx, identity.userId)
    if (!profile) return { status: 404 } as const

    const pair = await lockPair(tx, profile.id)
    await setNoteAccess(tx, identity.userId)
    const [deleted] = await tx
      .delete(notes)
      .where(and(eq(notes.id, id), mutationAccess(profile.id, pair)))
      .returning({ id: notes.id })
    return { status: deleted ? 204 : 404 } as const
  })
}
