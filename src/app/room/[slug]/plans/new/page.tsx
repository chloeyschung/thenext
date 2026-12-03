import Link from "next/link";
import { notFound } from "next/navigation";
import { getRoomBySlug } from "@/lib/db/queries";
import { PlanForm } from "@/components/PlanForm";
export const dynamic = "force-dynamic";
export default async function NewPlanPage({params}:{params:Promise<{slug:string}>}) {
  const {slug}=await params;const room=await getRoomBySlug(slug);if(!room)notFound();
  return <main className="app-page"><Link href={`/room/${slug}`} prefetch={false} className="back-link">← 모임으로 돌아가기</Link><header className="page-heading"><p className="eyebrow">{room.name ?? "우리 모임"}</p><h1>새 약속 만들기</h1><p>날짜가 아직 정해지지 않아도 괜찮아요.</p></header><PlanForm slug={slug}/></main>;
}
