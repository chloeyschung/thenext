import "server-only";
import { and, asc, desc, eq, or, isNull, sql } from "drizzle-orm";
import { db } from "../db/client";
import { legacyRoomPlans, participants, plans, roomMemberships, rooms, users } from "../db/schema";

export type PlanInput = { name: string | null; scheduledDate: string | null; scheduledTime: string | null };
export type PlanRow = typeof plans.$inferSelect;
export const validPlanId = (id: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
type TravelInput = Omit<typeof participants.$inferInsert, "roomId" | "planId" | "id" | "createdAt" | "participantUserId"> & { participationSource?: "self" | "manual" };

export function createPlanStore(database: typeof db) {
  const get = async (roomId: string, planId: string) => {
    if (!validPlanId(planId)) return null;
    return (await database.select().from(plans).where(and(eq(plans.roomId, roomId), eq(plans.id, planId))).limit(1))[0] ?? null;
  };
  const initial = async (roomId: string) => {
    const [row] = await database.select({ plan: plans }).from(legacyRoomPlans)
      .innerJoin(plans, and(eq(plans.id, legacyRoomPlans.planId), eq(plans.roomId, legacyRoomPlans.roomId)))
      .where(eq(legacyRoomPlans.roomId, roomId)).limit(1);
    return row?.plan ?? null;
  };
  return {
    get, initial,
    async resultKey(roomId: string, planId: string) {
      if (!await get(roomId, planId)) return null;
      const [mapping] = await database.select().from(legacyRoomPlans).where(and(eq(legacyRoomPlans.roomId, roomId), eq(legacyRoomPlans.planId, planId))).limit(1);
      return mapping?.legacyResultKey ?? planId;
    },
    async create(roomId: string, input: PlanInput, userId?: string) {
      return database.transaction(async tx => {
        // Serialize room content mutations, not reads. No arbitrary plan-count cap.
        const [room] = await tx.select({ id: rooms.id }).from(rooms).where(eq(rooms.id, roomId)).for("update");
        if (!room) throw new Error("Room not found");
        const [plan] = await tx.insert(plans).values({ roomId, ...input, creatorUserId: userId ?? null }).returning();
        if (userId) await tx.insert(roomMemberships).values({ roomId, userId }).onConflictDoNothing();
        return plan;
      });
    },
    async edit(roomId: string, planId: string, input: PlanInput, userId?: string) {
      if (!validPlanId(planId)) return null;
      // Account-created plans are edited by their real creator; anonymous plans
      // retain the existing room-slug capability model. No client-supplied identity.
      return (await database.update(plans).set({ ...input, updatedAt: new Date() })
        .where(and(eq(plans.roomId, roomId), eq(plans.id, planId), or(isNull(plans.creatorUserId), eq(plans.creatorUserId, userId ?? "")))).returning())[0] ?? null;
    },
    async list(roomId: string) {
      // Fixed SQL identifiers keep correlated columns qualified: Drizzle's
      // single-table projection otherwise strips qualifiers inside SQL templates.
      const updated = sql<Date>`greatest("plans"."updated_at",
        (select max(p.created_at) from participants p where p.plan_id="plans"."id"),
        (select max(s.computed_at) from saved_calculation_results s where s.room_key="plans"."id"::text))`;
      return database.select({ id: plans.id, name: plans.name, scheduledDate: plans.scheduledDate, scheduledTime: plans.scheduledTime, timezone: plans.timezone,
        createdAt: plans.createdAt, updatedAt: updated.mapWith(value => new Date(value)),
        participantCount: sql<number>`(select count(*)::int from participants p where p.plan_id="plans"."id")` })
        .from(plans).where(eq(plans.roomId, roomId)).orderBy(desc(updated), asc(plans.id));
    },
    async attendees(roomId: string, planId: string) {
      if (!validPlanId(planId)) return [];
      return database.select().from(participants).where(and(eq(participants.roomId, roomId), eq(participants.planId, planId))).orderBy(asc(participants.createdAt), asc(participants.id));
    },
    async join(roomId: string, planId: string, input: TravelInput, userId?: string) {
      if (!await get(roomId, planId)) throw new Error("Plan not found");
      return database.transaction(async tx => {
        const { participationSource = "self", ...fields } = input;
        const [row] = await tx.insert(participants).values({ ...fields, roomId, planId, participantUserId: participationSource === "self" && userId ? userId : null }).returning();
        if (userId) await tx.insert(roomMemberships).values({ roomId, userId }).onConflictDoNothing();
        await tx.update(plans).set({ updatedAt: new Date() }).where(and(eq(plans.roomId, roomId), eq(plans.id, planId)));
        return row;
      });
    },
    async members(roomId: string) {
      // Public room roster: persisted account membership only, no saved locations,
      // emails, account IDs or name-based attribution to guest/manual attendees.
      return database.select({ name: users.name, joinedAt: roomMemberships.createdAt }).from(roomMemberships)
        .innerJoin(users, eq(roomMemberships.userId, users.id)).where(eq(roomMemberships.roomId, roomId)).orderBy(asc(roomMemberships.createdAt));
    },
    async acceptRoomInvite(roomId: string, userId: string) {
      await database.insert(roomMemberships).values({ roomId, userId }).onConflictDoNothing();
    },
  };
}
export const planStore = createPlanStore(db);
