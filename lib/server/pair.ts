import "server-only"

import { createHash, randomBytes } from "node:crypto"
import { and, eq, gt, sql } from "drizzle-orm"

import { db } from "./auth"
import {
  pairInvitations,
  pairs,
  profiles,
  session,
  user,
  verification,
} from "./schema"

export type PairStatus = {
  pair: { id: string; role: "owner" | "partner"; hasPartner: boolean } | null
  canInvite: boolean
  needsOwnerConfirmation: boolean
}

type Identity = { userId: string; sessionId: string }
type PairTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0]

const ownerEmail = process.env.PAIR_OWNER_EMAIL?.trim().toLowerCase()
const invitationAge = 24 * 60 * 60 * 1000
const ownerVerificationId = (userId: string) => `pair-owner:${userId}`

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex")
}

function accountQuery(database: typeof db | PairTransaction, id: string) {
  return database
    .select({
      email: user.email,
      emailVerified: user.emailVerified,
      profileId: profiles.id,
    })
    .from(user)
    .leftJoin(profiles, eq(profiles.authUserId, user.id))
    .where(eq(user.id, id))
}

async function activeAccount(tx: PairTransaction, identity: Identity) {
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
  if (!active) return

  // Serialize address checks and initial confirmation requests for this account.
  const [account] = await accountQuery(tx, identity.userId).for("update", {
    of: user,
  })
  if (account) return { ...account, email: account.email.trim().toLowerCase() }
}

async function ensureProfile(tx: PairTransaction, userId: string) {
  const [created] = await tx
    .insert(profiles)
    .values({ authUserId: userId })
    .onConflictDoNothing({ target: profiles.authUserId })
    .returning({ id: profiles.id })

  if (created) return created.id

  const [existing] = await tx
    .select({ id: profiles.id })
    .from(profiles)
    .where(eq(profiles.authUserId, userId))

  if (!existing) throw new Error("Pair profile was not persisted")
  return existing.id
}

export async function getPairStatus(userId: string): Promise<PairStatus> {
  const [account] = await accountQuery(db, userId)
  if (!account)
    return { pair: null, canInvite: false, needsOwnerConfirmation: false }

  const [active] = await db.select().from(pairs).limit(1)
  const designated =
    !!ownerEmail && account.email.trim().toLowerCase() === ownerEmail
  if (!active)
    return {
      pair: null,
      canInvite: designated && account.emailVerified,
      needsOwnerConfirmation: designated && !account.emailVerified,
    }

  const role =
    account.profileId === active.ownerProfileId
      ? "owner"
      : account.profileId && account.profileId === active.partnerProfileId
        ? "partner"
        : null
  if (!role)
    return { pair: null, canInvite: false, needsOwnerConfirmation: false }

  const hasPartner = active.partnerProfileId !== null
  return {
    pair: { id: active.id, role, hasPartner },
    canInvite: role === "owner" && !hasPartner,
    needsOwnerConfirmation: false,
  }
}

export function requestOwnerConfirmation(identity: Identity) {
  return db.transaction(async (tx) => {
    const account = await activeAccount(tx, identity)
    if (!account) return { status: 401, code: "AUTH_REQUIRED" } as const
    if (!ownerEmail || account.email !== ownerEmail) {
      return { status: 403, code: "PAIR_ACCESS_DENIED" } as const
    }
    const [pair] = await tx.select({ id: pairs.id }).from(pairs).limit(1)
    if (pair) return { status: 409, code: "PAIR_ALREADY_EXISTS" } as const
    const id = ownerVerificationId(identity.userId)
    const [existing] = await tx
      .select()
      .from(verification)
      .where(eq(verification.id, id))
      .for("update")
    if (existing && Date.now() - existing.updatedAt.getTime() < 60_000) {
      return { status: 429, code: "PAIR_CONFIRMATION_RATE_LIMIT" } as const
    }
    const token = randomBytes(32).toString("hex")
    const challenge = {
      identifier: `pair-owner:${ownerEmail}`,
      value: hashToken(token),
      expiresAt: new Date(Date.now() + invitationAge),
      updatedAt: new Date(),
    }
    await tx
      .insert(verification)
      .values({ id, ...challenge })
      .onConflictDoUpdate({ target: verification.id, set: challenge })
    return { status: 200, token, email: ownerEmail } as const
  })
}

