import { auth } from "@/auth";
import { addParticipant, getRoomBySlug, getRoomPlan } from "@/lib/db/queries";
import { addParticipantSchema } from "@/lib/validation";
import { privateJson, writeGuard } from "@/lib/saved-places/http";

export const POST = auth(async (request, context) => {
  const rejected = writeGuard(request);
  if (rejected) return rejected;
  const { slug, planId } = await (context as { params: Promise<{ slug: string; planId?: string }> }).params;
  const room = planId ? await getRoomPlan(slug, planId) : await getRoomBySlug(slug);
  if (!room) return privateJson({ message: "존재하지 않는 모임입니다." }, 404);
  const body = await request.json().catch(() => null);
  const parsed = addParticipantSchema.safeParse(body);
  if (!parsed.success) return privateJson({ message: parsed.error.issues[0]?.message ?? "입력값을 확인해주세요." }, 400);
  const userId = request.auth?.user?.id;
  try {
    const participant = await addParticipant({ roomId: room.roomId ?? room.id, ...(planId ? { planId: room.id } : {}), ...parsed.data }, userId);
    return privateJson({ id: participant.id, roomName: "roomName" in room ? room.roomName : room.name, savedToAccount: Boolean(userId) }, 201);
  } catch {
    return privateJson({ message: "제출하지 못했어요. 잠시 후 다시 시도해주세요." }, 503);
  }
});
