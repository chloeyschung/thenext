import Form from "next/form";
import Link from "next/link";
import { notFound } from "next/navigation";

import { CandidateCard } from "@/components/CandidateCard";
import { CalculateResults } from "@/components/CalculateResults";
import { KakaoMap } from "@/components/KakaoMap";
import { getRoomBySlug, getRoomPlan, listParticipants } from "@/lib/db/queries";
import { storedResults } from "@/lib/protections/results";
import { parseCandidateQuery } from "@/lib/midpoint/options";

// Rendering only reads exact stored results. Never acquire a lease or call providers here.
export const dynamic = "force-dynamic";

export default async function ResultsPage({ params, searchParams }: {
  params: Promise<{ slug: string; planId?: string }>;
  searchParams?: Promise<{ kind?: string | string[]; food?: string | string[] }>;
}) {
  const options = parseCandidateQuery((await searchParams) ?? {});
  if (!options) return <main className="app-page"><h1>추천 종류 또는 음식종류를 확인해 주세요</h1><p>음식종류는 식당 추천에서 40자 이내로 입력해 주세요.</p><Link prefetch={false} href="?kind=restaurant">식당 추천으로 돌아가기</Link></main>;
  const { kind, food } = options;
  const { slug, planId } = await params;
  const room = planId ? await getRoomPlan(slug, planId) : await getRoomBySlug(slug);
  if (!room) notFound();
  const base = `/room/${slug}${planId ? `/plans/${planId}` : ""}`;
  const participants = await listParticipants(room.roomId ?? room.id, room.id);
  if (participants.length < 2) return <main className="app-page space-y-6">
    <h1 className="text-xl font-semibold">아직 결과를 볼 수 없어요</h1><p>최소 2명이 출발지를 입력해야 만날 곳을 찾을 수 있어요.</p>
    <Link href={base} prefetch={false} className="secondary-button">참여 링크 공유하러 가기</Link>
  </main>;

  const result = await storedResults(room.id, participants, options);
  const { candidates } = result;
  const regionSelection = candidates[0]?.regionSelection;
  const saved = result.status === "cached";
  const hasEstimates = candidates.some(candidate => candidate.etas.some(eta => eta.estimated));
  const quotaLimited = candidates.some(candidate => candidate.etas.some(eta => eta.estimateReason === "quota"));
  const protectionUnavailable = candidates.some(candidate => candidate.etas.some(eta => eta.estimateReason === "protection-unavailable"));
  const calculator = <CalculateResults key={`${kind}:${food ?? ""}:${result.computedAt ?? "missing"}`} slug={slug} planId={planId} options={options} hasSavedResult={saved} />;

  return <main className="app-page space-y-6">
    <Link href={base} prefetch={false} className="back-link">← {planId ? "약속으로 돌아가기" : "모임으로 돌아가기"}</Link>
    <header className="space-y-2">
      <p className="text-sm text-slate-500">{room.name ?? "우리 모임"} / {participants.length}명</p>
      <h1 className="text-2xl font-bold tracking-tight">{result.status === "missing" ? "아직 추천 장소를 찾지 않았어요" : saved ? "추천 장소" : "추천을 불러오지 못했어요"}</h1>
      <p className="text-sm text-slate-600">{kind === "restaurant" ? food ? `${food} 식당` : "식당 전체" : "역 주변"}{saved && candidates.length > 0 ? " — 오가는 시간이 가장 긴 사람도 덜 힘든 순서예요." : ""}</p>
    </header>

    {result.status === "missing" && <section className="space-y-3">
      <p className="text-sm text-slate-600">이 조건으로 만날 곳을 찾아보세요. 버튼을 누르면 오가는 시간을 비교해요.</p>
      {calculator}
    </section>}
    {(result.status === "unavailable" || result.status === "busy") && <section className="space-y-3">
      <p role="status">잠시 후 다시 확인해주세요. 새 추천은 실행하지 않았어요.</p>
      <a href={`${base}/results?kind=${kind}${food ? `&food=${encodeURIComponent(food)}` : ""}`} className="secondary-button">다시 확인하기</a>
    </section>}
    {hasEstimates && <p role="status" className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">일부 이동시간은 추정치예요. 실제 소요시간과 다를 수 있으니 출발 전 경로를 확인해주세요.</p>}
    {(regionSelection?.partial || regionSelection?.fallback) && <p role="status" className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">여러 지역을 충분히 비교하지 못해 추천 범위가 제한됐어요.</p>}
    {saved && candidates.length === 0 && <section role="status" className="rounded-xl bg-slate-50 p-5">
      <h2 className="font-semibold">{kind === "restaurant" ? "조건에 맞는 식당을 찾지 못했어요" : "조건에 맞는 장소를 찾지 못했어요"}</h2>
      <p className="mt-2 text-sm text-slate-600">{kind === "restaurant" ? "음식종류를 비우거나 역 주변으로 바꿔보세요." : "참여자의 출발지와 귀가지를 확인해주세요."}</p>
    </section>}

    {saved && candidates.length > 0 && <>
      <section aria-label="추천 장소 목록" className="space-y-4">{candidates.map((candidate, index) => <CandidateCard key={candidate.id} rank={index + 1} candidate={candidate} />)}</section>
      <section aria-label="추천 장소 지도" className="space-y-3"><h2 className="font-semibold">지도에서 보기</h2><KakaoMap participants={participants} candidates={candidates} /></section>
    </>}

    <details className="rounded-xl border border-slate-200 bg-white p-4">
      <summary className="min-h-11 cursor-pointer font-medium">조건 바꾸기 <span className="ml-2 text-sm font-normal text-slate-500">{kind === "restaurant" ? food ?? "식당 전체" : "역 주변"}</span></summary>
      <div className="mt-4 space-y-4">
        <nav aria-label="추천 종류" className="flex gap-2 text-sm">
          <Link prefetch={false} aria-current={kind === "restaurant" ? "page" : undefined} href={`${base}/results?kind=restaurant`} className="min-h-11 inline-flex items-center rounded-lg border px-3 py-2 aria-[current=page]:border-blue-600 aria-[current=page]:text-blue-600">식당 추천</Link>
          <Link prefetch={false} aria-current={kind === "station" ? "page" : undefined} href={`${base}/results?kind=station`} className="min-h-11 inline-flex items-center rounded-lg border px-3 py-2 aria-[current=page]:border-blue-600 aria-[current=page]:text-blue-600">역 주변</Link>
        </nav>
        {kind === "restaurant" && <Form action={`${base}/results`} prefetch={false} className="space-y-3">
          <input type="hidden" name="kind" value="restaurant" />
          <label htmlFor="food" className="block text-sm font-medium">음식종류 (선택)</label>
          <input key={food ?? ""} id="food" name="food" maxLength={40} defaultValue={food ?? ""} placeholder="예: 한식, 국수, 채식" className="app-input w-full" aria-describedby="food-help" />
          <p id="food-help" className="text-xs text-slate-500">조건을 적용하면 이전 추천이 있는지 확인해요. 없으면 ‘추천 장소 찾기’를 눌러주세요.</p>
          <button type="submit" className="secondary-button">조건 적용</button>
        </Form>}
      </div>
    </details>

    {result.computedAt && <p className="text-xs text-slate-500">계산 시각: <time dateTime={result.computedAt}>{new Date(result.computedAt).toLocaleString("ko-KR", { timeZone: "Asia/Seoul", year: "numeric", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit" })}</time> (한국시간)</p>}
    {saved && <details className="rounded-xl border border-slate-200 p-4"><summary className="min-h-11 cursor-pointer text-sm font-medium">추천 다시 찾기</summary><div className="mt-3">{calculator}</div></details>}

    <details className="rounded-xl border border-slate-200 p-4 text-sm text-slate-600">
      <summary className="min-h-11 cursor-pointer font-medium text-slate-800">어떻게 골랐나요?</summary>
      <div className="mt-3 space-y-3">
        <p>가장 오래 걸리는 사람의 왕복 합계가 짧은 순서예요. 동점이면 전원의 왕복 시간 합이 짧은 곳을 먼저 보여줘요.</p>
        <p>출발지 → 모임 장소 → 귀가지의 경로 비교예요. 실제 출발시각이나 모임 종료시각, 시간표, 막차를 예측하지 않아요.</p>
        <p>조건을 바꾸거나 화면을 다시 열면 저장된 결과만 조회해요. 결과는 시간이 지나도 자동으로 다시 계산하지 않아요.</p>
        {hasEstimates && <p>‘추정’ 표시는 한 구간 이상이 호출량 보호 또는 길찾기 조회 불가로 직선거리 기반 계산을 포함한다는 뜻이에요.</p>}
        {quotaLimited && <p>대중교통 호출량 보호 한도에 도달했어요. 실제 API 잔여량과는 다를 수 있어요.</p>}
        {protectionUnavailable && <p>호출량 보호 상태를 확인할 수 없어 대중교통 조회를 차단했어요.</p>}
        {kind === "restaurant" && <>
          <p>지역 후보 최대 3곳의 왕복 경로를 먼저 비교하고, 선택된 최대 2개 지역 주변 1km에서 식당 최대 5곳을 다시 비교해요. 전체 지역의 최적해나 맛·평점 순위가 아니며, 입력하지 않은 음식 취향은 반영하지 않아요.</p>
          <p>음식종류는 카카오 음식점 키워드 검색에 반영해요. 메뉴·알레르기·채식 보장은 아니에요. 가격·영업시간·평점은 카카오맵이나 식당에 확인해주세요.</p>
        </>}
        {kind === "restaurant" && regionSelection && <section aria-label="지역 비교 결과" className="space-y-2">
          <h2 className="font-semibold">1단계: 지역 왕복 경로 비교</h2>
          {regionSelection.fallback && <p>주변 역을 찾지 못해 중심점 한 곳만 비교했어요. 이동하기 가장 좋은 지역이라는 뜻은 아니에요.</p>}
          {regionSelection.partial && <p>일부 지역은 왕복 경로 조회 불가 또는 호출량 보호로 제외했어요. 전원의 실제 경로가 확인된 지역끼리만 선택했어요.</p>}
          <ul className="space-y-2">{regionSelection.evaluated.map(region => <li key={region.id}>{region.name}: 최장 왕복 {region.maxMinutes}분 ({region.etas.some(eta => eta.estimated) ? "추정 포함, 선택 제외" : "실제 경로 조회"}){regionSelection.selectedIds.includes(region.id) ? " 선택" : ""}</li>)}</ul>
          <h2 className="font-semibold">2단계: {food ? `${food} 키워드 ` : ""}식당 왕복 경로 비교</h2>
          <p>카드의 시간은 실제 식당 좌표로 다시 조회했어요. 각 구간의 실제·추정 표시는 카드에서 확인해주세요.</p>
        </section>}
      </div>
    </details>
  </main>;
}
