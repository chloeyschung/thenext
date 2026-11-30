import { redirect } from "next/navigation";
import Link from "next/link";
import { auth } from "@/auth";
import { savedPlaceStore } from "@/lib/saved-places/store";
import { SavedPlacesManager } from "@/components/SavedPlacesManager";

export default async function AccountPlacesPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/signin?callbackUrl=/account/places");
  const places = await savedPlaceStore.list(session.user.id);
  return <main className="mx-auto w-full max-w-xl flex-1 space-y-8 px-5 py-10 sm:py-14">
    <Link href="/account" className="text-sm font-semibold text-blue-600">← 마이페이지</Link>
    <div className="space-y-3"><p className="text-sm font-medium text-blue-600">{session.user.name || "나"}님의 공간</p><h1 className="text-3xl font-bold tracking-tight">내 장소</h1><p className="text-sm leading-6 text-slate-500">이 목록은 나만 볼 수 있어요. 모임에 참여할 때<br className="hidden sm:block" /> 직접 선택한 출발지와 귀가지만 함께 공유돼요.</p></div>
    <div className="flex flex-wrap items-center gap-4">
      <Link href="/#create-meeting" className="inline-flex rounded-xl bg-blue-600 px-5 py-3 font-semibold text-white hover:bg-blue-700">모임 만들기</Link>
      <Link href="/meetings" prefetch={false} className="text-sm font-semibold text-blue-600">내 모임 보기</Link>
    </div>
    <SavedPlacesManager initialPlaces={places} />
  </main>;
}
