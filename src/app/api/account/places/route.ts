import { auth } from "@/auth";
import { savedPlaceStore } from "@/lib/saved-places/store";
import { privateJson, readPlaceInput, writeGuard } from "@/lib/saved-places/http";

export const POST = auth(async (request) => {
  const userId = request.auth?.user?.id;
  if (!userId) return privateJson({ message: "로그인이 필요해요." }, 401);
  const rejected = writeGuard(request);
  if (rejected) return rejected;
  let input;
  try { input = await readPlaceInput(request); } catch { input = null; }
  if (!input) return privateJson({ message: "장소와 이름을 확인해주세요." }, 400);
  try {
    return privateJson({ place: await savedPlaceStore.create(userId, input) }, 201);
  } catch {
    return privateJson({ message: "장소를 저장하지 못했어요." }, 503);
  }
});

export const GET = auth(async (request) => {
  const userId = request.auth?.user?.id;
  const headers = { "Cache-Control": "private, no-store" };
  if (!userId) return Response.json({ message: "로그인이 필요해요." }, { status: 401, headers });
  try {
    return Response.json({ places: await savedPlaceStore.list(userId) }, { headers });
  } catch {
    return Response.json({ message: "장소를 불러오지 못했어요." }, { status: 503, headers });
  }
});
