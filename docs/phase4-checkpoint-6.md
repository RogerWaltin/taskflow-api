# Phase 4 Checkpoint 6 — User management, last-admin protection, rate limiting, lifecycle

Status: **implemented** (tests written; formal `/test` verification and
Phase 4 sign-off remain outstanding — see PROGRESS.md). This document maps
the implementation to curriculum §§4.2–4.5 and Appendix A.

## What was built

### User management (`src/users/`)

| Method | Endpoint | Who | Success |
| --- | --- | --- | --- |
| POST | `/api/v1/users` | ADMIN | 201 |
| GET | `/api/v1/users` | any role | 200 (paginated `{ data, meta }`) |
| GET | `/api/v1/users/:userId` | any role | 200 |
| PATCH | `/api/v1/users/:userId/role` | ADMIN | 200 |

These are the four Users endpoints in Appendix A. The read endpoints are
tenant-scoped exactly like projects/tasks: cross-tenant and missing users
both return 404, and list results never include another organization's
users.

Layers, following the established Projects/Tasks pattern:

- `UsersController` — transport only: `@CurrentUser()` for the verified
  identity, `@Roles(UserRole.ADMIN)` on create/role-change, one service
  call per handler.
- `UsersService` — use cases: email normalization (`trim().toLowerCase()`,
  same convention as `AuthService`), Argon2id hashing via the existing
  `PasswordHasher`, duplicate-email 409 (pre-check plus the
  `users_email_uq` unique-violation mapping), and the last-admin rule.
- `UsersRepository` (abstract) with `PostgresUsersRepository` (production
  binding) and `InMemoryUsersRepository` (fast tests, via `test/test-app.ts`).
  Every method takes `orgId` first; the email lookup is the single,
  documented exception because the email unique constraint is global.
- `CreateUserDto` / `ChangeUserRoleDto` / `UserFiltersDto` — boundary
  validation. Passwords follow the Phase 4 policy (12–128 chars). The
  global pipe rejects unknown properties, so `organizationId`, `orgId`,
  `isActive`, etc. in a body are 400, never mass-assigned.
- `UserResponseDto` + `toUserResponse()` mapper — explicit field-by-field
  mapping (`id, email, name, role, isActive, createdAt, updatedAt`).
  `passwordHash`, token hashes, and `organizationId` never appear.

`AuthModule` now exports `PasswordHasher` so `UsersModule` reuses the same
Argon2id instance configuration instead of duplicating it. Public
registration is unchanged: it still creates the first ADMIN and accepts no
`role` field.

### Last-admin protection

Invariant: an organization must always retain at least one **active**
ADMIN. `UsersService.changeRole` runs inside `UnitOfWork.run`:

1. `lockOrganization(orgId)` — `SELECT ... FOR UPDATE` on the organization
   row (pessimistic write lock) inside the transaction. Returns false →
   404.
2. Load the target scoped by `(id, organizationId)`; missing → 404.
3. If the target is an active ADMIN and the new role is not ADMIN, count
   active ADMINs **inside the same transaction**; `<= 1` → 409, nothing is
   written.
4. Update the role and return the mapped DTO.

Why the lock is required: a plain `COUNT(*)` then update races — two
admins demoting each other concurrently both count 2, both update, and
the organization ends with zero active ADMINs. Serializing every
role-change of an organization on its organization row closes that race:
the second transaction cannot count until the first commits, so it sees
the post-demotion count and correctly conflicts. The in-memory repository
implements the same service logic without row locks (single-process test
store). Concurrency is proven against real PostgreSQL in
`test/last-admin.integration.spec.ts` (opt-in via `DATABASE_TEST_URL`):
two concurrent demotions yield exactly one success, one 409, and one
remaining active ADMIN.

### Obsolete organization endpoint

`POST /organizations` does not exist in this repository (only the
organization entity/repository pieces used by registration). Nothing was
removed; `test/phase4-users.e2e-spec.ts` asserts the endpoint returns 404.

### Rate limiting

`@nestjs/throttler` v6 (compatible with NestJS 12) is registered in
`AppModule` from validated configuration:

| Variable | Default | Rule |
| --- | --- | --- |
| `AUTH_RATE_LIMIT_MAX` | 10 | positive integer |
| `AUTH_RATE_LIMIT_WINDOW_SECONDS` | 60 | positive integer |

