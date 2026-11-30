# 방 참여 UX 검증 (2026-11-30)

## 구현
- 방 화면의 참여 링크 공유: Web Share 우선, 불가 시 클립보드, 권한 거절 시 선택 가능한 전체 `/room/{slug}/join` 주소 표시.
- 참여자 수 바로 옆 44px `참여자 추가` 아이콘에서 독립 `/room/{slug}/add` 입력 화면으로 이동. 직접 URL 진입과 뒤로 이동 지원.
- 방 화면의 기존 자기 입력 CTA 제거. 초대 링크의 본인/비로그인 참여는 유지.
- 기존 JoinForm을 재사용해 출발/귀가 장소와 이동수단을 독립 입력. 필수값, pending, 재시도, 중복 제출 잠금, 오류 알림 유지.
- 참가자 계정 연결은 서버 세션과 `self` 의도로만 생성. `manual` 입력자는 내 모임 접근 기록만 남기며 추가된 사람은 계정 미연결. 클라이언트 계정 ID/회원 여부는 입력 스키마에서 제거.
- 공개 DTO는 계정 ID 대신 연결 증거 기반 `isMember`만 제공. 연결된 참가자에게만 접근성 이름 `로그인한 멤버`의 작은 회원 표시. 그 외 이름만 표시.

## 데이터와 비용 보호
- `scripts/participant-identity.sql`: nullable FK 추가만 수행. 삭제 시 SET NULL. 기존 참가자와 actor room_memberships만으로는 본인 연결을 입증할 수 없어 추정 backfill하지 않음.
- 프로덕션 additive 설치 두 번 실행 후 readback: 기존 방 9개, 참가자 23명 및 계정/세션/저장장소/모임기록/쿼터/lease/저장결과 원본 보존. 기존 참가자 연결은 모두 NULL.
- 실제 DB와 Auth.js 요청 래퍼를 사용한 격리 트랜잭션에서 self/manual/guest, 위조 ID 제거, actor 모임 기록, 실패 시 원자성 확인 후 ROLLBACK. 합성 QA 행 0개 확인.
- 참여자 삽입 시 기존 created_at 기반 모임 갱신 시각 반영. 기존 fingerprint는 참가자 변화로 자연스럽게 달라짐. GET, provider 계산, lease, quota 정책은 변경하지 않음.
- `.env.local` 및 프로덕션 환경변수는 수정하거나 업로드하지 않음.

## 검증
- TDD: identity 3개, share/room 3개, manual form/route 2개를 실패 확인 후 구현. 새 add 흐름 탭 숨김 회귀도 실패 후 수정.
- 전체 자동 테스트 123개 통과. TypeScript, ESLint, production build 통과.
- PGlite PostgreSQL과 실제 Drizzle 모임 store: 21개 assertion 통과. 실제 DB 회귀는 격리 ROLLBACK으로 원본 보존.
- 실제 RoomPage/AddPage/JoinForm/ShareLink/BottomNav 코드를 번들한 명시적 오프라인 브라우저 fixture로 390×844, 1280×900, 390×520 확인.
- 공유 전체 초대 URL, Web Share/클립보드 fallback, 회원/대신입력/기존 기록 구분, 44px 추가 링크, 빈 방, 별도 귀가지, 갈 때 대중교통/돌아올 때 자동차, 1회 POST, 성공 화면, Enter 제출, 오류와 재시도 가능 상태, focus 및 탭 숨김 확인. 화면 가로 넘침과 브라우저 오류 없음.
- 브라우저 합성 장소와 회원/응답 fixture는 scratch에만 있으며 프로덕션 인증 우회는 추가하지 않음. 실제 Kakao 로그인 완료나 실제 길찾기 결과를 검증했다고 주장하지 않음. 모바일 크기 데스크톱 브라우저이며 실물 휴대폰/네이티브 공유 시트 테스트 아님.

## 증거
- `/Users/hermessoong/.hermes/cache/scratch/thenext-room-qa/`
- `room-mobile.png`, `room-desktop.png`, `add-mobile.png`, `manual-success-mobile.png`, `manual-error-mobile.png`, `room-empty-mobile.png`, `add-short-focused.png`
- `browser-manual-evidence.json`, `tests.log`
- 배포 SHA, 배포 ID, alias/Ready 및 공개 GET 무계산 확인은 배포 후 scratch `release-verification.json`에 별도 저장.
