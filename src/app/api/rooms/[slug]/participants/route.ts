import { auth } from "@/auth";
import { addParticipant, getRoomBySlug, getRoomPlan } from "@/lib/db/queries";
import { addParticipantSchema } from "@/lib/validation";
import { planStore } from "@/lib/plans/store";
import { manualBatchSchema, readParticipantBody } from "@/lib/participants/input";
import { participantBatchStore } from "@/lib/participants/store";
import { privateJson, writeGuard } from "@/lib/saved-places/http";

export const POST = auth(async (request, context) => {
  const rejected = writeGuard(request);
  if (rejected) return rejected;
  const { slug, planId } = await (context as { params: Promise<{ slug: string; planId?: string }> }).params;
  const room = planId ? await getRoomPlan(slug, planId) : await getRoomBySlug(slug);
  if (!room) return privateJson({ message: "존재하지 않는 모임입니다." }, 404);
  const body = await readParticipantBody(request);
  if (body && typeof body === "object" && ("participants" in body || "requestId" in body)) {
    const batch = manualBatchSchema.safeParse(body);
    if (!batch.success) {
      const issue = batch.error.issues[0];
      const index = typeof issue?.path[1] === "number" ? issue.path[1] : undefined;
      return privateJson({ message: index !== undefined ? `${index + 1}번째 참여자: ${issue?.message}` : "참여자는 1~10명까지 추가할 수 있어요. 입력값을 확인해주세요.", index }, 400);
    }
    const roomId = room.roomId ?? room.id;
    const targetPlanId = planId ? room.id : (await planStore.initial(roomId))?.id;
    if (!targetPlanId) return privateJson({ message: "존재하지 않는 약속입니다." }, 404);
    try {
      const result = await participantBatchStore.add(roomId, targetPlanId, batch.data, request.auth?.user?.id);
      return privateJson({ ...result, count: result.ids.length, roomName: "roomName" in room ? room.roomName : room.name, savedToAccount: Boolean(request.auth?.user?.id) }, 201);
    } catch (error) {
      if (error instanceof Error && error.message === "IDEMPOTENCY_CONFLICT") return privateJson({ message: "이미 사용한 요청이에요. 원래 입력으로 다시 시도해주세요." }, 409);
      return privateJson({ message: "추가하지 못했어요. 입력을 유지한 채 다시 시도해주세요." }, 503);
    }
  }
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
