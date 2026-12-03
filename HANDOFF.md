# 인수인계 문서 (Handoff)

## 최신 변경: 상권 기반 지역 + 2단계 추천 (2026-12-03)

**이 절이 아래의 역 기반 지역 후보, 식당 추천/역 주변 탭, 식당 재경로(16N) 설명보다 우선한다.**

- 1단계: Kakao FD6 밀도 격자(1km 21칸, Kakao 호출 상한 27회)로 상권 최대 3곳을 고르고, 서로 2km 이상 떨어지게 한다. 이름은 coord2regioncode 행정동, 500m 안의 역은 보조 정보로 붙인다. 폴백 순서는 역, 그다음 중간 지점이다. 참여자별 왕복을 조회하며 TMAP 최대 6N회. 명시적 POST만 계산한다.
- 2단계: `?region=` 지역을 고르고 음식 키워드(선택)를 넣어 명시적 POST로 1km 안 식당을 찾는다. 경로 조회와 TMAP 호출은 없고, 결과는 plan, 참여자 지문, 지역, 음식별 영구 스냅샷으로 저장한다.
- 정책 버전을 올려 예전 스냅샷은 "아직 찾지 않음"으로 보인다. DDL 변경 없음. 상세 내용: `docs/commercial-regions-2026-12-03.md`.

## 최신 로컬 구현: 지속형 모임과 개별 약속 (2026-12-03)

- `rooms`는 지속형 그룹, `plans`는 별도 이름/실제 수정시각/선택 날짜·한국시간을 가진 약속이다. `room_memberships`는 계정 멤버, `participants.plan_id`는 매 약속에 직접 제출한 참석/출발·귀가·방향별 수단이다. 새 약속에 참석·좌표를 자동 복사하지 않는다. 채팅은 없다.
- 기존 방마다 최초 약속 하나를 추가하고 기존 UUID를 그대로 사용한다. `legacy_room_plans`가 결과 키를 명시적으로 매핑하며 기존 참여자 ID/계정 증거/시간/후보/계산시각/lease/quota 원본은 보존한다. 복합 FK로 다른 방의 약속을 배정할 수 없다.
- 방 개요는 멤버·모임 초대·예정/미정/지난 약속 목록이다. `/room/:slug/plans/:planId`에서 개별 참석·공유·수동 `+`·결과를 다룬다. 모임 초대는 약속 선택 화면이고 가입만으로 참석하거나 새 약속을 만들지 않는다. 기존 join/add/results URL/API는 최초 약속을 유지한다.
- 개별 약속별 영구 조건 결과/lease, 기존 제공자 공통 rolling quota 유지. 결과-routing 수정 `a1acce`를 함께 통합했으며 저장 결과/조건 조회 GET은 계산하지 않는다. 첫 찾기 한 번의 POST 후 해당 약속 결과로 이동한다.
- 검증: 163개 단위/통합 테스트, 타입/lint/build, PGlite 실제 이관·백업·ROLLBACK·반복적용·ORM·SQL 격리/쿼터, 기존 결과 SQL 29 assertions와 내 모임 SQL 21 assertions(61개 방), 390px/1280px 명시적 오프라인 실제 컴포넌트/핸들러/DB fixture. 상세/안전 적용 명령/운영 롤백 제한: `docs/persistent-plans-integration.md`.
- **이 절은 로컬 worktree 구현 기록이며 운영 적용 완료가 아니다.** 자식 작업자는 production DDL/환경 동기화/원격 push/배포를 하지 않았다. 부모 통합 리뷰 후 `install-plans.mjs`로 options+plans 이관을 함께 검증/적용하고 최종 QA/배포/공개 read-back한다. 알려진 잘못된 로컬 Kakao OAuth secret을 운영에 동기화하지 않는다.

> 이 프로젝트를 넘겨받는 **AI 에이전트**를 위한 문서. 작성 시점: 2026-10-26

## 최신 변경: 내 모임 검색·업데이트 정렬 (2026-11-30)

- `/meetings` 단일 compact 제목/생성 버튼/이름 검색/날짜가 있는 목록. 로그인 계정 전체 목록만 필터링하며 손님 기록은 별개다. 검색 공백/대소문자 정규화, 지우기, 결과 수/전체 수, no-match/empty/error 상태.
- 실제 생성·참여 제출·성공 계산 timestamp의 최댓값을 `updatedAt`으로 조회하고 내림차순/slug 동률순으로 정렬한다. 방문/실패 계산은 갱신하지 않는다. 기존 실제 timestamp를 사용하므로 새 DDL/가짜 backfill 불필요.
- 최종 자동 테스트 115개, 타입/lint/build와 PGlite 실제 운영 ORM 16개 assertion(61개 방 전체 목록/계정 격리/시각 갱신) 검증. 실제 DB 목록은 읽기만 검증. 브라우저는 실제 컴포넌트+명시적 오프라인 계정 fixture로 mobile/desktop 검색/날짜/빈 결과 확인. 상세: `docs/meetings-list-verification-2026-11-30.md`.

