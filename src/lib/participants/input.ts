import { z } from "zod";
import { addParticipantSchema } from "../validation";
export const MAX_MANUAL_PARTICIPANTS = 10;
export const manualBatchSchema = z.strictObject({
  requestId: z.uuid(),
  participants: z.array(addParticipantSchema).min(1).max(MAX_MANUAL_PARTICIPANTS)
    .refine(items => items.every(item => item.participationSource === "manual"), "다른 참여자만 추가할 수 있어요."),
});
export type ManualBatchInput = z.infer<typeof manualBatchSchema>;
export async function readParticipantBody(request: Request): Promise<unknown> {
  const reader = request.body?.getReader();
  if (!reader) return null;
  try {
    const chunks: Uint8Array[] = []; let size = 0;
    while (true) {
      const { done, value } = await reader.read(); if (done) break;
      size += value.byteLength;
      if (size > 32768) { await reader.cancel(); return null; }
      chunks.push(value);
    }
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch { return null; }
}
/** Account-linked rows belong to that account; unlinked rows follow the room-link capability. */
export function canManageParticipant(ownerUserId: string | null | undefined, viewerUserId: string | undefined) {
  return !ownerUserId || (Boolean(viewerUserId) && ownerUserId === viewerUserId);
}
