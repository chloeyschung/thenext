import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { savedPlaceStore } from "@/lib/saved-places/store";
import { SavedPlacesManager } from "@/components/SavedPlacesManager";

export default async function AccountPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/signin?callbackUrl=/account");
  const places = await savedPlaceStore.list(session.user.id);
  return <main className="mx-auto w-full max-w-xl flex-1 space-y-8 px-5 py-10 sm:py-14">
    <div className="space-y-3"><p className="text-sm font-medium text-blue-600">{session.user.name || "나"}님의 공간</p><h1 className="text-3xl font-bold tracking-tight">내 장소</h1><p className="text-sm leading-6 text-slate-500">이 목록은 나만 볼 수 있어요. 모임에 참여할 때<br className="hidden sm:block" /> 직접 선택한 출발지와 귀가지만 함께 공유돼요.</p></div>
    <SavedPlacesManager initialPlaces={places} />
  </main>;
}
