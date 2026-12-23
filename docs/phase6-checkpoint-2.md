# Phase 6 — Checkpoint 2: CacheService and project statistics

Status: **implemented and locally tested. Not demonstrated, not signed off.**
No cache invalidation, single-flight, TTL jitter, comprehensive Redis
failure handling, BullMQ, workers, or Redis-backed rate limiting — those are
Checkpoint 3+. Statistics may therefore be stale for up to
`CACHE_TTL_SECONDS` after task/project mutations in this checkpoint.

## Objective

Introduce a reusable Redis-backed cache abstraction and prove it on a real
expensive read: aggregate task counts per project, computed by PostgreSQL,
served cache-aside with tenant isolation and an `X-Cache` header.

## Architecture

### CacheModule / CacheService (`src/cache/`)

- `CacheModule` imports the Checkpoint 1 `RedisModule` and exports only
  `CacheService`. It consumes the existing `CACHE_REDIS_CLIENT` token — no
  second Redis connection is created.
- `CacheService.getOrSet(key, ttlSeconds, loader)`:
  1. Validates the key (non-empty) and TTL (positive integer, else
     `RangeError` before any Redis or loader call).
  2. `GET` the key. A parseable hit returns `{ value, status: 'HIT' }`
     without running the loader. A corrupted entry is treated as a miss
     and overwritten.
  3. On a miss it runs the loader, stores `JSON.stringify(value)` with
     `SET ... EX ttlSeconds`, and returns `{ value, status: 'MISS' }`.
     `undefined` (or otherwise unserialisable) loader results are returned
     but never stored.
  4. If the read itself throws, the loader value is returned best-effort
     (a write is still attempted) with status `'BYPASS'`. This is the
     minimal interface-complete fallback; timeout-based fail-open,
     single-flight, jitter, and stampede protection are Checkpoint 3.
- `CacheService.del(...keys)` deletes one or many keys (no-op with none).
  Invalidation callers arrive in Checkpoint 3; nothing calls it yet except
  tests.

### CacheKeys (`src/cache/cache-keys.ts`)

Single builder for this resource — keys are never assembled ad hoc:

```text
project-stats:v1:{orgId}:{projectId}
```

The organisation id is always a segment. This is defence in depth, not the
authorisation mechanism (see below).

### Project statistics

`GET /api/v1/projects/:projectId/stats` (existing versioning/routing;
`ParseUUIDPipe` v4 on the id; authenticated, org taken from the verified
token via `@CurrentUser()`, never from headers/body/query). Response body
is the bare statistics object; the cache status travels in the `X-Cache`
header, set by the controller from the `CacheService` result (never
hardcoded):

```json
{ "totalTasks": 5, "todo": 2, "inProgress": 1, "inReview": 1, "done": 1 }
```

Status mapping follows the existing `TASK_STATUSES` enum — no new statuses
are invented: `TODO → todo`, `IN_PROGRESS → inProgress`,
`IN_REVIEW → inReview`, `DONE → done`.

## Request flow

```text
ProjectsController.fetchProjectStatistics        (sets X-Cache header)
  └─ ProjectsService.fetchProjectStatistics(orgId, projectId)
       ├─ 1. projectsRepository.findById(orgId, projectId)
       │     └─ null → NotFoundAppException (404) — cache never consulted
       ├─ 2. CacheService.getOrSet(CacheKeys.projectStatistics(orgId, projectId),
       │        CACHE_TTL_SECONDS from ConfigService, loader)
       │     ├─ HIT  → cached JSON, loader skipped
       │     └─ MISS → loader()
       │         └─ 3. tasksRepository.getProjectStatistics(orgId, projectId)
       │              └─ PostgresTasksRepository: COUNT(*) FILTER (WHERE status = …)
       │                 scoped by organization_id + project_id, CAST AS int
       │     └─ BYPASS → loader result when Redis reads fail
       └─ 4. toProjectStatisticsResponse(value) → DTO; status → X-Cache
```

## Tenant isolation

Authorisation is verified in the database **before** the cache is touched,
on every request:

1. The org id comes only from the verified access-token claims.
2. `ProjectsRepository.findById(orgId, projectId)` is the existing
   org-scoped lookup; a project in another organisation returns `null` and
   the existing `404 Project not found` behaviour — indistinguishable from
   a missing project, with no cache read, loader run, or `X-Cache` header.
3. The aggregate query itself also carries both `organization_id` and
   `project_id` predicates, so even a (hypothetical) wrong-tenant loader
   call could only ever count the caller's own rows.
4. The cache key embeds the org id as a second, independent barrier.

Cost: one indexed primary-key read per request, including cache hits. That
is the deliberate trade for "a hit never bypasses authorisation".

