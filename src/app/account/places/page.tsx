import { redirect } from "next/navigation";
import Link from "next/link";
import { auth } from "@/auth";
import { savedPlaceStore } from "@/lib/saved-places/store";
import { SavedPlacesManager } from "@/components/SavedPlacesManager";

export default async function AccountPlacesPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/signin?callbackUrl=/account/places");
  const places = await savedPlaceStore.list(session.user.id);
  return <main className="app-page places-page">
    <Link href="/account" className="back-link"><span aria-hidden="true">←</span> 마이페이지</Link>
    <div className="page-heading"><h1>내 장소</h1><p>나만 볼 수 있는 장소예요. 모임에서는 직접 선택한 출발지와 귀가지만 공유돼요.</p></div>
    <SavedPlacesManager initialPlaces={places} />
  </main>;
}
