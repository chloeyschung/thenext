import "server-only";
import { createHash, randomUUID } from "node:crypto";
import type { CandidateOptions, Participant, RankedCandidate } from "@/types/domain";
import { CANDIDATE_POLICY_VERSION, normalizeCandidateOptions } from "../midpoint/options";
import { RegionSelectionError } from "../midpoint/regions";
import { computeMidpoint } from "../midpoint/compute";
import { getTmapCap, protectionStore, type SavedResult, type ProtectionStore } from "./store";
import { execution, type Execution } from "./execution";

export type ProtectedResults = {
  status: "ready" | "cached" | "missing" | "busy" | "unavailable";
  candidates: RankedCandidate[];
  message?: string;
  /** ISO timestamp of the successful calculation, never the visit time. */
  computedAt?: string;
};

/** Lookup only: safe for rendering, navigation, prefetch and every GET request. */
export async function storedResults(
  room: string,
  participants: Participant[],
  options: CandidateOptions & { store?: ProtectionStore } = {},
): Promise<ProtectedResults> {
  try {
    const normalized = normalizeCandidateOptions(options);
    const fingerprint = calculationFingerprint(participants, process.env.TRANSIT_PROVIDER === "odsay" ? "odsay" : "tmap", normalized);
    const saved = await (options.store ?? protectionStore).read(room, fingerprint);
    return saved ? completed("cached", saved, normalized) : { status: "missing", candidates: [], message: "이 조건으로 저장된 결과가 없어요. 계산 버튼을 눌러 시작해 주세요." };
  } catch {
    return { status: "unavailable", candidates: [], message: "저장된 결과를 불러올 수 없어요. 새 계산은 실행하지 않았어요." };
  }
}

export type RoomStoredResults = ProtectedResults & { options?: CandidateOptions };

/** Discover saved conditions, but never trust metadata without the current exact fingerprint. */
export async function roomStoredResults(
  room: string, participants: Participant[], options: { store?: ProtectionStore } = {},
): Promise<RoomStoredResults> {
  try {
    const provider = process.env.TRANSIT_PROVIDER === "odsay" ? "odsay" : "tmap";
    const rows = await (options.store ?? protectionStore).list(room);
    const matches = rows.flatMap(row => {
      if (!Array.isArray(row.candidates) || !Number.isFinite(Date.parse(row.computedAt))) return [];
      if (row.options != null && (typeof row.options !== "object" || Array.isArray(row.options)
        || !["restaurant", "station"].includes(row.options.kind ?? "")
        || Object.keys(row.options).some(key => !["kind", "food"].includes(key)))) return [];
      // Old rows have no reversible options metadata. Only known, exact fingerprints
      // establish their conditions; never infer food from a venue's category/name.
      const choices = row.options == null ? [{ kind: "restaurant" as const }, { kind: "station" as const }]
        : [row.options];
      for (const choice of choices) {
        try {
          const normalized = normalizeCandidateOptions(choice);
          if (calculationFingerprint(participants, provider, normalized) === row.fingerprint) {
            return [{ row, normalized }];
          }
        } catch { /* Invalid metadata is not a saved selection. */ }
      }
      return [];
    }).sort((a, b) => Date.parse(b.row.computedAt) - Date.parse(a.row.computedAt)
      || a.row.fingerprint.localeCompare(b.row.fingerprint));
    const selected = matches[0];
    return selected ? { ...completed("cached", selected.row, selected.normalized), options: selected.normalized }
      : { status: "missing", candidates: [] };
  } catch {
    return { status: "unavailable", candidates: [], message: "저장된 결과를 불러올 수 없어요. 새 계산은 실행하지 않았어요." };
  }
}

