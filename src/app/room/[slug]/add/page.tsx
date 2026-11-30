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
      <JoinForm slug={slug} participationSource="manual" />
    </main>
  );
}
