# Phase 6 — Checkpoint 1: Redis infrastructure and configuration

Status: **implemented and tested locally. Not demonstrated, not signed off.**
No caching, BullMQ, domain events, statistics endpoint, or Redis-backed
rate limiting is implemented in this checkpoint; those are later Phase 6
checkpoints. The existing in-memory `@nestjs/throttler` rate limiter is
unchanged.

## Objective

Establish Redis as properly configured application infrastructure: two
separate instances in Docker Compose, validated environment configuration,
and Nest-managed `ioredis` clients with bounded timeouts and clean shutdown
— without any feature behaviour depending on Redis yet.

## Architecture

### Two instances, because eviction policy is per-instance

A Redis server has one `maxmemory-policy` for the whole instance. Separate
logical databases (e.g. DB 0 and DB 1) on one server share that policy, so
one instance cannot serve both workloads:

| Service       | Host port | Image           | `maxmemory-policy` | Persistence                                   |
| ------------- | --------- | --------------- | ------------------ | --------------------------------------------- |
| `redis-cache` | 6379      | `redis:7.4-alpine` | `allkeys-lru`   | None (see below)                              |
| `redis-queue` | 6380      | `redis:7.4-alpine` | `noeviction`    | Append-only file on `taskflow-redis-queue-data` volume |

- **Cache (`allkeys-lru`)**: under memory pressure Redis evicts the
  least-recently-used entries. Cache entries are disposable — they can
  always be rebuilt from PostgreSQL — so eviction is the correct behaviour.
  Because data is disposable, the cache instance deliberately has **no
  volume and no append-only log**: losing it on restart costs only a cold
  cache.
- **Queue (`noeviction`)**: a queued job represents promised asynchronous
  work (later: notifications). Silently evicting it would lose that work
  with no trace. With `noeviction`, Redis instead rejects writes when full,
  turning silent data loss into a visible, handleable error. The append-only
  log plus named volume make queued jobs survive container restarts.

Both services have distinct `container_name` values (`taskflow-redis-cache`,
`taskflow-redis-queue`), publish distinct host ports (6379/6380), talk over
the internal Compose network, and carry `redis-cli ping` healthchecks
(5s interval/timeout, 10 retries, 5s start period). No authentication is
configured: nothing in the existing project exposes Redis beyond local
development, and no credentials are invented or hardcoded.

### Nest module (`src/redis/`)

- `redis.constants.ts` — explicit injection tokens `CACHE_REDIS_CLIENT` and
  `QUEUE_REDIS_CLIENT`.
- `redis.types.ts` — `CacheRedisClient` / `QueueRedisClient` aliases for the
  ioredis instance type, so the two roles read distinctly at call sites.
- `redis.module.ts` — provider factories that read the validated URLs from
  `ConfigService` (`REDIS_URL`, `QUEUE_REDIS_URL`), plus
  `RedisLifecycleService`.

Boundary rule (curriculum C6.1): `RedisModule` is the only place that creates
clients. It exports only the two tokens so a future `CacheModule` /
`QueuesModule` can import the module; no current feature service injects
them, and there are no module-level singletons. `AppModule` imports
`RedisModule` once.

## Environment variables

Extended in the existing `src/config/env.validation.ts` (no second
validation system), following the established `DATABASE_URL` pattern:

| Variable              | Required | Rule                                   | Default |
| --------------------- | -------- | -------------------------------------- | ------- |
| `REDIS_URL`           | Yes      | `redis://` or `rediss://` with a hostname | —     |
| `QUEUE_REDIS_URL`     | Yes      | `redis://` or `rediss://` with a hostname | —     |
| `CACHE_TTL_SECONDS`   | No       | Integer ≥ 1                            | 60      |
| `QUEUE_ATTEMPTS`      | No       | Integer ≥ 1                            | 5       |
| `QUEUE_BACKOFF_MS`    | No       | Integer ≥ 1                            | 2000    |

Both URLs are added to the redaction list, so validation errors never echo
them (they may contain credentials). `.env.example` documents all five with
local-development URLs matching the Compose host ports. **Existing local
`.env` files must add `REDIS_URL` and `QUEUE_REDIS_URL`** — startup now fails
fast without them (verified: exit code 1 with redacted messages).

## Connection lifecycle, timeouts, and failure behaviour

Verified against the installed `ioredis@5.11.1` type declarations
(`RedisOptions`): `lazyConnect`, `connectTimeout`, `commandTimeout`,
`maxRetriesPerRequest`, and `retryStrategy` all exist; no option is assumed.