## 최신 변경: 명시적 계산 + 조건별 영구 결과 (2026-11-30)

**이 절이 아래의 GET 자동 계산/10분 캐시 설명보다 우선한다.**

- 결과 페이지/API GET은 저장 결과 조회만 한다. 결과 없음·10분 경과·prefetch·refresh/recalculate query도 경로/장소 계산과 lease/quota 쓰기를 시작하지 않는다.
- 같은 Origin의 제한된 JSON POST `action=calculate|recalculate`만 기존 보호 파이프라인을 호출한다. 최초 계산 CTA, 재계산 확인/호출량 경고, 중복 클릭 방지와 spinner. 음식조건 폼은 저장 결과 조회만 한다.
- `saved_calculation_results`의 `(room_key,fingerprint)` PK로 참여자·왕복·종류·음식·제공자/정책/예산별 결과와 실제 `computed_at`을 영구 보존한다. 방별 기존 lease와 quota는 별개이며 유지한다. 실패한 재계산은 이전 결과를 지우지 않는다.
- `scripts/saved-results.sql`은 additive/idempotent. `install-saved-results.mjs`는 명시적 opt-in과 운영 행 전후 비교를 제공한다. 사용자 후속 승인으로 실제 DB에 적용했고 기존 payload 6개를 시간 복원해 이관, 원본 cache 6행과 quota 불변을 확인했다. 자격증명/환경변수 변경 없음.
- 로그인한 내 모임은 서버 계정 기록만 표시한다(빈 목록/오류에도 브라우저 기록 미표시). 손님은 브라우저 기록을 유지한다.
- 검증: `npm test` 112/112, `npx tsc --noEmit`, lint 0 warnings, production build. 실제 PostgreSQL PGlite로 운영 store SQL/이관/소유권 fencing/실패 원자성/8회 예약 26개 검증. 추가 유료 API 호출 0회. 상세 범위: `docs/explicit-calculation-verification-2026-11-30.md`.

## 최신 변경: 카카오 계정과 비공개 장소 (2026-11-30)

- Auth.js 공식 Next.js App Router `handlers/auth/signIn/signOut` + Drizzle DB session. `state` 검사, 라이브러리 CSRF/보안 쿠키, 이메일 자동 연결 금지. OAuth token은 저장하지 않는다.
- `/signin`, `/account`, 소유자 전용 `/api/account/places` GET/POST 및 `[id]` PATCH/DELETE. 집/회사/자유 이름 + 기존 Kakao 검색 UI 재사용. Origin/JSON/입력 길이 검사와 소유자 조건을 서버에서 강제한다.
- 실제 세션이 있는 Join 페이지에만 본인의 저장 목록을 전달하고 출발지/귀가지를 각각 선택 가능. 익명 입력, 출발지와 같은 귀가 기본값, 독립 이동수단, 기존 추천/쿼터/캐시는 그대로다.
- `scripts/accounts.sql`의 독립 테이블 4개/컬럼 28개/PK 4개/FK 3개 추가만 적용. 기존 rooms=7, participants=15, quota=1, cache=4 내용 보존 read-back. 실제 DB protected CRUD와 세션 폐기는 합성 트랜잭션→ROLLBACK, 검증 후 합성 행 0개와 기존 데이터 동일 확인.
- 사용자 입력 `AUTH_KAKAO_SECRET`을 유지했고, 빠져 있던 `AUTH_SECRET`만 안전 생성해 비공개 로컬 파일에 추가. Vercel production에 두 Secret과 Kakao client ID를 stdin으로 전달하고 Hidden 상태 재조회. 기존 비밀값을 출력하거나 Git에 넣지 않는다.
- Next 16.4.6 보안 패치, Zod 패치와 잠금파일 업데이트. production dependency audit 0 vulnerabilities. drizzle-kit의 기존 개발 전용 esbuild 관련 moderate 4개는 남아 있다.
- 공개 UI는 Pretendard(로컬 폰트), 파랑/회색/흰색 셸과 실 로그인/내 장소/로그아웃 메뉴. 별도 프로토타입이나 가짜 계정은 없다.
- 실제 카카오 사용자 동의→token callback→로그인 성공은 아직 별도 확인 대상이다. 비밀값 존재나 OAuth authorize redirect만으로 완료라고 주장하지 않는다. Google/지속형 방/댓글/식당 추천은 미구현.
- 검증 명령과 범위: `docs/accounts-verification-2026-11-30.md`. 최종 Git/배포 SHA는 운영 도구에서 재조회한다.

