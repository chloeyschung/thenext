import "server-only";

import type {
  Candidate,
  CandidateOptions,
  LatLng,
  LegEta,
  TransportMode,
  Participant,
  ParticipantEta,
  RankedCandidate,
} from "@/types/domain";

import { centroid, haversineKm } from "../geo";
import { getDrivingMinutes } from "../kakao/mobility";
import { getTransitMinutes } from "../transit";
import { generateCandidates } from "./candidates";
import { rankCandidates } from "./score";
import { normalizeCandidateOptions } from "./options";
import { proposeRegions, restaurantsInRegions, REGION_CAP, SELECTED_REGION_CAP, RegionSelectionError } from "./regions";
import { homewardPlan } from "../homeward";
import { execution, type Execution } from "../protections/execution";

export const TOP_N = 3;

/** 길찾기 API 호출 동시성. 레이턴시와 rate limit 사이의 타협점. */
const CONCURRENCY = 5;

/** 추정치 폴백용 평균 속도 (km/h). 도심 기준 대략치. */
const AVG_SPEED_KMH = { transit: 25, car: 35 } as const;
/** 도보·환승·주차 등 이동수단 자체와 무관하게 붙는 고정 오버헤드 (분) */
const FIXED_OVERHEAD_MIN = { transit: 10, car: 5 } as const;

/**
 * 참여자 전원의 위치로부터 만날 만한 지점 상위 N곳을 계산한다.
 *
 * 1) 출발지와 귀가지 중심점 주변에서 후보 지점을 뽑고
 * 2) 참여자 × 후보마다 방향별 소요시간을 따로 구한 뒤
 * 3) 가장 공평한 순서로 정렬한다.
 */
export async function computeMidpoint(
  participants: Participant[],
  options: CandidateOptions = {},
): Promise<RankedCandidate[]> {
  const center = centroid(participants.flatMap((participant) => {
    const home = homewardPlan(participant);
    return [participant, { lat: home.homeLat, lng: home.homeLng }];
  }));
  const normalized = normalizeCandidateOptions(options);
  if (normalized.kind === "station") return evaluateCandidates(participants, await generateCandidates(center, normalized), TOP_N);

  const endpoints = participants.flatMap(p => [p, { lat: homewardPlan(p).homeLat, lng: homewardPlan(p).homeLng }]);
  const anchors = (await proposeRegions(center, endpoints)).slice(0, REGION_CAP);
  const evaluated = await evaluateCandidates(participants, anchors, REGION_CAP);
  // Never choose a supposedly accessible region solely from straight-line estimates.
  // Only anchors with actual routes for every participant in both directions compete.
  const eligible = evaluated.filter(c => c.etas.length === participants.length && c.etas.every(e => !e.estimated));
  if (!eligible.length) {
    const legs = evaluated.flatMap(c => c.etas.flatMap(e => [e.outbound, e.homeward]));
    throw new RegionSelectionError(legs.some(l => l.estimateReason === "quota") ? "quota"
      : legs.some(l => l.estimateReason === "protection-unavailable") ? "protection-unavailable" : "route-unavailable");
  }
  const selected = eligible.slice(0, SELECTED_REGION_CAP);
  const restaurants = await restaurantsInRegions(selected, normalized.food);
  const ranked = await evaluateCandidates(participants, restaurants, TOP_N);
  const regionSelection = {
    evaluated, selectedIds: selected.map(c => c.id),
    fallback: anchors.some(c => c.source === "centroid"),
    partial: eligible.length !== evaluated.length,
  };
  return ranked.map(c => ({ ...c, regionSelection }));
}

/** Across both stages <= 2 * N * (3 region anchors + 5 restaurants) = 16N legs. */
async function evaluateCandidates(participants: Participant[], candidates: Candidate[], topN: number): Promise<RankedCandidate[]> {

  // 왕복 최대 2 × 참여자 N × 후보 M. 두 leg를 순차 실행해 동시성 5를 유지한다.
  const tasks = candidates.flatMap((candidate) =>
    participants.map((participant) => async () => ({
      candidate,
      eta: await estimateEta(participant, candidate),
    })),
  );

  const results = await runWithConcurrency(tasks, CONCURRENCY);

  const grouped = candidates.map((candidate) => ({
    candidate,
    etas: results
      .filter((result) => result.candidate === candidate)
      .map((result) => result.eta),
  }));

  return rankCandidates(grouped, topN);
}

async function estimateEta(
  participant: Participant,
  destination: Candidate,
): Promise<ParticipantEta> {
  const origin: LatLng = { lat: participant.lat, lng: participant.lng };
  const home = homewardPlan(participant);
  const outbound = await estimateLeg(origin, destination, participant.transportMode);
  const homeward = await estimateLeg(destination, { lat: home.homeLat, lng: home.homeLng }, home.returnTransportMode);
  return {
    participantId: participant.id,
    participantName: participant.name,
    transportMode: participant.transportMode,
    outbound,
    homeward,
    minutes: outbound.minutes + homeward.minutes,
    estimated: outbound.estimated || homeward.estimated,
    ...((outbound.estimateReason || homeward.estimateReason)
      ? { estimateReason: [outbound, homeward].some((leg) => leg.estimateReason === "quota") ? "quota" as const
        : [outbound, homeward].some((leg) => leg.estimateReason === "protection-unavailable") ? "protection-unavailable" as const
        : "route-unavailable" as const } : {}),
  };
}

async function estimateLeg(origin: LatLng, destination: LatLng, mode: TransportMode): Promise<LegEta> {
  // Isolate concurrent leg failures; preserve the enclosing room's owner fencing.
  const state: Execution = {
    assertOwner: execution.getStore()?.assertOwner ?? (async () => true),
    quotaDenied: false,
    quotaUnavailable: false,
  };
  let minutes: number | null = null;
  try {
    minutes = await execution.run(state, () => mode === "car"
      ? getDrivingMinutes(origin, destination)
      : getTransitMinutes(origin, destination));
  } catch {
    // 원본 예외/URL/키를 기록하지 않고 명시적인 추정치로 대체한다.
  }
  if (minutes !== null) return { transportMode: mode, minutes, estimated: false };
  return {
    transportMode: mode,
    minutes: fallbackMinutes(origin, destination, mode),
    estimated: true,
    estimateReason: state.quotaDenied ? "quota" : state.quotaUnavailable ? "protection-unavailable" : "route-unavailable",
  };
}

/** 직선거리 기반 대략치. 정확하진 않지만 후보 간 상대 비교는 가능하다. */
function fallbackMinutes(
  origin: LatLng,
  destination: LatLng,
  mode: Participant["transportMode"],
): number {
  const km = haversineKm(origin, destination);
  return Math.round(
    (km / AVG_SPEED_KMH[mode]) * 60 + FIXED_OVERHEAD_MIN[mode],
  );
}

/** Promise.all 을 한꺼번에 던지면 rate limit 에 걸리므로 동시 실행 수를 제한한다. */
async function runWithConcurrency<T>(
  tasks: Array<() => Promise<T>>,
  limit: number,
): Promise<T[]> {
  const results: T[] = new Array(tasks.length);
  let cursor = 0;

  const workers = Array.from({ length: Math.min(limit, tasks.length) }, async () => {
    while (cursor < tasks.length) {
      const index = cursor;
      cursor += 1;
      results[index] = await tasks[index]();
    }
  });

  await Promise.all(workers);
  return results;
}
