# Phase 6 — Checkpoint 5: BullMQ and job producers

Branch: `phase-6/checkpoint-5-bullmq-job-producers` (local only, not pushed).
Status: **implemented and locally tested. Not demonstrated, not signed off.**
No worker/processor, fake email sender, notification idempotency log, or
Redis-backed rate limiting — those belong to later checkpoints. Checkpoint 3
resilience work (stampede, jitter, comprehensive fail-open) also remains
outstanding and is not claimed complete.

## BullMQ concepts (the learning part)

- **Queue vs job.** A *queue* (`notifications`) is a named, Redis-backed
  list where work waits. A *job* (`task-assigned`, one object with a
  payload) is a single unit of work placed on that list. Many jobs can
  wait in one queue; each job is processed once per attempt.
- **Producer vs worker.** A *producer* calls `queue.add(...)` to place a
  job. A *worker* (later checkpoint) continuously takes jobs off the queue
  and executes them, then marks them completed/failed. Producers and
  workers run independently — often in different processes — which is why
  the queue sits in Redis between them.
- **BullMQ ↔ Redis.** BullMQ stores queues, waiting/delayed jobs, locks,
  and results as Redis data structures (lists/sorted sets/hashes under keys
  like `bull:notifications:*`). Redis is therefore the durable hand-off
  point: a job survives the producer process exiting, and any worker
  process can pick it up. This is also why queue Redis uses `noeviction`
  (Checkpoint 1): evicting a job would silently lose promised work.
- **What `queue.add()` does.** It serialises `{ name, data, opts }` and
  writes it into Redis (subject to the job id, attempts, and backoff
  options), then returns the job handle immediately. It does **not** run
  your code — execution is deferred until a worker processes it. If Redis
  is unreachable, `add` rejects after the client's bounded retry budget;
  our producer catches that (below).
- **Attempts & backoff.** `attempts` is how many times a worker may try a
  failing job; `backoff: { type: 'exponential', delay }` spaces retries
  with growing waits (delay, 2×delay, 4×, …). Both come from the already
  validated `QUEUE_ATTEMPTS` (default 5) and `QUEUE_BACKOFF_MS` (default
  2000) configuration.
- **Job names & payloads.** The job name (`task-assigned`) says *what to
  do*; the payload says *for whom/what* — ids and minimal facts only
  (`orgId`, `taskId`, `assigneeId`, `assignedById`, `requestId`,
  `occurredAt`). No titles, emails, or tokens travel in jobs.

## What was implemented

- Dependency: `bullmq@6.9.5` (only new dependency; requires `ioredis >= 5`,
  satisfied by the existing 5.11). The `@nestjs/bullmq` wrapper was
  deliberately **not** used: its `registerQueue` accepts only connection
  *options*, which would create a second Redis connection and bypass the
  Checkpoint 1 queue client. BullMQ's `ConnectionOptions` includes an
  ioredis instance, so a provider factory can register the queue directly
  with NestJS — same DI outcome, no duplicated infrastructure.
- `NotificationsModule` (new, `src/notifications/`):
  - `NOTIFICATIONS_QUEUE` provider factory builds
    `new Queue('notifications', { connection })` from the existing
    `QUEUE_REDIS_CLIENT` token (`QUEUE_REDIS_URL`), exported for future
    processor modules/tests; feature services never inject it.
  - `NotificationsQueueLifecycle` closes the queue handle on module
    destroy; the shared ioredis connection remains owned by Checkpoint 1's
    `RedisLifecycleService` (close failures tolerated for that reason).
- `NotificationsProducer`: an `@OnEvent('task.assigned')` listener (the
  Checkpoint 4 pattern) mapping the event to
  `queue.add('task-assigned', payload, { attempts, backoff })` with config
  read via `ConfigService.getOrThrow`. Services were not touched — they
  already publish `task.assigned` post-commit, and only the notification
  producer translates that fact into durable queue work.
- Failure handling: enqueue errors are caught and warn-logged
  (`{ event, orgId, taskId, errorName, errorMessage }` — ids only). The
  originating assignment already committed, so Redis trouble degrades
  notification delivery instead of failing the HTTP operation. The known
  gap (accepted this checkpoint): a lost enqueue loses that notification;
  a transactional outbox is a later concern.
- Recorded caveat for the worker checkpoint: BullMQ workers need blocking
  connections with `maxRetriesPerRequest: null`. The shared Checkpoint 1
  producer client is tuned the opposite way (bounded retries/timeouts), so
  the future worker must create its own blocking connection from
  `QUEUE_REDIS_URL` instead of reusing the producer client.

## Files changed

Created:

- `src/notifications/notifications.constants.ts` (queue/job names, token)
- `src/notifications/notifications.types.ts` (`TaskAssignedJobPayload`)
- `src/notifications/notifications.producer.ts`
- `src/notifications/notifications.module.ts`
- `src/notifications/notifications.producer.spec.ts`
- `test/support/fake-notifications-queue.ts`
- `test/notifications-queue.integration.spec.ts` (opt-in, real Redis)
- `docs/phase6-checkpoint-5.md`

Modified:

- `src/app.module.ts` — imports `NotificationsModule`
- `test/test-app.ts` — fast suites override `NOTIFICATIONS_QUEUE` with the fake
- `package.json` / `package-lock.json` — `bullmq` dependency
- `README.md`, `docs/PROGRESS.md`

No config changes were needed: `QUEUE_REDIS_URL`, `QUEUE_ATTEMPTS`, and
`QUEUE_BACKOFF_MS` were validated in Checkpoint 1.

## Verification (actually run, 2026-12-29)

- `npm run type-check`, `npm run lint`, `npm run format:check`,
  `npm run build` — pass
- `npm test` — pass: 43 files passed, 9 skipped; **378 tests passed**,
  57 skipped (includes producer payload/options mapping, config-driven
  attempts/backoff, and enqueue-failure isolation)
- `npm run test:e2e` — pass: 13 files passed, 1 skipped; **78 tests passed**
  (no behaviour change; fast suites use the fake queue, never real Redis)
- Opt-in real-Redis integration
  (`QUEUE_REDIS_INTEGRATION_TEST_URL=redis://localhost:6380` against the
  Compose `redis-queue` service) — **1 passed**: emitting `task.assigned`
  through the Nest app produced exactly one job in Redis with the expected
  name, payload, attempts (5), and exponential backoff (2000); the queue
  was obliterated afterwards. (Wiring note discovered here:
  `@OnEvent` subscriptions register at `app.init()`, not at
  `compile()` time — the test boots a real Nest application.)

## Known limitations / outstanding

- Jobs accumulate in the `notifications` queue unconsumed until the worker
  checkpoint lands; nothing processes or dead-letters them yet.
- No idempotency: a redelivered/duplicated event enqueues a duplicate job.
  Job ids and the notification log belong to the idempotency checkpoint.
- Shared producer connection tuning (bounded retries) is wrong for
  blocking worker connections — see the module caveat above.
- Checkpoint 3 remains outstanding (stampede protection, TTL jitter,
  comprehensive Redis fail-open/timeouts); Phase 6 is not complete and no
  acceptance criterion is claimed demonstrated.
