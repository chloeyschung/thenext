import type { CandidateKind, CandidateOptions } from "@/types/domain";

/** Missing means restaurant; invalid/duplicate query values must never silently choose a mode. */
export function parseCandidateKind(value: unknown): CandidateKind | undefined {
  if (value === undefined || value === null) return "restaurant";
  return value === "restaurant" || value === "station" ? value : undefined;
}

export function normalizeCandidateOptions(options: CandidateOptions = {}): { kind: CandidateKind; food?: string } {
  const kind = parseCandidateKind(options.kind);
  if (!kind) throw new Error("추천 종류는 restaurant 또는 station이어야 해요.");
  const raw = options.food;
  if (raw !== undefined && (typeof raw !== "string" || raw.length > 160 || /[\u0000-\u001f\u007f]/u.test(raw))) {
    throw new Error("음식종류는 제어문자 없이 40자 이내로 입력해 주세요.");
  }
  const food = raw?.normalize("NFC").trim().replace(/\s+/gu, " ");
  if (food && (food.length > 40 || kind !== "restaurant")) throw new Error("음식종류는 식당 추천에서 40자 이내로 입력해 주세요.");
  return { kind, ...(food ? { food } : {}) };
}

/** One query parser for the server page and API; arrays (including duplicates) fail closed. */
export function parseCandidateQuery(query: { kind?: unknown; food?: unknown }): ReturnType<typeof normalizeCandidateOptions> | undefined {
  const kind = parseCandidateKind(query.kind);
  if (!kind) return undefined;
  try { return normalizeCandidateOptions({ kind, food: query.food as string | undefined }); }
  catch { return undefined; }
}

/** Increment when shortlist/normalization semantics change; never reuse station-only payloads. */
export const CANDIDATE_POLICY_VERSION = "candidates-v2-regions3-top2-fd6-1km-food";
