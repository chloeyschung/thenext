import "server-only";
import { asc, count, desc, eq, sql } from "drizzle-orm";
import { db } from "../db/client";
import { legacyRoomPlans, participants, plans, roomMemberships, rooms, savedCalculationResults } from "../db/schema";
import { generateSlug } from "../slug";

type ParticipantInput = Omit<typeof participants.$inferInsert, "id" | "createdAt" | "participantUserId"> & { participationSource?: "self" | "manual" };
export function createMeetingStore(database: typeof db) {
  return {
    async create(name: string | null, userId?: string) {
      for (let attempt = 0; attempt < 5; attempt++) {
        try {
          return await database.transaction(async tx => {
            const [room] = await tx.insert(rooms).values({ slug: generateSlug(), name }).returning();
            // One transaction: the quick-start intent gets a real, undated first
            // plan; a failed plan insert cannot leave an orphan room.
            await tx.insert(plans).values({ id: room.id, roomId: room.id, name, creatorUserId: userId ?? null, createdAt: room.createdAt, updatedAt: room.createdAt })
              .onConflictDoUpdate({ target: plans.id, set: { creatorUserId: userId ?? null } });
            await tx.insert(legacyRoomPlans).values({ roomId: room.id, planId: room.id, legacyResultKey: room.id }).onConflictDoNothing();
            if (userId) await tx.insert(roomMemberships).values({ userId, roomId: room.id }).onConflictDoNothing();
            return room;
          });
        } catch (error) {
          const cause = error instanceof Error && "cause" in error ? error.cause : error;
          if (!(cause && typeof cause === "object" && "code" in cause && cause.code === "23505") || attempt === 4) throw error;
        }
      }
      throw new Error("방 생성에 실패했습니다.");
    },
    async join(input: ParticipantInput, userId?: string) {
      return database.transaction(async tx => {
        const { participationSource = "self", ...fields } = input;
        const [row] = await tx.insert(participants).values({ ...fields, planId: fields.planId ?? input.roomId, participantUserId: participationSource === "self" && userId ? userId : null }).returning();
        if (userId) await tx.insert(roomMemberships).values({ userId, roomId: input.roomId }).onConflictDoNothing();
        return row;
      });
    },
    async list(userId: string) {
      // Derive from real persisted mutations, never visits or membership insertion.
      // Legacy rooms fall back to their actual creation time; no invented backfill.
      const lastUpdated = sql<Date>`greatest(${rooms.createdAt},
        (select max(${participants.createdAt}) from ${participants} where ${participants.roomId}=${rooms.id}),
        (select max(${plans.updatedAt}) from ${plans} where ${plans.roomId}=${rooms.id}),
        (select max(${savedCalculationResults.computedAt}) from ${savedCalculationResults} inner join ${plans} on ${savedCalculationResults.roomKey}=${plans.id}::text where ${plans.roomId}=${rooms.id}))`;
      // Only minimal room metadata, never private places or participants' origins.
      return database.select({ slug: rooms.slug, name: rooms.name, updatedAt: lastUpdated.mapWith(value => new Date(value)), planCount: sql<number>`(select count(*)::int from plans p where p.room_id=${rooms.id})`, memberCount: sql<number>`(select count(*)::int from room_memberships m where m.room_id=${rooms.id})`, participantCount: sql<number>`(${database.select({ value: count() }).from(participants).where(eq(participants.roomId, rooms.id))})::integer` })
        .from(roomMemberships).innerJoin(rooms, eq(roomMemberships.roomId, rooms.id))
        .where(eq(roomMemberships.userId, userId)).orderBy(desc(lastUpdated), asc(rooms.slug));
    },
  };
}
export const meetingStore = createMeetingStore(db);
