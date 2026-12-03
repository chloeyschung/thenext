import "server-only";
import { createHash, randomUUID } from "node:crypto";
import type { Candidate, Participant, RankedCandidate } from "@/types/domain";
import { CANDIDATE_POLICY_VERSION, isRegionId, normalizeFood } from "../midpoint/options";
import { RegionSelectionError, restaurantsNearRegion } from "../midpoint/regions";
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

export type RestaurantResults = {
  status: "ready" | "cached" | "missing" | "busy" | "unavailable" | "no-regions" | "unknown-region";
  restaurants: Candidate[];
  region?: RankedCandidate;
  food?: string;
  message?: string;
  computedAt?: string;
};

const provider = () => process.env.TRANSIT_PROVIDER === "odsay" ? "odsay" : "tmap";
const UNAVAILABLE = "저장된 결과를 불러올 수 없어요. 새 계산은 실행하지 않았어요.";

/** Lookup only: safe for rendering, navigation, prefetch and every GET request. */
export async function storedResults(
  room: string,
  participants: Participant[],
  options: { store?: ProtectionStore } = {},
): Promise<ProtectedResults> {
  try {
    const saved = await (options.store ?? protectionStore).read(room, calculationFingerprint(participants, provider()));
    return saved && regionPayload(saved) ? completed("cached", saved) : { status: "missing", candidates: [] };
  } catch {
    return { status: "unavailable", candidates: [], message: UNAVAILABLE };
  }
}

/** Step 1, mutating. Call only from a validated explicit POST action. */
export async function protectedResults(
  room: string,
  participants: Participant[],
  options: { store?: ProtectionStore; compute?: typeof computeMidpoint; recalculate?: boolean } = {},
): Promise<ProtectedResults> {
  const store = options.store ?? protectionStore;
  const compute = options.compute ?? computeMidpoint;
  const fingerprint = calculationFingerprint(participants, provider());
  const owner = randomUUID();
  const reuse = async () => {
    const saved = await store.read(room, fingerprint);
    return saved && regionPayload(saved) ? saved : null;
  };
  try {
    const cached = await reuse();
    if (cached && !options.recalculate) return completed("cached", cached);
    if (!(await store.acquire(room, fingerprint, owner))) {
      const raced = await reuse();
      return raced && !options.recalculate ? completed("cached", raced) : busy();
    }
    // Another initial action may have completed between our first read and acquisition.
    if (!options.recalculate) {
      const raced = await reuse();
      if (raced) return completed("cached", raced);
    }
    const state: Execution = {
      assertOwner: () => store.isOwner(room, owner), quotaDenied: false, quotaUnavailable: false,
    };
    const computed = await execution.run(state, () => compute(participants));
    const candidates = computed.map((candidate) => ({ ...candidate, etas: candidate.etas.map((eta) => ({
      ...eta,
      ...(eta.estimated && eta.transportMode === "transit" && (state.quotaDenied || state.quotaUnavailable)
        ? { estimateReason: state.quotaDenied ? "quota" as const : "protection-unavailable" as const } : {}),
    })) }));
    const saved: SavedResult = { candidates, computedAt: new Date().toISOString(), options: { step: "regions" } };
    if (!(await store.publish(room, fingerprint, owner, saved))) return busy();
    return completed("ready", saved);
  } catch (error) {
    if (error instanceof RegionSelectionError) return { status: "unavailable", candidates: [], message: error.message };
    return { status: "unavailable", candidates: [], message: "호출량 보호 저장소 또는 계산을 사용할 수 없어요. 잠시 후 다시 시도해 주세요." };
  } finally {
    // An expired owner must never release the successor's lock.
    await store.release(room, owner).catch(() => {});
  }
}

type RestaurantOptions = { region: string; food?: unknown; store?: ProtectionStore };

/** Step 2 lookup, read-only. The region must exist in the current step-1 snapshot. */
export async function storedRestaurants(room: string, participants: Participant[], options: RestaurantOptions): Promise<RestaurantResults> {
  try {
    const store = options.store ?? protectionStore;
    const scope = await restaurantScope(store, room, participants, options);
    if ("status" in scope) return scope;
    const saved = await store.read(room, scope.fingerprint);
    return saved && restaurantPayload(saved, scope.region.id)
      ? { status: "cached", restaurants: saved.candidates, region: scope.region, ...foodField(scope.food), computedAt: saved.computedAt }
      : { status: "missing", restaurants: [], region: scope.region, ...foodField(scope.food) };
  } catch {
    return { status: "unavailable", restaurants: [], message: UNAVAILABLE };
  }
}

/**
 * Step 2, explicit action: Kakao FD6/keyword search near the saved region center.
 * Never routes and never reserves TMAP; the result is a durable snapshot keyed by
 * plan + participant/region fingerprint + region + normalized food.
 */
