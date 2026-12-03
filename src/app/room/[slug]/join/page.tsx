import Link from "next/link";
import { notFound } from "next/navigation";
import type { SavedPlace } from "@/lib/saved-places/http";

import { JoinForm } from "@/components/JoinForm";
import { getRoomBySlug, getRoomPlan } from "@/lib/db/queries";
import { auth } from "@/auth";
import { savedPlaceStore } from "@/lib/saved-places/store";

export const dynamic = "force-dynamic";

export default async function JoinPage({
  params,
}: {
  params: Promise<{ slug: string; planId?: string }>;
}) {
  const { slug, planId } = await params;
  const room = planId ? await getRoomPlan(slug, planId) : await getRoomBySlug(slug);
  if (!room) notFound();
  const base = `/room/${slug}${planId ? `/plans/${planId}` : ""}`;
  const session = await auth();
  const user = session?.user?.id ? session.user : null;
  let savedPlaces: SavedPlace[] = [];
  let savedPlacesError = false;
  if (user) {
    try { savedPlaces = await savedPlaceStore.list(user.id); }
    catch { savedPlacesError = true; }
  }

  return (
    <main data-focused-flow="join" className="app-page flex flex-col gap-8">
      <Link href={base} prefetch={false} className="back-link">← 약속으로 돌아가기</Link>
      <header className="space-y-2">
        <h1 className="text-2xl font-bold tracking-tight">
          {room.name ?? "모임 중간지점 찾기"}
        </h1>
        <p className="text-sm text-neutral-600 dark:text-neutral-400">
          출발지와 귀가지, 오가는 이동수단을 알려주세요. 왕복 부담을 비교해 만날 곳을 찾아드려요.
        </p>
      </header>

      <nav aria-label="참여 방식" className="flex gap-2 text-sm">
        <span aria-current="page" className="min-h-11 flex flex-1 items-center justify-center rounded-xl bg-blue-50 px-3 font-semibold text-blue-700">내 정보로 참여</span>
        <Link href={`${base}/add`} prefetch={false} className="min-h-11 flex flex-1 items-center justify-center rounded-xl border border-slate-200 px-3">다른 참여자 추가</Link>
      </nav>
      <JoinForm key={`${slug}:${planId ?? "initial"}:self:${user?.id ?? "guest"}`} slug={slug} planId={planId} savedPlaces={savedPlaces} signedInSelf={Boolean(user)} initialName={user?.name ?? ""} savedPlacesError={savedPlacesError} />
    </main>
  );
}
