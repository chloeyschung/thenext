import Form from "next/form";
import Link from "next/link";
import { notFound } from "next/navigation";

import { CandidateCard } from "@/components/CandidateCard";
import { CalculateResults } from "@/components/CalculateResults";
import { KakaoMap } from "@/components/KakaoMap";
import { getRoomBySlug, listParticipants } from "@/lib/db/queries";
import { storedResults } from "@/lib/protections/results";
import { parseCandidateQuery } from "@/lib/midpoint/options";

// Rendering only reads exact stored results. Never acquire a lease or call providers here.
export const dynamic = "force-dynamic";

export default async function ResultsPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams?: Promise<{ kind?: string | string[]; food?: string | string[] }>;
}) {
  const options = parseCandidateQuery((await searchParams) ?? {});
  if (!options) return <main className="mx-auto max-w-md px-6 py-12"><h1>추천 종류 또는 음식종류를 확인해 주세요</h1><p>음식종류는 식당 추천에서 40자 이내로 입력해 주세요.</p><Link prefetch={false} href="?kind=restaurant">식당 추천으로 돌아가기</Link></main>;
  const { kind, food } = options;
  const { slug } = await params;
  const room = await getRoomBySlug(slug);
  if (!room) notFound();

  const participants = await listParticipants(room.id);

  if (participants.length < 2) {
    return (
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-6 px-6 py-12 text-center">
        <h1 className="text-xl font-semibold">아직 결과를 볼 수 없어요</h1>
        <p className="text-neutral-600 dark:text-neutral-400">
          최소 2명이 출발지를 입력해야 중간지점을 찾을 수 있어요.
        </p>
        <Link
          href={`/room/${slug}`}
          className="rounded-lg border border-neutral-300 px-4 py-3 font-medium dark:border-neutral-700"
        >
          참여 링크 공유하러 가기
        </Link>
      </main>
    );
  }

  const result = await storedResults(room.id, participants, options);
  const { candidates } = result;
  const regionSelection = candidates[0]?.regionSelection;
  if (result.status === "busy" || result.status === "unavailable") {
    return (
      <main className="mx-auto flex max-w-md flex-col gap-6 px-6 py-12 text-center">
        <h1 className="text-xl font-semibold">결과 안내</h1>
        <p role="status">{result.message}</p>
        <Link href={`/room/${slug}`}>모임 화면으로 돌아가기</Link>
      </main>
    );
  }
  const quotaLimited = candidates.some((candidate) => candidate.etas.some((eta) => eta.estimateReason === "quota"));
  const protectionUnavailable = candidates.some((candidate) => candidate.etas.some((eta) => eta.estimateReason === "protection-unavailable"));
  const hasEstimates = candidates.some((candidate) =>
    candidate.etas.some((eta) => eta.estimated),
  );

  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-8 px-6 py-12">
      <header className="space-y-2">
        <nav aria-label="추천 종류" className="flex gap-2 text-sm">
          <Link prefetch={false} aria-current={kind === "restaurant" ? "page" : undefined} href={`/room/${slug}/results?kind=restaurant`} className="rounded-lg border px-3 py-2 aria-[current=page]:border-blue-600 aria-[current=page]:text-blue-600">식당 추천</Link>
          <Link prefetch={false} aria-current={kind === "station" ? "page" : undefined} href={`/room/${slug}/results?kind=station`} className="rounded-lg border px-3 py-2 aria-[current=page]:border-blue-600 aria-[current=page]:text-blue-600">역 주변</Link>
        </nav>
        <h1 className="text-2xl font-bold tracking-tight">
          {room.name ? `${room.name} — ` : ""}{kind === "restaurant" ? "식당 추천" : "역 주변"}
        </h1>
        <p className="text-sm text-neutral-600 dark:text-neutral-400">
          {participants.length}명의 출발지·귀가지와 각 방향의 이동수단을 반영해, 가장 오래 걸리는 사람의
          왕복 합계가 짧은 순서로 골랐어요. 동점이면 전원의 왕복 시간 합이 짧은 곳을 먼저 보여줘요.
        </p>
        <p className="text-xs text-neutral-500">출발지 → 모임 장소 → 귀가지의 경로 비교예요. 실제 출발시각·모임 종료시각·시간표·막차를 예측하지 않아요.</p>
        <p className="text-xs text-neutral-500">조건을 바꾸거나 이 화면을 다시 열면 저장된 결과만 조회해요. 새 계산은 아래 계산 버튼으로만 시작해요.</p>
        {kind === "restaurant" && <>
          <p className="text-xs text-neutral-500">서로 떨어진 지역 후보 최대 3곳의 왕복 경로를 먼저 비교하고, 선택된 최대 2개 지역 주변 1km에서 식당 최대 5곳을 다시 비교해요. 전체 지역의 최적해나 맛·평점 순위가 아니며, 입력하지 않은 음식 취향은 반영하지 않아요.</p>
          <Form action={`/room/${slug}/results`} prefetch={false} className="space-y-2">
            <input type="hidden" name="kind" value="restaurant" />
            <label htmlFor="food" className="block text-sm font-medium">음식종류 (선택)</label>
            <input id="food" name="food" maxLength={40} defaultValue={food ?? ""} placeholder="예: 한식, 국수, 채식" className="w-full rounded-lg border px-3 py-2" aria-describedby="food-help" />
            <p id="food-help" className="text-xs text-neutral-500">카카오 음식점 키워드 검색에 반영해요. 메뉴·알레르기·채식 보장은 아니에요. 가격·영업시간·평점 조건은 제공하지 않으니 카카오맵이나 식당에 확인해 주세요.</p>
            <button type="submit" className="rounded-lg border px-3 py-2 text-sm">이 조건의 저장된 결과 보기</button>
          </Form>
        </>}
      </header>

      <CalculateResults key={`${kind}:${food ?? ""}:${result.computedAt ?? "missing"}`} slug={slug} options={options} hasSavedResult={result.status === "cached"} />
      {result.status === "missing" && <p role="status">{result.message}</p>}
      {quotaLimited && <p role="status" className="text-sm text-amber-700">대중교통 호출량 보호 한도에 도달해 일부 시간은 직선거리 추정치예요. 실제 API 잔여량과는 다를 수 있어요.</p>}
      {protectionUnavailable && <p role="status" className="text-sm text-amber-700">호출량 보호 상태를 확인할 수 없어 대중교통 조회를 차단하고 추정치로 표시했어요.</p>}
      {result.computedAt && <p className="text-xs text-neutral-500">계산 시각: <time dateTime={result.computedAt}>{new Date(result.computedAt).toLocaleString("ko-KR", { timeZone: "Asia/Seoul", year: "numeric", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit" })}</time> (한국시간). 저장된 결과는 시간이 지나도 자동으로 다시 계산하지 않아요.</p>}
      {kind === "restaurant" && regionSelection && <section aria-label="지역 비교 결과" className="space-y-2 text-sm">
        <h2 className="font-semibold">1단계 · 지역 왕복 경로 비교</h2>
        {regionSelection.fallback && <p role="status">주변 역을 찾지 못해 중심점 폴백 한 곳만 비교했어요. 이동하기 가장 좋은 지역이라는 뜻은 아니에요.</p>}
        {regionSelection.partial && <p role="status">일부 지역은 왕복 경로 조회 불가 또는 호출량 보호로 제외했어요. 전원의 실제 경로가 확인된 지역끼리만 선택했어요.</p>}
        <ul>{regionSelection.evaluated.map(region => <li key={region.id}>
          {region.name} · 최장 왕복 {region.maxMinutes}분 · {region.etas.some(eta => eta.estimated) ? "추정 포함 · 선택 제외" : "실제 경로 조회"}
          {regionSelection.selectedIds.includes(region.id) ? " · 선택" : ""}
        </li>)}</ul>
        <h2 className="font-semibold">2단계 · {food ? `${food} 키워드 ` : ""}식당 왕복 경로 비교</h2>
        <p>아래 시간은 지역 대표점이 아닌 실제 식당 좌표로 다시 조회했어요. 각 구간의 실제·추정 표시는 카드에서 확인해 주세요.</p>
      </section>}
      {result.status === "cached" && <KakaoMap participants={participants} candidates={candidates} />}
      {result.status === "cached" && kind === "restaurant" && candidates.length === 0 && <p role="status" className="text-sm text-neutral-600">선택한 지역 주변 1km 이내에서 조건에 맞는 식당을 찾지 못했어요. 음식종류를 비우거나 역 주변을 선택해 주세요.</p>}

      <div className="space-y-4">
        {candidates.map((candidate, index) => (
          <CandidateCard
            key={candidate.id}
            rank={index + 1}
            candidate={candidate}
          />
        ))}
      </div>

      {hasEstimates && (
        <p className="text-xs text-neutral-500">
          * &quot;추정&quot; 표시는 한 구간 이상이 호출량 보호 또는 길찾기 조회 불가로 직선거리 기반 계산을 포함한다는 뜻이에요.
        </p>
      )}

      <Link
        href={`/room/${slug}`}
        className="text-center text-sm text-neutral-500 underline underline-offset-4"
      >
        모임 화면으로 돌아가기
      </Link>
    </main>
  );
}
