import { auth } from "@/auth";
import { getRoomBySlug } from "@/lib/db/queries";
import { planStore } from "@/lib/plans/store";
import { privateJson, writeGuard } from "@/lib/saved-places/http";
export const POST = auth(async (request, context) => {
  const rejected = writeGuard(request); if (rejected) return rejected;
  const userId = request.auth?.user?.id;
  if (!userId) return privateJson({ message: "로그인 후 모임을 저장할 수 있어요." }, 401);
  const { slug } = await (context as { params: Promise<{ slug: string }> }).params;
  const room = await getRoomBySlug(slug);
  if (!room) return privateJson({ message: "존재하지 않는 모임입니다." }, 404);
  try { await planStore.acceptRoomInvite(room.id, userId); return privateJson({ savedToAccount: true }); }
  catch { return privateJson({ message: "모임을 저장하지 못했어요." }, 503); }
});