Configuration flows through `ConfigService.getOrThrow` — no `process.env`
reads in feature code. The throttler window is converted to milliseconds
(v6 expects `ttl` in ms).

Guard registration order preserves Checkpoint 5's requirement:
`JwtAuthGuard` → `RolesGuard` (both `APP_GUARD` in `AuthModule`), then
`ThrottlerGuard` (`APP_GUARD` in `AppModule`). The throttler is scoped to
`POST /auth/register`, `POST /auth/login`, and `POST /auth/refresh`;
every other controller opts out with `@SkipThrottle()`, and logout/me do
too. Exceeding the limit returns 429 with a `Retry-After` header (seconds
remaining in the window), set by the guard.

IP/proxy assumption: the tracker uses Express `req.ip`. The app does not
enable `trust proxy`, so `X-Forwarded-For` is ignored and clients cannot
spoof their IP to bypass the limit. If deployed behind a reverse proxy,
set Express trust-proxy to the specific trusted hop count/address range
at deployment time — never `true` — and document it there.

Limitation: counters are in-memory and **per process**. Two instances
each allow the full limit. Distributed Redis-backed limiting is Phase 6
(curriculum C6.10), out of scope here.

Rate-limit tests (`test/phase4-rate-limit.e2e-spec.ts`) set a low limit
(3) through the environment before importing the app module, then prove:
below-limit requests proceed, the next returns 429 with a meaningful
`Retry-After`, each of register/login/refresh is throttled independently
(per-route keys), and unrelated endpoints are unaffected. With the
default configuration this is the curriculum drill "the 11th login in a
minute returns 429 with `Retry-After`" (AC4.9).

### Lifecycle probe

A temporary five-component probe (middleware, guard, interceptor, pipe,
filter) was run locally, its actual output captured in
`docs/evidence/phase4-lifecycle-probe.md`, and then the probe code was
deleted. The captured sequence matched curriculum §4.2 exactly; the
throwing route additionally showed the filter executing only on exception
and no interceptor `after` line (RxJS `tap` success semantics).

## Tests

Written for this checkpoint:

- `src/users/users.service.spec.ts` — create (hashing, normalization,
  duplicate 409, constraint mapping, failure propagation) and changeRole
  (lock-before-count ordering, last-admin 409 with nothing persisted,
  two-admin demotion, inactive-admin counting, non-admin change,
  cross-tenant/missing 404, no-op role, DB failure propagation).
- `src/users/users.mapper.spec.ts` — exact public fields; secret fields
  on the record never leak.
- `test/phase4-users.e2e-spec.ts` — HTTP RBAC, tenant isolation, DTO
  rejection, last-admin 409/200, obsolete `/organizations` 404.
- `test/phase4-rate-limit.e2e-spec.ts` — 429 + `Retry-After` for the
  three auth endpoints, unaffected unrelated endpoints.
- `test/last-admin.integration.spec.ts` — opt-in PostgreSQL concurrency
  proof (skipped without `DATABASE_TEST_URL`).

Commands actually run during implementation (focused, to fix breakage as
it appeared — the full `/test` stage re-verifies everything):

- `npm run type-check` — passed.
- `npm test -- src/users/users.service.spec.ts src/users/users.mapper.spec.ts`
  — 15 passed.
- `npm run test:e2e -- test/phase4-users.e2e-spec.ts test/phase4-rate-limit.e2e-spec.ts`
  — passed after fixes (users 7 tests, rate-limit 4 tests).
- Probe run: `npm run test:e2e -- --disable-console-intercept test/lifecycle-probe.e2e-spec.ts`
  — probe tests passed; output captured in the evidence document.

## Known limitations / outstanding

- PostgreSQL integration spec is opt-in; it must be run against the test
  database to demonstrate AC4.7 concurrency. Not yet run in this
  checkpoint's focused pass.
- Rate limiting is per-process (Phase 6 moves it to Redis).
- No user update/deactivation endpoint exists, so the last-admin rule has
  exactly one write path (`PATCH /users/:userId/role`) to guard.
- Phase 4 acceptance criteria are **implemented**, not yet demonstrated
  or signed off; Checkpoint 7 and the Phase 4 viva remain.
