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
  x: string; // 경도
  y: string; // 위도
};

type KakaoSearchResponse = {
  documents: KakaoPlaceDocument[];
};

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

  return (await response.json()) as KakaoSearchResponse;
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
    const candidate = toCandidate(doc, "restaurant");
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

/** 역이 전혀 없을 때 쓰는 폴백 — 중심점 주변의 동네/지역명 */
export async function searchNearbyAreas(center: LatLng): Promise<Candidate[]> {
  const { documents } = await kakaoGet("/search/keyword.json", {
    query: "번화가",
    x: String(center.lng),
    y: String(center.lat),
    radius: "10000",
    sort: "distance",
    size: "5",
  });

  return documents.flatMap((doc) => {
    const candidate = toCandidate(doc, "area");
    return candidate ? [candidate] : [];
  });
}