## 최신 변경: 출발 + 귀가 왕복 계획 (2026-11-23)

**이 절이 아래의 편도 알고리즘/스키마 기록보다 우선한다.**

- 출발지와 별도 귀가지 검색, 방향별 대중교통/자동차 선택. 기본값은 같은 주소/수단.
- 출발지 → 후보, 후보 → 귀가지를 실제 방향대로 별도 계산. `minutes`는 개인 왕복 합계,
  `outbound`/`homeward`는 구간별 시간·수단·추정 사유. minimax와 동점 전원 합계도 왕복 기준이다.
- 후보 중심점에 전원의 출발지와 귀가지를 반영한다. 종료시각/시간표/막차/실제 출발시각 예측은 범위 밖이다.
- nullable `home_address_label`, `home_lat`, `home_lng`, `return_transport_mode`만 추가.
  Neon 실제 schema read-back, 기존 참여자 6행/기존 quota 내용 보존 확인. NULL/이전 POST는 출발지와 출발 수단으로 해석한다.
- `scripts/homeward.sql`과 명시적 opt-in `scripts/install-homeward.mjs`; 파괴적 push 대신 검토된 additive DDL만 적용한다.
- 지문 `roundtrip-v3`는 새 귀가 필드 전부 포함하여 이전 편도 캐시 배제. rolling 24시간 8회/10분 캐시/180초 owner fencing은 유지.
- 호출 수는 최대 2×N×M, 동시성은 5 유지. 각 leg별 AsyncLocalStorage로 동시 quota 실패 사유가 다른 leg에 번지지 않는다.
- 오프라인 테스트 32개(기존 20개 포함), 타입/lint/build 통과. 기존 편도 회귀 기대값은 왕복 시간/호출수로 갱신했다.
- 새 왕복의 실 경로 API는 호출하지 않았다. 기존 공개 지도 Kakao 도메인 설정 문제는 이 변경으로 해결했다고 주장하지 않는다.
- Git main 푸시와 연결된 Vercel production 배포 후 공개 390px 브라우저 폼/결과·GET·Neon 저장값을 검증했다.
  순수 대중교통 검증방은 quota 차단/캐시로 확인했고 실제 길찾기는 0회. 검증방 2개와 합성 참여자 3개를 남겼다.
  자세한 증거/한계: `docs/homeward-verification-2026-11-23.md`. 최종 배포 SHA는 운영 도구에서 재조회한다.

## 최신 변경: Neon 호출량 보호 (2026-11-23)

**이 절이 아래의 캐시/영구 한도 차단 미구현 기록보다 우선한다.**

- 결과 API와 서버 결과 페이지가 공통 `protections/results.ts`를 사용한다. 정확한 참여자/제공자 지문별 10분 캐시, 방별 180초 lease/owner fencing, 즉시 busy 응답으로 자동차·후보 검색까지 중복 계산을 줄인다.
- TMAP 요약정보는 같은 Neon을 공유하는 모든 프로세스에서 rolling 24시간 8회 원자적 사전 예약. 실패/타임아웃도 소진, 키 누락/한도 거절은 fetch 0회, DB 장애는 fail-closed. 실제 잔여량은 보고하지 않는다.
- 이전 약 7회 사용 시각/전체 잔량이 불확실하므로 운영 행은 **초기 8회 전부 소진**으로 만들었다. 최초 앱 보호 차단 종료 가능 시각: **2026-11-24 10:46:14.377 KST**. 제공자 reset 시각이 아니다. 설치/행 유실 때도 새 예산 8회를 주지 않는다.
- `api_quota_windows`, `calculation_cache`만 추가하고 운영 quota 행 1개 read-back. 기존 rooms=1, participants=3 유지. scratch 검증 행만 정리 후 0건 재조회.
- 추정치와 quota 사유는 캐시에서도 유지하며 페이지/API에 안내. 기본 TMAP·카카오 outbound는 8초 제한 및 호출 전 owner 검사. ODsay 원본은 보존했고 ODsay/카카오 계정 전체에 일일 cap을 추가한 것은 아니다.
- 기존 12개 포함 오프라인 테스트 20개, 타입체크/lint/build 및 Neon 실제 동시성·4프로세스 예약·TTL·stale owner·stub 파이프라인 검증. 실제 TMAP 재호출 0회. 서버 공개/배포/결제/커밋/푸시 없음.
- 설치/검증 명령, 공식 요금 출처, 정확한 보장 범위: `docs/protections-2026-11-23.md`. 실행 증거: `docs/protection-verification.txt`. 자격증명과 ODsay 원본은 변경하지 않았다.

