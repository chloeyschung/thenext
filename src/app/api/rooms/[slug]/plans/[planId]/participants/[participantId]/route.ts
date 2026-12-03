import { auth } from "@/auth";
import { getRoomPlan } from "@/lib/db/queries";
import { readParticipantBody } from "@/lib/participants/input";
import { participantEditStore, type ParticipantMutation } from "@/lib/participants/store";
import { privateJson, writeGuard } from "@/lib/saved-places/http";
import { editParticipantSchema } from "@/lib/validation";

type Context = { params: Promise<{ slug: string; planId: string; participantId: string }> };
const notFound = () => privateJson({ message: "참여자를 찾을 수 없어요." }, 404);
function outcome(result: ParticipantMutation, done: string) {
  if (result.status === "not_found") return notFound();
  if (result.status === "forbidden") return privateJson({ message: "본인 계정으로 로그인해야 바꿀 수 있어요." }, 403);
  return privateJson({ message: done });
}
// Scope is room slug -> plan -> participant; identity is the Auth.js session only.
async function scope(context: unknown) {
  const { slug, planId, participantId } = await (context as Context).params;
  const plan = await getRoomPlan(slug, planId);
  return plan ? { roomId: plan.roomId ?? plan.id, planId: plan.id, participantId } : null;
}

export const PATCH = auth(async (request, context) => {
  const rejected = writeGuard(request); if (rejected) return rejected;
  const target = await scope(context); if (!target) return notFound();
  const parsed = editParticipantSchema.safeParse(await readParticipantBody(request));
  if (!parsed.success) return privateJson({ message: parsed.error.issues[0]?.message ?? "입력값을 확인해주세요." }, 400);
  try {
    return outcome(await participantEditStore.edit(target.roomId, target.planId, target.participantId, parsed.data, request.auth?.user?.id), "수정했어요.");
  } catch { return privateJson({ message: "수정하지 못했어요. 다시 시도해주세요." }, 503); }
});

export const DELETE = auth(async (request, context) => {
  const rejected = writeGuard(request); if (rejected) return rejected;
  const target = await scope(context); if (!target) return notFound();
  try {
    return outcome(await participantEditStore.remove(target.roomId, target.planId, target.participantId, request.auth?.user?.id), "삭제했어요.");
  } catch { return privateJson({ message: "삭제하지 못했어요. 다시 시도해주세요." }, 503); }
});
