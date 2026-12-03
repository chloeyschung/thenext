import Link from "next/link";
import { notFound } from "next/navigation";
import { ManualParticipantForm } from "@/components/ManualParticipantForm";
import { getRoomBySlug, getRoomPlan } from "@/lib/db/queries";

export const dynamic = "force-dynamic";

export default async function AddParticipantPage({ params }: { params: Promise<{ slug: string; planId?: string }> }) {
  const { slug, planId } = await params;
  const room = planId ? await getRoomPlan(slug, planId) : await getRoomBySlug(slug);
  if (!room) notFound();
  const base = `/room/${slug}${planId ? `/plans/${planId}` : ""}`;
  return (
    <main data-focused-flow="join" className="app-page">
      <Link href={base} prefetch={false} className="back-link">← {planId ? "약속으로 돌아가기" : "모임으로 돌아가기"}</Link>
      <header className="page-heading">
        <h1>참여자 추가</h1>
        <p>{room.name ?? "모임"}에 함께할 분의 정보를 입력해주세요.</p>
      </header>
      <nav aria-label="참여 방식" className="mb-6 flex gap-2 text-sm">
        <Link href={`${base}/join`} prefetch={false} className="min-h-11 flex flex-1 items-center justify-center rounded-xl border border-slate-200 px-3">내 정보로 참여</Link>
        <span aria-current="page" className="min-h-11 flex flex-1 items-center justify-center rounded-xl bg-blue-50 px-3 font-semibold text-blue-700">다른 참여자 추가</span>
      </nav>
      <ManualParticipantForm key={`${slug}:${planId ?? "initial"}:manual`} slug={slug} planId={planId} />
    </main>
  );
}
