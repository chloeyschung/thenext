# Persistent rooms and individual plans — integration handoff

## Domain / compatibility

- A persistent `rooms` row owns multiple `plans`. Account `room_memberships` is the shared roster; it is not attendance. Only explicit per-plan self/manual submission creates a `participants` row with `plan_id` and independent outbound/homeward input. New plans start empty. No name-based account adoption or private-location inheritance.
- Every legacy room has exactly one immutable `legacy_room_plans` mapping. Its initial plan UUID equals the original room UUID and `legacy_result_key` equals the original UUID text. Existing participant IDs, account proof, membership timestamps, coordinates, candidates, fingerprints, computed-at timestamps, leases and quota reservations remain unchanged. The additive participant column is backfilled; composite `(room_id,plan_id)` FK prevents cross-room assignment.
- Old `/room/:slug` now opens the persistent room overview. Existing `/join`, `/add`, `/results` and legacy API URLs still address only the initial plan, not all plans in the room. New deep links are `/room/:slug/plans/:planId` with `/join`, `/add`, `/results`. Every plan read/write resolves through the room slug and parent ID.
- Shared room invites use `/room/:slug/invite`: saving room membership is an explicit action, and attendees choose an existing plan. Neither GET nor saving membership creates a plan, attendance, coordinates or provider computation. Plan invites open that plan's self-input page. Manual addition remains the `+` next to the plan attendee count, with a self/manual mode switch.
- Plan name and date/time are editable. Empty dates/times stay NULL and display `일시 미정`; date-only plans display `시간 미정`. Civil schedule is Asia/Seoul, strict calendar/date/time validation, including no year zero and no time without date. Upcoming/past uses the real scheduled date/time; a date-only plan stays upcoming through that Korean calendar day. No scheduling/timetable API requests were added.
- Room lists show actual plan/member counts, not a misleading total-attendees result-ready badge across unrelated plans. Account lists remain server-account-only, including errors/empty states. Last update is the maximum of original room creation, participant mutations, plan metadata mutations and successful saved-result computation; reads never bump it. Within each room section plans are ordered by the actual latest mutation.
- Result computation remains explicit same-origin JSON POST. Plan UUID scopes saved conditions and leases; every plan still shares the original rolling provider quota. Navigation, GET/prefetch and condition changes only read saved results. Exact current participant/provider/policy/kind/food matching, durable A→B→A reuse, one-click initial POST→result navigation, recalc warning, fenced publication and failure-retained old cards are preserved from `a1acce` (locally cherry-picked as `e8eb682`). Legacy metadata-less default/station results are recovered only by verified fingerprints. An opaque old food hash cannot safely reveal its keyword: its original exact food URL still reads it; no keyword is guessed.
- Room slug remains the existing shared capability. New authenticated creator-owned plan edits require that real session; anonymous/legacy plan edits retain room-capability semantics. Client account IDs never establish ownership. Public roster contains persisted member names only, not account IDs/emails/saved libraries. Shared submitted travel remains shared; the user's saved-location library stays private. Guest browser records may hold a validated plan UUID plus room slug/name/time only, still bounded to 20 rooms/30 days.
- No chat, cancel-plan workflow, comments, attendee auto-enrollment, chosen-venue feature, paid provider probes, production writes, environment synchronization or deploys were added by this worker.

## Parent migration / release commands

Run from the final integrated repository **using its existing private environment**. Do not copy this worktree's environment or synchronize the known-stale local Kakao OAuth secret. These commands consume only the database connection for migration.

```sh
# Read-only schema metadata, no DDL.
node --env-file=.env.local scripts/install-plans.mjs --check

# Explicitly opted-in DDL/backfill transaction, checked then ROLLBACK.
ALLOW_PLAN_SCHEMA=1 node --env-file=.env.local scripts/install-plans.mjs

# Short maintenance window: pause application writes while original-row
# preservation and post-COMMIT readback are compared. Backup directory must
# be 0700; installer creates a new nested directory privately if absent.
ALLOW_PLAN_SCHEMA=1 \
PLAN_SCHEMA_BACKUP="$HOME/.hermes/cache/scratch/thenext-plan-backup/before-$(date +%Y%m%d-%H%M%S).json" \
node --env-file=.env.local scripts/install-plans.mjs --apply

node --env-file=.env.local scripts/install-plans.mjs --check
```

`install-plans.mjs` runs **both** the other worker's `saved-results.sql` options-metadata addition and `plans.sql` in the same transaction. It requires explicit opt-in for any DDL, a new absolute private mode-0600 backup for commit, locks operational writes briefly, preserves originals, verifies only genuine legacy-cache additions, checks initial mappings/participants/FK/columns, and reads back after commit. Backup contains private operational/account rows; keep it outside Git and never post its contents. Errors print only a code/category. Review local PostgreSQL URLs before running; this child did not connect to production.

