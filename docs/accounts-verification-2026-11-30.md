# 계정 / 비공개 장소 검증 (2026-11-30)

## 구현 범위

- 카카오만 활성화한 Auth.js 공식 App Router 구성, Drizzle DB 세션, 별도 사용자/제공자 계정 테이블.
- 카카오 callback `/api/auth/callback/kakao`, state/CSRF, HttpOnly/SameSite/HTTPS Secure 쿠키는 라이브러리 구현 사용.
- 이메일 자동 계정 연결 금지, 브라우저 세션에는 사용자 ID/표시 이름만 반환, OAuth access/refresh token 저장 금지, 인증 오류 원문/비밀값 로그 금지.
- 실제 `/signin`, `/account`, 로그인/로그아웃 메뉴와 비공개 집/회사/자유 이름 장소 CRUD.
- 저장한 장소를 JoinForm 출발지/귀가지에 각각 선택. 익명 참여, 같은 귀가 기본값, 독립 이동수단 회귀 보존.
- Pretendard 로컬 폰트(OFL 동봉), 파랑/회색/흰색 UI. 가짜 로그인/데모 제공자/프로덕션 테스트 우회 없음.

## RED → GREEN

새 동작마다 없는 모듈/라우트/동작에 대한 테스트 실패를 실행한 뒤 구현하고 통과를 확인했다.
기존 34개 테스트를 포함하여 최종 **49개 전부 통과**했다.
추가 검증은 실제 Auth.js request wrapper와 오프라인 adapter fixture로 이루어진다.
세션 쿠키가 없는 요청, 위조 쿠키, 만료, 로그아웃 폐기, 소유자 분리, 타 사용자 수정/삭제 404,
Origin 위조, 본문 userId 위조/잘못된 좌표, UI CRUD/Join 선택/로그인 비활성화 등을 검증한다.
오프라인 OAuth callback 테스트는 라이브러리 state 검사부터 stub token/userinfo, 사용자/provider identity/session 생성까지 실행한다.
이는 실제 Kakao 사용자 동의/운영 token 교환을 검증한 것이 아니다.

```bash
npm test
npx tsc --noEmit
npm run lint -- --max-warnings=0
npm run build
npm audit --omit=dev
```

타입/lint/build 통과, production dependency audit **0 vulnerabilities**.
기존 Next 16.3.4의 보안 권고를 확인하여 16.4.6, eslint-config-next 16.4.6, Zod 4.6.7 및 호환 잠금 의존성을 갱신했다.
전체 audit의 drizzle-kit/esbuild 개발 도구 관련 moderate 4개는 남아 있고, 강제 major downgrade는 하지 않았다.

## 실 DB 검증

```bash
ALLOW_ACCOUNT_SCHEMA=1 node --env-file=.env.local scripts/install-accounts.mjs
ALLOW_ACCOUNT_DB_QA=1 node --env-file=.env.local --conditions=react-server --import ./tests/register.mjs scripts/verify-accounts-db.mjs
```

변경 전 스키마를 조회했고 additive DDL을 트랜잭션으로 적용 후 컬럼/키를 다시 읽었다.
`app_users`, `provider_accounts`, `auth_sessions`, `saved_locations` 4개 테이블, 컬럼 28개, PK 4개, FK 3개.
기존 rooms 7행, participants 15행, api_quota_windows 1행, calculation_cache 4행 **내용 전체 동일** 확인.
기존 방/참여자/ODsay 소스, 쿼터/캐시 알고리즘은 변경하지 않았다.

실 DB QA 결과:

```json
{"realDatabase":true,"protectedRoutes":"401/create/read/update/delete/revoked-401","ownershipIsolated":true,"providerTokensDiscarded":true,"qaRowsAfterRollback":0,"existingRowsPreserved":{"rooms":7,"participants":15,"api_quota_windows":1,"calculation_cache":4,"app_users":0,"provider_accounts":0,"auth_sessions":0,"saved_locations":0},"externalProviderRequests":0}
```

합성 사용자/세션/장소를 하나의 전용 트랜잭션 안에서 생성하여 실제 Drizzle adapter/store와 Auth.js 보호 API를 실행했다.
생성/수정/삭제 SQL 결과를 다시 읽고 다른 소유자 접근을 차단한 뒤, 전체 QA 트랜잭션을 ROLLBACK했다.
QA 사용자 0행과 기존 모든 행 동일을 재확인했다. 기존 사용자 DELETE와 운영 한도 초기화는 하지 않았다.

## 비밀 / 배포

- 사용자가 입력한 `AUTH_KAKAO_SECRET`을 보존. 기존에 비어 있던 `AUTH_SECRET`만 암호학적 난수로 생성해 private 로컬 파일에 추가.
- 현재 파일 기준 private backup 후 production `AUTH_SECRET`, `AUTH_KAKAO_SECRET`, `AUTH_KAKAO_ID`를 subprocess stdin으로 전송.
  Vercel에서 세 변수의 `Hidden`/`Secret`/`Production` 상태를 재조회했고 로컬 환경 파일 byte 동일을 확인했다.
- 원래 로컬 문서 `docs/future-expansion-presentation.md`, `docs/pending-local-setup.md`는 수정/커밋하지 않는다.
  `.vercelignore`는 docs와 .env를 배포 upload에서 제외한다.
- 실제 Kakao 로그인 성공은 사용자 브라우저의 동의/운영 callback까지 확인해야 한다. authorize redirect 성공만으로 전체 인증 검증 완료를 주장하지 않는다.
- Google 설정/로그인, 지속형 멤버 방, 댓글, 식당 추천은 이번 범위 밖이다.

## 공식 참조

- https://authjs.dev/getting-started/installation
- https://authjs.dev/getting-started/providers/kakao
- https://authjs.dev/getting-started/adapters/drizzle
- https://authjs.dev/getting-started/session-management/protecting

현재 문서를 브라우저에서 직접 확인했다. 설치된 Next 문서의 async cookies/Route Handler 가이드와 설치된 Auth.js provider/adapter 소스도 확인했다.
`next-auth@5.0.0-beta.32` peer dependency는 Next 16 / React 19를 명시 지원한다.
