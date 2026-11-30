# 명시적 계산 / 영구 저장 결과 검증 (2026-11-30)

## 동작

- GET 결과 페이지와 API는 정확한 현재 지문 결과를 조회만 한다. 미저장/오래된 결과/prefetch/refresh/recalculate query가 계산·lease 쓰기·quota 예약을 시작하지 않는다.
- POST `/api/rooms/[slug]/results`만 명시적 `action: calculate | recalculate`로 계산한다. 동일 Origin + JSON 필수, 스트리밍 본문 1024 byte 상한, 허용 필드만 수용, 기존 종류/음식 정규화/길이 제한, 최소 2인과 방 slug 접근 규칙 유지.
- 최초 계산은 이미 같은 결과가 있으면 재사용하며 lease 획득 후 다시 확인해 경쟁 구간 중복도 줄인다. 명시적 재계산은 같은 방 lease로 보호되며 성공 전까지 이전 결과가 그대로 조회된다.
- `saved_calculation_results(room_key, fingerprint, payload, computed_at)`에 조건별 결과를 만료 없이 저장한다. 기존 `calculation_cache`는 단일 방 lease 역할로 유지하며 기존 payload/지문/시각을 삭제하지 않는다. publish는 유효 owner를 잠그는 UPDATE CTE와 저장 UPSERT가 한 SQL 문이므로 실패 시 전체 원복된다.
- 지문은 기존의 참여자 식별자/이름/정확한 출발·귀가 좌표/라벨/각 이동수단/종류/정규화 음식/제공자/정책/예산 구성을 보존한다. 변경 전 조건 A로 돌아오면 B와 별도로 저장된 A를 재사용한다.
- 화면은 한국시간 실제 계산 시각을 표시한다. 식당 조건 변경은 GET 조회만 하며, 미저장 결과와 실제 계산 후 빈 결과를 구분한다. 재계산은 기존 결과 변경 및 외부 API 호출량 경고를 확인한 뒤 실행한다. 실패 시 기존 결과 유지, pending spinner/disabled/이중 클릭 방지 포함.
- 로그인 상태의 내 모임은 계정 기록만 표시하고 브라우저 기록은 손님에게만 표시한다. 빈 계정/조회 오류에서 로컬 기록으로 되돌아가지 않는다(부모 에이전트 변경 포함).

## TDD / 자동 검증

- 새 읽기 전용 lookup 없음 → RED → 구현 → GREEN.
- 실제 computedAt/조건별 저장 A→B→A 없음 → RED → durable store 계약 구현 → GREEN.
- durable schema 없음 → RED → 스키마/이관 → GREEN.
- 재계산이 캐시로만 반환됨 → RED → 명시적 recalculate/실패 보존 → GREEN.
- 실제 GET 자동 계산 및 POST 부재 → RED → 조회/계산 endpoint 분리 → GREEN.
- 계산 CTA/확인/spinner 부재 및 구형 10분 안내 → RED → UI 구현 → GREEN.
- GET loading의 '계산 중' 오안내 → RED → 저장 결과 조회 문구 → GREEN.

실제 최종 실행:

```
npm test
# tests 112 / pass 112 / fail 0
npx tsc --noEmit
# exit 0
npm run lint -- --max-warnings=0
# exit 0
npm run build
# Compiled successfully / TypeScript complete / 13 static build entries generated
# All application routes dynamic

git diff --check
# exit 0
```

## 실제 PostgreSQL SQL 검증 (PGlite, 완전 오프라인)

실행은 저장소 의존성/잠금파일을 바꾸지 않고 scratch에 설치한 `@electric-sql/pglite`를 사용했다.

```
PGLITE_MODULE=/Users/hermessoong/.hermes/cache/scratch/thenext-saved-results-qa/node_modules/@electric-sql/pglite/dist/index.js \
  node --conditions=react-server --import ./tests/register.mjs scripts/verify-saved-results-local.mjs
```

출력:

