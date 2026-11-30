import type { Candidate, CandidateOptions, LatLng } from "@/types/domain";

import { haversineKm } from "../geo";
import { normalizeCandidateOptions } from "./options";
import { searchNearbyAreas, searchNearbyRestaurants, searchNearbyStations } from "../kakao/local";

/** 후보 개수 상한. 참여자 수 × 후보 수 만큼 길찾기 API를 호출하므로 반드시 묶어둔다. */
export const MAX_CANDIDATES = 5;

const SEARCH_RADII_METERS = [3000, 5000, 8000];

/** 식당은 실제 장소만 반환한다. 역 모드는 기존 지역/중심점 폴백을 별도로 유지한다. */
export async function generateCandidates(center: LatLng, options: CandidateOptions = {}): Promise<Candidate[]> {
  if (normalizeCandidateOptions(options).kind === "restaurant") {
    const found = new Map<string, Candidate>();
    for (const radius of SEARCH_RADII_METERS) {
      for (const candidate of await searchNearbyRestaurants(center, radius)) {
        if (!found.has(candidate.id)) found.set(candidate.id, candidate);
      }
      if (found.size >= 3) break;
    }
    return nearestTo(center, [...found.values()], MAX_CANDIDATES);
  }
  for (const radius of SEARCH_RADII_METERS) {
    const stations = await searchNearbyStations(center, radius);
    const unique = dedupeByName(stations);

    // 반경을 넓혀가며 후보 3곳을 확보한다. 첫 반경에서 충분하면 더 넓히지 않는다.
    if (unique.length >= 3) {
      return nearestTo(center, unique, MAX_CANDIDATES);
    }
  }

  // 역세권이 아닌 지역 폴백
  const areas = dedupeByName(await searchNearbyAreas(center));
  if (areas.length > 0) {
    return nearestTo(center, areas, MAX_CANDIDATES);
  }

  return [{ ...center, id: `centroid:${center.lat},${center.lng}`, name: "중간 지점", source: "centroid" }];
}

/**
 * 같은 역이 호선별로 여러 건 잡히는 경우가 많아, 역 이름 기준으로 중복을 제거한다.
 * (예: "강남역 2호선", "강남역 신분당선")
 */
function dedupeByName(candidates: Candidate[]): Candidate[] {
  const seen = new Map<string, Candidate>();

  for (const candidate of candidates) {
    const key = candidate.name.replace(/\s.*$/, "");
    if (!seen.has(key)) {
      seen.set(key, { ...candidate, name: key });
    }
  }

  return [...seen.values()];
}

function nearestTo(
  center: LatLng,
  candidates: Candidate[],
  limit: number,
): Candidate[] {
  return [...candidates]
    .sort((a, b) => haversineKm(center, a) - haversineKm(center, b))
    .slice(0, limit);
}
