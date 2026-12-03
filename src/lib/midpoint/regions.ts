import "server-only";
import type { Candidate, LatLng } from "@/types/domain";
import { haversineKm } from "../geo";
import { countRestaurantsInRect, regionName, searchNearbyRestaurants, searchNearbyStations } from "../kakao/local";
import { LeaseExpiredError } from "../protections/execution";

/** Routed regions per calculation: TMAP/car legs are at most 2 x N x REGION_CAP. */
export const REGION_CAP = 3;
/** 3x3 core around the centroid plus four 3-cell strips (N/S/E/W) at the bounded reach. */
export const REGION_GRID_CELLS = 21;
/** Grid probes + (name + nearby station) per chosen area. Every fallback stays below this. */
export const KAKAO_CALL_CAP = REGION_GRID_CELLS + 2 * REGION_CAP;
export const CELL_KM = 1;
/** A 1 km cell needs at least this many Kakao FD6 places to count as a commercial area. */
export const DENSE_MIN_PLACES = 30;
export const MIN_SEPARATION_KM = 2;
export const STATION_NEAR_METERS = 500;
export const RESTAURANT_RADIUS_METERS = 1000;
export const RESTAURANT_LIST_CAP = 15;
const STATION_FALLBACK_RADIUS = 3000;
const STATION_COLLAPSE_KM = 0.75;
const CONCURRENCY = 5;

type Cell = { i: number; j: number; center: LatLng; rect: string };
type Cluster = Cell & { count: number; point: LatLng };

/**
 * Commercial-area proposal, deterministic for a given centroid regardless of provider
 * response order, with a hard cap on Kakao Local calls (KAKAO_CALL_CAP).
 * Fallback chain: dense FD6 cells -> nearby subway stations -> centroid.
 */
export async function proposeRegions(center: LatLng, endpoints: LatLng[]): Promise<Candidate[]> {
  const budget = callBudget(KAKAO_CALL_CAP);
  const cells = gridCells(center, endpoints);
  const probes = await mapLimit(cells, CONCURRENCY, cell => budget.call(() => countRestaurantsInRect(cell.rect)));
  // Provider completely unavailable: do not spend routing calls on an unexamined midpoint.
  if (probes.every(probe => probe === undefined)) throw new RegionSelectionError("search-unavailable");
  const clusters: Cluster[] = cells.flatMap((cell, index) => {
    const probe = probes[index];
    if (!probe || probe.total < DENSE_MIN_PLACES) return [];
    // Mean of real sampled places, summed in ID order so floats never depend on response order.
    const inside = probe.places.filter(p => haversineKm(cell.center, p) <= CELL_KM).sort((a, b) => a.id.localeCompare(b.id));
    const point = inside.length
      ? { lat: round6(inside.reduce((s, p) => s + p.lat, 0) / inside.length), lng: round6(inside.reduce((s, p) => s + p.lng, 0) / inside.length) }
      : { lat: round6(cell.center.lat), lng: round6(cell.center.lng) };
    return [{ ...cell, count: probe.total, point }];
  });

  const chosen = pickClusters(clusters);
  if (chosen.length) {
    const named: Candidate[] = [];
    for (const cluster of chosen) {
      const dong = await budget.call(() => regionName(cluster.point));
      const stations = await budget.call(() => searchNearbyStations(cluster.point, STATION_NEAR_METERS));
      const near = (stations ?? []).filter(s => haversineKm(cluster.point, s) * 1000 <= STATION_NEAR_METERS)
        .sort((a, b) => haversineKm(cluster.point, a) - haversineKm(cluster.point, b) || a.id.localeCompare(b.id))[0];
      named.push({
        id: `area:${cluster.i}:${cluster.j}`, lat: cluster.point.lat, lng: cluster.point.lng, source: "area", basis: "commercial",
        name: dong ? `${dong} 일대` : "이름 없는 상권", placeCount: cluster.count,
        ...(near ? { nearStation: stationName(near.name) } : {}),
      });
    }
    return named;
  }

  const stations = await budget.call(() => searchNearbyStations(center, STATION_FALLBACK_RADIUS));
  const byName = new Map<string, Candidate>();
  // Only numeric Kakao IDs form valid `station:<digits>` region IDs that step 2 can address.
  const addressable = (stations ?? []).filter(s => /^\d{1,20}$/.test(s.kakaoId ?? ""));
  for (const s of addressable.sort((a, b) => haversineKm(center, a) - haversineKm(center, b) || a.id.localeCompare(b.id))) {
    if (!byName.has(stationName(s.name))) byName.set(stationName(s.name), s);
  }
  const picked = farthestFirst([...byName.values()]);
  if (picked.length) return picked.map(s => ({
    id: `station:${s.kakaoId}`, name: stationName(s.name), lat: s.lat, lng: s.lng, source: "station", basis: "station",
  }));

  const dong = await budget.call(() => regionName(center));
  return [{ id: "centroid", name: dong ? `${dong} 중간 지점` : "중간 지점", lat: round6(center.lat), lng: round6(center.lng), source: "centroid", basis: "centroid" }];
}