export function confirmPairOwner(identity: Identity, token: string) {
  return db.transaction(async (tx) => {
    const account = await activeAccount(tx, identity)
    if (!account) return { status: 401, code: "AUTH_REQUIRED" } as const
    const invalid = {
      status: 404,
      code: "PAIR_CONFIRMATION_UNAVAILABLE",
    } as const
    if (!ownerEmail || account.email !== ownerEmail) return invalid
    const id = ownerVerificationId(identity.userId)
    const [record] = await tx
      .select({ id: verification.id })
      .from(verification)
      .where(
        and(
          eq(verification.id, id),
          eq(verification.identifier, `pair-owner:${ownerEmail}`),
          eq(verification.value, hashToken(token)),
          gt(verification.expiresAt, sql`clock_timestamp()`)
        )
      )
      .for("update")
    if (!record) return invalid
    const profileId =
      account.profileId ?? (await ensureProfile(tx, identity.userId))
    const [created] = await tx
      .insert(pairs)
      .values({ ownerProfileId: profileId })
      .onConflictDoNothing({ target: pairs.singleton })
      .returning({ id: pairs.id })
    if (!created) return invalid
    await tx.delete(verification).where(eq(verification.id, id))
    return { status: 200 } as const
  })
}

export function createPairInvitation(identity: Identity, email: string) {
  return db.transaction(async (tx) => {
    const account = await activeAccount(tx, identity)
    if (!account) return { status: 401, code: "AUTH_REQUIRED" } as const

    let [pair] = await tx.select().from(pairs).for("update")
    let profileId = account.profileId
    if (!pair) {
      if (
        !ownerEmail ||
        !account.emailVerified ||
        account.email !== ownerEmail
      ) {
        return { status: 403, code: "PAIR_ACCESS_DENIED" } as const
      }
      if (account.email === email) {
        return { status: 400, code: "PAIR_SELF_INVITE" } as const
      }

      profileId ??= await ensureProfile(tx, identity.userId)
      const [created] = await tx
        .insert(pairs)
        .values({ ownerProfileId: profileId })
        .onConflictDoNothing({ target: pairs.singleton })
        .returning()
      pair = created
      if (!pair) [pair] = await tx.select().from(pairs).for("update")
      if (!pair) throw new Error("Pair was not persisted")
    }

    if (pair.ownerProfileId !== profileId) {
      return { status: 403, code: "PAIR_ACCESS_DENIED" } as const
    }
    if (pair.partnerProfileId)
      return { status: 409, code: "PAIR_FULL" } as const
    if (account.email === email)
      return { status: 400, code: "PAIR_SELF_INVITE" } as const

    const token = randomBytes(32).toString("hex")
    const invitation = {
      email,
      tokenHash: hashToken(token),
      expiresAt: new Date(Date.now() + invitationAge),
    }
    await tx
      .insert(pairInvitations)
      .values({ pairId: pair.id, ...invitation })
      .onConflictDoUpdate({ target: pairInvitations.pairId, set: invitation })

    return { status: 200, token } as const
  })
}

export function acceptPairInvitation(identity: Identity, token: string) {
  return db.transaction(async (tx) => {
    const account = await activeAccount(tx, identity)
    if (!account) return { status: 401, code: "AUTH_REQUIRED" } as const

    const invalid = { status: 404, code: "INVITE_UNAVAILABLE" } as const
    const [pair] = await tx.select().from(pairs).for("update")
    if (!pair || pair.partnerProfileId) return invalid

    const [invitation] = await tx
      .select({ pairId: pairInvitations.pairId })
      .from(pairInvitations)
      .where(
        and(
          eq(pairInvitations.pairId, pair.id),
          eq(pairInvitations.tokenHash, hashToken(token)),
          eq(pairInvitations.email, account.email),
          gt(pairInvitations.expiresAt, sql`clock_timestamp()`)
        )
      )
    if (!invitation || account.profileId === pair.ownerProfileId) return invalid

    const partnerProfileId =
      account.profileId ?? (await ensureProfile(tx, identity.userId))
    await tx
      .update(pairs)
      .set({ partnerProfileId })
      .where(eq(pairs.id, pair.id))
    await tx.delete(pairInvitations).where(eq(pairInvitations.pairId, pair.id))
    return { status: 200 } as const
  })
}
