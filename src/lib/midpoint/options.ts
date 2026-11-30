import type { CandidateKind, CandidateOptions } from "@/types/domain";

/** Missing means restaurant; invalid/duplicate query values must never silently choose a mode. */
export function parseCandidateKind(value: unknown): CandidateKind | undefined {
  if (value === undefined || value === null) return "restaurant";
  return value === "restaurant" || value === "station" ? value : undefined;
}

export function normalizeCandidateOptions(options: CandidateOptions = {}): { kind: CandidateKind } {
  const kind = parseCandidateKind(options.kind);
  if (!kind) throw new Error("추천 종류는 restaurant 또는 station이어야 해요.");
  return { kind };
}

/** Increment when shortlist/normalization semantics change; never reuse station-only payloads. */
export const CANDIDATE_POLICY_VERSION = "candidates-v1-fd6";
