import { sql } from "drizzle-orm"
import {
  bigserial,
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core"

import type { AssistantResponse } from "../assistant"
import type { NoteSchedule } from "../private-note"

export const user = pgTable("user", {
  id: text("id").primaryKey(),
  assistantVersion: uuid("assistant_version").defaultRandom().notNull(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").default(false).notNull(),
  image: text("image"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
})

export const assistantMessages = pgTable(
  "assistant_messages",
  {
    id: bigserial("id", { mode: "bigint" }).primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    question: text("question").notNull(),
    result: jsonb("result")
      .$type<Omit<AssistantResponse, "continuation"> & { turnCount: number }>()
      .notNull(),
    contextId: text("context_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("assistant_messages_user_id_idx").on(table.userId, table.id),
  ]
)

export const aiSettings = pgTable("ai_settings", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  privateNotes: boolean("private_notes").default(false).notNull(),
  privateEvents: boolean("private_events").default(false).notNull(),
  sharedNotes: boolean("shared_notes").default(false).notNull(),
  sharedEvents: boolean("shared_events").default(false).notNull(),
  windowStartedAt: timestamp("window_started_at", { withTimezone: true }),
  accessRevision: integer("access_revision").default(0).notNull(),
  requestCount: integer("request_count").default(0).notNull(),
})

export const account = pgTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at", {
      withTimezone: true,
    }),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at", {
      withTimezone: true,
    }),
    scope: text("scope"),
    password: text("password"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull(),
  },
  (table) => [index("account_user_id_idx").on(table.userId)]
)

export const session = pgTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    token: text("token").notNull().unique(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (table) => [index("session_user_id_idx").on(table.userId)]
)

export const verification = pgTable(
  "verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [index("verification_identifier_idx").on(table.identifier)]
)

export const profiles = pgTable("profile", {
  id: uuid("id").defaultRandom().primaryKey(),
  authUserId: text("auth_user_id")
    .notNull()
    .unique()
    .references(() => user.id),
})

export const noteCreationRate = pgTable(
  "note_creation_rate",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    authorProfileId: uuid("author_profile_id")
      .notNull()
      .references(() => profiles.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    index("note_creation_rate_author_created_at_idx").on(
      table.authorProfileId,
      table.createdAt
    ),
  ]
)

export const pairs = pgTable(
  "pair",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    ownerProfileId: uuid("owner_profile_id")
      .notNull()
      .references(() => profiles.id),
    partnerProfileId: uuid("partner_profile_id")
      .notNull()
      .references(() => profiles.id),
  },
  (table) => [
    check(
      "pair_distinct_profiles_check",
      sql`${table.ownerProfileId} <> ${table.partnerProfileId}`
    ),
  ]
)

// Maintained by a database trigger so a profile cannot occupy either seat twice.
export const pairMembers = pgTable("pair_member", {
  profileId: uuid("profile_id")
    .primaryKey()
    .references(() => profiles.id),
  pairId: uuid("pair_id")
    .notNull()
    .references(() => pairs.id, { onDelete: "cascade" }),
})

export const pairInvitations = pgTable("pair_invitation", {
  inviterProfileId: uuid("inviter_profile_id")
    .primaryKey()
    .references(() => profiles.id),
  tokenHash: text("token_hash").notNull().unique(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
})

export const notes = pgTable(
  "note",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    authorProfileId: uuid("author_profile_id")
      .notNull()
      .references(() => profiles.id),
    pairId: uuid("pair_id").references(() => pairs.id),
    visibility: text("visibility", { enum: ["private", "shared"] })
      .default("private")
      .notNull(),
    isSecret: boolean("is_secret").default(true).notNull(),
    aiAllowed: boolean("ai_allowed").default(true).notNull(),
    title: text("title").notNull(),
    description: text("description").notNull(),
    link: text("link"),
    schedule: jsonb("schedule").$type<NoteSchedule>(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    operationKey: uuid("operation_key").notNull(),
    revision: integer("revision").default(0).notNull(),
  },
  (table) => [
    unique("note_author_operation_key_unique").on(
      table.authorProfileId,
      table.operationKey
    ),
    check(
      "note_visibility_check",
      sql`(${table.visibility} = 'private' AND ${table.pairId} IS NULL) OR
          (${table.visibility} = 'shared' AND ${table.pairId} IS NOT NULL AND NOT ${table.isSecret})`
    ),
    index("note_pair_id_idx").on(table.pairId),
    check("note_revision_nonnegative", sql`${table.revision} >= 0`),
  ]
)

export const noteCopyOrigins = pgTable(
  "note_copy_origin",
  {
    sourceNoteId: uuid("source_note_id").notNull(),
    sourceRevision: integer("source_revision").notNull(),
    copyNoteId: uuid("copy_note_id")
      .notNull()
      .unique()
      .references(() => notes.id, { onDelete: "cascade" }),
    copyRevision: integer("copy_revision").notNull(),
    ownerProfileId: uuid("owner_profile_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
  },
  (table) => [
    unique("note_copy_origin_source_owner_unique").on(
      table.sourceNoteId,
      table.ownerProfileId
    ),
    check(
      "note_copy_origin_revisions_nonnegative",
      sql`${table.sourceRevision} >= 0 AND ${table.copyRevision} >= 0`
    ),
  ]
)

export const pairCloseNotifications = pgTable(
  "pair_close_notification",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    reservedUntil: timestamp("reserved_until", { withTimezone: true }),
  },
  (table) => [
    index("pair_close_notification_user_id_created_at_idx").on(
      table.userId,
      table.createdAt
    ),
  ]
)