export async function protectedRestaurants(
  room: string, participants: Participant[],
  options: RestaurantOptions & { search?: typeof restaurantsNearRegion },
): Promise<RestaurantResults> {
  const store = options.store ?? protectionStore;
  const search = options.search ?? restaurantsNearRegion;
  const owner = randomUUID();
  let leased = false;
  try {
    const scope = await restaurantScope(store, room, participants, options);
    if ("status" in scope) return scope;
    const base = { region: scope.region, ...foodField(scope.food) };
    const read = async () => {
      const saved = await store.read(room, scope.fingerprint);
      return saved && restaurantPayload(saved, scope.region.id) ? saved : null;
    };
    const cached = await read();
    if (cached) return { status: "cached", restaurants: cached.candidates, ...base, computedAt: cached.computedAt };
    if (!(await store.acquire(room, scope.fingerprint, owner))) {
      const raced = await read();
      return raced ? { status: "cached", restaurants: raced.candidates, ...base, computedAt: raced.computedAt } : { ...busyRestaurants(), ...base };
    }
    leased = true;
    const state: Execution = { assertOwner: () => store.isOwner(room, owner), quotaDenied: false, quotaUnavailable: false };
    const found = await execution.run(state, () => search(scope.region, scope.food));
    const restaurants = found.map(place => ({ ...place, source: "restaurant" as const, regionId: scope.region.id, regionName: scope.region.name }));
    const saved: SavedResult = { candidates: restaurants, computedAt: new Date().toISOString(),
      options: { step: "restaurants", region: scope.region.id, ...foodField(scope.food) } };
    if (!(await store.publish(room, scope.fingerprint, owner, saved))) return { ...busyRestaurants(), ...base };
    return { status: "ready", restaurants, ...base, computedAt: saved.computedAt };
  } catch {
    return { status: "unavailable", restaurants: [], message: "식당을 검색하지 못했어요. 잠시 후 다시 시도해 주세요." };
  } finally {
    if (leased) await store.release(room, owner).catch(() => {});
  }
}

async function restaurantScope(store: ProtectionStore, room: string, participants: Participant[], options: RestaurantOptions):
  Promise<{ region: RankedCandidate; food?: string; fingerprint: string } | RestaurantResults> {
  if (!isRegionId(options.region)) return { status: "unknown-region", restaurants: [] };
  const food = normalizeFood(options.food);
  const regionFingerprint = calculationFingerprint(participants, provider());
  const regions = await store.read(room, regionFingerprint);
  if (!regions || !regionPayload(regions)) return { status: "no-regions", restaurants: [] };
  const region = (regions.candidates as RankedCandidate[]).find(c => c.id === options.region);
  if (!region) return { status: "unknown-region", restaurants: [] };
  return { region, ...foodField(food), fingerprint: restaurantFingerprint(regionFingerprint, region, food) };
}

/** Exact plan participants/provider/policy (via the region fingerprint) + region + normalized food. */
export function restaurantFingerprint(regionFingerprint: string, region: Pick<Candidate, "id" | "lat" | "lng">, food?: string): string {
  return createHash("sha256").update(JSON.stringify(["restaurants-v1", regionFingerprint, region.id, region.lat, region.lng, food ?? null])).digest("hex");
}

/** Region snapshots only: legacy restaurant/station payloads never render as region cards. */
function regionPayload(saved: SavedResult): saved is SavedResult & { candidates: RankedCandidate[] } {
  return Array.isArray(saved.candidates) && saved.candidates.every(c => c && isRegionId(c.id) && Array.isArray((c as RankedCandidate).etas)
    && Number.isFinite((c as RankedCandidate).maxMinutes));
}

function restaurantPayload(saved: SavedResult, regionId: string): boolean {
  return Array.isArray(saved.candidates) && saved.candidates.every(c => c && c.source === "restaurant" && c.regionId === regionId);
}

function foodField(food?: string): { food?: string } {
  return food ? { food } : {};
}

function completed(status: "ready" | "cached", saved: SavedResult & { candidates: RankedCandidate[] } | SavedResult): ProtectedResults {
  const candidates = saved.candidates as RankedCandidate[];
  const etas = candidates.flatMap((candidate) => candidate.etas);
  const message = etas.some((eta) => eta.estimateReason === "quota")
    ? "대중교통 호출량 보호 한도에 도달해 일부 시간은 직선거리 추정치예요. 실제 API 잔여량과는 다를 수 있어요."
    : etas.some((eta) => eta.estimateReason === "protection-unavailable")
      ? "호출량 보호 상태를 확인할 수 없어 대중교통 조회를 차단하고 추정치로 표시했어요."
      : etas.some((eta) => eta.estimated) ? "일부 시간은 길찾기 조회 실패로 직선거리 추정치예요." : undefined;
  return { status, candidates, computedAt: saved.computedAt, ...(message ? { message } : {}) };
}

function busy(): ProtectedResults {
  return { status: "busy", candidates: [], message: "이미 이 모임의 결과를 계산 중이에요. 잠시 후 다시 열어 주세요." };
}

function busyRestaurants(): RestaurantResults {
  return { status: "busy", restaurants: [], message: "다른 참여자가 찾고 있어요. 잠시 후 다시 확인해 주세요." };
}

export function calculationFingerprint(participants: Participant[], provider: string): string {
  const exact = participants.map((p) => [p.id, p.name, p.addressLabel, p.lat, p.lng, p.transportMode,
    p.homeAddressLabel ?? p.addressLabel, p.homeLat ?? p.lat, p.homeLng ?? p.lng, p.returnTransportMode ?? p.transportMode])
    .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
  // Preserve provider/budget separation as well as the candidate policy identity.
  const version = provider === "tmap" && getTmapCap() !== 8 ? `roundtrip-v3:tmap-cap-${getTmapCap()}` : "roundtrip-v3";
  return createHash("sha256").update(JSON.stringify([version, CANDIDATE_POLICY_VERSION, { step: "regions" }, provider, exact])).digest("hex");
}
