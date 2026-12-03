import Link from "next/link";
import { notFound } from "next/navigation";

import { CalculateResults } from "@/components/CalculateResults";
import { KakaoMap } from "@/components/KakaoMap";
import { RegionCard } from "@/components/RegionCard";
import { RestaurantFinder } from "@/components/RestaurantFinder";
import { RestaurantList } from "@/components/RestaurantList";
import { getRoomBySlug, getRoomPlan, listParticipants } from "@/lib/db/queries";
import { storedRestaurants, storedResults, type RestaurantResults } from "@/lib/protections/results";
import { parseResultsQuery } from "@/lib/midpoint/options";

// Rendering only reads stored snapshots. Never acquire a lease or call providers here.
export const dynamic = "force-dynamic";

const koreanTime = (iso: string) => new Date(iso).toLocaleString("ko-KR", { timeZone: "Asia/Seoul", year: "numeric", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit" });

export default async function ResultsPage({ params, searchParams }: {
  params: Promise<{ slug: string; planId?: string }>;
  searchParams?: Promise<{ region?: string | string[]; food?: string | string[] }>;
}) {
  const { slug, planId } = await params;
  const base = `/room/${slug}${planId ? `/plans/${planId}` : ""}`;
  const resultsPath = `${base}/results`;
  const search = (await searchParams) ?? {};
  const selection = parseResultsQuery({ region: search.region, food: search.food });
  if (!selection) return <main className="app-page space-y-4">
    <h1 className="text-xl font-semibold">지역 또는 음식 키워드를 확인해 주세요</h1>
    <p className="text-sm text-slate-600">음식 키워드는 40자 이내로 입력해 주세요.</p>
    <Link prefetch={false} href={resultsPath} className="secondary-button">지역 목록으로 돌아가기</Link>
  </main>;

  const room = planId ? await getRoomPlan(slug, planId) : await getRoomBySlug(slug);
  if (!room) notFound();
  const participants = await listParticipants(room.roomId ?? room.id, room.id);
  if (participants.length < 2) return <main className="app-page space-y-6">
    <h1 className="text-xl font-semibold">아직 결과를 볼 수 없어요</h1><p>최소 2명이 출발지를 입력해야 만날 곳을 찾을 수 있어요.</p>
    <Link href={base} prefetch={false} className="secondary-button">참여 링크 공유하러 가기</Link>
  </main>;

  const result = await storedResults(room.id, participants);
  const regions = result.status === "cached" ? result.candidates : [];
  const selected = selection.region ? regions.find(region => region.id === selection.region) : undefined;
  if (selection.region && result.status === "cached" && !selected) notFound();
  const found: RestaurantResults | null = selected
    ? await storedRestaurants(room.id, participants, { region: selected.id, food: selection.food })
    : null;
  if (found?.status === "unknown-region") notFound();
  const restaurants = found?.status === "cached" ? found.restaurants : [];
  const hasEstimates = regions.some(region => region.etas.some(eta => eta.estimated));
  const finder = (regionId: string, extra: { food?: string; withFoodInput?: boolean; label: string }) =>
    <RestaurantFinder slug={slug} planId={planId} resultsPath={resultsPath} regionId={regionId} {...extra} />;

  return <main className="app-page space-y-6">
    <Link href={base} prefetch={false} className="back-link">← {planId ? "약속으로 돌아가기" : "모임으로 돌아가기"}</Link>
    <header className="space-y-2">
      <p className="text-sm text-slate-500">{room.name ?? "우리 모임"} / {participants.length}명</p>
      <h1 className="text-2xl font-bold tracking-tight">{result.status === "missing" ? "아직 만날 지역을 찾지 않았어요"
        : result.status === "cached" ? "만나기 좋은 지역" : "결과를 불러오지 못했어요"}</h1>
      {regions.length > 0 && <p className="text-sm text-slate-600">가장 오래 걸리는 사람의 왕복이 짧은 순서예요.</p>}
    </header>

    {result.status === "missing" && <section className="space-y-3">
      <p className="text-sm text-slate-600">모두의 출발지와 귀가지를 기준으로 주변 상권을 골라 왕복 시간을 비교해요.</p>
      <CalculateResults slug={slug} planId={planId} hasSavedResult={false} />
    </section>}
    {(result.status === "unavailable" || result.status === "busy") && <section className="space-y-3">
      <p role="status">잠시 후 다시 확인해 주세요. 새 계산은 실행하지 않았어요.</p>
      <a href={resultsPath} className="secondary-button">다시 확인하기</a>
    </section>}
    {hasEstimates && <p role="status" className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">일부 이동시간은 추정치예요. 출발 전 경로를 확인해 주세요.</p>}
    {result.status === "cached" && regions.length === 0 && <section role="status" className="rounded-xl bg-slate-50 p-5">
      <h2 className="font-semibold">비교할 지역을 찾지 못했어요</h2>
      <p className="mt-2 text-sm text-slate-600">참여자의 출발지와 귀가지를 확인해 주세요.</p>
    </section>}

    {regions.length > 0 && <section aria-label="지역 후보" className="space-y-4">
      {regions.map((region, index) => <RegionCard key={region.id} rank={index + 1} region={region} selected={region.id === selected?.id}>
        {region.id !== selected?.id && finder(region.id, { label: "이 지역에서 식당 찾기" })}
      </RegionCard>)}
    </section>}

    {selected && found && <section aria-label="선택한 지역의 식당" className="space-y-4">
      <div className="space-y-1">
        <h2 className="text-lg font-semibold">{selected.name} 식당</h2>
        {found.status === "cached" && <p className="text-xs text-slate-500">{found.food ? `‘${found.food}’ 검색 결과` : "음식점 전체"}, 지역 중심 1km 안</p>}
      </div>
      {finder(selected.id, { withFoodInput: true, food: selection.food, label: "찾기" })}
      {(found.status === "unavailable" || found.status === "busy") && <p role="status" className="text-sm text-slate-600">식당 목록을 불러오지 못했어요. 잠시 후 다시 확인해 주세요.</p>}
      {found.status === "missing" && <p className="text-sm text-slate-600">음식 키워드를 넣거나 비워 둔 채 찾기를 눌러 주세요.</p>}
      {found.status === "cached" && restaurants.length === 0 && <div role="status" className="rounded-xl bg-slate-50 p-5">
        <p className="font-semibold">지역 중심 1km 안에서 조건에 맞는 식당을 찾지 못했어요</p>
        <p className="mt-2 text-sm text-slate-600">다른 키워드나 다른 지역을 골라 보세요.</p>
      </div>}
      {restaurants.length > 0 && <RestaurantList restaurants={restaurants} />}
    </section>}

    {regions.length > 0 && <section aria-label="지도" className="space-y-3">
      <h2 className="font-semibold">지도에서 보기</h2>
      <KakaoMap participants={participants} regions={regions} restaurants={restaurants} selectedRegionId={selected?.id} />
    </section>}

    {result.computedAt && <p className="text-xs text-slate-500">지역 계산 시각 <time dateTime={result.computedAt}>{koreanTime(result.computedAt)}</time> (한국시간)</p>}
    {result.status === "cached" && <details className="rounded-xl border border-slate-200 p-4"><summary className="min-h-11 cursor-pointer text-sm font-medium">지역 다시 찾기</summary><div className="mt-3"><CalculateResults slug={slug} planId={planId} hasSavedResult={true} /></div></details>}

    <details className="rounded-xl border border-slate-200 p-4 text-sm text-slate-600">
      <summary className="min-h-11 cursor-pointer font-medium text-slate-800">어떻게 골랐나요?</summary>
      <div className="mt-3 space-y-3">
        <p>모두의 출발지와 귀가지 중심 주변에서 음식점이 많이 모인 상권을 최대 3곳 골라요. 버스로만 닿는 곳도 후보가 돼요.</p>
        <p>각 지역까지 갈 때와 돌아올 때를 따로 조회하고, 가장 오래 걸리는 사람의 왕복이 짧은 순서로 보여줘요. 동점이면 전원의 합이 짧은 곳이 먼저예요. 실제 출발시각이나 막차는 예측하지 않아요.</p>
        <p>상권을 찾지 못하면 가까운 역, 그것도 없으면 중간 지점을 기준으로 해요. 식당은 지역 중심 1km 안에서 카카오 장소 검색으로 찾아요. 맛이나 평점 순위가 아니에요.</p>
        {hasEstimates && <p>‘추정’ 표시는 한 구간 이상이 호출량 보호 또는 길찾기 조회 불가로 직선거리 기반 계산을 포함한다는 뜻이에요.</p>}
      </div>
    </details>
  </main>;
}
