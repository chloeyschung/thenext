# 상권 기반 지역 후보 + 2단계 추천 (2026-12-03)

## 흐름
1. **지역 찾기 (명시적 POST `action=calculate|recalculate`)**: 출발지와 귀가지 중심 주변에서 상권 후보를 최대 3곳 고르고, 참여자마다 갈 때와 돌아올 때를 따로 조회한다. 가장 오래 걸리는 사람의 왕복이 짧은 순서로 정렬하고, 동점이면 전원 합계로 가린다. 전 구간이 실제 경로인 지역을 먼저 보여 주고, 추정이 섞인 지역은 표시를 붙여 뒤에 둔다. 실제로 조회된 구간이 하나도 없으면 결과를 저장하지 않고 이유를 보여 준다.
2. **식당 찾기 (명시적 POST `action=restaurants`, `region`, 선택 `food`)**: 저장된 1단계 결과에 있는 지역인지 확인한 뒤, 지역 중심 1km 안에서 Kakao FD6 또는 FD6 키워드 검색을 한 번 한다. 경로 조회와 TMAP 예약은 하지 않는다. 결과는 별도의 영구 스냅샷으로 저장한다.

GET, 페이지 렌더링, prefetch, 새로고침, 조건 변경은 저장된 스냅샷을 읽기만 한다.

## 상권 후보 알고리즘 (`src/lib/midpoint/regions.ts`)
- 1km × 1km 격자를 21칸 쓴다. 중심 3×3과, 거리 d(참여자 끝점까지 거리의 절반을 반올림해 2~4km로 제한)만큼 떨어진 북/남/동/서 3칸 띠 4개다. 칸마다 Kakao FD6 `rect` 검색을 한 번 하고 `meta.total_count`를 밀도로 쓴다.
- 장소가 30곳 이상인 칸이 밀집 상권이다. 표본 장소를 ID 순서로 평균해 중심을 정하므로 응답 순서와 상관없이 결정적이다.
- 선택 순서: 중심 3×3에서 가장 밀도가 높은 칸을 먼저 고른다. 이어서 이미 고른 곳과 2km 이상 떨어진 칸을 밀도 순(동률이면 링, 좌표 순)으로 최대 3곳까지 추가한다.
- 이름은 coord2regioncode의 행정동, 없으면 법정동을 쓰고 `OO동 일대`로 표시한다. 둘 다 없으면 `이름 없는 상권`이다. 반경 500m 안에 지하철역이 있으면 `OO역 근처`를 덧붙인다. 이름을 지어내지 않는다.
- 폴백: 밀집 상권이 없으면 반경 3km 안의 역 중 서로 떨어진 최대 3곳(`station:<kakaoId>`, "역을 기준으로" 표시)을 쓴다. 역도 없으면 중간 지점 1곳(`centroid`, 동 이름이 있으면 `OO동 중간 지점`)을 쓴다. 격자 조회가 전부 실패하면 경로 조회 없이 중단한다.
- **Kakao Local 호출 상한은 계산 1회당 27회**(격자 21 + 지역당 이름 1과 역 1). 폴백 경로는 최대 23회.

## 비용
- 1단계 TMAP: 대중교통 구간당 1회, 최대 **2 × N × 3 = 6N**. 기존 공유 rolling 24h 예약을 그대로 쓴다. 자동차 구간은 Kakao Mobility를 쓴다.
- 2단계: Kakao Local 1회, TMAP 0회. 같은 plan + 참여자 지문 + 지역 + 정규화된 음식 키워드로 다시 들어오면 저장본만 읽는다.
- 이전 정책(최대 16N, 지역 3곳 후 식당 5곳 재경로)은 삭제했다.

## 저장과 호환성
- `CANDIDATE_POLICY_VERSION = candidates-v3-commercial-grid21-regions3-two-step`. 예전 역/식당 지문은 일치하지 않으므로, 예전 스냅샷이 있는 약속은 오류 없이 "아직 만날 지역을 찾지 않았어요"로 보인다. 예전 행은 삭제하지 않는다.
- 같은 `saved_calculation_results`의 nullable `options` jsonb에 `{step:"regions"}` 또는 `{step:"restaurants",region,food}`를 저장한다. **DDL 변경 없음.** 식당 스냅샷 지문은 지역 지문, 지역 ID와 좌표, 음식을 해시한 값이다. 참여자를 수정하거나 삭제하면 지역 지문이 바뀌므로 해당 식당 스냅샷도 더 이상 일치하지 않는다.
- 약속의 `updatedAt`(최근 계산)에는 성공한 식당 찾기 시각도 포함된다.
- 예전 `?kind=` 링크는 지역 목록으로 열린다. `region`은 `area:i:j`, `station:<digits>`, `centroid` 형식만 허용하고, 저장된 지역에 없으면 페이지와 API 모두 404를 반환한다.

## 검증
- `npm test`(PGLITE_MODULE 설정) 191/191, `next typegen`, `tsc --noEmit`, `lint --max-warnings=0`, `next build`.
- 실제 PGlite 스크립트 `scripts/verify-saved-results-local.mjs` 29 assertions.
- 실제 Kakao Local 무료 호출 6회로 rect `total_count`, coord2regioncode 이름, 반경 500m 역 검색 계약을 확인했다(수치만 기록, 주소 미기록).
- 실제 결과 페이지와 컴포넌트를 합성 fixture로 오프라인 렌더링해 390px와 1280px 화면을 확인했다.
- 한계: 실제 유료 TMAP 계산, 실제 Kakao 로그인, 실기기 확인은 하지 않았다.