## 최신 검증: Neon 테이블 + 실제 브라우저 E2E (2026-11-23)

**현재 DB/전체 플로우 상태는 이 절이 아래 과거 기록보다 우선한다.**

- 사용자 승인 범위 안에서 연결된 Neon `public` 스키마가 비어 있음을 먼저 확인했다.
  현재 `src/lib/db/schema.ts`에서 생성한 DDL을 검토하고 단일 트랜잭션으로 `rooms`, `participants`만 생성했다.
  컬럼 12개, 기본키, slug 고유 제약, 방 FK(`ON DELETE CASCADE`), room_id 인덱스를 DB에서 다시 읽어 확인했다.
  기존 데이터 삭제/초기화, 배포, 결제 변경, 커밋/푸시는 하지 않았다.
- 브라우저에서 비공개 검증방 생성, 강남역(대중교통)·홍대입구역(자동차)·왕십리역(자동차) 검색/선택/제출. 공개 저장소에는 방 접근 토큰을 남기지 않는다.
  방 1개와 참여자 3개를 DB에서 다시 읽어 확인했다. 샘플 데이터는 삭제하지 않고 남겨 두었다.
- 결과 페이지를 한 번 계산: TMAP 실제 요청 5회 전부 200, 카카오 자동차 요청 10회 전부 200.
  추천 이태원역·한남역·한강진역, 최대 시간 30·30·31분. 화면의 모든 9개 시간이 양수이며 추정 표시 없음.
  최대 시간 오름차순과 동점 총시간 순서를 DOM 값으로 검증했다.
- 실제 카카오 JS SDK와 지도 타일 로드, 참여자 마커/이름 3개, 후보 표시 3개를 DOM 및 스크린샷으로 확인했다.
  참여자 1명 안내, 검색 결과 없음, 미입력 제출 비활성화, 없는 방 페이지/API 404도 확인했다.
- 검증용 Node fetch 래퍼는 scratch 경로에만 있으며 이번 실행의 TMAP을 5회로 제한했다.
  앱 소스나 `.env.local`에 영구 쿼터 차단/캐시를 추가한 것이 아니다. 재조회 전 무료 호출 잔량에 주의한다.
- 상세 기록/스크린샷 경로: `docs/verification-2026-11-23.md`.
- Drizzle 설정은 `.env.local`을 자동 로드하지 않으므로 README의 `node --env-file=.env.local ... push` 명령을 사용한다.

## 최신 로컬 변경: TMAP 기본 제공자

**아래 원문은 초기 상태의 기록이다. 현재 대중교통 설정/검증에는 이 절을 우선 적용한다.**

- 대중교통 기본값을 TMAP 요약정보 API로 변경했다. `TRANSIT_PROVIDER` 미설정/빈 값은 TMAP,
  정확히 `odsay`를 설정하면 보존된 ODsay를 사용한다. 기존 `src/lib/odsay/transit.ts`는 수정하지 않았다.
- `src/lib/transit.ts`가 제공자 선택을 담당하고 `midpoint/compute.ts`가 이를 사용한다.
  `src/lib/tmap/transit.ts`는 서버 전용이며 `TMAP_APP_KEY`를 `appKey` 헤더로 보낸다.
  `POST /transit/routes/sub`, 경도/위도 문자열, `format: json`, `count: 1`, 8초 제한.
  첫 itinerary의 `totalTime`(초)을 반올림한 분으로 반환한다.
- TMAP 키 누락/오류/경로 없음/잘못된 시간은 `null` → 기존 거리 기반 추정치(`estimated: true`)로 폴백한다.
  ODsay 원본에서 발생한 예외도 공통 진입점에서 `null`로 흡수하여 원본 예외/비밀 키를 기록하지 않는다.
  제공자 간 자동 재시도/전환은 없다. 자동차 경로와 DB 스키마는 변경하지 않았다.
- 로컬 변수 존재 여부만 확인: `TMAP_APP_KEY`, `POSTGRES_URL`, `KAKAO_REST_API_KEY`는 SET,
  `ODSAY_API_KEY`, `TRANSIT_PROVIDER`는 EMPTY. `.env.local` 및 기존 자격증명은 변경하지 않았다.
  이 작업은 DB 연결/테이블 존재 여부를 검증하지 않았다.
