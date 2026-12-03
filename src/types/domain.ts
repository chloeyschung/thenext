export type TransportMode = "transit" | "car";

export type LatLng = {
  lat: number;
  lng: number;
};

/** 카카오 장소 검색 결과를 화면에서 쓰기 좋게 정규화한 형태 */
export type PlaceSuggestion = LatLng & {
  /** 사용자에게 보여줄 장소명 (예: "강남역 2호선") */
  label: string;
  /** 보조 설명. 도로명 주소 등 */
  detail: string;
};

export type Participant = {
  isMember?: boolean;
  /** Server-derived for the current viewer; never accepted from clients. */
  canEdit?: boolean;
  id: string;
  name: string;
  addressLabel: string;
  lat: number;
  lng: number;
  transportMode: TransportMode;
  homeAddressLabel?: string | null;
  homeLat?: number | null;
  homeLng?: number | null;
  returnTransportMode?: TransportMode | null;
};

/** 방장 화면 등 좌표를 노출하지 않아도 되는 곳에서 쓰는 축약형 */
export type ParticipantSummary = {
  id: string;
  name: string;
  addressLabel: string;
  transportMode: TransportMode;
  homeAddressLabel?: string | null;
  returnTransportMode?: TransportMode | null;
};

export type Room = {
  slug: string;
  name: string | null;
  createdAt: string;
};

/** Step 2 selection: a region from the saved step-1 snapshot plus an optional food keyword. */
export type RestaurantQuery = { region: string; food?: string };

/** 검색 제공자의 실제 장소. 평점·가격·영업시간 등 미제공 정보는 만들지 않는다. */
export type Candidate = LatLng & {
  id: string;
  name: string;
  source: "restaurant" | "station" | "area" | "centroid";
  /** How a region was proposed: dense FD6 commercial area, station fallback, or centroid fallback. */
  basis?: "commercial" | "station" | "centroid";
  /** Kakao FD6 total inside the 1 km commercial cell. */
  placeCount?: number;
  /** Provider station name within 500 m of a commercial area center. */
  nearStation?: string;
  /** Restaurant distance from the region center (Kakao-provided or straight-line). */
  distanceMeters?: number;
  regionId?: string;
  regionName?: string;
  kakaoId?: string;
  category?: string;
  address?: string;
  roadAddress?: string;
  phone?: string;
  placeUrl?: string;
};

export type LegEta = {
  transportMode: TransportMode;
  minutes: number;
  estimated: boolean;
  estimateReason?: "quota" | "protection-unavailable" | "route-unavailable";
};

export type ParticipantEta = {
  outbound: LegEta;
  homeward: LegEta;
  participantId: string;
  participantName: string;
  transportMode: TransportMode;
  /** 갈 때 + 돌아올 때의 개인별 합계 (분) */
  minutes: number;
  /** 실제 길찾기 API가 아니라 거리 기반 추정치로 계산된 경우 true */
  estimated: boolean;
  estimateReason?: "quota" | "protection-unavailable" | "route-unavailable";
};

export type RankedCandidate = Candidate & {
  etas: ParticipantEta[];
  /** 가장 오래 걸리는 사람의 왕복 합계 (분) — 랭킹 1순위 지표 */
  maxMinutes: number;
  /** 전원 왕복 소요시간 합 (분) — 동점 시 타이브레이크 */
  totalMinutes: number;
};

export type ResultsResponse = {
  candidates: RankedCandidate[];
  participants: Participant[];
};
