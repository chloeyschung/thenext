import { auth } from "@/auth";
import { profileStore } from "@/lib/profile/store";
import { readNicknameInput } from "@/lib/profile/input";
import { privateJson, writeGuard } from "@/lib/saved-places/http";

export const GET = auth(async request => {
  const userId = request.auth?.user?.id;
  if (!userId) return privateJson({ message: "로그인이 필요해요." }, 401);
  try {
    const profile = await profileStore.get(userId);
    return profile ? privateJson({ profile }) : privateJson({ message: "계정을 찾을 수 없어요." }, 404);
  } catch { return privateJson({ message: "내 정보를 불러오지 못했어요." }, 503); }
});

export const PATCH = auth(async request => {
  const userId = request.auth?.user?.id;
  if (!userId) return privateJson({ message: "로그인이 필요해요." }, 401);
  const rejected = writeGuard(request);
  if (rejected) return rejected;
  let input;
  try { input = await readNicknameInput(request); } catch { input = null; }
  if (!input) return privateJson({ message: "닉네임은 공백을 제외하고 1~30자로 입력해주세요. 줄바꿈은 사용할 수 없어요." }, 400);
  try {
    const profile = await profileStore.updateName(userId, input.name);
    return profile ? privateJson({ profile }) : privateJson({ message: "계정을 찾을 수 없어요." }, 404);
  } catch { return privateJson({ message: "닉네임을 저장하지 못했어요. 다시 시도해주세요." }, 503); }
});
