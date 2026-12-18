# Phase 4 final verification — AC4.1–AC4.11 evidence matrix

Checkpoint 7 verification pass against curriculum §4.3–§4.5. Statuses use
the checkpoint's scale: **Not implemented / Implemented, not tested /
Tested / Demonstrated / Blocked**. "Demonstrated" means the behaviour was
exercised by a test or drill that was actually run in this session and
the evidence supports the criterion as written — not merely that code
exists. Phase 4 is **not signed off** by this document; the learner's viva
remains (see `docs/phase4-viva-study-guide.md`).

## Verification runs (this session)

Environment: local Docker Compose PostgreSQL 17 on host port 5433,
 dedicated `taskflow_test` database, `DATABASE_TEST_URL` set — the same
shape as `.github/workflows/ci.yml`. All PostgreSQL suites below actually
ran (none skipped).

| Command | Result |
| --- | --- |
| `npm run format:check` | Pass (after formatting `test/phase4-token-rejection.e2e-spec.ts`) |
| `npm run lint` | Pass |
| `npm run type-check` | Pass |
| `npm run build` | Pass |
| `npm test -- --no-file-parallelism` (unit + PG integration) | **41 files, 347 tests passed** |
| `npm run test:e2e -- --no-file-parallelism` (PG E2E) | **12 files, 74 tests passed** |
| `npm run auth:benchmark` | Median **31.9 ms** (see AC4.11) |
| `git diff --check` | Pass |

Hosted CI status for this branch was not checked from this environment.

## AC4.1 — Registration and login — **Demonstrated**

- Transactional org + first ADMIN: `AuthService.register`
  (`src/auth/auth.service.ts`) creates organization, ADMIN user, and
  initial refresh session in one `dataSource.transaction`; duplicate
  email pre-check plus `users_email_uq` → 409 mapping.
- Tokens returned: register/login return access + refresh pairs.
- `/auth/me`: reloads active user by verified `sub`+`org`, explicit safe
  mapping (`CurrentUserResponseDto`) — covered by
  `src/auth/auth.service.me.spec.ts` and PG HTTP suites.
- Byte-identical login failures: unknown email, wrong password, and
  inactive user all return the same generic 401 body — asserted
  byte-identical over HTTP in `test/phase4-sensitive-data.e2e-spec.ts`
  (Checkpoint 7) and at service level in
  `src/auth/auth.service.login.spec.ts`.
- No caller-supplied role on registration: `RegisterDto` has no `role`
  field; global `forbidNonWhitelisted` rejects it (AC4.4 below).

## AC4.2 — JWT validation and rejection — **Demonstrated**

Implementation: `AccessTokenService.verify` pins `HS256`/`JWT`, verifies
with `timingSafeEqual`, validates iss/aud/iat/exp and claim shapes;
`JwtAuthGuard` returns 401 + `WWW-Authenticate: Bearer`.

HTTP-level variants (missing header, garbage, expired, tampered payload,
tampered signature, `alg: none`, refresh-secret-signed, real refresh
token as access token, wrong iss/aud) are exercised in
`test/phase4-token-rejection.e2e-spec.ts` (Checkpoint 7, 10 tests) plus
the pre-existing missing/malformed cases in `test/phase4-rbac.e2e-spec.ts`.
Unit claim checks: `src/auth/access-token.service.spec.ts`,
`src/auth/jwt-auth.guard.spec.ts`. All rejected variants return 401 with
`WWW-Authenticate: Bearer` (asserted per case).

## AC4.3 — Refresh rotation and reuse detection — **Demonstrated**

Implementation: `AuthService.refresh` — verify → hash-compare → reuse
check → conditional-update rotation in one transaction, family
revocation performed outside the failed rotation transaction. Logout
revokes the family and is idempotent (always 204).

Evidence (real PostgreSQL): `test/postgres-api.e2e-spec.ts` —
"rotates refresh tokens, detects replay, and revokes the entire family",
"allows only one concurrent refresh and revokes the winning replacement"
(exactly one 200 + one 401 from `Promise.all`, winner's replacement then
also revoked), "makes logout idempotent and invalidates the refresh
family". Service-level rotation/reuse cases in
`src/auth/auth.service.refresh.spec.ts`. All ran green in the suites
above.

## AC4.4 — Role over-posting — **Demonstrated**

