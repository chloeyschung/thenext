# Transit-aware two-stage restaurant recommendation (2026-11-30)

Branch `feat/transit-aware-restaurants`, isolated worktree `projects/thenext-transit-aware-restaurants`, based on `main` 336671e. Main checkout, env files, DB, Vercel and GitHub remote untouched. No routing/search provider calls were made.

## Why
Old restaurant mode: one centroid of all origins+homes → FD6 3/5/8km → 5 nearest → route. The centroid can be a poor transit location, and all 5 restaurants clustered at the same point. User request: "먼저 이동하기 좋은 지역 몇 곳 찾고, 그 안에서 음식 종류와 조건 맞는 식당".

## Algorithm (restaurant mode, default)
1. **Region proposal (Kakao Local SW8, search API only, no routing).** Five deterministic seeds: centroid + N/S/E/W offsets at `clamp(max endpoint distance/2, 2km, 8km)`. One SW8 search per seed (radius 3km, 15 results), results kept only within 3km of their seed, deduped by full Kakao ID. Pool sorted by centroid distance then ID; pick nearest first, then **farthest-first** (maximize minimum separation), dropping pool stations within 0.75km of a chosen one (same interchange/platforms). Cap **3 anchors**.
   - No stations anywhere → one anchor `centroid`, named "지역 검색 실패 — 중심점 폴백"; UI says it is not the best region.
2. **Region evaluation (paid routing).** Every participant, origin→anchor and anchor→home, each direction's own mode, through the existing quota/lease-fenced adapters. Ranked by existing roundtrip minimax (max personal roundtrip, then total).
   - Only anchors where **every leg is an actual route** can be selected. If none qualify, the calculation throws `RegionSelectionError` with reason `quota` / `protection-unavailable` / `route-unavailable`; the result is `unavailable` (HTTP 503) with a clear message, **not cached**, no restaurant search runs. We do not pick a "transit-friendly" region from straight-line estimates.
   - Partial exclusion is shown in the UI.
3. **Restaurant search.** Top **2** eligible regions; one Kakao search each, radius **1km**:
   - no food → `category.json`, `category_group_code=FD6`, sort distance (unchanged adapter);
   - food → `keyword.json?query=<food>&category_group_code=FD6&x&y&radius=1000&sort=distance` — Kakao's keyword search with the FD6 group filter. Defensively also reject docs whose `category_group_code` is not FD6 or that lie beyond the radius.
   - Round-robin across regions, dedupe by full Kakao ID, cap **5**.
4. **Restaurant evaluation (paid routing).** Actual restaurant coordinates, both directions per participant, same minimax; top **3** returned. Each result carries `regionSelection` (evaluated anchors with ETAs, selected IDs, fallback/partial flags).

Station mode (`?kind=station`) is unchanged (old 3/5/8km SW8 → areas → centroid, 5 candidates, ≤10N legs).

## Routing cost bound
Per calculation, N participants: stage 1 ≤ 2·N·3, stage 2 ≤ 2·N·5 → **≤ 16N legs** (old restaurant mode ≤ 10N). Both stages run inside the same `protectedResults` execution: same rolling-24h 500 reservation store, same 180s room lease owner fencing on every fetch, same concurrency 5, same 10-minute result cache. No stage bypasses the reservation gate. No ETA reuse between stages (anchor ≠ restaurant coordinates; not attempted).
Kakao Local search calls: 5 SW8 + ≤2 FD6/keyword per calculation (separate Kakao Local quota; old mode ≤3).

## Food preference semantics
- Optional `food` query param on both `/room/[slug]/results` and `/api/rooms/[slug]/results`, parsed by the same `parseCandidateQuery`.
- Normalization: NFC, trim, collapse whitespace; empty → absent. Rejected (400 / error page, no work): arrays/duplicate params, non-string, >40 chars after normalization, control characters, `food` with `kind=station`.
- It is a **Kakao keyword match within the FD6 restaurant group**, not a cuisine/menu guarantee, allergy/vegetarian guarantee, or learned taste. Price, hours, rating and stars are not available from this API and are not offered as conditions.
- Cache fingerprint includes normalized `{kind, food}`; policy version bumped to `candidates-v2-regions3-top2-fd6-1km-food`, so all old restaurant caches miss.

## UI (results page only; no global styles)
- GET `<form action="/room/<slug>/results">` with hidden `kind=restaurant`, `food` input (`maxLength=40`), honest help text.
- "1단계 · 지역 왕복 경로 비교": every evaluated anchor, its max roundtrip, actual vs "추정 포함 · 선택 제외", selected marker, fallback/partial notices.
- "2단계": restaurant cards keep the existing per-leg actual/estimated labels.
- Empty state: "선택한 지역 주변 1km 이내에서 조건에 맞는 식당을 찾지 못했어요…".

## Limitations
- Best of evaluated shortlist only; not a global optimum. Anchors are subway stations from 5 seeds; areas without nearby stations get worse coverage.
- Region minimax uses the station point; restaurants up to 1km away are re-routed, so final times can differ from the region times.
- If stage-2 quota runs out, restaurant legs fall back to labeled estimates (as before), but region choice was based on actual routes.
- Keyword search may return FD6 places whose name/category only loosely match the word.

## Verification (offline)
- `npm test`: **95/95** (85 existing, some updated to pin `kind: 'station'` where they test the old station pipeline; 10 new: `food-options`, `regions`, `two-stage`, `food-ui`).
  - Two-stage test: N=2 → exactly 32 reservations = 16N, concurrency ≤5, food searches only at the two selected (non-centroid) regions, both directions to actual restaurant coordinates, sorted minimax.
  - Shared gate: reservation limit 14 → 32 attempts, 14 HTTP, quota-labeled estimates.
  - Quota 0 → 12 attempts (stage 1 only), 0 HTTP, no food search, `unavailable` with "지역…한도" message, nothing published to cache.
- `tsc --noEmit` OK (after `next typegen`), `eslint` OK, `npm run build -- --webpack` OK. (Turbopack rejects the symlinked `node_modules`; webpack as in the previous restaurant worktree.)
- Tests and build ran with a scratch-only preload denying fetch/sockets; only Next's build-time npm advisory lookup was blocked. No provider/DB traffic. All HTTP data in tests are offline fixtures, not production results.
- Dependencies: `node_modules` is a symlink to main's install (git-ignored); nothing installed or changed.