- 엄격한 RED→GREEN 단위로 새 동작을 구현했고 `npm test` **12개 통과**.
  `npx tsc --noEmit`, `npm run lint -- --max-warnings=0`, `npm run build` 통과.
  내장 Node 테스트 러너를 사용하며 새 패키지는 추가하지 않았다. 실행 환경은 Node.js 26.
- 새 어댑터로 실제 강남→홍대 요청 **1회** 실행: `{"requests":1,"status":200,"minutes":41}`.
  재실행은 무료 할당량을 사용한다. `ALLOW_TMAP_PROBE=1 npm run probe:tmap`으로만 명시적으로 허용한다.
  자동 테스트는 실제 API/DB를 호출하지 않는다.
- 한계: 결과 조회마다 참여자×후보만큼 API 요청이 발생한다. 응답 `count: 1`이 일일 호출 제한을 뜻하지 않는다.
  캐시/일일 쿼터 차단, 전체 방 생성→참여→결과 지도 브라우저 플로우, ODsay 실키 호출은 미검증/미구현이다.
  **쿼터 절약을 위해 추가 실호출은 사용자 동의 후 수행한다.**
- 설정/테스트/공식 TMAP 문서 출처는 `README.md` 참고. 이번 변경은 로컬 전용이며 커밋/푸시하지 않았다.

---

## 0. 먼저 읽고 이것부터 하라

1. **이 문서를 끝까지 읽어라.** 특히 2절(현재 상태)과 4절(설계 결정과 이유).
   코드만 보고 의도를 추측하지 마라 — 왜 그렇게 짰는지는 4절에 적혀 있다.
2. **이 코드가 동작한다고 가정하지 마라.** 빌드와 타입체크는 통과하지만
   **외부 API와 DB를 타는 경로는 한 번도 실행된 적이 없다.** (2절)
3. 작업 시작 전 현재 상태를 직접 확인하라:
   ```bash
   git log --oneline | head -5        # 커밋 이력
   grep -E "^[A-Z_]+=$" .env.local    # 비어 있는 환경변수
   npx tsc --noEmit && npx eslint .   # 코드 상태
   ```
4. **최우선 과제는 6절 1~3번**(DB 연결 → ODsay 키 → 전체 플로우 1회 검증)이다.
   이게 끝나기 전에 기능을 추가하지 마라. 되는지도 모르는 코드 위에 쌓는 셈이다.
5. 새 기능 제안 전에 4절의 **"알려진 한계"** 를 확인하라. 이미 의도적으로 제외한 것들이다.
6. `.env.local`의 **API 키 값은 이 문서에 없다.** 사용자에게 별도로 받아라.

---

## 1. 이 프로젝트가 무엇인가

**"어디서 만날까?"** — 여러 사람의 출발지와 이동수단을 모아 **가장 공평한 만남 장소**를 추천하는 웹 서비스.

두 가지 목적을 겸한다.
1. **서비스 개발**: 실제로 돌아가는 제품을 만든다.
2. **KAIST 정보경영프로그램 개별연구(BIZ91200) 프로젝트**: 이 서비스를 주제로 연구계획서를 제출했다. (4절 참고)

### 핵심 아이디어
기존 중간지점 서비스와 달리, **"가장 오래 걸리는 사람의 이동시간을 줄이는 것"** 을 추천 기준으로 명시적으로 채택했다.
전체 이동시간의 합을 줄이면 특정 1인에게 부담이 몰릴 수 있기 때문이다. (minimax 기준)

### 사용 흐름
1. 방장이 모임을 만들면 고유 링크 발급 (`/room/aB3xY9`)
2. 링크를 카톡 등으로 공유
3. 참여자가 **로그인 없이** 링크로 들어와 출발지 + 이동수단(대중교통/자동차) 입력
4. 2명 이상 모이면 추천 장소 상위 3곳을 지도와 함께 표시

---

## 2. 현재 상태 (정확히)

### ✅ 되어 있는 것
- 전체 코드 작성 완료 — 화면 4개, API 라우트 5개, 추천 로직
- `npx tsc --noEmit` 통과, `npx eslint .` 통과, `npm run build` 성공
- 홈 화면(`/`) 브라우저 렌더링 확인
- 순수 로직 실측 검증: 하버사인 거리(강남↔홍대 11.23km, 실제와 부합), 중심점 계산, minimax 정렬 순서

