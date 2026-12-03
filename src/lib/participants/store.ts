import "server-only";
import { createHash } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { db } from "../db/client";
import { participantBatches, participants, plans, roomMemberships } from "../db/schema";
import { manualBatchSchema, type ManualBatchInput } from "./input";
export function createParticipantBatchStore(database: typeof db) {
  return { async add(roomId: string, planId: string, input: ManualBatchInput, userId?: string) {
    const parsed = manualBatchSchema.parse(input);
    const hash = createHash("sha256").update(JSON.stringify({ roomId, planId, actor: userId ?? null, participants: parsed.participants })).digest("hex");
    return database.transaction(async tx => {
      const [plan] = await tx.select({ id: plans.id }).from(plans).where(and(eq(plans.roomId, roomId), eq(plans.id, planId))).limit(1);
      if (!plan) throw new Error("Plan not found");
      // Unique INSERT waits for concurrent transactions. A rolled back claim can
      // be retried; a committed claim always returns the original IDs.
      const claimed = await tx.insert(participantBatches).values({ requestId: parsed.requestId, roomId, planId, payloadHash: hash, participantIds: [] }).onConflictDoNothing().returning();
      if (!claimed.length) {
        const [receipt] = await tx.select().from(participantBatches).where(eq(participantBatches.requestId, parsed.requestId));
        if (!receipt || receipt.payloadHash !== hash || receipt.roomId !== roomId || receipt.planId !== planId) throw new Error("IDEMPOTENCY_CONFLICT");
        return { ids: receipt.participantIds };
      }
      const rows = await tx.insert(participants).values(parsed.participants.map(person => ({ name: person.name, addressLabel: person.addressLabel, lat: person.lat, lng: person.lng, transportMode: person.transportMode, homeAddressLabel: person.homeAddressLabel, homeLat: person.homeLat, homeLng: person.homeLng, returnTransportMode: person.returnTransportMode, roomId, planId, participantUserId: null }))).returning({ id: participants.id });
      const ids = rows.map(row => row.id);
      if (userId) await tx.insert(roomMemberships).values({ roomId, userId }).onConflictDoNothing();
      await tx.update(plans).set({ updatedAt: new Date() }).where(and(eq(plans.roomId, roomId), eq(plans.id, planId)));
      await tx.update(participantBatches).set({ participantIds: ids }).where(eq(participantBatches.requestId, parsed.requestId));
      return { ids };
    });
  } };
}
export const participantBatchStore = createParticipantBatchStore(db);
