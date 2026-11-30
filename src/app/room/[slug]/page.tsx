import Link from "next/link";
import { notFound } from "next/navigation";

import { ShareLink } from "@/components/ShareLink";
import { getRoomBySlug, listParticipants } from "@/lib/db/queries";

export const dynamic = "force-dynamic";

export default async function RoomPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const room = await getRoomBySlug(slug);
  if (!room) notFound();

  const participants = await listParticipants(room.id);
  const canSeeResults = participants.length >= 2;

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-8 px-6 py-12">
      <header className="space-y-2">
        <h1 className="text-2xl font-bold tracking-tight">
          {room.name ?? "모임 중간지점 찾기"}
        </h1>
        <p className="text-sm text-neutral-600 dark:text-neutral-400">
          아래 링크를 공유하고, 각자 출발지·귀가지와 갈 때·돌아올 때 이동수단을 입력해주세요.
        </p>
      </header>

      <p role="status" className="rounded-xl bg-blue-50 px-4 py-3 text-sm text-blue-800">{canSeeResults ? "2명 이상 입력했어요. 원할 때 결과를 확인해보세요." : "참여자를 기다리고 있어요. 2명 이상 입력하면 결과를 볼 수 있어요."}</p>
      <ShareLink slug={slug} refreshStatus />

      <section className="space-y-3">
        <h2 className="font-semibold">
          참여자 <span className="text-neutral-500">{participants.length}명</span>
        </h2>

        {participants.length === 0 ? (
          <p className="rounded-lg border border-dashed border-neutral-300 px-4 py-6 text-center text-sm text-neutral-500 dark:border-neutral-700">
            아직 아무도 입력하지 않았어요.
          </p>
        ) : (
          <ul className="divide-y divide-neutral-200 rounded-lg border border-neutral-300 dark:divide-neutral-800 dark:border-neutral-700">
            {participants.map((participant) => (
              <li
                key={participant.id}
                className="space-y-1 px-4 py-3 text-sm"
              >
                <span className="font-medium">{participant.name}</span>
                <p className="break-words text-neutral-500">갈 때 · {participant.transportMode === "car" ? "자동차" : "대중교통"} · {participant.addressLabel}</p>
                <p className="break-words text-neutral-500">돌아올 때 · {(participant.returnTransportMode ?? participant.transportMode) === "car" ? "자동차" : "대중교통"} · {participant.homeAddressLabel ?? participant.addressLabel}</p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="space-y-3">
        <Link
          href={`/room/${slug}/join`}
          className="block w-full rounded-lg border border-neutral-900 px-4 py-3 text-center font-medium dark:border-neutral-100"
        >
          나도 출발지·귀가지 입력하기
        </Link>

        {canSeeResults ? (
          <Link
            href={`/room/${slug}/results`}
            prefetch={false}
            className="block w-full rounded-lg bg-neutral-900 px-4 py-3 text-center font-medium text-white dark:bg-neutral-100 dark:text-neutral-900"
          >
            결과 보기
          </Link>
        ) : (
          <p className="text-center text-sm text-neutral-500">
            2명 이상 입력하면 결과를 볼 수 있어요.
          </p>
        )}
      </div>
    </main>
  );
}
