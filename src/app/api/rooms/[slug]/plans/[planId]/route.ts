import { auth } from "@/auth";
import { getRoomBySlug } from "@/lib/db/queries";
import { planStore } from "@/lib/plans/store";
import { readPlanInput } from "@/lib/plans/http";
import { privateJson, writeGuard } from "@/lib/saved-places/http";
type Context = { params: Promise<{ slug: string; planId: string }> };
export const PATCH = auth(async (request, context) => {
  const rejected = writeGuard(request); if (rejected) return rejected;
  const input = await readPlanInput(request); if (!input) return privateJson({ message: "약속 이름과 일시를 확인해주세요." }, 400);
  const { slug, planId } = await (context as Context).params; const room = await getRoomBySlug(slug);
  if (!room || !await planStore.get(room.id, planId)) return privateJson({ message: "존재하지 않는 약속입니다." }, 404);
  try {
    const plan = await planStore.edit(room.id, planId, input, request.auth?.user?.id);
    return plan ? privateJson({ id: plan.id, name: plan.name }) : privateJson({ message: "약속을 만든 계정으로 로그인해주세요." }, 403);
  } catch { return privateJson({ message: "약속을 수정하지 못했어요." }, 503); }
});
