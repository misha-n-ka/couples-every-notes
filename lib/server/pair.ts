import "server-only"

import { createHash, randomBytes } from "node:crypto"
import { and, asc, eq, gt, inArray, isNull, sql } from "drizzle-orm"

import { db } from "./auth"
import {
  pairInvitations,
  pairMembers,
  pairs,
  profiles,
  session,
  user,
} from "./schema"

export type PairStatus = {
  pair: { id: string } | null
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
async function lockAccounts(tx: Transaction, ids: string[]) {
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
  return {
    pair: status?.pairId ? { id: status.pairId } : null,
    hasInvitation: status?.hasInvitation ?? false,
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
