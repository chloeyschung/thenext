import { sql } from "drizzle-orm";
import {
  integer,
  primaryKey,
  doublePrecision,
  date,
  time,
  foreignKey,
  unique,
  check,
  index,
  jsonb,
  text,
  pgTable,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

export const rooms = pgTable("rooms", {
  id: uuid("id").primaryKey().defaultRandom(),
  /** URL에 노출되는 짧은 토큰. 이 값이 곧 방의 접근 권한이다. */
  slug: varchar("slug", { length: 12 }).notNull().unique(),
  name: varchar("name", { length: 100 }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const plans = pgTable("plans", {
  id: uuid("id").primaryKey().defaultRandom(),
  roomId: uuid("room_id").notNull().references(() => rooms.id),
  name: varchar("name", { length: 100 }),
  scheduledDate: date("scheduled_date"),
  scheduledTime: time("scheduled_time"),
  timezone: text("timezone").notNull().default("Asia/Seoul"),
  creatorUserId: text("creator_user_id").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, table => [unique("plans_room_id_id_unique").on(table.roomId, table.id), index("plans_room_updated_idx").on(table.roomId, table.updatedAt),
  check("plans_timezone_check", sql`${table.timezone} = 'Asia/Seoul'`),
  check("plans_schedule_check", sql`${table.scheduledTime} IS NULL OR ${table.scheduledDate} IS NOT NULL`),
]);

// Explicit, permanent mapping: never rename old result keys or guess from names.
export const legacyRoomPlans = pgTable("legacy_room_plans", {
  roomId: uuid("room_id").primaryKey().references(() => rooms.id),
  planId: uuid("plan_id").notNull().unique(),
  legacyResultKey: text("legacy_result_key").notNull().unique(),
}, table => [foreignKey({ columns: [table.roomId, table.planId], foreignColumns: [plans.roomId, plans.id] })]);

export const participants = pgTable(
  "participants",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    roomId: uuid("room_id")
      .notNull()
      .references(() => rooms.id, { onDelete: "cascade" }),
    planId: uuid("plan_id"), // Nullable only for rollback compatibility with the previous release.
    name: varchar("name", { length: 50 }).notNull(),
    // Only authenticated self participation; historical/manual rows remain unclaimed.
    participantUserId: text("participant_user_id").references(() => users.id, { onDelete: "set null" }),
    /** 카카오에서 받아온 장소명 그대로 저장 (사용자가 고른 표현을 보존) */
    addressLabel: varchar("address_label", { length: 200 }).notNull(),
    lat: doublePrecision("lat").notNull(),
    lng: doublePrecision("lng").notNull(),
    transportMode: varchar("transport_mode", { length: 10 }).notNull(),
    homeAddressLabel: varchar("home_address_label", { length: 200 }),
    homeLat: doublePrecision("home_lat"),
    homeLng: doublePrecision("home_lng"),
    returnTransportMode: varchar("return_transport_mode", { length: 10 }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("participants_room_id_idx").on(table.roomId), index("participants_plan_idx").on(table.planId, table.createdAt),
    foreignKey({ name: "participants_room_plan_fk", columns: [table.roomId, table.planId], foreignColumns: [plans.roomId, plans.id] }),
  ],
);

// Durable exactly-once receipts; no private account IDs or travel payload stored.
export const participantBatches = pgTable("participant_batches", {
  requestId: uuid("request_id").primaryKey(),
  roomId: uuid("room_id").notNull(),
  planId: uuid("plan_id").notNull(),
  payloadHash: text("payload_hash").notNull(),
  participantIds: jsonb("participant_ids").$type<string[]>().notNull().default([]),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, table => [foreignKey({ name: "participant_batches_room_plan_fk", columns: [table.roomId, table.planId], foreignColumns: [plans.roomId, plans.id] })]);

// Additive operational state; no foreign key to existing rooms or participant writes.
export const apiQuotaWindows = pgTable("api_quota_windows", {
  scope: text("scope").primaryKey(),
  reservations: timestamp("reservations", { withTimezone: true }).array().notNull(),
});

export const calculationCache = pgTable("calculation_cache", {
  roomKey: text("room_key").primaryKey(),
  fingerprint: text("fingerprint"),
  payload: jsonb("payload"),
  cacheUntil: timestamp("cache_until", { withTimezone: true }),
  owner: text("owner"),
  leaseUntil: timestamp("lease_until", { withTimezone: true }),
});

// Durable condition-specific snapshots. The room-wide lease remains separate above.
export const savedCalculationResults = pgTable("saved_calculation_results", {
  roomKey: text("room_key").notNull(),
  fingerprint: text("fingerprint").notNull(),
  payload: jsonb("payload").notNull(),
  computedAt: timestamp("computed_at", { withTimezone: true }).notNull(),
  // Nullable for legacy snapshots; the fingerprint remains authoritative.
  options: jsonb("options").$type<import("@/types/domain").CandidateOptions>(),
}, (table) => [primaryKey({ columns: [table.roomKey, table.fingerprint] })]);

// Account data is private and deliberately independent of anonymous rooms.
export const users = pgTable("app_users", {
  id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  name: text("name"),
  email: text("email").unique(),
  emailVerified: timestamp("email_verified", { mode: "date", withTimezone: true }),
  image: text("image"),
});
export const accounts = pgTable("provider_accounts", {
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  type: text("type").$type<import("next-auth/adapters").AdapterAccount["type"]>().notNull(),
  provider: text("provider").notNull(),
  providerAccountId: text("provider_account_id").notNull(),
  refresh_token: text("refresh_token"),
  access_token: text("access_token"),
  expires_at: integer("expires_at"),
  token_type: text("token_type"),
  scope: text("scope"),
  id_token: text("id_token"),
  session_state: text("session_state"),
}, (table) => [primaryKey({ columns: [table.provider, table.providerAccountId] })]);
export const sessions = pgTable("auth_sessions", {
  sessionToken: text("session_token").primaryKey(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  expires: timestamp("expires", { mode: "date", withTimezone: true }).notNull(),
}, (table) => [index("auth_sessions_user_idx").on(table.userId)]);
export const savedLocations = pgTable("saved_locations", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  kind: varchar("kind", { length: 10 }).$type<"home" | "work" | "custom">().notNull(),
  label: varchar("label", { length: 50 }).notNull(),
  addressLabel: varchar("address_label", { length: 200 }).notNull(),
  detail: varchar("detail", { length: 300 }).notNull().default(""),
  lat: doublePrecision("lat").notNull(),
  lng: doublePrecision("lng").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index("saved_locations_user_idx").on(table.userId)]);

// Private history records only actions performed while signed in. Guest history is never imported.
export const roomMemberships = pgTable("room_memberships", {
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  roomId: uuid("room_id").notNull().references(() => rooms.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [primaryKey({ columns: [table.userId, table.roomId] })]);

export type RoomRow = typeof rooms.$inferSelect;
export type ParticipantRow = typeof participants.$inferSelect;
