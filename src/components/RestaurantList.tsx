import type { Candidate } from "@/types/domain";
import { kakaoPlaceUrl } from "@/lib/kakao/place-url";

export function formatDistance(meters: number): string {
  if (meters >= 1000) return `${(Math.round(meters / 100) / 10).toString()}km`;
  return `${Math.max(10, Math.round(meters / 10) * 10)}m`;
}

/** Step-2 list: only provider facts plus distance from the region center. No routing, no ratings. */
export function RestaurantList({ restaurants }: { restaurants: Candidate[] }) {
  return <ul className="space-y-3">{restaurants.map(place => {
    const placeUrl = kakaoPlaceUrl(place.placeUrl);
    const address = place.roadAddress || place.address;
    return <li key={place.id} className="rounded-2xl border border-slate-200 bg-white p-4">
      <div className="flex items-start justify-between gap-3">
        <h3 className="min-w-0 break-words font-semibold">{place.name}</h3>
        {typeof place.distanceMeters === "number" && <span className="shrink-0 text-xs tabular-nums text-slate-500">지역 중심에서 약 {formatDistance(place.distanceMeters)}</span>}
      </div>
      {place.category && <p className="mt-1 text-xs text-slate-500">{place.category}</p>}
      {address && <p className="mt-2 break-words text-sm text-slate-600">{address}</p>}
      <div className="mt-1 flex flex-wrap items-center gap-x-4">
        {place.source === "restaurant" && place.phone && <a href={`tel:${place.phone.replace(/[^\d+]/g, "")}`} className="inline-flex min-h-11 items-center text-sm text-slate-600">{place.phone}</a>}
        {placeUrl && <a href={placeUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center text-sm font-medium text-blue-600 underline underline-offset-4">카카오맵에서 보기</a>}
      </div>
    </li>;
  })}</ul>;
}