Public registration cannot choose a role (`RegisterDto` allow-list;
`role` → 400). `test/phase4-sensitive-data.e2e-spec.ts` asserts
`role`, `organizationId`, and `isActive` on registration return 400 and
create **no** user row (fake DataSource state checked directly).
User creation is ADMIN-only via `@Roles(UserRole.ADMIN)` and is the only
other path that sets a role (`test/phase4-users.e2e-spec.ts`: non-admin
403, `organizationId` in body → 400).

## AC4.5 — Full RBAC matrix — **Demonstrated**

Matrix cells and their exercising tests (`test/phase4-rbac.e2e-spec.ts`
unless noted):

| Action | ADMIN | MANAGER | MEMBER |
| --- | --- | --- | --- |
| Create project | ✅ | ✅ created | 403 asserted |
| Update project (incl. archive via PATCH status) | ✅ | ✅ renamed | 403 asserted (rename + archive) |
| Delete project | ✅ 204 | 403 asserted | — (role guard) |
| Read projects/tasks | ✅ | ✅ | ✅ creator/assignee reads |
| Create task | ✅ | ✅ | ✅ |
| Bulk-create tasks | ✅ | ✅ 201 | 403 asserted |
| Update task | any ✅ | any ✅ | creator ✅ / assignee ✅ / outsider 403; assignee-change 403 |
| Delete task | ✅ | ✅ | creator ✅ / others 403 |
| Create user / change role | ✅ (`phase4-users.e2e-spec.ts`) | 403 asserted | 403 asserted |

Role checks live in `RolesGuard`; ownership in pure policies
(`src/tasks/tasks.policy.ts`) called by `TasksService`; controllers
contain no authorization branching. HTTP scenarios:
`docs/http/phase4-rbac.http`, `docs/http/phase4-users.http`.

## AC4.6 — Tenant isolation — **Demonstrated**

Every tenant-owned repository method takes `organizationId` first and
scopes its queries (inspect e.g.
`src/tasks/Repositories/tasks.repository.postgres.ts`,
`src/users/repositories/users.repository.postgres.ts`). HTTP proof:
`test/phase4-rbac.e2e-spec.ts` (cross-tenant project/task 404s, forged
`X-Org-Id` changes nothing, list returns no foreign rows),
`test/phase4-users.e2e-spec.ts` (cross-tenant user 404, empty foreign
list). Nonexistent and cross-tenant IDs return the same 404 body shape.

## AC4.7 — Last-admin protection — **Demonstrated**

`UsersService.changeRole` locks the organization row (`FOR UPDATE`)
inside the `UnitOfWork` transaction before counting active ADMINs;
demoting the last active ADMIN → 409 with nothing written; inactive
ADMINs excluded from the count. Real-PostgreSQL proof:
`test/last-admin.integration.spec.ts` — single-admin demotion 409,
inactive-admin exclusion, two-admin demotion succeeds, and concurrent
demotions settle to exactly one success + one 409 with one active ADMIN
remaining. This suite ran as part of the 347-test unit/integration run
above (not via the in-memory fake).

## AC4.8 — Lifecycle probe — **Demonstrated**

`docs/evidence/phase4-lifecycle-probe.md` records the actual captured
output: middleware → guard → interceptor:before → pipe → handler →
interceptor:after on success; filter instead of interceptor:after when
the handler throws (explained as RxJS `tap` semantics). Probe code was
deleted after capture; verified in this checkpoint by repository grep:
no `src/lifecycle-probe/`, no probe route/module/test, and `git grep
"console\." -- src` returns no matches.

## AC4.9 — Rate limiting — **Demonstrated**

Defaults validated in `src/config/env.validation.ts`
(`AUTH_RATE_LIMIT_MAX=10`, `AUTH_RATE_LIMIT_WINDOW_SECONDS=60`, positive
integers — asserted in `src/config/env.validation.spec.ts`), read via
`ConfigService`, no `process.env` in feature code (the sole `src/` hit
is the TypeORM CLI file `src/database/data-source.ts`, pre-existing and
outside Nest DI by necessity). `ThrottlerGuard` runs after
Jwt/Roles guards; only register/login/refresh are throttled.

Evidence: `test/phase4-rate-limit.e2e-spec.ts` (limit 3 via env):
below-limit proceed, next attempt 429 + `Retry-After`, per-endpoint
independence, unrelated endpoints unaffected.
`test/phase4-rate-limit-defaults.e2e-spec.ts` (Checkpoint 7): with the
**default** configuration, the 11th login returns 429 with
`Retry-After` ≤ 60 — the AC4.9 drill itself.
In-memory per-process storage is the documented Phase 4 limitation;
Redis-backed limiting is Phase 6 (C6.10). IP tracking uses Express
`req.ip` with no proxy trust configured, so `X-Forwarded-For` cannot be
spoofed to bypass the limit (documented in `docs/phase4-checkpoint-6.md`).

