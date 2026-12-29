import "server-only"

import { createHash, randomBytes } from "node:crypto"
import { and, asc, eq, gt, inArray, isNull, ne, sql } from "drizzle-orm"

import { db } from "./auth"
import {
  aiSettings,
  assistantMessages,
  notes,
  pairCloseNotifications,
  pairInvitations,
  pairMembers,
  pairs,
  profiles,
  session,
  user,
} from "./schema"

export type PairStatus = {
  pair: { id: string; partnerName: string } | null
  hasInvitation: boolean
}

type Identity = { userId: string; sessionId: string }
type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0]

const unavailable = { status: 404, code: "INVITE_UNAVAILABLE" } as const
const occupied = { status: 409, code: "ALREADY_PAIRED" } as const
const signedOut = { status: 401, code: "AUTH_REQUIRED" } as const

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex")
}

async function lockSession(tx: Transaction, identity: Identity) {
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
  return !!active
}

// Accounts exist before the first note/profile. Lock them in the same order
// for A→B and B→A, then read membership in a fresh statement after any wait.
export async function lockAccounts(tx: Transaction, ids: string[]) {
  const locked = await tx
    .select({ id: user.id })
    .from(user)
    .where(inArray(user.id, ids))
    .orderBy(asc(user.id))
    .for("no key update")
  return locked.length === ids.length
}

async function ensureProfile(tx: Transaction, userId: string) {
  await tx
    .insert(profiles)
    .values({ authUserId: userId })
    .onConflictDoNothing({ target: profiles.authUserId })
  const [profile] = await tx
    .select({ id: profiles.id })
    .from(profiles)
    .where(eq(profiles.authUserId, userId))
  if (!profile) throw new Error("PROFILE_WRITE_UNCONFIRMED")
  return profile.id
}

async function hasPair(tx: Transaction, userId: string) {
  const [member] = await tx
    .select({ id: pairMembers.pairId })
    .from(pairMembers)
    .innerJoin(profiles, eq(profiles.id, pairMembers.profileId))
    .where(eq(profiles.authUserId, userId))
  return !!member
}

export async function getPairStatus(userId: string): Promise<PairStatus> {
  const [status] = await db
    .select({
      pairId: pairMembers.pairId,
      hasInvitation: sql<boolean>`coalesce(${pairInvitations.expiresAt} > clock_timestamp(),false)`,
    })
    .from(profiles)
    .leftJoin(pairMembers, eq(pairMembers.profileId, profiles.id))
    .leftJoin(
      pairInvitations,
      eq(pairInvitations.inviterProfileId, profiles.id)
    )
    .where(eq(profiles.authUserId, userId))
  if (!status?.pairId)
    return { pair: null, hasInvitation: status?.hasInvitation ?? false }
  const [partner] = await db
    .select({ name: user.name })
    .from(pairMembers)
    .innerJoin(profiles, eq(profiles.id, pairMembers.profileId))
    .innerJoin(user, eq(user.id, profiles.authUserId))
    .where(and(eq(pairMembers.pairId, status.pairId), ne(user.id, userId)))
    .limit(1)
  return {
    pair: partner ? { id: status.pairId, partnerName: partner.name } : null,
    hasInvitation: status.hasInvitation,
  }
}

export function createPairInvitation(identity: Identity) {
  return db.transaction(async (tx) => {
    if (
      !(await lockSession(tx, identity)) ||
      !(await lockAccounts(tx, [identity.userId]))
    )
      return signedOut
    if (await hasPair(tx, identity.userId)) return occupied
    const inviterProfileId = await ensureProfile(tx, identity.userId)
    const token = randomBytes(32).toString("hex")
    const invitation = {
      tokenHash: hashToken(token),
      expiresAt: sql`clock_timestamp() + interval '24 hours'`,
    }
    await tx
      .insert(pairInvitations)
      .values({ inviterProfileId, ...invitation })
      .onConflictDoUpdate({
        target: pairInvitations.inviterProfileId,
        set: invitation,
      })
    return { status: 200, token } as const
  })
}

