import { auth } from "@/auth";
import { getRoomBySlug } from "@/lib/db/queries";
import { planStore } from "@/lib/plans/store";
import { readPlanInput } from "@/lib/plans/http";
import { privateJson, writeGuard } from "@/lib/saved-places/http";
type Context = { params: Promise<{ slug: string }> };
export async function GET(_request: Request, { params }: Context) {
  const { slug } = await params; const room = await getRoomBySlug(slug);
  if (!room) return privateJson({ message: "존재하지 않는 모임입니다." }, 404);
  try { return privateJson({ plans: await planStore.list(room.id) }); }
  catch { return privateJson({ message: "약속 목록을 불러오지 못했어요." }, 503); }
}
export const POST = auth(async (request, context) => {
  const rejected = writeGuard(request); if (rejected) return rejected;
  const input = await readPlanInput(request); if (!input) return privateJson({ message: "약속 이름과 일시를 확인해주세요." }, 400);
  const { slug } = await (context as Context).params; const room = await getRoomBySlug(slug);
  if (!room) return privateJson({ message: "존재하지 않는 모임입니다." }, 404);
  try {
    const plan = await planStore.create(room.id, input, request.auth?.user?.id);
    return privateJson({ id: plan.id, name: plan.name }, 201);
  } catch { return privateJson({ message: "약속을 만들지 못했어요." }, 503); }
});
