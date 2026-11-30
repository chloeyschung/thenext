# Restaurant candidates — offline verification (2026-11-30)

## Scope

- Base: `2f0ad548f2327497b23d750047d652313343ffe0`.
- Isolated worktree: `/Users/hermessoong/projects/thenext-restaurant-work`, branch `feat/restaurant-candidates`.
- No database/schema changes, deployment, remote GitHub writes, real routing requests, dependency installs, or environment-file access. Ignored dependencies are linked read-only by convention to the existing installation; build artifacts belong to this worktree.

## Behavior

- Missing `kind` selects `restaurant`; explicit `station` retains SW8 → area → centroid behavior. Invalid/empty/repeated query kinds do not compute.
- Restaurant searches use Kakao Local FD6, distance ordering, one page (15 provider documents), 3/5/8 km expansion, dedupe by actual Kakao ID, and at most five nearest distinct restaurants **before** routing. Sparse results survive expansion; zero results remain empty, with a clear message, never stations or invented places.
- Full provider names and branch identities, actual coordinates, category, both address fields, and phone survive ranking/cache. Only HTTP(S) links to `place.map.kakao.com`, without user information or nondefault ports, become detail links. Unprovided rating, price, hours, photos, and preferences are not fabricated.
- Shared normalized options travel through both server entrypoints → protected cache/lease → computation → candidate search. Fingerprints include candidate kind and `candidates-v1-fd6`, invalidating old station-only caches. Provider/budget/participant/homeward fingerprint inputs remain.
- Roundtrip minimax scoring, top-three presentation, five-way route concurrency, quota reservations, 600-second cache TTL and 180-second fenced leases are unchanged. Maximum route fan-out stays `2 × participants × 5`, not restaurant plus station routing.
- Explicit 식당 추천 / 역 주변 links and the room's result link disable prefetch. Copy describes a geographic shortlist compared by travel time, not food quality/personalized taste. Map regression coverage verifies actual restaurant coordinates and escaped overlay names.

## Sources inspected

- Official Kakao Local REST API documentation: https://developers.kakao.com/docs/ko/local/dev-guide#search-by-category (redirected from `/docs/latest/ko/local/dev-guide`). Verified FD6=음식점, SW8=지하철역, x/y ordering, distance/radius/size parameters and actual document fields. Documentation only; no provider API calls.
- Installed Next.js **16.4.6** documentation under `node_modules/next/dist/docs/`: App Router page async `searchParams`, and Link `prefetch={false}` behavior. Manifest and dependencies were not changed.

## Verification

Initial baseline: **49 tests passed**.

New feature slices were exercised RED before implementation: missing FD6 adapter; invalid-document filtering/URL sanitization; default restaurant stage; stable station IDs; kind-aware fingerprints/options; entrypoint parity and UI; room prefetch protection; empty-result messaging. Existing regression assertions were retained; provider fixtures gained required actual IDs. Additional coverage exercises fallback compatibility, maps, bounded fan-out, and expired-owner FD6 denial.

Final results:

- `npm test`: **67 passed, 0 failed, 0 skipped**.
- `npm run lint`: exit 0.
- `node node_modules/typescript/bin/tsc --noEmit`: exit 0 (after Next build/type generation).
- `npm run build -- --webpack`: exit 0; Next.js 16.4.6 production build, nine static-generation tasks, dynamic result routes.
- `git diff --check`: exit 0.

Tests and build ran with a scratch-only Node preload denying unmocked fetch/HTTP/HTTPS/TLS calls and Next telemetry disabled for build. The guard blocked Next.js's build-time npm security-advisory lookup (`next/dist/lib/upgrade/prepare-upgrade.js`); this did not fail the build. No application provider or DB traffic was attempted or sent. No credentials were copied and no live provider/DB checks were attempted. All route HTTP outputs in tests are explicitly offline fixtures, not live-provider evidence. The preload is not application code and is not committed.

## Integration

Parent must integrate the local commit with the concurrent re-entry/auth changes and rerun combined tests. Shared edit surfaces are the room page (only disabling result prefetch here) and `tests/roundtrip-ui.test.mjs` (new pure-module test dependencies). This branch does not include the concurrent worker's changes. No production quality/food availability validation or personalized preference model is claimed.
