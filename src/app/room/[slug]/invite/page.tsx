import Link from "next/link";
import { notFound } from "next/navigation";
import { auth } from "@/auth";
import { getRoomBySlug } from "@/lib/db/queries";
import { planStore } from "@/lib/plans/store";
import { planPath, planWhen } from "@/lib/plans/input";
import { RoomInvite } from "@/components/RoomInvite";
export const dynamic = "force-dynamic";
export default async function InvitePage({params}:{params:Promise<{slug:string}>}) {
  const {slug}=await params;const room=await getRoomBySlug(slug);if(!room)notFound();
  const [session,plans]=await Promise.all([auth(),planStore.list(room.id)]);
  return <main className="app-page space-y-6"><header className="page-heading"><p className="eyebrow">모임 초대</p><h1>{room.name ?? "우리 모임"}</h1><p>모임을 저장하고, 함께할 약속을 골라주세요.</p></header>
    <RoomInvite slug={slug} name={room.name} signedIn={Boolean(session?.user?.id)} />
    <section className="space-y-3"><h2 className="font-bold">참여할 약속 선택</h2>{plans.length ? <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200">{plans.map(plan=><li key={plan.id}><Link href={`${planPath(slug,plan.id)}/join`} prefetch={false} className="block space-y-1 p-4"><span className="block font-semibold">{plan.name ?? "이름 없는 약속"}</span><span className="text-sm text-slate-500">{planWhen(plan)}</span></Link></li>)}</ul> : <p className="text-sm text-slate-500">아직 약속이 없어요.</p>}</section>
    <Link href={`/room/${slug}`} prefetch={false} className="secondary-button w-full">모임 둘러보기</Link>
  </main>;
}
