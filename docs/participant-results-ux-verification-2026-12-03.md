# 참여 입력과 추천 결과 UX 수정 검증 (2026-12-03)

## 확인한 원인

- 모임의 `+`는 `/add` 수동 대리 입력으로만 연결되었다. 내 정보로 전환할 동선이 없었고, `/join`에서만 세션 소유자의 저장 장소를 읽었다.
- `/join`도 닉네임을 props로 전달하지 않았고 폼 이름은 항상 빈 문자열이었다. 저장 목록 조회 실패는 폼 전체 오류가 되었고, 저장 장소가 없는 상태는 안내 없이 숨겨졌다.
- 추천 페이지는 장소 카드보다 기술 설명, 조건, 계산/보호 설명을 먼저 배치했다. 모임의 ‘결과 보기’는 해당 조건으로 추천이 아직 없는 경우에도 같은 문구였다.

## 변경

- 기존 `+` 직접 대리 추가와 제거된 모임-level 자기 입력 CTA는 유지한다. 입력 화면에서 ‘내 정보로 참여’/‘다른 참여자 추가’를 명시적으로 전환한다.
- 자기 입력은 실제 DB 세션의 현재 닉네임(수정 가능)과 소유자 저장 장소를 첫 서버 렌더에 전달한다. 집/회사를 임의 선택하지 않는다. 장소 선택 후 주소가 표시되고 출발/귀가와 두 방향 이동수단은 독립이다.
- 수동 입력에는 계정 조회/저장 목록 전달/닉네임 미리입력이 없다. 손님도 개인정보가 없다. 서버의 참여자 신원 판단은 기존 검증된 self 의도 + 실제 세션만 사용한다.
- 저장 장소 empty/error를 구분하고 장소 관리와 명시적 재조회 동선을 제공한다. 폼은 방/신원/계정별 key로 분리하고 draft를 저장하지 않는다. 늦은 client fetch로 사용자가 편집한 값을 덮어쓰지 않는다.
- 저장 추천은 장소 카드, 지도 먼저 표시한다. 개인별 왕복 상세, 조건 변경, 다시 찾기, 선정 방식은 접힌 상세로 분리했다. 추정 및 제한된 지역 비교 경고는 본문에 유지한다.
- 추천 없음은 ‘아직 추천 장소를 찾지 않았어요’와 단일 ‘추천 장소 찾기’ 버튼. 계산 완료 후 식당 없음과 구분한다. 조건 변경은 ‘조건 적용’ GET으로 이전 추천을 확인하고 없는 조건만 명시적 POST로 찾는다.
- 모임 CTA는 동일한 기본 식당 조건의 read-only lookup으로 ‘추천 장소 찾기’/‘추천 결과 보기’/‘추천 확인하기’를 구분한다. 어떤 GET도 계산하지 않는다.

## 실제 실행

- 새 계정 입력 재현 4개 테스트가 수정 전 모두 RED. 결과 우선 배치/누락 상태/모임 CTA 3개도 수정 전 RED. 제한된 지역 경고 가시성 추가 RED → GREEN.
- 최종 `npm test` **132/132**, `npx tsc --noEmit`, lint `--max-warnings=0`, production build, `git diff --check` 통과.
- Secretlint recommended rules로 변경/추가 20개 파일 검사 exit 0. 로컬 환경변수 값과 변경 파일의 정확값 비교에서도 노출 0건. 실제 비밀값은 출력하지 않았다.
- 실제 Auth.js 세션 쿠키 파싱을 offline adapter로 실행해 두 계정/익명/위조 세션의 서버 페이지 props, 소유자별 조회와 key 분리를 확인했다. 실제 OAuth 완료를 주장하지 않는다.
- PGlite + 운영 ORM saved-result SQL **26 assertions**, meeting SQL **21 assertions** (61개 방 전체 반환) 통과. provider 요청 0, 운영 DB 접근 없음.
- 실제 JoinForm/AddressSearchInput/TransportModeToggle를 실제 ReactDOM에 번들한 scratch fixture: 390px/1280px에서 첫 닉네임, 저장 장소, 출발/귀가별 선택, transit/car 독립 payload, empty/error/manual/guest, 가로 overflow 없음 확인.
- 실제 async results page/실제 CandidateCard/실제 CalculateResults의 offline fixture: 변경 전후 390px/1280px, 접힌 상세, 장소 우선, missing/empty/error, 조건 적용 GET의 POST 0회, 명시적 찾기 1회, 재조회 확인/취소 0회, pending 표시, 실패 후 기존 카드 유지 확인.
- 지도는 fixture에서 명시적 placeholder이다. 실제 지도/실시간 길찾기/사용자 카카오 로그인 또는 물리적 휴대폰을 검증한 것이 아니다. production 인증 우회나 fixture endpoint를 추가하지 않았다.

## 로컬 evidence

모두 `/Users/hermessoong/.hermes/cache/scratch/` 아래이며 화면에 합성 fixture임을 표시한다. 실제 닉네임/주소/쿠키를 포함하지 않는다.

- `self-mobile-first.png`, `self-desktop-picked.png`
- `self-mobile-manual.png`, `self-mobile-empty.png`, `self-mobile-error.png`
- `results-before-mobile.png`, `results-after-mobile.png`, `results-after-desktop.png`
- `results-missing-mobile.png`, `results-pending-mobile.png`
- `thenext-final-gate-0.log` ~ `thenext-final-gate-4.log`

## 운영 범위

스키마 변경, 운영 DB 쓰기, 유료 provider 호출, 환경변수 동기화 없음. 기존 durable 조건별 결과/쿼터/모임 정렬·검색/검증된 회원 표시 회귀 유지. 배포 SHA/Ready/공개 alias는 release 후 운영 API로 별도 read-back한다. 사용자가 실제 로그인 후 겪은 정확한 화면까지 해결되었는지는 이 배포에서 같은 진입 동선을 다시 관찰해야 최종 확인 가능하다.
