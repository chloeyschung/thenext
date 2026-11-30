# 내 모임 목록 개선 검증 (2026-11-30)

## 구현

- `/meetings`의 중복 제목과 큰 세로 간격을 제거하고 한 줄의 제목/생성 버튼 아래 검색과 목록을 배치했다. 기존 파랑/회색/흰색, Pretendard, 하단 탭을 유지했다.
- 로그인한 사용자는 서버 계정 목록만 받는다. 검색은 **현재 계정 전체 목록**에서 모임 이름을 NFC/공백 제거/대소문자 무시로 필터링한다. SQL limit/숨은 잘림 없음. 필터 결과 수/전체 수를 정확히 표시한다.
- 검색 label, 44px 이상 지우기 버튼, 검색 결과 없음/아직 모임 없음/목록 불러오기 실패를 구분한다. 모든 방 링크는 `prefetch=false`. 비로그인 손님의 기존 브라우저 기록은 유지한다.
- 각 행의 한국시간 업데이트 일시와 최근 업데이트 내림차순, 동률 slug 오름차순을 적용했다.

## 업데이트 시각의 근거와 스키마

새 `updated_at` 컬럼에 현재시각으로 과거를 덮어쓰지 않는다. 이미 실제 쓰기에서 트랜잭션으로 보존되는 다음 timestamp의 최댓값을 조회한다.

1. `rooms.created_at`: 모임 생성
2. 같은 방 `participants.created_at`의 최댓값: 실제 참여 제출
3. 같은 방 `saved_calculation_results.computed_at`의 최댓값: 성공적으로 publish한 계산

따라서 목록/결과 읽기·재방문·실패 계산은 업데이트를 바꾸지 않는다. 기존 기록은 실제 남아 있는 생성/제출/계산시각만 사용하며 기록이 없던 역사적 변경을 관측한 것처럼 만들지 않는다. 이번 목록 개선에 별도 DDL이나 운영 DB 쓰기는 필요하지 않았다. 앞선 명시적 계산 배포의 `saved_calculation_results` additive 이관은 이미 적용되었다.

## 실제 검증

- TDD: 기존 계정 쿼리에 실제 업데이트 정렬이 없어서 RED → SQL 구현 → GREEN. 신규 검색/타임스탬프/중복 제목 테스트 RED → UI 구현 → GREEN.
- `npm test`: 115개 통과, 실패 0. 계정 격리, 빈/오류 시 로컬 기록 미표시, 손님 기록, 검색, 시간 표시, readonly 결과 회귀 포함.
- `npx tsc --noEmit`, `npm run lint -- --max-warnings=0`, `npm run build`, `git diff --check` 실행.
- 실제 운영 Drizzle store를 PGlite PostgreSQL에 연결한 `scripts/verify-meetings-local.mjs`: 16개 assertion 통과, 동일 계정 61개 모임 전체 반환, 최신순과 동률 정렬, 실제 생성·참여·성공 계산에 의한 시각 갱신, 실패 계산/조회에서 불변, 다른 계정 격리. provider 0회, 운영 DB 접근 없음.
- 추가로 실제 운영 DB에 **읽기만** 실행하여 현재 계정 목록 1개/행 1개의 쿼리·timestamp·정렬을 검증했다. 계정 식별자/모임 이름은 로그에 출력하지 않았다.
- 기존 결과 SQL 검증(PGlite 26개 assertion)도 함께 재실행한다. 유료 경로·장소 provider 호출 없음.

오프라인 SQL 실행:

```
PGLITE_MODULE=/Users/hermessoong/.hermes/cache/scratch/thenext-saved-results-qa/node_modules/@electric-sql/pglite/dist/index.js \
  node --conditions=react-server --import ./tests/register.mjs scripts/verify-meetings-local.mjs
```

## 브라우저 범위

실제 `MeetingList.tsx`를 실제 ReactDOM으로 번들하고 production build의 CSS/로컬 Pretendard를 읽는 **scratch 전용 오프라인 fixture**를 브라우저에서 실행했다. 4개의 모임/이름/날짜와 shell 계정 표시는 모두 명시적 QA fixture이며 실제 계정 데이터/실제 로그인 성공이 아니다. 소스나 production에 인증 우회/테스트 flag를 넣지 않았다.

- 390×844와 1280×900에서 제목 1개, 검색/생성/날짜/목록 읽기, 가로 overflow 없음.
- ` 대 학원   스터디 ` 검색 시 4개 중 1개, 없는 검색 0/전체4와 별도 no-match, 검색 지우기 시 4개 복구 확인.
- 날짜는 각 고정 fixture의 ISO 값과 한국시간 표시가 일치한다.
- 최신순/쓰기 갱신은 위 실제 SQL 검증으로 확인했고, fixture 화면만으로 운영 데이터 갱신을 입증했다고 주장하지 않는다.
- 실제 카카오 로그인/모바일 기기 로그인은 이번 검증 범위가 아니다. 로그인 없는 공개 페이지와 배포 SHA/Ready/alias는 배포 후 별도로 확인한다.
