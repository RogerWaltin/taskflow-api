# Phase 6 — Checkpoint 3: Cache resilience

Branch: `phase-6/checkpoints-3-6-7-remaining` (local only, unpushed).
Status: **implemented and locally tested. Not demonstrated, not signed off.**

## TTL jitter

`jitteredTtlSeconds(base, randomSource)` spreads expiries: the effective
TTL lies in `[base, base + ceil(base × 0.2]` — only ever extending, never
shortening below the configured base, so `CACHE_TTL_SECONDS` remains the
minimum freshness bound while entries written together no longer expire
together. The random source is injected via the optional
`CACHE_RANDOM_SOURCE` token (default `Math.random`), clamped to `[0, 1)`
so a faulty source cannot escape the bounds; tests inject constants/seeded
sequences for determinism (0 → base, 0.5 → base+10% of range step, 1 → max).

## Single-flight stampede protection

`CacheService` keeps a process-local `Map<key, Promise>` of in-flight
loader executions. Concurrent misses for the same key await the same
promise — one loader run, one cache write — while different keys proceed
independently (no global lock). The entry is removed in a `finally`
(identity-checked) on success *and* failure, so a rejected loader never
poisons later calls. Scope limit, deliberate: coordination is
process-local, so N instances can still run up to N concurrent
computations for one key; cross-process locking was not required.

## Fail-open behaviour

- Read failure → warn-logged `{cacheKey, operation, errorName, errorMessage}`
  (no credentials, no values), loader value served as `BYPASS`.
- Write failure → warn-logged the same way, loader value still returned.
- Each Redis command stays bounded by the Checkpoint 1 client
  (`commandTimeout`/`connectTimeout` 5s, `maxRetriesPerRequest: 3`,
  ≤5 reconnect attempts) — a dead Redis degrades to database reads in
  bounded time, never hangs, never fails the request.
- Recovery: the lazy client reconnects on subsequent commands; the first
  successful read after an outage behaves as a normal HIT/MISS (proven by
  unit test with a flaky fake and by the dead-port → live-Redis pair in
  the integration suite).

## Verification (actually run, 2026-12-29)

- Unit spec (`cache.service.spec.ts`, 23 tests): jitter bounds/exact
  values, 5-way concurrent miss sharing one loader, different keys not
  blocking (key-b completes while key-a still in flight), cleanup after
  failure and after success, read/write failure warn-logging, recovery to
  HIT, plus all Checkpoint 2 behaviour.
- Opt-in real-Redis integration (`test/cache-resilience.integration.spec.ts`,
  `REDIS_INTEGRATION_TEST_URL`): MISS→HIT, observed TTL within [60, 72],
  delete→MISS (invalidation regression), 10-way concurrent burst sharing
  one loader, and BYPASS against a dead port with bounded duration.
- Full suites: see the final report for exact counts.

## Audit fix (2026-12-29): invalidation during a flight

Independent audit found that a `del()` landing while a loader flight was
running could be overwritten when the flight stored its (pre-invalidation)
result. `CacheService` now keeps a per-key invalidation epoch bumped by
`del()`; a flight stores only if the epoch is unchanged since it started
(waiting callers still receive the loaded value). Covered by a unit test
with a deferred loader.

## Limitations

Single-flight is per-process (documented above); `del()` failures still
propagate to the listener that catches and logs them (Checkpoint 4) —
fail-open applies to the read path (`getOrSet`) by design.
