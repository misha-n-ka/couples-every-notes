import "server-only"

import { isDeepStrictEqual } from "node:util"
import { and, desc, eq, exists, gt, isNotNull, ne, or, sql } from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"

import type { NotePatch, NoteView, PrivateNoteInput } from "@/lib/private-note"
import { db } from "./auth"
import { notes, pairs, profiles, session } from "./schema"

const noteFields = {
  id: notes.id,
  title: notes.title,
  description: notes.description,
  link: notes.link,
  visibility: notes.visibility,
  isSecret: notes.isSecret,
  schedule: notes.schedule,
}

function access(userId: string) {
  const reader = alias(profiles, "reader")
  const mine = and(
    eq(profiles.authUserId, userId),
    ne(notes.visibility, "shared")
  )
  const pairRead = and(
    eq(notes.isSecret, false),
    or(eq(notes.visibility, "shared"), eq(notes.visibility, "partner")),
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
  return { mine, shared, read: or(mine, pairRead), edit: or(mine, shared) }
}

function readableNotes(canEdit: ReturnType<typeof access>["edit"]) {
  return db
    .select({
      ...noteFields,
      canEdit: sql<boolean>`coalesce(${canEdit}, false)`,
    })
    .from(notes)
    .innerJoin(profiles, eq(notes.authorProfileId, profiles.id))
    .leftJoin(pairs, eq(notes.pairId, pairs.id))
}

export function listNotes(userId: string, view: NoteView) {
  const accessRules = access(userId)
  const filter = {
    mine: accessRules.mine,
    shared: accessRules.shared,
    home: and(accessRules.read, eq(notes.isSecret, false)),
    events: and(accessRules.read, isNotNull(notes.schedule)),
  }[view]
  return readableNotes(accessRules.edit)
    .where(filter)
    .orderBy(desc(notes.createdAt), desc(notes.id))
}

export async function getNote(userId: string, id: string) {
  const accessRules = access(userId)
  const [note] = await readableNotes(accessRules.edit)
    .where(and(eq(notes.id, id), accessRules.read))
    .limit(1)
  return note
}

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0]
type Identity = { userId: string; sessionId: string }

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

export function createNote(identity: Identity, input: PrivateNoteInput) {
  return db.transaction(async (tx) => {
    if (!(await lockSession(tx, identity))) return { status: 401 } as const

    let profile =
      input.visibility === "private"
        ? undefined
        : await getProfile(tx, identity.userId)
    let pairId: string | null = null
    if (input.visibility !== "private") {
      const pair = profile ? await lockPair(tx, profile.id) : undefined
      if (!pair || (input.visibility === "partner" && !pair.partnerProfileId))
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

    const [created] = await tx
      .insert(notes)
      .values({ ...input, authorProfileId: profile.id, pairId })
      .onConflictDoNothing({
        target: [notes.authorProfileId, notes.operationKey],
      })
      .returning(noteFields)
    if (created)
      return { status: 201, note: { ...created, canEdit: true } } as const

    const [existing] = await tx
      .select({ ...noteFields, pairId: notes.pairId })
      .from(notes)
      .where(
        and(
          eq(notes.authorProfileId, profile.id),
          eq(notes.operationKey, input.operationKey)
        )
      )
    if (!existing) throw new Error("NOTE_WRITE_UNCONFIRMED")
    const { pairId: earlierPairId, ...note } = existing
    if (
      earlierPairId !== pairId ||
      note.title !== input.title ||
      note.description !== input.description ||
      note.link !== input.link ||
      note.visibility !== input.visibility ||
      note.isSecret !== input.isSecret ||
      !isDeepStrictEqual(note.schedule, input.schedule)
    ) {
      return { status: 409, code: "NOTE_OPERATION_CONFLICT" } as const
    }
    return { status: 200, note: { ...note, canEdit: true } } as const
  })
}

export function updateNote(identity: Identity, id: string, input: NotePatch) {
  return db.transaction(async (tx) => {
    if (!(await lockSession(tx, identity))) return { status: 401 } as const
    const profile = await getProfile(tx, identity.userId)
    if (!profile) return { status: 404 } as const

    const pair = await lockPair(tx, profile.id)
    const mine = and(
      eq(notes.authorProfileId, profile.id),
      ne(notes.visibility, "shared")
    )
    const pairNote = pair
      ? and(
          eq(notes.pairId, pair.id),
          eq(notes.isSecret, false),
          or(eq(notes.visibility, "shared"), eq(notes.visibility, "partner")),
          or(
            eq(notes.authorProfileId, pair.ownerProfileId),
            pair.partnerProfileId
              ? eq(notes.authorProfileId, pair.partnerProfileId)
              : undefined
          )
        )
      : undefined
    const [existing] = await tx
      .select({
        ...noteFields,
        authorProfileId: notes.authorProfileId,
        pairId: notes.pairId,
      })
      .from(notes)
      .where(and(eq(notes.id, id), or(mine, pairNote)))
      .for("update")
    if (!existing) return { status: 404 } as const
    if (
      existing.visibility !== "shared" &&
      existing.authorProfileId !== profile.id
    )
      return { status: 403 } as const

    const isSecret = input.isSecret ?? existing.isSecret
    const visibility =
      input.visibility ??
      (input.isSecret === true ? "private" : existing.visibility)
    if (
      (isSecret && visibility !== "private") ||
      (existing.visibility === "shared") !== (visibility === "shared")
    ) {
      return { status: 422, code: "INVALID_VISIBILITY" } as const
    }

    const newPartnerGrant =
      visibility === "partner" && existing.visibility !== "partner"
    // Keeping an existing permission also keeps its original audience.
    let pairId = existing.pairId
    if (visibility === "private") pairId = null
    if (newPartnerGrant) {
      if (!pair?.partnerProfileId) return pairRequired
      pairId = pair.id
    }
    const [note] = await tx
      .update(notes)
      .set({ ...input, visibility, isSecret, pairId })
      .where(eq(notes.id, id))
      .returning(noteFields)
    if (!note) throw new Error("NOTE_WRITE_UNCONFIRMED")
    return { status: 200, note: { ...note, canEdit: true } } as const
  })
}