Rollback: a failure before COMMIT rolls back atomically; the tested dry run verifies exact original logical state after ROLLBACK. A post-COMMIT readback discrepancy is explicitly reported as `POST_COMMIT_VERIFICATION_FAILED` (also tested); it does not pretend the committed data was rolled back. Stop and inspect read-only schema plus the private backup in that case. Do not drop tables/columns or delete new plans as a down migration. Before any multi-plan usage a previous app release can be restored while keeping additive DDL. **After new plans have attendance, do not blindly restore the old room-wide participant reader**: it would conflate separate plans. Keep the new scoped query layer, pause writes and roll forward or prepare a reviewed compatible rollback release; retained backups/mappings preserve every original. No destructive rollback script is supplied.

## Independent release review

The integration review found a cutover race: the old release can still insert rooms and participants after migration commits but before Vercel changes versions. A failing actual-PostgreSQL regression reproduced a NULL plan assignment. Additive insert triggers now create only a new room's initial plan/mapping and fill only omitted participant plan IDs; explicit later-plan attendance stays independent. The new app tolerates the trigger-created initial row while assigning its authenticated creator in the same transaction. Repeat migration remains idempotent. Migration itself holds transaction-scoped operational write locks; no invented application maintenance flag is needed.

Integrated gates pass **164/164** tests, **29 + 21** real SQL assertions, typegen, TypeScript, lint and build. The lockfile-only compatible `ws` update from 8.21.3 to 8.23.1 resolves the existing production advisory: production dependency audit is clean. Full audit still reports four moderate dev-tool findings through drizzle-kit/esbuild plus one pre-existing critical Windows-only cross-spawn batch-command advisory; these are not production dependencies. Avoid unrelated major/downgrade changes during this release; development remains on macOS, and no public esbuild dev server is used.

## Reproducible offline QA

PGlite is a scratch-only QA dependency, not added to the production lockfile. No credentials are needed:

```sh
QA="$HOME/.hermes/cache/scratch/thenext-plan-qa"
npm install --prefix "$QA" @electric-sql/pglite
PLAN_QA_PACKAGE="$QA/package.json" \
PGLITE_MODULE="$QA/node_modules/@electric-sql/pglite/dist/index.js" npm test
npx next typegen && npx tsc --noEmit
npm run lint -- --max-warnings=0
npm run build
PGLITE_MODULE="$QA/node_modules/@electric-sql/pglite/dist/index.js" \
node --conditions=react-server --import ./tests/register.mjs scripts/verify-saved-results-local.mjs
PGLITE_MODULE="$QA/node_modules/@electric-sql/pglite/dist/index.js" \
node --conditions=react-server --import ./tests/register.mjs scripts/verify-meetings-local.mjs
```

Verified before integration: unit suite **163/163**, route types, TypeScript, zero-warning lint, production build and diff whitespace check. Actual PostgreSQL tests exercise the real migration twice, backup/dry-run/apply/readback, actual Drizzle stores, scope/membership/empty attendance/owner edits, and real SQL lease/results/quota behavior. Existing saved-results SQL script: **29 assertions**; meetings SQL: **21 assertions**, all **61** account rooms returned. Actual Auth.js database-session cookie parsing is exercised with offline adapters for real/anonymous/forged identities, without a production bypass.

Browser evidence is an explicitly labeled, loopback-only offline fixture of **actual source server pages and client React components** plus actual API handlers/Drizzle/PGlite persistence. Next navigation and auth/map/provider integrations are fixture adapters, not claims of live OAuth, live recommendations or a deployed Next runtime test. At 390px and 1280px: created a NULL-scheduled empty plan, selected independent saved departure/homeward locations and directions, submitted authenticated self then manual attendee (one badge only), edited actual Korean date/time, followed room/plan invites, clicked initial calculate once and reentered the saved result. Room overview, self form, participant detail and result page had no horizontal overflow. Actual rendered platform font was `Pretendard Variable`. Result cards precede map and collapsed technical/condition/recalc details. Fixture data/times/candidates are synthetic and no provider was called. Real Kakao OAuth, actual map tiles, live routing and physical-phone/production verification remain parent release tasks.

Scratch screenshots:
- `plans-room-mobile.png`, `plans-room-desktop.png`
- `plans-self-mobile.png`, `plans-participants-mobile.png`
- `plans-results-mobile.png`, `plans-invite-desktop.png`

Scratch browser harness: `thenext-plan-browser.mjs` (binds only 127.0.0.1:3127), unit evidence: `thenext-domain-unit.log`. Do not publish this harness as an app route or auth bypass. An earlier desktop capture was replaced before labeling the room evidence mobile.

Dependency audit is baseline-aware: no dependency/lockfile changes were made. `npm audit --omit=dev` currently reports one existing high-severity `ws` advisory. It is not introduced or fixed by this domain change; parent should address it in the release review. Independent reviewer CLI was not installed here; no independent-review approval is claimed. Parent review is required before production release.
