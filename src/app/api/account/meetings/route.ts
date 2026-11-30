import { auth } from "@/auth";
import { meetingStore } from "@/lib/meetings/store";
import { privateJson } from "@/lib/saved-places/http";

export const GET = auth(async request => {
  const userId = request.auth?.user?.id;
  if (!userId) return privateJson({ message: "로그인이 필요해요." }, 401);
  try { return privateJson({ meetings: await meetingStore.list(userId) }); }
  catch { return privateJson({ message: "내 모임을 불러오지 못했어요. 다시 시도해주세요." }, 503); }
});
