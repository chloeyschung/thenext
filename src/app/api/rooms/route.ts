import { auth } from "@/auth";
import { createRoom } from "@/lib/db/queries";
import { createRoomSchema } from "@/lib/validation";
import { privateJson, writeGuard } from "@/lib/saved-places/http";

export const POST = auth(async (request) => {
  const rejected = writeGuard(request);
  if (rejected) return rejected;
  const body = await request.json().catch(() => ({}));
  const parsed = createRoomSchema.safeParse(body);
  if (!parsed.success) return privateJson({ message: "모임 이름을 확인해주세요." }, 400);
  const userId = request.auth?.user?.id;
  try {
    const room = await createRoom(parsed.data.name?.trim() || null, userId);
    return privateJson({ slug: room.slug, name: room.name, savedToAccount: Boolean(userId) }, 201);
  } catch {
    return privateJson({ message: "모임을 만들지 못했어요. 잠시 후 다시 시도해주세요." }, 503);
  }
});
