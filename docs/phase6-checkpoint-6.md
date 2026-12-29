# Phase 6 — Checkpoint 6: BullMQ workers and notification idempotency

Branch: `phase-6/checkpoints-3-6-7-remaining` (local only, unpushed).
Status: **implemented and locally tested. Not demonstrated, not signed off.**

## Worker connection

The worker gets its **own** Redis connection from `QUEUE_REDIS_URL` with
`maxRetriesPerRequest: null` (BullMQ requirement for blocking commands),
distinct from the bounded producer client (Checkpoint 5), which is
unchanged. Registration is a provider factory (`NOTIFICATIONS_WORKER`)
injecting `ConfigService` + the processor, so fast tests override the
token and never construct a real worker; `NotificationsWorkerLifecycle`
attaches completed/failed/error logging and closes the worker gracefully
on shutdown.

## Processor behaviour (`NotificationsProcessor.handle`)

1. Validate payload shape/`occurredAt`; malformed → `UnrecoverableError`
   (BullMQ stops retrying — a poison job, retained in the failed set).
2. Resolve task via org-scoped `TasksRepository.findById(orgId, taskId)`;
   missing → `UnrecoverableError`, nothing sent, no log row.
3. Resolve recipient via org-scoped `UsersRepository.findById`; missing or
   inactive → `UnrecoverableError`.
4. Claim delivery in the idempotency log (below). `already-sent` → return
   without sending. Live claim conflict → ordinary error → BullMQ retry.
5. `EmailSender.send(...)` (fake in this repository); on failure mark the
   log `failed` and rethrow (BullMQ retries with the producer's
   attempts/backoff); on success mark `sent`.

Retry ownership stays with BullMQ — the processor has no retry loops.

## Idempotency log (PostgreSQL, forward-only migration `1797500000000`)

`notification_logs` holds one row per logical notification:
`(organization_id, idempotency_key)` unique, status
`processing|sent|failed`, `sent_at`, timestamps. The idempotency key is
`task-assigned:{orgId}:{taskId}:{assigneeId}:{occurredAt}` — stable across
redelivery of the same job, distinct for a later re-assignment.
`task_id`/`recipient_user_id` intentionally have no FKs so the log
survives resource deletion.

Claim algorithm (`PostgresNotificationLogsRepository`, mirrored by the
in-memory double): atomic `INSERT … ON CONFLICT DO NOTHING` wins the
claim; losers re-read — `sent` → duplicate suppressed; `failed` or
`processing` stale >30s (crashed worker) → guarded UPDATE reclaim;
live `processing` → conflict error for BullMQ to retry later. A failure
never marks `sent`; only a successful send does.

Documented window: crash between a successful send and `markSent` leaves
the row `processing`; after the stale window a retry reclaims and
re-sends. With a real provider this closes by passing `idempotencyKey`
through as the provider's dedup key (`EmailMessage.idempotencyKey` is
already carried); with the fake sender it is an accepted, recorded
limitation.

## Email sender

`EmailSender` abstract boundary + `FakeEmailSender` (records attempts and
deliveries, can fail the next N sends). No real email is ever sent; the
processor logs ids only, never addresses or content.

## Incidental refactor

`UsersRepositoryModule` was extracted from `UsersModule` (mirroring
`TasksRepositoryModule`) so the processor can depend on the repository
without dragging `AuthModule`/`DataSource` into standalone contexts.
`UsersModule` re-exports it; behaviour unchanged.

## Verification (actually run, 2026-12-29)

- Processor unit spec (11 tests): success + sent state, duplicate
  suppression, concurrent-single-delivery, failure→failed→retry→sent,
  missing task/recipient/inactive, cross-tenant payload, malformed
  payloads as unrecoverable.
- PostgreSQL integration (`test/notification-logs.integration.spec.ts`,
  opt-in, serial): sent survives repository-instance restart, concurrent
  processors deliver once, failed→retry, stale-processing reclaim,
  tenant-scoped keys.
- Real-Redis worker integration
  (`test/notifications-worker.integration.spec.ts`, opt-in): event →
  producer → queue → worker → fake sender → log `sent`; duplicate event
  completes a second job without a second email; clean shutdown.
- Full suites: see final report.

## Audit fixes (2026-12-29)

Independent audit findings addressed after the original verification:

- **Creation-time assignment notifies.** `TasksService` now also emits
  `task.assigned` when a task is created (single or bulk) with a non-null
  assignee, `assignedById` = creator. Previously only PATCH re-assignment
  notified (verified manually: creation produced no log row).
- **Stale-assignee suppression.** The processor now checks
  `task.assigneeId === payload.assigneeId` after lookup; a mismatch
  (reassigned/unassigned since enqueue) is logged and dropped as
  unrecoverable instead of notifying the old assignee.
- **Bounded job retention.** Producer sets `removeOnComplete: {count: 1000}`
  and `removeOnFail: {count: 5000}` so the noeviction queue Redis does not
  accumulate history without limit.
- **Independent worker process.** `src/worker-main.ts` +
  `npm run start:worker` boots the module graph as a Nest application
  context (no HTTP listener); verified standalone: it consumed a job
  enqueued directly into Redis and failed it correctly (missing task).
  Worker close is additionally bounded by a 10s timeout with warn-logging.
- **Hardening:** CR/LF stripped from task titles used in email
  subject/body; `markSent`/`markFailed` only transition from `processing`;
  entity `sent_at` precision aligned to the migration (`timestamptz(3)`).
- **Retry evidence:** `test/notifications-worker-retry.integration.spec.ts`
  proves a real Worker retries a failing send to exhaustion (3 attempts
  with test backoff) and retains the job in the failed set with the log
  marked `failed`.

## Limitations

Jobs that exhaust attempts remain in BullMQ's failed set (inspectable
operationally; no dead-letter automation yet). The worker runs in-process
with the API by default, or standalone via `npm run start:worker` after
`npm run build` (separate connection/lifecycle either way).
