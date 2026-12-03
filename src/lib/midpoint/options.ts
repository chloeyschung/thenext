import type { RestaurantQuery } from "@/types/domain";

/** Region IDs produced by proposeRegions: commercial grid cell, Kakao station ID, or centroid. */
const REGION_ID = /^(?:area:-?\d{1,2}:-?\d{1,2}|station:\d{1,20}|centroid)$/;

export function isRegionId(value: unknown): value is string {
  return typeof value === "string" && REGION_ID.test(value);
}

/** Optional food keyword: NFC, trimmed, single-spaced, at most 40 characters, no control characters. */
export function normalizeFood(raw: unknown): string | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw !== "string" || raw.length > 160 || /[\u0000-\u001f\u007f]/u.test(raw)) {
    throw new Error("음식종류는 제어문자 없이 40자 이내로 입력해 주세요.");
  }
  const food = raw.normalize("NFC").trim().replace(/\s+/gu, " ");
  if (food.length > 40) throw new Error("음식종류는 40자 이내로 입력해 주세요.");
  return food || undefined;
}

/**
 * One query parser for the server page and API. `{}` means the region list only.
 * Legacy `kind` links are ignored; arrays, unknown region formats and invalid food fail closed.
 */
export function parseResultsQuery(query: { region?: unknown; food?: unknown }): Partial<RestaurantQuery> | undefined {
  if (query.region === undefined || query.region === null) return {};
  if (!isRegionId(query.region)) return undefined;
  try {
    const food = normalizeFood(query.food);
    return { region: query.region, ...(food ? { food } : {}) };
  } catch { return undefined; }
}

/** Increment when region/restaurant semantics change; old station/restaurant payloads never match. */
export const CANDIDATE_POLICY_VERSION = "candidates-v3-commercial-grid21-regions3-two-step";
