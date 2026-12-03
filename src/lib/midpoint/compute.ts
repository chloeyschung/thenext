import "server-only";

import type {
  Candidate,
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
import { rankCandidates } from "./score";
import { proposeRegions, REGION_CAP, RegionSelectionError } from "./regions";
import { homewardPlan } from "../homeward";
import { execution, type Execution } from "../protections/execution";

/** 길찾기 API 호출 동시성. 레이턴시와 rate limit 사이의 타협점. */
const CONCURRENCY = 5;

/** 추정치 폴백용 평균 속도 (km/h). 도심 기준 대략치. */
const AVG_SPEED_KMH = { transit: 25, car: 35 } as const;
/** 도보·환승·주차 등 이동수단 자체와 무관하게 붙는 고정 오버헤드 (분) */
const FIXED_OVERHEAD_MIN = { transit: 10, car: 5 } as const;

/**
 * Step 1: candidate regions with roundtrip times.
 *
 * 1) 출발지와 귀가지 중심점 주변에서 상권 후보 지역(최대 3곳)을 뽑고
 * 2) 참여자 × 지역마다 갈 때/돌아올 때를 따로 조회해 (최대 2 × N × 3 legs)
 * 3) 가장 오래 걸리는 사람의 왕복이 짧은 순, 동점이면 전원 합계 순으로 정렬한다.
 * Restaurants are never routed here; step 2 only searches places in the chosen region.
 */
export async function computeMidpoint(participants: Participant[]): Promise<RankedCandidate[]> {
  const endpoints = participants.flatMap((participant) => {
    const home = homewardPlan(participant);
    return [{ lat: participant.lat, lng: participant.lng }, { lat: home.homeLat, lng: home.homeLng }];
  });
  const regions = (await proposeRegions(centroid(endpoints), endpoints)).slice(0, REGION_CAP);
  const evaluated = await evaluateCandidates(participants, regions);
  const actual = (c: RankedCandidate) => c.etas.length === participants.length && c.etas.every(e => !e.estimated);
  // Never publish a comparison built purely from straight-line estimates (nothing was routed).
  // Partially estimated regions stay, labeled, behind fully routed ones.
  if (!evaluated.some(c => c.etas.some(e => !e.outbound.estimated || !e.homeward.estimated))) {
    const legs = evaluated.flatMap(c => c.etas.flatMap(e => [e.outbound, e.homeward]));
    throw new RegionSelectionError(legs.some(l => l.estimateReason === "quota") ? "quota"
      : legs.some(l => l.estimateReason === "protection-unavailable") ? "protection-unavailable" : "route-unavailable");
  }
  // Fully routed regions rank ahead of regions that contain estimated legs.
  return [...evaluated.filter(actual), ...evaluated.filter(c => !actual(c))];
}

async function evaluateCandidates(participants: Participant[], candidates: Candidate[]): Promise<RankedCandidate[]> {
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

  return rankCandidates(grouped, candidates.length);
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
