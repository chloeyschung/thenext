import "server-only";
import type { Candidate, LatLng } from "@/types/domain";
import { haversineKm } from "../geo";
import { searchNearbyRestaurants, searchNearbyStations } from "../kakao/local";

export const REGION_CAP = 3;
export const SELECTED_REGION_CAP = 2;
export const RESTAURANT_CAP = 5;
export const REGION_SEARCH_CAP = 5;
export const RESTAURANT_RADIUS_METERS = 1000;

/** Five bounded probes, not five nearest stations at the same centroid. */
export async function proposeRegions(center: LatLng, endpoints: LatLng[]): Promise<Candidate[]> {
  const reach = Math.min(8, Math.max(2, ...endpoints.map(p => haversineKm(center, p) / 2)));
  const dy = reach / 111;
  const dx = reach / (111 * Math.max(0.1, Math.cos(center.lat * Math.PI / 180)));
  const seeds = [center, { lat: center.lat + dy, lng: center.lng }, { lat: center.lat - dy, lng: center.lng },
    { lat: center.lat, lng: center.lng + dx }, { lat: center.lat, lng: center.lng - dx }];
  const pool = new Map<string, Candidate>();
  for (const seed of seeds) {
    for (const candidate of await searchNearbyStations(seed, 3000)) {
      if (haversineKm(seed, candidate) <= 3 && !pool.has(candidate.id)) pool.set(candidate.id, candidate);
    }
  }
  // Stable ordering makes query/provider response ordering irrelevant.
  let remaining = [...pool.values()].sort((a, b) => haversineKm(center, a) - haversineKm(center, b) || a.id.localeCompare(b.id));
  const chosen: Candidate[] = [];
  while (remaining.length && chosen.length < REGION_CAP) {
    if (chosen.length) remaining.sort((a, b) => separation(b, chosen) - separation(a, chosen) || a.id.localeCompare(b.id));
    const next = remaining[0];
    chosen.push(next);
    // Collapse same interchange/nearby platforms without truncating actual place names.
    remaining = remaining.filter(c => c.id !== next.id && haversineKm(c, next) >= 0.75);
  }
  return chosen.length ? chosen : [{ ...center, id: `centroid:${center.lat},${center.lng}`, name: "지역 검색 실패 — 중심점 폴백", source: "centroid" }];
}

function separation(point: LatLng, chosen: LatLng[]): number {
  return Math.min(...chosen.map(other => haversineKm(point, other)));
}

/** One FD6 query per selected region; round-robin prevents one region filling the entire shortlist. */
export async function restaurantsInRegions(regions: Candidate[], food?: string): Promise<Candidate[]> {
  const bounded = regions.slice(0, SELECTED_REGION_CAP);
  const lists: Candidate[][] = [];
  for (const region of bounded) lists.push(await searchNearbyRestaurants(region, RESTAURANT_RADIUS_METERS, food));
  const selected = new Map<string, Candidate>();
  for (let offset = 0; offset < 15 && selected.size < RESTAURANT_CAP; offset++) {
    for (let r = 0; r < bounded.length && selected.size < RESTAURANT_CAP; r++) {
      const candidate = lists[r][offset];
      if (candidate && !selected.has(candidate.id)) selected.set(candidate.id, { ...candidate, regionId: bounded[r].id, regionName: bounded[r].name });
    }
  }
  return [...selected.values()];
}

export class RegionSelectionError extends Error {
  constructor(reason: "quota" | "protection-unavailable" | "route-unavailable") {
    super(reason === "quota" ? "지역 비교 중 대중교통 호출량 보호 한도에 도달했어요. 지역별 왕복 경로를 확인할 수 없어 식당 추천을 중단했어요. 잠시 후 다시 시도하거나 역 주변을 선택해 주세요."
      : reason === "protection-unavailable" ? "지역 비교 중 호출량 보호 상태를 확인할 수 없어 식당 추천을 중단했어요. 잠시 후 다시 시도해 주세요."
      : "지역별 왕복 경로를 확인할 수 없어 식당 추천을 중단했어요. 직선거리 추정만으로 이동하기 좋은 지역을 선택하지 않아요. 역 주변을 선택하거나 잠시 후 다시 시도해 주세요.");
  }
}
