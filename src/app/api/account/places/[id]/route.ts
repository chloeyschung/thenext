import { auth } from "@/auth";
import { savedPlaceStore } from "@/lib/saved-places/store";
import { privateJson, readPlaceInput, writeGuard } from "@/lib/saved-places/http";
import { z } from "zod";

export const PATCH = auth(async (request, context) => {
  const userId = request.auth?.user?.id;
  if (!userId) return privateJson({ message: "로그인이 필요해요." }, 401);
  const rejected = writeGuard(request);
  if (rejected) return rejected;
  const { id } = await context.params;
  if (!z.uuid().safeParse(id).success) return privateJson({ message: "장소를 찾을 수 없어요." }, 404);
  let input;
  try { input = await readPlaceInput(request); } catch { input = null; }
  if (!input) return privateJson({ message: "장소와 이름을 확인해주세요." }, 400);
  try {
    const place = await savedPlaceStore.update(userId, id, input);
    return place ? privateJson({ place }) : privateJson({ message: "장소를 찾을 수 없어요." }, 404);
  } catch {
    return privateJson({ message: "장소를 수정하지 못했어요." }, 503);
  }
});

export const DELETE = auth(async (request, context) => {
  const userId = request.auth?.user?.id;
  if (!userId) return privateJson({ message: "로그인이 필요해요." }, 401);
  const rejected = writeGuard(request);
  if (rejected) return rejected;
  const { id } = await context.params;
  if (!z.uuid().safeParse(id).success) return privateJson({ message: "장소를 찾을 수 없어요." }, 404);
  try {
    return await savedPlaceStore.remove(userId, id) ? privateJson({ deleted: true }) : privateJson({ message: "장소를 찾을 수 없어요." }, 404);
  } catch {
    return privateJson({ message: "장소를 삭제하지 못했어요." }, 503);
  }
});
