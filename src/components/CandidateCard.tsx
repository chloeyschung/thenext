import type { LegEta, RankedCandidate } from "@/types/domain";
import { kakaoPlaceUrl } from "@/lib/kakao/place-url";

type Props = { rank: number; candidate: RankedCandidate };

function Leg({ label, leg }: { label: string; leg: LegEta }) {
  const reason = leg.estimateReason === "quota" ? "호출량 보호 한도"
    : leg.estimateReason === "protection-unavailable" ? "호출량 보호 확인 불가" : "길찾기 조회 실패";
  return <p className="text-sm text-slate-600">
    {label} {leg.transportMode === "car" ? "자동차" : "대중교통"} {leg.minutes}분
    {leg.estimated && <span> (추정: {reason})</span>}
  </p>;
}

export function CandidateCard({ rank, candidate }: Props) {
  const placeUrl = kakaoPlaceUrl(candidate.placeUrl);
  const sortedEtas = [...candidate.etas].sort((a, b) => b.minutes - a.minutes);
  const estimated = candidate.etas.some(eta => eta.estimated);
  return <section className="rounded-2xl border border-slate-200 bg-white p-5">
    <header className="flex items-start gap-3">
      <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-blue-50 font-semibold text-blue-700">{rank}</span>
      <div className="min-w-0 flex-1"><h3 className="break-words text-lg font-semibold">{candidate.name}</h3>
        {candidate.category && <p className="mt-1 text-xs text-slate-500">{candidate.category}</p>}
      </div>
      {estimated && <span className="shrink-0 rounded-md bg-amber-50 px-2 py-1 text-xs text-amber-800">추정 포함</span>}
    </header>
    {candidate.source === "restaurant" && <div className="mt-3 space-y-1 text-sm text-slate-500">
      {(candidate.roadAddress || candidate.address) && <p>{candidate.roadAddress || candidate.address}</p>}
      {placeUrl && <a href={placeUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center font-medium text-blue-600 underline underline-offset-4">카카오맵에서 보기 ↗</a>}
    </div>}
    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-4 py-3">
      <p className="text-sm text-slate-600">가장 오래 걸리는 사람의 왕복</p>
      <p className="font-bold tabular-nums text-blue-700">{candidate.maxMinutes}분{estimated && <span className="ml-1 text-xs font-normal">(추정 포함)</span>}</p>
    </div>
    <details className="mt-3">
      <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium text-slate-700">참여자별 이동시간 보기</summary>
      {candidate.source === "restaurant" && candidate.phone && <p className="mb-3 text-sm text-slate-500">식당 전화 {candidate.phone}</p>}
      <ul className="space-y-4 border-t border-slate-100 pt-3">{sortedEtas.map(eta => <li key={eta.participantId} className="space-y-1">
        <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm"><span className="break-all font-medium">{eta.participantName}</span><span className="tabular-nums">합계 {eta.minutes}분{eta.estimated && " (추정 포함)"}</span></div>
        <Leg label="갈 때" leg={eta.outbound} /><Leg label="돌아올 때" leg={eta.homeward} />
      </li>)}</ul>
    </details>
  </section>;
}
