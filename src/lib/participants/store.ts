import "server-only";
import { createHash } from "node:crypto";
import { and, count, eq, inArray } from "drizzle-orm";
import { db } from "../db/client";
import { participantBatches, participants, plans, roomMemberships } from "../db/schema";
import { manualBatchSchema, type ManualBatchInput } from "./input";
import { editParticipantSchema } from "../validation";
/** Public route summary of a created attendee. No account linkage or coordinates. */
export type AddedParticipant = { id: string; name: string; addressLabel: string; homeAddressLabel: string | null; transportMode: string; returnTransportMode: string | null };
const summaryColumns = { id: participants.id, name: participants.name, addressLabel: participants.addressLabel, homeAddressLabel: participants.homeAddressLabel, transportMode: participants.transportMode, returnTransportMode: participants.returnTransportMode };
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
async function receipt(tx: Tx, roomId: string, planId: string, ids: string[]) {
  const rows = ids.length ? await tx.select(summaryColumns).from(participants).where(and(eq(participants.roomId, roomId), eq(participants.planId, planId), inArray(participants.id, ids))) : [];
  const byId = new Map(rows.map(row => [row.id, row]));
  const [total] = await tx.select({ value: count() }).from(participants).where(and(eq(participants.roomId, roomId), eq(participants.planId, planId)));
  return { ids, participants: ids.flatMap(id => byId.get(id) ?? []) as AddedParticipant[], planParticipantCount: Number(total?.value ?? 0) };
}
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
        const [stored] = await tx.select().from(participantBatches).where(eq(participantBatches.requestId, parsed.requestId));
        if (!stored || stored.payloadHash !== hash || stored.roomId !== roomId || stored.planId !== planId) throw new Error("IDEMPOTENCY_CONFLICT");
        return receipt(tx, roomId, planId, stored.participantIds);
      }
      const rows = await tx.insert(participants).values(parsed.participants.map(person => ({ name: person.name, addressLabel: person.addressLabel, lat: person.lat, lng: person.lng, transportMode: person.transportMode, homeAddressLabel: person.homeAddressLabel, homeLat: person.homeLat, homeLng: person.homeLng, returnTransportMode: person.returnTransportMode, roomId, planId, participantUserId: null }))).returning({ id: participants.id });
      const ids = rows.map(row => row.id);
      if (userId) await tx.insert(roomMemberships).values({ roomId, userId }).onConflictDoNothing();
      await tx.update(plans).set({ updatedAt: new Date() }).where(and(eq(plans.roomId, roomId), eq(plans.id, planId)));
      await tx.update(participantBatches).set({ participantIds: ids }).where(eq(participantBatches.requestId, parsed.requestId));
      return receipt(tx, roomId, planId, ids);
    });
  } };
}
export const participantBatchStore = createParticipantBatchStore(db);

export type ParticipantMutation = { status: "ok" } | { status: "not_found" } | { status: "forbidden" };
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/**
 * Edit/delete one attendee inside its room plan. Account-linked rows belong to that
 * account only; unlinked (guest/manual) rows follow the room-link capability.
 * Identity comes from the caller's server session, never the request body.
 */
export function createParticipantEditStore(database: typeof db) {
  async function mutate(roomId: string, planId: string, participantId: string, userId: string | undefined, write: (tx: Parameters<Parameters<typeof database.transaction>[0]>[0]) => Promise<unknown>): Promise<ParticipantMutation> {
    if (![roomId, planId, participantId].every(id => uuidPattern.test(id))) return { status: "not_found" };
    return database.transaction(async tx => {
      const [row] = await tx.select({ owner: participants.participantUserId }).from(participants)
        .where(and(eq(participants.id, participantId), eq(participants.roomId, roomId), eq(participants.planId, planId))).for("update");
      if (!row) return { status: "not_found" } as const;
      if (row.owner && row.owner !== userId) return { status: "forbidden" } as const;
      await write(tx);
      // Real mutation time feeds plan and room "last updated" ordering.
      await tx.update(plans).set({ updatedAt: new Date() }).where(and(eq(plans.roomId, roomId), eq(plans.id, planId)));
      return { status: "ok" } as const;
    });
  }
  const scope = (roomId: string, planId: string, participantId: string) => and(eq(participants.id, participantId), eq(participants.roomId, roomId), eq(participants.planId, planId));
  return {
    async edit(roomId: string, planId: string, participantId: string, input: unknown, userId?: string) {
      const fields = editParticipantSchema.parse(input);
      return mutate(roomId, planId, participantId, userId, tx => tx.update(participants).set(fields).where(scope(roomId, planId, participantId)));
    },
    async remove(roomId: string, planId: string, participantId: string, userId?: string) {
      // Batch receipts keep their original IDs, so a replay returns the stored response
      // and never re-inserts a deleted attendee.
      return mutate(roomId, planId, participantId, userId, tx => tx.delete(participants).where(scope(roomId, planId, participantId)));
    },
  };
}
export const participantEditStore = createParticipantEditStore(db);
