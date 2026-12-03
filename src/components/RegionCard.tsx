import type { LegEta, RankedCandidate } from "@/types/domain";

function Leg({ label, leg }: { label: string; leg: LegEta }) {
  const reason = leg.estimateReason === "quota" ? "호출량 보호 한도"
    : leg.estimateReason === "protection-unavailable" ? "호출량 보호 확인 불가" : "길찾기 조회 실패";
  return <p className="text-sm text-slate-600">
    {label} {leg.transportMode === "car" ? "자동차" : "대중교통"} {leg.minutes}분
    {leg.estimated && <span> (추정: {reason})</span>}
  </p>;
}

/** Step-1 region card. Basis labels keep station/centroid fallbacks honest. */
export function RegionCard({ rank, region, selected = false, children }: {
  rank: number; region: RankedCandidate; selected?: boolean; children?: React.ReactNode;
}) {
  const sortedEtas = [...region.etas].sort((a, b) => b.minutes - a.minutes);
  const estimated = region.etas.some(eta => eta.estimated);
  return <section aria-current={selected ? "true" : undefined}
    className={`rounded-2xl border bg-white p-5 ${selected ? "border-blue-500 ring-2 ring-blue-100" : "border-slate-200"}`}>
    <header className="flex items-start gap-3">
      <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-blue-50 font-semibold text-blue-700">{rank}</span>
      <div className="min-w-0 flex-1">
        <h3 className="break-words text-lg font-semibold">{region.name}</h3>
        {region.nearStation && <p className="mt-1 text-sm text-slate-500">{region.nearStation} 근처</p>}
        {region.basis === "station" && <p className="mt-1 text-xs text-slate-500">주변 상권을 찾지 못해 역을 기준으로 골랐어요</p>}
        {region.basis === "centroid" && <p className="mt-1 text-xs text-slate-500">주변 상권과 역을 찾지 못해 중간 지점을 기준으로 골랐어요</p>}
      </div>
      {estimated && <span className="shrink-0 rounded-md bg-amber-50 px-2 py-1 text-xs text-amber-800">추정 포함</span>}
    </header>
    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-4 py-3">
      <p className="text-sm text-slate-600">가장 오래 걸리는 사람의 왕복</p>
      <p className="font-bold tabular-nums text-blue-700">{region.maxMinutes}분</p>
    </div>
    <details className="mt-3">
      <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium text-slate-700">사람별 이동시간</summary>
      <ul className="space-y-4 border-t border-slate-100 pt-3">{sortedEtas.map(eta => <li key={eta.participantId} className="space-y-1">
        <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm"><span className="break-all font-medium">{eta.participantName}</span><span className="tabular-nums">왕복 {eta.minutes}분{eta.estimated && " (추정 포함)"}</span></div>
        <Leg label="갈 때" leg={eta.outbound} /><Leg label="돌아올 때" leg={eta.homeward} />
      </li>)}</ul>
    </details>
    {children && <div className="mt-3">{children}</div>}
  </section>;
}