## Database aggregation

`TasksRepository.getProjectStatistics` (new abstract method; PostgreSQL and
in-memory implementations) runs one conditional-aggregation query:

```sql
SELECT CAST(COUNT(*) AS int) AS "totalTasks",
       CAST(COUNT(*) FILTER (WHERE status = 'TODO') AS int) AS "todo",
       …
FROM tasks
WHERE organization_id = $1 AND project_id = $2
```

Status values are bound parameters from `TASK_STATUSES`. The `CAST AS int`
plus defensive `Number(...)` conversion neutralise PostgreSQL's int8-as-
string aggregates. Zero matching rows still yield one all-zero row, so
empty projects need no special case. Task rows are never loaded or counted
in application memory (the in-memory repository is a test double and counts
its own stored fixtures, as it does for every other query).

## Files changed

Created:

- `src/cache/cache.service.ts`, `src/cache/cache-keys.ts`,
  `src/cache/cache.module.ts`
- `src/cache/cache.service.spec.ts`, `src/cache/cache-keys.spec.ts`
- `src/projects/dto/project-statistics-response.dto.ts`
- `test/phase6-project-statistics.e2e-spec.ts`
- `test/project-statistics.integration.spec.ts` (opt-in, PostgreSQL-gated)
- `test/support/fake-cache-redis.ts` (EventEmitter-based fake honouring TTL)
- `docs/phase6-checkpoint-2.md`, `docs/http/phase6.http`

Modified:

- `src/tasks/tasks.types.ts` — `ProjectStatistics` domain type
- `src/tasks/Repositories/tasks.repository.ts` — new abstract method
- `src/tasks/Repositories/tasks.repository.postgres.ts` — FILTER aggregate
- `src/tasks/Repositories/tasks.repository.memory.ts` — test-double counts
- `src/projects/projects.service.ts` — `fetchProjectStatistics` (ownership
  check → cache-aside → mapper), new `TasksRepository`/`CacheService`/
  `ConfigService` dependencies
- `src/projects/projects.controller.ts` — `GET :id/stats`, `X-Cache` header
- `src/projects/projects.mapper.ts` — `toProjectStatisticsResponse`
- `src/projects/projects.module.ts` — imports `CacheModule`, `TasksRepositoryModule`
- `src/projects/projects.service.spec.ts` — new constructor deps + statistics tests
- `test/test-app.ts` — fast suites override `CACHE_REDIS_CLIENT` with the fake
- `docs/PROGRESS.md`, `README.md`

No new dependencies. No schema changes. No existing endpoint behaviour
changes.

## Verification (actually run, 2026-12-23)

- `npm run type-check`, `npm run lint`, `npm run format:check`,
  `npm run build` — pass
- `npm test` — pass: 41 files passed, 8 skipped; **352 tests passed**,
  56 skipped (includes CacheService hit/miss/TTL/generic/BYPASS/invalid-TTL/
  undefined cases, CacheKeys shapes, and ProjectsService statistics tests
  proving ownership-before-cache and cross-tenant 404 without a cache read)
- `npm run test:e2e` — pass: 13 files passed, 1 skipped; **78 tests passed**
  (includes `phase6-project-statistics.e2e-spec.ts`: zero counts, per-status
  counts, MISS→HIT with the stored key verified, cross-tenant 404 with a
  warm cache, missing project 404)
- Opt-in PostgreSQL integration
  (`DATABASE_TEST_URL=…/taskflow_test`, serial) — **3 passed**: aggregate
  counts, all-zero empty project, and org+project scoping (foreign org sees
  zeros for the same project id)

Fast suites never touch a real Redis: `test/test-app.ts` overrides
`CACHE_REDIS_CLIENT` with `FakeCacheRedisClient`. The PostgreSQL aggregate
is the only part verified against a live database, via the opt-in suite.

## Known limitations / outstanding

- **Statistics can be stale** until TTL expiry after task/project mutations
  — invalidation is Checkpoint 3 scope, by design.
- **BYPASS is minimal**: a Redis read failure falls back to the loader, but
  there is no timeout budget, circuit breaking, single-flight, or jitter
  yet (Checkpoint 3). With Redis down, `get` can take up to the client's
  configured connect/retry bounds before BYPASS engages.
- Concurrent misses for the same key all run the loader (no stampede
  protection yet).
- The ownership pre-check costs one indexed read even on hits (deliberate;
  see Tenant isolation).
- No Phase 6 acceptance criterion is claimed demonstrated by this document;
  Checkpoint 3+ behaviours (invalidation, stampede, Redis-down drill) remain
  entirely outstanding.