```
{"engine":"PGlite PostgreSQL","assertions":26,"providerRequests":0,"productionDBAccess":false,"migrationIdempotent":true}
```

범위: 실제 production store SQL 실행, 두 번 이관 시 원본 quota/cache 동일, 만료된 legacy 계산시각 복원, 시각 불명 payload 무변경, A/B/legacy 동시 보존, 방 lease 경쟁, 만료 owner takeover, stale publish/release 차단, 20회 동시 예약 중 8회만 허용, 누락 quota exhausted 초기화, 실패 재계산 보존, 잘못된 시각으로 publish SQL 실패 시 lease와 이전 결과 원자적 보존.

한계: PGlite는 로컬 PostgreSQL 엔진이며 별도 서버/프로세스의 분산 실행을 검증했다고 주장하지 않는다. shared quota SQL과 owner fencing은 기존 설계를 보존한다.

## 운영 DB additive 이관

처음에는 로컬 구현만 승인되었으나, 사용자의 후속 배포/필수 additive schema 승인을 받은 뒤 실행했다.

```
ALLOW_SAVED_RESULTS_SCHEMA=1 node --env-file=.env.local scripts/install-saved-results.mjs
```

읽어 확인한 출력 요약:

- 새 테이블 1개, 컬럼 `room_key text NOT NULL`, `fingerprint text NOT NULL`, `payload jsonb NOT NULL`, `computed_at timestamptz NOT NULL`.
- 기본키 `PRIMARY KEY (room_key, fingerprint)`.
- 원본 cache 6행 그대로 보존, 새 저장 결과 6행 이관.
- quota 행 전후 완전히 동일. 방/참여자/계정 쓰기 없음. provider 호출 0회.
- legacy `cache_until - 600 seconds`로 기존 기록의 계산시각을 복원했다. 시각/지문 없는 payload에는 현재시각을 꾸며 넣지 않는다. 중복 이관은 기존 새 결과를 덮어쓰지 않는다.
- `.env.local`과 production 환경변수는 변경/업로드/동기화하지 않았다. 특히 로컬 OAuth Secret을 production으로 복사하지 않는다.

## 실제 로컬 브라우저

- `next start --port 3107`으로 production build를 실제 실행했다. scratch preload가 TMAP/ODsay/Kakao REST 장소·경로 hostname의 fetch를 거절하도록 추가 보호했다. 소스에는 테스트 우회/환경 flag를 추가하지 않았다.
- 실제 DB 읽기로 참여자 4인 결과 화면을 390×844와 desktop에서 확인했다. 현재 선택 조건과 일치하는 저장 결과가 없어 '추천 계산하기'와 미저장 안내, 음식조건 저장 결과 조회만 표시되었다.
- 클릭 pending/disabled/spinner와 실패 복구는 **브라우저에서 해당 POST만 가로채는 명시적 오프라인 503 fixture**로 검증했다. 이것은 실제 추천 성공/운영 provider 응답이 아니다. 실제 서버 POST로 유료 경로를 계산하지 않았다.
- 음식조건을 한식으로 바꾸고 조회하여 URL 조건 변경과 미저장 상태를 확인했다. fixture POST count는 최초 수동 클릭의 1회에서 늘지 않았다. fetch는 검증 뒤 원복했다.
- 저장 결과의 한국시각/재계산 확인/실패 시 카드 보존은 실제 컴포넌트 테스트와 store 테스트에서 검증했다. 실제 운영 화면에서 새 유료 계산 성공을 검증했다고 주장하지 않는다.
- 브라우저 스크린샷과 방 접근 토큰은 scratch에만 보관하며 공개 Git에는 넣지 않는다.

## 배포 확인

이 문서는 코드/검증 산출물이며 최종 배포 commit SHA/Ready/alias는 push 후 운영 도구에서 다시 확인한다. 임의 환경변수 변경, 인증 우회, quota reset, 유료 provider probe는 수행하지 않는다.