async function findInvitation(tx: Transaction, token: string) {
  const [invitation] = await tx
    .select({
      profileId: profiles.id,
      userId: user.id,
      name: user.name,
    })
    .from(pairInvitations)
    .innerJoin(profiles, eq(profiles.id, pairInvitations.inviterProfileId))
    .innerJoin(user, eq(user.id, profiles.authUserId))
    .leftJoin(pairMembers, eq(pairMembers.profileId, profiles.id))
    .where(
      and(
        eq(pairInvitations.tokenHash, hashToken(token)),
        gt(pairInvitations.expiresAt, sql`clock_timestamp()`),
        isNull(pairMembers.profileId)
      )
    )
  return invitation
}

export function previewPairInvitation(identity: Identity, token: string) {
  return db.transaction(async (tx) => {
    if (!(await lockSession(tx, identity))) return signedOut
    if (await hasPair(tx, identity.userId)) return occupied
    const invitation = await findInvitation(tx, token)
    if (!invitation) return unavailable
    if (invitation.userId === identity.userId)
      return { status: 409, code: "OWN_INVITATION" } as const
    const [recipient] = await tx
      .select({ name: user.name })
      .from(user)
      .where(eq(user.id, identity.userId))
    if (!recipient) return signedOut
    return {
      status: 200,
      inviterName: invitation.name,
      recipientName: recipient.name,
    } as const
  })
}

export function acceptPairInvitation(identity: Identity, token: string) {
  return db.transaction(async (tx) => {
    if (!(await lockSession(tx, identity))) return signedOut
    const candidate = await findInvitation(tx, token)
    if (!candidate || candidate.userId === identity.userId) return unavailable
    if (!(await lockAccounts(tx, [candidate.userId, identity.userId])))
      return unavailable
    if (await hasPair(tx, identity.userId)) return occupied
    const invitation = await findInvitation(tx, token)
    if (!invitation || invitation.profileId !== candidate.profileId)
      return unavailable
    const partnerProfileId = await ensureProfile(tx, identity.userId)
    const ownerProfileId = invitation.profileId
    await tx.insert(pairs).values({ ownerProfileId, partnerProfileId })
    // Разрешения, выданные до вступления, не распространяются на новую пару.
    const reset = await tx
      .update(aiSettings)
      .set({
        sharedNotes: false,
        sharedEvents: false,
        accessRevision: sql`${aiSettings.accessRevision} + 1`,
      })
      .where(
        and(
          inArray(aiSettings.userId, [identity.userId, candidate.userId]),
          sql`(${aiSettings.sharedNotes} OR ${aiSettings.sharedEvents})`
        )
      )
      .returning({ id: aiSettings.userId })
    if (reset.length)
      await archiveDialogs(
        tx,
        reset.map((row) => row.id)
      )
    await tx
      .delete(pairInvitations)
      .where(
        inArray(pairInvitations.inviterProfileId, [
          ownerProfileId,
          partnerProfileId,
        ])
      )
    return { status: 200 } as const
  })
}

const pairChanged = { status: 409, code: "PAIR_CHANGED" } as const

