# 모임 재진입 수정 검증 — 2026-11-30

## 원인과 범위

기존 제출은 참여자를 DB에 저장한 뒤 `/room/[slug]`로 이동할 뿐이었다. 홈과 헤더에는 이전 모임으로 들어갈 목록이 없었고, 계정과 모임의 연결도 없었다. 링크를 따로 보관하지 않고 화면을 벗어나면 결과가 아직 없어도 모임을 다시 찾을 수 없었다.

- 로그인 중 생성/제출한 모임은 `room_memberships`에 같은 트랜잭션으로 기록한다. `(user_id, room_id)` 기본키로 내역을 중복 저장하지 않는다. 조회의 user ID는 Auth.js DB 세션만 사용한다.
- 게스트는 성공한 생성/제출 직후 slug, 모임 이름, 기록 시각만 같은 브라우저 localStorage에 저장한다. 최대 20개/30일, 잘못된 JSON/slug/시각 제외, 기록 지우기 제공. 출발지/귀가지/좌표/참여자 이름/세션 토큰은 넣지 않는다. 방 slug는 기존 공유 링크 접근값이므로 공유 브라우저에서는 기록 지우기를 사용할 수 있다.
- 게스트 기록은 다른 계정에 자동 편입하지 않는다. 로그인 전 과거 참여자를 이름으로 추정해 연결하지 않는다. 기존 모임은 기존 링크로 계속 접근할 수 있다.
- 홈/헤더에서 내 모임/최근 모임으로 진입한다. 제출 성공에는 모임으로 가기와 공유 링크가 있다. 방 화면에서 참여 대기/결과 확인 가능 상태를 보여준다.
- 재진입은 계산을 실행하지 않는다. 결과 링크의 prefetch를 끄고 기존 5초 주기 refresh를 명시적 참여 현황 새로고침으로 바꿨다. 2명 기준과 명시적 결과 요청 파이프라인/쿼터/캐시는 유지한다.
- 지속형 그룹/여러 일정 기능이 아니라 현재 개별 모임의 기록이다.

## 검증

- 기존 테스트 49개와 type/lint 통과를 시작 기준으로 확인했다.
- 실제 제출 성공 테스트에서 기록 slug가 undefined로 실패하는 RED를 확인한 뒤 수정했다. 계정 세션 ID 전달, 대기 상태, prefetch 차단, 기록 정책과 로그 진단도 RED→GREEN으로 확인했다.
- 최종 오프라인 테스트 59개 통과. `npx tsc --noEmit`, `npm run lint -- --max-warnings=0`, `npm run build`, `git diff --check` 통과.
- production dependency audit 0 vulnerabilities. 추가 패키지는 없다.
- `ALLOW_MEETING_SCHEMA=1 node --env-file=.env.local scripts/install-meetings.mjs`: additive table 1개, 컬럼 3개, PK 1개, FK 2개 read-back. 기존 8개 테이블의 데이터를 동일 트랜잭션에서 비교/보존했다.
- `ALLOW_MEETING_DB_QA=1 node --env-file=.env.local --conditions=react-server --import ./tests/register.mjs scripts/verify-meetings-db.mjs`: 실제 Drizzle/DB/Auth.js 요청 래퍼로 생성/제출/계정 격리/게스트 미편입/신규 빈 목록/중복 내역 방지/멤버십 실패 시 참여자 롤백을 확인했다. 최종 ROLLBACK 후 합성 계정/세션/모임/참여자 0개, 기존 모든 테이블 행 동일. 실제 길찾기 호출 0회.
- 실제 로컬 production build 브라우저에서 생성→게스트 생성 기록 제거→참여자 1명 제출→성공 화면→홈 이동→reload→최근 모임 클릭→같은 참여 대기 방 재진입을 확인했다. 결과 요청 0회. 실제 장소 검색 1회 사용, 길찾기 요청은 scratch-only 가드로 차단했다. 390px 레이아웃 확인은 실제 휴대폰 테스트가 아니다.

## 로그인 진단

기존 production 실패 로그는 `CallbackRouteError` 타입만 남겼으므로 실제 OAuth 실패 원인을 단정할 수 없다. logger에 엄격한 허용목록의 타입/원인 이름/OAuth·DB 코드/표준 OAuth 오류/숫자 상태/고정 메시지 분류/경로 없는 스택 위치 분류만 추가했다. 원본 메시지/URL/query/쿠키/token/provider body/adapter args는 출력하지 않는다. 가짜 비밀값을 중첩 Error와 URL/stack에 넣어 비노출 회귀 테스트를 통과했다. OAuth 구성은 바꾸지 않았으며 실제 카카오 로그인 해결을 주장하지 않는다. 새 배포 뒤 사용자 재시도 1회와 로그 재확인이 필요하다.

## 운영 검증

공개 배포 Ready/alias/원격 SHA와 공개 브라우저 재진입은 배포 뒤 별도로 read-back한다. 이 문서의 로컬/트랜잭션 결과만으로 실제 카카오 동의나 공개 환경 E2E 완료를 의미하지 않는다. 방 접근 링크와 비밀값은 증거 문서에 포함하지 않는다.