- **`lazyConnect: true`** — constructing a client opens no socket. The
  connection is established on the first command, so application startup
  never blocks on Redis availability and unrelated functionality does not
  depend on Redis being up. This is the foundation for the future cache's
  fail-open behaviour.
- **`connectTimeout: 5000` / `commandTimeout: 5000`** — no connection
  attempt or command can hang indefinitely.
- **`maxRetriesPerRequest: 3`** — commands queued during an outage fail
  after a bounded number of attempts instead of waiting forever. (`null`
  would wait forever; that belongs to a future blocking BullMQ worker
  connection, created in that checkpoint, not to these shared clients.)
- **`retryStrategy`** — at most 5 reconnection attempts with backoff capped
  at 2s, after which the client stops retrying.
- **`connectionName`** (`taskflow-cache` / `taskflow-queue`) makes
  connections identifiable in `CLIENT LIST` output without logging URLs.

`RedisLifecycleService` attaches error handlers to both clients. Handlers
log only the connection role and the error code/name (e.g. `ECONNREFUSED`) —
never the URL or its credentials. On module destroy it closes both clients:
connected clients are `quit()` gracefully (falling back to `disconnect()`
if `quit` fails), while never-connected lazy clients are disconnected
directly (quitting one would trigger a pointless connection attempt).
`AppModule` bootstrap already enables Nest shutdown hooks, so this runs on
SIGINT/SIGTERM and when tests close the module.

Import note: the client is imported as `{ Redis }` from `ioredis`. The
default-import form type-checks as a namespace under this project's
`nodenext` ESM settings (`TS2709`); the named import was verified in plain
Node ESM runtime as well as by `tsc`.

## Files changed

Created:

- `src/redis/redis.constants.ts`
- `src/redis/redis.types.ts`
- `src/redis/redis.module.ts`
- `src/redis/redis.module.spec.ts`
- `test/redis.integration.spec.ts` (opt-in; skipped without both test URLs)
- `docs/phase6-checkpoint-1.md` (this file)

Modified:

- `compose.yaml` — two Redis services, healthchecks, queue volume
- `src/config/env.validation.ts` — five new variables, Redis URL validation, redaction
- `src/config/env.validation.spec.ts` — Phase 6 env cases
- `src/app.module.ts` — imports `RedisModule`
- `test/setup-env.ts` — lazy-client placeholder URLs for fast tests
- `.env.example` — Redis variables with comments
- `README.md` — "Local Redis (Phase 6)" section
- `docs/PROGRESS.md` — checkpoint record

Dependency added: `ioredis@5.11.1` (production). Nothing else; no BullMQ.

## Verification (actually run, 2026-12-23)

- `npm run type-check` — pass
- `npm run lint` — pass
- `npm run format:check` — pass (changed files formatted with Prettier first)
- `npm test` — pass: 39 files passed, 7 skipped; 332 tests passed, 53 skipped
- `npm run test:e2e` — pass: 12 files passed, 1 skipped; 74 tests passed, 18 skipped
- `npm run build` — pass
- `docker compose config` — lists `postgres`, `redis-cache`, `redis-queue`
- `docker compose up -d redis-cache redis-queue` — both reached `healthy`
- `CONFIG GET maxmemory-policy` — cache: `allkeys-lru`; queue: `noeviction`
- Opt-in integration test with both test URLs set — 1 passed (PING → `PONG`
  on both, both policies read back through the Nest providers, both clients
  reach `end` after module close)
- Compiled boot drill (`node dist/main.js`, `PORT=3100`) — Nest started and
  served HTTP; a request to the nonexistent `/api/v1/health` route returned
  the app's own 404 envelope (health endpoints are Phase 7 scope)
- Missing-`REDIS_URL` boot drill — process exited 1 with redacted
  configuration errors before listening

## Known limitations / outstanding

- Local `.env` files need the two new required URLs (see above); `.env` is
  git-ignored and was not modified.
- The cache instance sets no `maxmemory` ceiling; `allkeys-lru` only engages
  once a limit is configured or memory pressure applies. Choosing a cache
  memory budget belongs with the caching checkpoint.
- After the bounded retry budget is exhausted the client stops reconnecting
  until it is used again/restarted; reconnect supervision, if needed, is a
  concern for the cache/queue checkpoints that first issue commands.
- No Phase 6 acceptance criterion is claimed demonstrated by this
  checkpoint; infrastructure behaviour is evidenced by the tests and drills
  above only.
- A pre-existing unrelated observation: the host Node is v26 while `.nvmrc`
  pins 24.14.0. All checks above passed on the host Node; left unchanged.
