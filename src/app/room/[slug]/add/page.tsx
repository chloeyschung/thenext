import Link from "next/link";
import { notFound } from "next/navigation";
import { JoinForm } from "@/components/JoinForm";
import { getRoomBySlug } from "@/lib/db/queries";

export const dynamic = "force-dynamic";

export default async function AddParticipantPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const room = await getRoomBySlug(slug);
  if (!room) notFound();
  return (
    <main data-focused-flow="join" className="app-page">
      <Link href={`/room/${slug}`} prefetch={false} className="back-link">← 모임으로 돌아가기</Link>
      <header className="page-heading">
        <h1>참여자 추가</h1>
        <p>{room.name ?? "모임"}에 함께할 분의 정보를 입력해주세요.</p>
      </header>
      <nav aria-label="참여 방식" className="mb-6 flex gap-2 text-sm">
        <Link href={`/room/${slug}/join`} prefetch={false} className="min-h-11 flex flex-1 items-center justify-center rounded-xl border border-slate-200 px-3">내 정보로 참여</Link>
        <span aria-current="page" className="min-h-11 flex flex-1 items-center justify-center rounded-xl bg-blue-50 px-3 font-semibold text-blue-700">다른 참여자 추가</span>
      </nav>
      <JoinForm key={`${slug}:manual`} slug={slug} participationSource="manual" />
    </main>
  );
}
