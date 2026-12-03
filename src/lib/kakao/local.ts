import "server-only";
import { guardedFetch } from "../protections/execution";
import { haversineKm } from "../geo";
import { kakaoPlaceUrl } from "./place-url";

import type { Candidate, LatLng, PlaceSuggestion } from "@/types/domain";

const LOCAL_BASE = "https://dapi.kakao.com/v2/local";

type KakaoPlaceDocument = {
  id: string;
  category_name: string;
  category_group_code?: string;
  phone: string;
  place_url: string;
  place_name: string;
  road_address_name: string;
  address_name: string;
  /** Meters from the x/y search center, as a string; absent for rect searches. */
  distance?: string;
  x: string; // 경도
  y: string; // 위도
};

type KakaoSearchResponse = {
  documents: KakaoPlaceDocument[];
  meta?: { total_count?: unknown };
};

type KakaoRegionDocument = { region_type?: unknown; region_3depth_name?: unknown };

function restKey(): string {
  const key = process.env.KAKAO_REST_API_KEY;
  if (!key) throw new Error("KAKAO_REST_API_KEY 환경변수가 설정되지 않았습니다.");
  return key;
}

async function kakaoGet(path: string, params: Record<string, string>) {
  const url = new URL(`${LOCAL_BASE}${path}`);
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value);
  }

  const response = await guardedFetch(url, {
    headers: { Authorization: `KakaoAK ${restKey()}` },
    // 장소 데이터는 자주 바뀌지 않지만, 방마다 결과가 달라야 하므로 캐시하지 않는다.
    cache: "no-store",
  });

  if (!response.ok) {
    throw new Error(
      `카카오 로컬 API 오류 (${response.status}): ${await response.text()}`,
    );
  }

  const data = (await response.json()) as KakaoSearchResponse;
  if (!data || !Array.isArray(data.documents)) throw new Error("카카오 로컬 API 응답 형식 오류");
  return data;
}

/**
 * Commercial density probe: FD6 places inside one rectangle (`west,south,east,north`).
 * One call; `total` is Kakao's own count, `places` the first page of real places.
 */
export async function countRestaurantsInRect(rect: string): Promise<{ total: number; places: Candidate[] }> {
  const data = await kakaoGet("/search/category.json", { category_group_code: "FD6", rect, size: "15" });
  const places = data.documents.flatMap(doc => {
    const candidate = toCandidate(doc, "restaurant");
    return candidate && (!doc.category_group_code || doc.category_group_code === "FD6") ? [candidate] : [];
  });
  const total = Number(data.meta?.total_count);
  return { total: Number.isInteger(total) && total >= 0 ? total : places.length, places };
}

/** 행정동(H) first, then 법정동(B). Only provider-returned names; never invented. */
export async function regionName(point: LatLng): Promise<string | undefined> {
  const data = await kakaoGet("/geo/coord2regioncode.json", { x: String(point.lng), y: String(point.lat) }) as unknown as { documents: KakaoRegionDocument[] };
  const pick = (type: string) => data.documents.find(doc => doc.region_type === type)?.region_3depth_name;
  for (const name of [pick("H"), pick("B")]) {
    if (typeof name === "string" && name.trim() && name.length <= 30 && !/[\u0000-\u001f\u007f<>]/u.test(name)) return name.trim();
  }
  return undefined;
}

function toSuggestion(doc: KakaoPlaceDocument): PlaceSuggestion {
  return {
    label: doc.place_name || doc.address_name,
    detail: doc.road_address_name || doc.address_name,
    lat: Number(doc.y),
    lng: Number(doc.x),
  };
}

/** 출발지 자동완성용 키워드 검색 */
export async function searchPlaces(query: string): Promise<PlaceSuggestion[]> {
  const { documents } = await kakaoGet("/search/keyword.json", {
    query,
    size: "10",
  });
  return documents.map(toSuggestion);
}

/** 실제 음식점 후보. 식당명은 공백/지점명을 포함해 원문 그대로 보존한다. */
export async function searchNearbyRestaurants(center: LatLng, radiusMeters: number, food?: string): Promise<Candidate[]> {
  const { documents } = await kakaoGet(food ? "/search/keyword.json" : "/search/category.json", {
    ...(food ? { query: food } : {}),
    category_group_code: "FD6",
    x: String(center.lng), y: String(center.lat), radius: String(radiusMeters),
    sort: "distance", size: "15",
  });
  const unique = new Map<string, Candidate>();
  for (const doc of documents) {
    const found = toCandidate(doc, "restaurant");
    const distance = Number(doc.distance);
    const candidate = found && doc.distance && Number.isFinite(distance) && distance >= 0 ? { ...found, distanceMeters: Math.round(distance) } : found;
    if (candidate && (!doc.category_group_code || doc.category_group_code === "FD6")
      && (!food || haversineKm(center, candidate) <= radiusMeters / 1000)
      && !unique.has(candidate.id)) unique.set(candidate.id, candidate);
  }
  return [...unique.values()];
}

function toCandidate(doc: KakaoPlaceDocument, source: Candidate["source"]): Candidate | null {
  const lat = coordinate(doc.y, 90);
  const lng = coordinate(doc.x, 180);
  if (!optionalText(doc.id) || !optionalText(doc.place_name) || lat === undefined || lng === undefined) return null;
  return {
    id: `kakao:${doc.id}`, kakaoId: doc.id, name: doc.place_name, lat, lng, source,
    category: optionalText(doc.category_name), address: optionalText(doc.address_name),
    roadAddress: optionalText(doc.road_address_name), phone: optionalText(doc.phone), placeUrl: kakaoPlaceUrl(doc.place_url),
  };
}

function optionalText(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value : undefined;
}

function coordinate(value: unknown, bound: number): number | undefined {
  if (typeof value !== "string" || !value.trim()) return undefined;
  const number = Number(value);
  return Number.isFinite(number) && Math.abs(number) <= bound ? number : undefined;
}

/**
 * 중심점 주변 지하철역 검색.
 * 만날 곳은 "지도 위의 좌표"가 아니라 이름으로 약속할 수 있는 장소여야 하므로 역을 후보로 쓴다.
 */
export async function searchNearbyStations(
  center: LatLng,
  radiusMeters: number,
): Promise<Candidate[]> {
  const { documents } = await kakaoGet("/search/category.json", {
    category_group_code: "SW8", // 지하철역
    x: String(center.lng),
    y: String(center.lat),
    radius: String(radiusMeters),
    sort: "distance",
    size: "15",
  });

  return documents.flatMap((doc) => {
    const candidate = toCandidate(doc, "station");
    return candidate ? [candidate] : [];
  });
}

