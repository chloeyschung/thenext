import Link from "next/link";
import { notFound } from "next/navigation";

import { ShareLink } from "@/components/ShareLink";
import { CalculateResults } from "@/components/CalculateResults";
import { getRoomBySlug, getRoomPlan, listParticipants } from "@/lib/db/queries";
import { roomStoredResults } from "@/lib/protections/results";
import type { Participant } from "@/types/domain";

import { planWhen, planPath } from "@/lib/plans/input";
import { PlanEditor } from "@/components/PlanEditor";
import { ParticipantActions } from "@/components/ParticipantActions";
import { auth } from "@/auth";

const travelOnly = (participant: Participant): Participant => {
  const copy = { ...participant };
  delete copy.canEdit;
  return copy;
};

export default async function RoomPage({
  params,
}: {
  params: Promise<{ slug: string; planId?: string }>;
}) {
  const { slug, planId } = await params;
  const plan = planId ? await getRoomPlan(slug, planId) : null;
  const room = planId ? plan : await getRoomBySlug(slug);
  if (!room) notFound();

  const base = planId ? planPath(slug, planId) : `/room/${slug}`;
  // Server session only: decides which rows show edit/delete controls.
  const viewerId = planId ? (await auth())?.user?.id : undefined;
  const participants = await listParticipants(room.roomId ?? room.id, room.id, ...(viewerId ? [viewerId] : []));
  const canSeeResults = participants.length >= 2;
  // Selection is read-only and revalidates the current participant/provider fingerprint.
  const saved = canSeeResults ? await roomStoredResults(room.id, participants) : null;
  const options = saved?.options ?? { kind: "restaurant" as const };
  const query = new URLSearchParams({ kind: options.kind ?? "restaurant", ...(options.food ? { food: options.food } : {}) });
  const resultsHref = `${base}/results?${query}`;

  return (
    <main className="app-page room-page">
      {planId && <Link href={`/room/${slug}`} prefetch={false} className="back-link">← 모임의 약속 목록</Link>}
      <header className="space-y-2">
        <h1 className="text-2xl font-bold tracking-tight">
          {room.name ?? "모임 중간지점 찾기"}
        </h1>
        <p className="text-sm text-neutral-600 dark:text-neutral-400">
          참여 링크를 보내 각자 오가는 장소를 입력해보세요.
        </p>
      </header>

      {planId && plan && <div className="space-y-3"><p className="text-sm font-medium text-slate-600">{planWhen(plan)}</p><PlanEditor slug={slug} planId={planId} initial={{ name: room.name, scheduledDate: plan.scheduledDate, scheduledTime: plan.scheduledTime }} /></div>}
      <p role="status" className="rounded-xl bg-blue-50 px-4 py-3 text-sm text-blue-800">{canSeeResults ? saved?.status === "cached" ? "함께 갈 장소 추천이 준비됐어요." : "이제 함께 갈 장소를 찾아볼 수 있어요." : "참여자를 기다리고 있어요. 2명 이상 입력하면 만날 곳을 찾을 수 있어요."}</p>
      <ShareLink slug={slug} invitePath={planId ? `${base}/join` : undefined} refreshStatus />

      <section className="space-y-3">
        <div className="flex items-center gap-2"><h2 className="font-semibold">
          참여자 <span className="text-neutral-500">{participants.length}명</span>
        </h2><Link href={`${base}/add`} prefetch={false} aria-label="참여자 추가" title="참여자 추가" className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl text-blue-600 hover:bg-blue-50"><svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 5v14M5 12h14" strokeLinecap="round" /></svg></Link></div>

        {participants.length === 0 ? (
          <p className="rounded-lg border border-dashed border-neutral-300 px-4 py-6 text-center text-sm text-neutral-500 dark:border-neutral-700">
            아직 아무도 입력하지 않았어요.
          </p>
        ) : (
          <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">
            {participants.map((participant) => {
              const summary = <div className="min-w-0 space-y-1 py-1">
                <div className="flex items-center gap-2"><span className="break-all font-semibold">{participant.name}</span>{participant.isMember === true && <span aria-label="로그인한 멤버" className="shrink-0 rounded-md bg-blue-50 px-2 py-1 text-xs font-medium text-blue-700">회원</span>}</div>
                <p className="break-words text-slate-500"><span className="mr-2 text-xs">갈 때 {participant.transportMode === "car" ? "자동차" : "대중교통"}</span>{participant.addressLabel}</p>
                <p className="break-words text-slate-500"><span className="mr-2 text-xs">돌아올 때 {(participant.returnTransportMode ?? participant.transportMode) === "car" ? "자동차" : "대중교통"}</span>{participant.homeAddressLabel ?? participant.addressLabel}</p>
              </div>;
              return <li key={participant.id} className="px-4 py-2 text-sm">
                {planId && participant.canEdit ? <ParticipantActions slug={slug} planId={planId} participant={travelOnly(participant)}>{summary}</ParticipantActions> : summary}
              </li>;
            })}
          </ul>
        )}
      </section>

      <div className="space-y-3">

        {canSeeResults ? saved?.status === "missing" ? (
          <CalculateResults slug={slug} planId={planId} options={options} hasSavedResult={false} resultsHref={resultsHref} />
        ) : saved?.status === "cached" ? (
          <Link
            href={resultsHref}
            prefetch={false}
            className="primary-button w-full"
          >
            추천 결과 보기
          </Link>
        ) : (
          <div className="space-y-3"><p role="status" className="text-sm text-slate-600">저장된 추천을 확인하지 못했어요. 새 추천은 실행하지 않았어요.</p><a href={base} className="secondary-button w-full">다시 확인하기</a></div>
        ) : (
          <p className="text-center text-sm text-neutral-500">
            2명 이상 입력하면 결과를 볼 수 있어요.
          </p>
        )}
      </div>
    </main>
  );
}
