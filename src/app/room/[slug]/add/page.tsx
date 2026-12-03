import Link from "next/link";
import { notFound } from "next/navigation";
import { ManualParticipantForm } from "@/components/ManualParticipantForm";
import { ParticipationTabs } from "@/components/ParticipationTabs";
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
      <ParticipationTabs base={base} active="manual">
        <ManualParticipantForm key={`${slug}:${planId ?? "initial"}:manual`} slug={slug} planId={planId} />
      </ParticipationTabs>
    </main>
  );
}