### ❌ 안 되어 있는 것 — **중요**
- **전체 플로우가 단 한 번도 끝까지 실행된 적이 없다.**
  - `POSTGRES_URL` 미설정 → 방 생성부터 막힘
  - `ODSAY_API_KEY` 미설정 → 대중교통 소요시간 조회 불가
- 따라서 **카카오 장소검색 / 소요시간 조회 / 지도 렌더링은 전부 미검증 상태**
- 배포 안 함 (Vercel 미연결)
- git 커밋 0개 — 모든 파일이 untracked
- 테스트 코드 없음

### 🔑 환경변수 상태 (`.env.local`, gitignore 대상)
| 변수 | 상태 | 용도 |
|---|---|---|
| `KAKAO_REST_API_KEY` | ✅ 발급, **동작 확인됨** (2026-10-26 curl: 장소검색 200, 자동차 길찾기 성공) | 장소 검색, 자동차 길찾기 (서버 전용) |
| `NEXT_PUBLIC_KAKAO_JS_KEY` | ✅ 발급, 브라우저 동작은 미확인 (도메인 등록 여부 모름) | 브라우저 지도 SDK |
| `POSTGRES_URL` | ❌ **비어 있음** | 방/참여자 저장 |
| `ODSAY_API_KEY` | ❌ **비어 있음** | 대중교통 길찾기 |

> 키 실제 값은 로컬 `.env.local`에 있다. 이 문서에는 적지 않는다.

### 카카오 개발자센터에서 확인 필요한 설정
- `앱 관리 > [카카오맵] > [사용 설정]` 이 **ON** 인지 (안 하면 401/403)
- `앱 관리 > [앱] > [플랫폼 키] > [JavaScript 키]` 에 `http://localhost:3000` 등록되어 있는지
- (메뉴명이 개편되었다. 예전 가이드의 "플랫폼 > Web" 경로는 더 이상 없다)

---

## 3. 기술 구조

### 스택과 선택 이유
- **Next.js (App Router) + TypeScript** — 화면과 API를 한 프로젝트에서 관리, Vercel 배포가 간단
- **Tailwind CSS** — 다크모드 포함, 모바일 우선(카톡 링크 → 폰에서 열림)
- **Drizzle ORM + @vercel/postgres** — 테이블 2개짜리 단순 스키마, 서버리스 번들이 가벼움
- ⚠️ **`@vercel/postgres`는 Neon 계열 연결 문자열만 받는다.** 일반 로컬 Postgres로는 연결 불가.
  로컬에서도 Neon 개발용 DB를 쓰거나, 드라이버를 `drizzle-orm/node-postgres`로 교체해야 한다.
- **Vercel Postgres는 더 이상 없다** — Neon으로 이관되었고 Vercel Marketplace를 통해 연동한다.

### 외부 API
| API | 용도 | 비고 |
|---|---|---|
| 카카오 Local (`dapi.kakao.com`) | 장소 키워드 검색, 중심점 주변 지하철역 검색(`SW8`) | 서버에서만 호출 |
| 카카오모빌리티 (`apis-navi.kakaomobility.com`) | **자동차** 소요시간 | 카카오 REST 키 그대로 사용 |
| ODsay (`api.odsay.com`) | **대중교통** 소요시간 | 카카오는 대중교통 길찾기를 제공하지 않아 별도 연동 |

### 파일 지도
```
src/
  app/
    page.tsx                                  모임 만들기
    room/[slug]/page.tsx                      방장 화면 (링크 공유, 참여자 목록, 결과 보기)
    room/[slug]/join/page.tsx                 참여자 입력
    room/[slug]/results/page.tsx              결과 (지도 + 추천 3곳)
    api/rooms/route.ts                        POST 방 생성
    api/rooms/[slug]/route.ts                 GET 방 정보
    api/rooms/[slug]/participants/route.ts    POST 참여자 등록
    api/rooms/[slug]/results/route.ts         GET 결과 계산
    api/places/search/route.ts                GET 카카오 장소검색 프록시 (REST 키 은닉용)
  components/
    AddressSearchInput.tsx                    300ms 디바운스 자동완성
    KakaoMap.tsx                              지도 SDK 래퍼, 참여자/후보 마커 + 자동 줌
    TransportModeToggle.tsx / JoinForm.tsx / ShareLink.tsx / CandidateCard.tsx
  lib/
    midpoint/compute.ts                       ★ 핵심 파이프라인
    midpoint/candidates.ts                    후보지 생성
    midpoint/score.ts                         minimax 랭킹
    kakao/local.ts, kakao/mobility.ts         카카오 API
    odsay/transit.ts                          ODsay API
    db/schema.ts, db/queries.ts, db/client.ts
    geo.ts                                    하버사인 거리, 중심점
    slug.ts, validation.ts
  types/domain.ts
```

