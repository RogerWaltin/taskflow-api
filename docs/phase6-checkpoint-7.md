# Phase 6 — Checkpoint 7: Redis-backed distributed rate limiting

Branch: `phase-6/checkpoints-3-6-7-remaining` (local only, unpushed).
Status: **implemented and locally tested. Not demonstrated, not signed off.**

## Design

`RedisThrottlerStorage` implements `@nestjs/throttler` v6's
`ThrottlerStorage` (`increment(key, ttlMs, limit, blockDurationMs, name)`)
with one atomic Lua script on the **cache** Redis instance:

- Keys `throttle:{throttlerName}:{key}` (counter) and
  `throttle-block:{throttlerName}:{key}` (block marker) — namespaced away
  from both cache entries and BullMQ queue keys, and on the disposable
  instance by design (counters rebuild within a window).
- Blocked trackers return frozen counts without incrementing; otherwise
  INCR anchors the window on first hit (PEXPIRE), and exceeding `limit`
  sets the block key for `blockDuration`.
- Record times are converted ms→s (`ceil`), matching the built-in
  in-memory service that the guard's `Retry-After`/headers expect
  (verified against the installed package; a first cut returning ms made
  `Retry-After: 60000` and failed the existing E2E — fixed and covered).

`ThrottlerModule.forRootAsync` now uses the object form
`{ throttlers: [...], storage }`, importing `RedisModule` for the cache
client token. Limits, window, guard order, and route throttling scope are
unchanged (register/login/refresh only).

**Failure behaviour: fail-closed.** If Redis is unreachable, `increment`
rejects after the client's bounded retry budget and throttled (auth)
routes error rather than silently allowing unlimited attempts. Non-
throttled routes never touch the storage. This trade-off is deliberate
and documented here; fail-open would require an explicit product decision.

## Verification (actually run, 2026-12-29)

- Adapter unit spec: window counting, block-at-limit + frozen counts,
  two storage instances over one shared fake Redis proving cross-instance
  visibility, tracker/throttler key separation, fail-closed rejection.
- Existing fast E2E (`phase4-rate-limit*`) passes unchanged through the
  fake-backed adapter (the fake cache client mirrors the Lua semantics).
- Multi-instance drill (`test/rate-limit-distributed.integration.spec.ts`,
  opt-in `REDIS_INTEGRATION_TEST_URL`): **two real Nest applications**
  sharing one Redis — instance A consumes the allowance of 3 on
  `POST /auth/login`, instance B's first request is already 429 with
  `Retry-After`, and A stays blocked. Repeatable locally with:

  ```bash
  docker compose up -d redis-cache
  $env:REDIS_INTEGRATION_TEST_URL='redis://localhost:6379'
  npm test -- test/rate-limit-distributed.integration.spec.ts
  ```

## Limitations

Counters on cache Redis can be evicted under memory pressure
(`allkeys-lru`), briefly resetting allowances — accepted for auth-route
limiting and preferable to mixing rate-limit keys into the queue Redis
keyspace. There is no sliding window; fixed-window semantics match the
previous in-memory behaviour exactly.
