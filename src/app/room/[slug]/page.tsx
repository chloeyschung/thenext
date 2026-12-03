import Link from "next/link";
import { notFound } from "next/navigation";
import { getRoomBySlug } from "@/lib/db/queries";
import { planStore } from "@/lib/plans/store";
import { partitionPlans, planPath, planWhen } from "@/lib/plans/input";
import { ShareLink } from "@/components/ShareLink";
export const dynamic = "force-dynamic";

export default async function RoomPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const room = await getRoomBySlug(slug);
  if (!room) notFound();
  const [plans, members] = await Promise.all([planStore.list(room.id), planStore.members(room.id)]);
  const groups = partitionPlans(plans);
  return <main className="app-page space-y-7">
    <Link href="/meetings" prefetch={false} className="back-link">← 내 모임</Link>
    <header className="page-heading"><p className="eyebrow">함께하는 모임</p><h1>{room.name ?? "우리 모임"}</h1><p>같은 사람들과, 매번 새로운 약속을 잡아요.</p></header>
    <Link href={`/room/${slug}/plans/new`} prefetch={false} className="primary-button w-full">새 약속 만들기</Link>
    {([ ["예정된 약속", groups.upcoming], ["일시 미정", groups.undated], ["지난 약속", groups.past] ] as const).map(([label, entries]) => <section key={label} className="space-y-3" aria-label={label}>
      <h2 className="text-base font-bold">{label} <span className="ml-1 font-normal text-slate-400">{entries.length}</span></h2>
      {entries.length ? <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">{entries.map(plan => <li key={plan.id}>
        <Link href={planPath(slug,plan.id)} prefetch={false} className="flex min-h-20 items-center justify-between gap-4 p-4 hover:bg-slate-50">
          <div className="min-w-0 space-y-1"><h3 className="break-words font-semibold text-slate-900">{plan.name ?? "이름 없는 약속"}</h3><p className="text-sm text-slate-600">{planWhen(plan)}</p><p className="text-xs text-slate-400">참여 {plan.participantCount}명 <span className="ml-2">업데이트 <time dateTime={plan.updatedAt.toISOString()}>{plan.updatedAt.toLocaleString("ko-KR",{timeZone:"Asia/Seoul",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit"})}</time></span></p></div>
          <span aria-hidden="true" className="text-slate-400">›</span>
        </Link>
      </li>)}</ul> : <p className="py-2 text-sm text-slate-400">{label === "예정된 약속" ? "예정된 약속이 없어요." : label === "지난 약속" ? "지난 약속이 없어요." : "날짜를 정하지 않은 약속이 없어요."}</p>}
    </section>)}
    <section className="space-y-3 border-t border-slate-100 pt-6"><h2 className="font-bold">모임 멤버 <span className="ml-1 font-normal text-slate-400">{members.length}명</span></h2>
      {members.length ? <ul className="flex flex-wrap gap-2">{members.map((member,index)=><li key={index} className="rounded-full bg-slate-100 px-3 py-2 text-sm">{member.name ?? "멤버"}</li>)}</ul> : <p className="text-sm text-slate-500">아직 가입한 멤버가 없어요.</p>}
      <ShareLink slug={slug} invitePath={`/room/${slug}/invite`} />
    </section>
  </main>;
}