### 데이터 모델
```
rooms        : id, slug(unique, nanoid 8자), name(nullable), created_at
participants : id, room_id(FK cascade), name, address_label, lat, lng, transport_mode, created_at
```

### 추천 알고리즘 (`lib/midpoint/compute.ts`)
1. **중심점**: 참여자 좌표의 산술 평균 (한 도시권 전제라 측지 계산 생략)
2. **후보 생성**: 중심점 반경 3km → 5km → 8km 순으로 넓혀가며 지하철역 검색.
   "지도 위의 좌표"가 아니라 **역 이름**이어야 실제로 약속할 수 있기 때문.
   같은 역의 호선별 중복은 이름 기준으로 제거. **후보는 최대 5곳으로 상한.**
   역이 없으면 번화가 → 중심점 순으로 폴백.
3. **소요시간 행렬**: 참여자 N × 후보 M 호출. 이동수단에 따라 카카오모빌리티(자동차) / ODsay(대중교통) 분기.
   동시성 5로 제한 (rate limit 회피). 최대 10×5 = 50회.
4. **랭킹**: 최대 소요시간 오름차순 → 동점이면 총 소요시간으로 타이브레이크. 상위 3곳 반환.

---

## 4. 설계 결정과 그 이유

넘겨받는 쪽이 "왜 이렇게 했지?"로 시간 낭비하지 않도록 기록한다.

| 결정 | 이유 |
|---|---|
| **minimax (최대 이동시간 최소화)** | 사용자가 체감하는 불공정은 "전원이 비슷하게 애매한 것"이 아니라 "나 혼자 90분 걸리는 것". 분산 최소화는 전원이 어중간하게 오래 가는 지점을 뽑을 수 있어 부적합하다고 판단. |
| **로그인 없는 익명 링크방** | 카톡 단톡방에 링크 뿌리는 실제 사용 패턴에 맞음. 계정/히스토리는 나중에 필요해지면 추가. |
| **결과를 저장하지 않고 매번 재계산** | 참여자가 소수(≤10명)라 재계산이 싸고, 스냅샷을 두면 생기는 stale 데이터 버그를 원천 차단. |
| **후보를 지하철역으로 한정** | 이름으로 약속할 수 있는 장소여야 쓸모가 있다. 단점: 역세권이 아니면 추천 품질 하락. |
| **길찾기 실패 시 직선거리 추정치로 폴백** | API 키 문제나 한도 초과로 **결과 화면 전체가 안 뜨는 상황**을 막기 위함. 화면에 "추정"으로 표시한다. |
| **장소검색을 서버 프록시로** | 카카오 REST 키를 브라우저에 노출하지 않기 위해. |
| **후보 수 5개 상한** | API 호출량이 N×M으로 늘어나므로 반드시 묶어야 한다. |

### 알려진 한계 (의도된 MVP 범위)
- 링크를 아는 사람은 누구나 참여/조회 가능 (인증 없음)
- 참여자 **기호**(음식 취향, 예산)와 **1차/2차/액티비티 코스 추천은 미구현** — 원래 구상의 핵심이지만 다음 단계로 미뤘다
- 역세권이 아닌 지역에서 추천 품질 하락

---

## 5. 막힌 지점 / 리스크

1. **ODsay 키 미발급** — 대중교통 소요시간이 이 서비스의 차별점인데 아직 확보하지 못했다.
   ODsay는 **플랫폼(URI/서버/Android/iOS)마다 키가 따로 발급**되며, URI·IP를 최대 5개 등록해야 한다.
2. **⚠️ Vercel 배포 시 ODsay IP 문제** — Vercel은 서버 아웃바운드 IP가 고정되지 않는다.
   ODsay를 IP 화이트리스트로 등록하면 배포 후 막힐 수 있다. URI 플랫폼 키로 등록하고 실제로 되는지 확인 필요.
3. **DB 미연결** — Neon 가입 후 연결 문자열만 넣으면 된다. 로컬 Postgres는 드라이버 제약으로 불가.
4. **전체 플로우 미검증** — 위 1·3이 풀려야 비로소 한 번 돌려볼 수 있다. 이게 **최우선 과제**.

---

## 6. 다음에 할 일 (우선순위 순)