/** Densest core area first (the fair middle), then by place count with minimum separation. */
function pickClusters(clusters: Cluster[]): Cluster[] {
  const ring = (c: Cluster) => Math.max(Math.abs(c.i), Math.abs(c.j));
  const sorted = [...clusters].sort((a, b) => b.count - a.count || ring(a) - ring(b) || a.i - b.i || a.j - b.j);
  const core = sorted.find(c => ring(c) <= 1);
  const chosen: Cluster[] = core ? [core] : [];
  for (const cluster of sorted) {
    if (chosen.length >= REGION_CAP) break;
    if (chosen.every(other => haversineKm(other.point, cluster.point) >= MIN_SEPARATION_KM)) chosen.push(cluster);
  }
  return chosen;
}

/** Input is sorted nearest-first; then farthest-first, collapsing platforms of one interchange. */
function farthestFirst(items: Candidate[]): Candidate[] {
  let remaining = [...items];
  const chosen: Candidate[] = [];
  const separation = (point: LatLng) => Math.min(...chosen.map(other => haversineKm(point, other)));
  while (remaining.length && chosen.length < REGION_CAP) {
    if (chosen.length) remaining.sort((a, b) => separation(b) - separation(a) || a.id.localeCompare(b.id));
    const next = remaining[0];
    chosen.push(next);
    remaining = remaining.filter(c => c.id !== next.id && haversineKm(c, next) >= STATION_COLLAPSE_KM);
  }
  return chosen;
}

function gridCells(center: LatLng, endpoints: LatLng[]): Cell[] {
  const reachKm = Math.min(4, Math.max(2, ...endpoints.map(p => haversineKm(center, p) / 2)));
  const d = Math.round(reachKm);
  const offsets: Array<[number, number]> = [];
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) offsets.push([i, j]);
  for (const k of [-1, 0, 1]) offsets.push([d, k], [-d, k], [k, d], [k, -d]);
  const dLat = CELL_KM / 111;
  const dLng = CELL_KM / (111 * Math.max(0.1, Math.cos(center.lat * Math.PI / 180)));
  return offsets.map(([i, j]) => {
    const c = { lat: center.lat + i * dLat, lng: center.lng + j * dLng };
    const rect = [c.lng - dLng / 2, c.lat - dLat / 2, c.lng + dLng / 2, c.lat + dLat / 2].map(v => v.toFixed(6)).join(",");
    return { i, j, center: c, rect };
  });
}

function callBudget(cap: number) {
  let used = 0;
  return {
    async call<T>(fn: () => Promise<T>): Promise<T | undefined> {
      if (used >= cap) return undefined;
      used++;
      try { return await fn(); }
      catch (error) {
        // A lost lease stops all provider work; any other failure skips one probe only.
        if (error instanceof LeaseExpiredError) throw error;
        return undefined;
      }
    },
  };
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let cursor = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) { const index = cursor++; results[index] = await fn(items[index]); }
  }));
  return results;
}

/** Step 2: one Kakao FD6 (or FD6 keyword) call within 1 km of the saved region center. No routing. */
export async function restaurantsNearRegion(region: Candidate, food?: string): Promise<Candidate[]> {
  const found = await searchNearbyRestaurants(region, RESTAURANT_RADIUS_METERS, food);
  return found
    .map(place => ({ ...place, distanceMeters: place.distanceMeters ?? Math.round(haversineKm(region, place) * 1000), regionId: region.id, regionName: region.name }))
    .filter(place => place.distanceMeters <= RESTAURANT_RADIUS_METERS)
    .sort((a, b) => a.distanceMeters - b.distanceMeters || a.id.localeCompare(b.id))
    .slice(0, RESTAURANT_LIST_CAP);
}

/** "강남역 2호선" -> "강남역". Keeps the provider's own station name; never invents one. */
function stationName(name: string): string {
  return name.replace(/\s.*$/, "");
}

function round6(value: number): number {
  return Math.round(value * 1e6) / 1e6;
}

export class RegionSelectionError extends Error {
  constructor(reason: "quota" | "protection-unavailable" | "route-unavailable" | "search-unavailable") {
    super(reason === "quota" ? "대중교통 호출량 보호 한도에 도달해 지역별 왕복 시간을 확인하지 못했어요. 잠시 후 다시 시도해 주세요."
      : reason === "protection-unavailable" ? "호출량 보호 상태를 확인할 수 없어 지역 비교를 멈췄어요. 잠시 후 다시 시도해 주세요."
      : reason === "search-unavailable" ? "지역 후보를 검색하지 못했어요. 잠시 후 다시 시도해 주세요."
      : "지역별 왕복 경로를 확인하지 못했어요. 잠시 후 다시 시도해 주세요.");
  }
}