export function leavePair(identity: Identity, expectedPairId: string) {
  return db.transaction(async (tx) => {
    if (!(await lockSession(tx, identity))) return signedOut

    const [current] = await tx
      .select({ pairId: pairMembers.pairId })
      .from(pairMembers)
      .innerJoin(profiles, eq(profiles.id, pairMembers.profileId))
      .where(eq(profiles.authUserId, identity.userId))
      .limit(1)
    if (!current || current.pairId !== expectedPairId) return pairChanged

    const [lockedPair] = await tx
      .select()
      .from(pairs)
      .where(eq(pairs.id, current.pairId))
      .for("update")
    if (!lockedPair || current.pairId !== expectedPairId) return pairChanged

    const participants = await tx
      .select({ profileId: profiles.id, userId: profiles.authUserId })
      .from(pairMembers)
      .innerJoin(profiles, eq(profiles.id, pairMembers.profileId))
      .where(eq(pairMembers.pairId, current.pairId))
      .orderBy(asc(profiles.authUserId))
    if (participants.length !== 2) return pairChanged
    const ownerIds = participants.map(({ userId }) => userId)
    if (!(await lockAccounts(tx, ownerIds))) return pairChanged

    // Re-read membership after all locks; an old request cannot close a new pair.
    const confirmed = await tx
      .select({ profileId: pairMembers.profileId, userId: profiles.authUserId })
      .from(pairMembers)
      .innerJoin(profiles, eq(profiles.id, pairMembers.profileId))
      .where(eq(pairMembers.pairId, expectedPairId))
      .orderBy(asc(profiles.authUserId))
    if (
      confirmed.length !== 2 ||
      !confirmed.some(({ userId }) => userId === identity.userId) ||
      confirmed.some(({ userId }, index) => userId !== ownerIds[index])
    )
      return pairChanged

    const copyResult = await tx.execute(sql`
      WITH sources AS MATERIALIZED (
        SELECT id, revision, ai_allowed, title, description, link, schedule, created_at
        FROM public.note
        WHERE pair_id = ${expectedPairId} AND visibility = 'shared'
      ),
      recipients AS MATERIALIZED (
        SELECT profile_id FROM public.pair_member WHERE pair_id = ${expectedPairId}
      ),
      copy_inputs AS MATERIALIZED (
        SELECT
          sources.id AS source_note_id,
          sources.revision AS source_revision,
          sources.ai_allowed,
          sources.title,
          sources.description,
          sources.link,
          sources.schedule,
          sources.created_at,
          recipients.profile_id AS owner_profile_id,
          gen_random_uuid() AS operation_key
        FROM sources CROSS JOIN recipients
      ),
      inserted AS (
        INSERT INTO public.note (
          author_profile_id, pair_id, visibility, is_secret, ai_allowed, title,
          description, link, schedule, created_at, operation_key, revision
        )
        SELECT
          owner_profile_id, NULL, 'private', false, ai_allowed, title,
          description, link, schedule, created_at, operation_key, 0
        FROM copy_inputs
        RETURNING id AS copy_note_id, operation_key, author_profile_id
      ),
      linked AS (
        INSERT INTO public.note_copy_origin (
          source_note_id, source_revision, copy_note_id, copy_revision, owner_profile_id
        )
        SELECT
          copy_inputs.source_note_id, copy_inputs.source_revision, inserted.copy_note_id,
          0, copy_inputs.owner_profile_id
        FROM inserted
        INNER JOIN copy_inputs ON copy_inputs.operation_key = inserted.operation_key
        RETURNING copy_note_id
      )
      SELECT
        count(*)::int AS copied_count,
        (SELECT count(*)::int FROM copy_inputs) AS expected_count
      FROM linked
    `)
    const copyCounts = copyResult.rows[0] as
      { copied_count: number; expected_count: number } | undefined
    if (!copyCounts || copyCounts.copied_count !== copyCounts.expected_count)
      throw new Error("PAIR_COPY_WRITE_UNCONFIRMED")

    await tx.delete(notes).where(eq(notes.pairId, expectedPairId))
    await tx.delete(pairInvitations).where(
      inArray(
        pairInvitations.inviterProfileId,
        confirmed.map(({ profileId }) => profileId)
      )
    )
    await tx.delete(pairs).where(eq(pairs.id, expectedPairId))

    for (const ownerId of ownerIds) {
      await tx
        .insert(aiSettings)
        .values({
          userId: ownerId,
          sharedNotes: false,
          sharedEvents: false,
          accessRevision: 1,
        })
        .onConflictDoUpdate({
          target: aiSettings.userId,
          set: {
            sharedNotes: false,
            sharedEvents: false,
            accessRevision: sql`${aiSettings.accessRevision} + 1`,
          },
        })
    }
    await archiveDialogs(tx, ownerIds)

    const recipientId = ownerIds.find((ownerId) => ownerId !== identity.userId)
    if (!recipientId) throw new Error("PAIR_RECIPIENT_MISSING")
    await tx.insert(pairCloseNotifications).values({ userId: recipientId })

    return { status: 200 } as const
  })
}

async function archiveDialogs(tx: Transaction, ownerIds: string[]) {
  await tx
    .update(user)
    .set({ assistantVersion: sql`gen_random_uuid()` })
    .where(inArray(user.id, ownerIds))
  await tx
    .update(assistantMessages)
    .set({ contextId: "archived" })
    .where(inArray(assistantMessages.userId, ownerIds))
}