/** Mutating calculation. Call only from a validated explicit POST action. */
export async function protectedResults(
  room: string,
  participants: Participant[],
  options: CandidateOptions & { store?: ProtectionStore; compute?: typeof computeMidpoint; recalculate?: boolean } = {},
): Promise<ProtectedResults> {
  const store = options.store ?? protectionStore;
  const compute = options.compute ?? computeMidpoint;
  const candidateOptions = normalizeCandidateOptions(options);
  const fingerprint = calculationFingerprint(participants, process.env.TRANSIT_PROVIDER === "odsay" ? "odsay" : "tmap", candidateOptions);
  const owner = randomUUID();
  try {
    const cached = await store.read(room, fingerprint);
    if (cached && !options.recalculate) return completed("cached", cached, candidateOptions);
    if (!(await store.acquire(room, fingerprint, owner))) {
      const raced = await store.read(room, fingerprint);
      return raced && !options.recalculate ? completed("cached", raced, candidateOptions) : busy();
    }
    // Another initial action may have completed between our first read and acquisition.
    if (!options.recalculate) {
      const raced = await store.read(room, fingerprint);
      if (raced) return completed("cached", raced, candidateOptions);
    }
    const state: Execution = {
      assertOwner: () => store.isOwner(room, owner), quotaDenied: false, quotaUnavailable: false,
    };
    const computed = await execution.run(state, () => compute(participants, candidateOptions));
    const candidates = computed.map((candidate) => ({ ...candidate, etas: candidate.etas.map((eta) => ({
      ...eta,
      ...(eta.estimated && eta.transportMode === "transit" && (state.quotaDenied || state.quotaUnavailable)
        ? { estimateReason: state.quotaDenied ? "quota" as const : "protection-unavailable" as const } : {}),
    })) }));
    const saved = { candidates, computedAt: new Date().toISOString(), options: candidateOptions };
    if (!(await store.publish(room, fingerprint, owner, saved))) return busy();
    return completed("ready", saved, candidateOptions);
  } catch (error) {
    if (error instanceof RegionSelectionError) return { status: "unavailable", candidates: [], message: error.message };
    return { status: "unavailable", candidates: [], message: "호출량 보호 저장소 또는 계산을 사용할 수 없어요. 잠시 후 다시 시도해 주세요." };
  } finally {
    // An expired owner must never release the successor's lock.
    await store.release(room, owner).catch(() => {});
  }
}

function completed(status: "ready" | "cached", saved: SavedResult, options: CandidateOptions): ProtectedResults {
  const { candidates, computedAt } = saved;
  if (options.kind === "restaurant" && candidates.length === 0) {
    return { status, candidates, computedAt, message: "선택한 지역 주변 1km 이내에서 조건에 맞는 식당을 찾지 못했어요. 음식종류를 비우거나 역 주변을 선택해 주세요." };
  }
  const etas = candidates.flatMap((candidate) => candidate.etas);
  const message = etas.some((eta) => eta.estimateReason === "quota")
    ? "대중교통 호출량 보호 한도에 도달해 일부 시간은 직선거리 추정치예요. 실제 API 잔여량과는 다를 수 있어요."
    : etas.some((eta) => eta.estimateReason === "protection-unavailable")
      ? "호출량 보호 상태를 확인할 수 없어 대중교통 조회를 차단하고 추정치로 표시했어요."
      : etas.some((eta) => eta.estimated) ? "일부 시간은 길찾기 조회 실패로 직선거리 추정치예요." : undefined;
  return { status, candidates, computedAt, ...(message ? { message } : {}) };
}

function busy(): ProtectedResults {
  return { status: "busy", candidates: [], message: "이미 이 모임의 결과를 계산 중이에요. 잠시 후 다시 열어 주세요." };
}

export function calculationFingerprint(participants: Participant[], provider: string, options: CandidateOptions = {}): string {
  const exact = participants.map((p) => [p.id, p.name, p.addressLabel, p.lat, p.lng, p.transportMode,
    p.homeAddressLabel ?? p.addressLabel, p.homeLat ?? p.lat, p.homeLng ?? p.lng, p.returnTransportMode ?? p.transportMode])
    .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
  // Preserve provider/budget separation as well as the new candidate policy identity.
  const version = provider === "tmap" && getTmapCap() !== 8 ? `roundtrip-v3:tmap-cap-${getTmapCap()}` : "roundtrip-v3";
  return createHash("sha256").update(JSON.stringify([version, CANDIDATE_POLICY_VERSION, normalizeCandidateOptions(options), provider, exact])).digest("hex");
}