## AC4.10 — Sensitive-data scan — **Demonstrated**

`test/phase4-sensitive-data.e2e-spec.ts` (Checkpoint 7) drives real HTTP
register/login/refresh/me/project/user responses, deep-walks every
serialized body, and asserts: no `passwordHash`, `tokenHash`, or
`password` key anywhere; issued access/refresh token strings appear
only in the register/login/refresh responses, never in me/project/user
responses. No leaks were found; no production code changed for this
criterion. (This is a response scan of actual serialized HTTP bodies,
not a source grep.)

## AC4.11 — ADR and Argon2 evidence — **Demonstrated** (with noted timing deviation)

`docs/adr/0001-access-token-validation.md` documents the stateless
claims-trusting strategy, the ≤15-minute exposure window for demoted/
deactivated users, and the alternatives considered. Checkpoint 7
corrected two stale lines (public-route list; explicit note that refresh
re-reads the user and requires `isActive`). Password hashing:
`PasswordHasher` Argon2id, memoryCost 19456 KiB (19 MiB), timeCost 2,
parallelism 1, hashLength 32 (`src/auth/password-hasher.service.ts`).
Benchmark (`npm run auth:benchmark`, this machine): samples
34.3/31.4/31.9/31.9/31.6/32.5/32.1 ms, **median 31.9 ms**.

**Deviation recorded, not hidden:** the curriculum's target band is
roughly 100–300 ms; on this fast development host the measured median
is ~32 ms. The parameters themselves meet the OWASP minimum baseline
(19 MiB floor) and were deliberately not weakened — or inflated merely
to hit a number — in this checkpoint. Re-measure on target hardware
before sign-off discussions if the band itself is contested.

## Architectural audit (curriculum §4.4)

Verified by inspection/grep in this session:

- Guard order Jwt → Roles (`APP_GUARD` in `src/auth/auth.module.ts`,
  comment + tests), then Throttler in `src/app.module.ts`.
- `@Public()` only on register/login/refresh/logout; both guards use
  `Reflector.getAllAndOverride`.
- Tenant/user/role identity only from verified claims (`@CurrentUser()`);
  no header/body identity accepted.
- No authorization logic in controllers; role checks in guards,
  ownership in `src/tasks/tasks.policy.ts`.
- No `console.*` in `src/`; no `any` in `src/`; secret comparisons via
  Argon2 verify / `timingSafeEqual`; `UserRole` enum used (no scattered
  role literals in authorization code).
- Registration transactional; refresh rotation atomic; last-admin
  transaction-safe (AC4.7).
- `synchronize: false` everywhere; no applied migration modified
  (Checkpoint 7 adds no migration).
- `git grep "process\.env" -- src` → only `src/database/data-source.ts`
  (TypeORM CLI entry; Minor, pre-existing).
- Endpoints present: Auth 5, Users 4, Projects 5, Tasks 7 = **21 of the
  final 24**. The remaining Appendix A endpoints are later-phase by
  design: `GET /projects/:projectId/stats` (Phase 6) and the two health
  endpoints (Phase 7).

## Findings

- **Critical:** none.
- **Important:** none open. (AC4.8 evidence, AC4.9 default drill, AC4.10
  scan, and AC4.2 HTTP variants were evidence gaps at checkpoint start;
  Checkpoint 7 added the drills in `test/phase4-token-rejection.e2e-spec.ts`,
  `test/phase4-sensitive-data.e2e-spec.ts`, and
  `test/phase4-rate-limit-defaults.e2e-spec.ts` rather than production
  changes.)
- **Minor (fixed):** ADR 0001 stale public-route list and missing
  refresh re-read note — corrected.
- **Minor (open, recorded):** Argon2 measured median (31.9 ms) is below
  the curriculum's ~100–300 ms target band on this host; parameters are
  the documented OWASP baseline and were left unchanged.
- **Minor (open, pre-existing):** `process.env` read in the TypeORM CLI
  data-source file (outside centralized config by design for the CLI).

## Remaining for sign-off

- Learner viva on V4.1–V4.12 (`docs/phase4-viva-study-guide.md`) — not
  yet taken; this document does not claim it.
- Hosted CI confirmation for the Checkpoint 7 branch (not checked here).
- Phase 3 remains not formally signed off (progression was explicitly
  authorized; that is not a Phase 3 sign-off).