> 1~3번은 순서를 지켜라. 3번이 통과하기 전까지 이 프로젝트에는 "동작하는 코드"가 없다.
> 1·2번은 사용자가 계정을 만들어야 하는 일이다. 에이전트가 대신할 수 없으니 **사용자에게 요청하라.**

1. **Neon 가입 → `POSTGRES_URL` 설정 → `npx drizzle-kit push`** (테이블 생성) — *사용자 작업 필요*
2. **ODsay 가입 → 애플리케이션 등록 → `ODSAY_API_KEY` 설정** — *사용자 작업 필요*
3. **전체 플로우 1회 검증** — 방 생성 → 탭 3개로 각각 다른 출발지/이동수단 입력 → 결과 확인
   - 확인 항목: 지도에 참여자 3 + 후보 3 마커, 역 이름이 중심점 근처인지, 소요시간이 0이나 undefined가 아닌지, 최대 소요시간 오름차순인지
   - 엣지 케이스: 참여자 1명 → 안내 문구(크래시 X), 검색 결과 없음 → 빈 드롭다운, 없는 slug → 404
4. **git 커밋** (아직 0개다)
5. **경쟁 서비스 비교 분석** (7절) — 연구 프로젝트의 1단계이자 미착수 과제
6. 배포 (Vercel + Neon 연동, 카카오 플랫폼에 배포 도메인 추가)

---

## 7. 연구 프로젝트 맥락 (KAIST 정보경영)

### 제출한 계획서
2쪽, 2026-09-23 마감분. 개인정보가 담겨 있어 **레포에 올리지 않는다.** 원본과 학교 안내문이 필요하면 사용자에게 요청하라.

계획서 구성: ① 프로젝트 주제 ② 주제 선정 배경 ③ 프로젝트의 구성(3단계) ④ 주요 연구 내용

**3단계 계획**
1. (9월~10월 초) 문제 정의 및 사례 분석 — 유사 서비스 5개 내외 직접 사용 비교 → **미착수**
2. (10월~11월 중순) 서비스 설계 및 구현 → **코드는 완성, 검증 미완**
3. (11월 중순~12월) 시범 운영 및 정리 → **미착수**

### ⚠️ 남은 일정
| 날짜 | 할 일 |
|---|---|
| 2026-11-30 (월) | 심사용 보고서 제출 (심사위원회 + IMMS 이메일) |
| 2026-12-03 (목) | 최종발표회 PPT 제출 |
| 2026-12-07 (월) | 발표 및 심사 (홍릉캠퍼스, 심사위원 3인, 합격/불합격) |
| 2026-12-18 (금) | 최종 보고서 제출 및 성적 부여 (S/U) |

### 경쟁 서비스 — 조사 필요 (미착수)
실제로 유사 서비스가 **이미 여럿 존재한다.** 특히 **위밋플레이스**는 이동수단 선택, 대중교통/도로 데이터 기반,
링크 초대, 주변 장소 추천까지 겹친다. (단 2022년 2월 이후 업데이트 없음, 평점 3.0/5.0)

| 서비스 | URL |
|---|---|
| 위밋플레이스 | https://wemeetplace.com/ |
| meetmiddle (밋미들) | https://meetmiddle.co.kr/ (네이버지도+Tmap, 2인 기준) |
| 모이삼 | https://www.moisam.kr/ |
| 만나요 | Google Play `com.mannayo.midpoint` |
| 더치 | Google Play `com.dutch2019` |

**확인해야 할 것** (계획서에 가설로 적어둔 내용):
1. 참여자마다 이동수단을 **다르게** 지정할 수 있는가?
2. 추천 기준이 **총 이동시간 합**인가 **최대 이동시간**인가? (공개되어 있지 않음)
3. 동일한 출발지 조합으로 우리 서비스와 결과가 실제로 다른가?

> 계획서 배경에는 "기존 서비스가 없다"가 아니라 **"있으나 추천 기준이 공개되지 않아 비교 분석이 필요하다"** 로 서술했다.
> 차별점을 단정하지 않았으므로, 조사 결과에 따라 방향을 조정할 여지가 있다.

---

## 8. 실행 방법

```bash
cp .env.local.example .env.local   # 키 채우기
npm install
npx drizzle-kit push               # 테이블 생성 (POSTGRES_URL 필요)
npm run dev                        # http://localhost:3000
```

검증 명령: `npx tsc --noEmit` / `npx eslint .` / `npm run build`

> `AGENTS.md`는 Next.js가 자동 생성·재생성하는 파일이다. 이 버전의 Next.js는 breaking change가 있으니
> 코드 작성 전 `node_modules/next/dist/docs/` 의 가이드를 확인하라고 지시하고 있다.
