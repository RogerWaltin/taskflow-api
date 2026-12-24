# Phase 6 — Checkpoint 4: Domain events and event listeners

Status: **implemented and locally tested. Not demonstrated, not signed off.**
No BullMQ, notification queues/processors, email sending, notification
idempotency, or Redis-backed rate limiting. Note on sequencing: this
repository contains Checkpoints 1–2 only (no Checkpoint 3 changes were
present on `main`), so this checkpoint introduces the first cache
invalidation path — via events, as specified here — rather than replacing
existing direct invalidation calls (none existed).

## Objective

Publish typed domain facts after successful writes and let listeners react
without coupling services to consumers: today the cache invalidation
listener; later checkpoints add notification listeners/processors on the
same events.

## Event infrastructure

- Dependency: `@nestjs/event-emitter@12.0.4` (peer range covers Nest 12;
  bundles `eventemitter2@6.4.9`). This is the checkpoint's one new
  dependency.
- `EventEmitterModule.forRoot({ global: true })` is registered in
  `AppModule`; services inject `EventEmitter2` directly.
- `src/events/domain-events.constants.ts` — the six event names as one
  constant object (`DomainEvents`), used at both publish and subscribe
  sites so a rename cannot desynchronise them.
- `src/events/domain-events.types.ts` — typed, `readonly` payloads plus a
  `DomainEventPayloads` name→payload map used to type the emit helper.
  Payloads carry only ids and minimal facts (never titles, tokens, or
  secrets): `orgId`, `requestId` (`string | undefined` — always present in
  HTTP flow, `undefined` outside a request context such as unit tests),
  `occurredAt` (ISO 8601 UTC), and per-event ids.

## Events and payloads

| Event | Payload (beyond shared base) | Emitted when |
|---|---|---|
| `task.created` | `taskId`, `projectId`, `createdById` | Single create commits; also once per task for bulk create after the batch commits |
| `task.updated` | `taskId`, `projectId`, `changes` | An update actually changes at least one field; `changes` reports before/after for `status`, `priority`, `assigneeId`, `dueDate` only when each changed (title/description-only updates carry an empty `changes`) |
| `task.assigned` | `taskId`, `assigneeId`, `assignedById` | In an update, the assignee changes to a non-null user; `assignedById` is the acting user's id. Emitted in addition to `task.updated`. Not emitted on creation or unassignment |
| `task.deleted` | `taskId`, `projectId` | Repository delete reports success |
| `project.archived` | `projectId` | A status patch moves a project from non-ARCHIVED to ARCHIVED (actual transition only) |
| `project.deleted` | `projectId` | The delete transaction commits |

## Emission and transaction handling

- `TasksService.createTask` / `bulkCreateTasks` run inside `UnitOfWork`;
  events are emitted **after** `unitOfWork.run(...)` resolves — i.e. after
  commit — never inside the callback. A rollback (e.g. counter update
  failing after the insert, or a bulk insert failure) publishes nothing.
- `ProjectsService.deleteProject` was restructured the same way: the
  transaction result is awaited first, `project.deleted` is emitted after,
  then the method returns.
- Non-transactional writes (`updateTask`, `deleteTask`, `updateProject`)
  emit only after the repository reports success, and never for no-ops:
  unchanged updates return early as before; unassignment emits no
  `task.assigned`; re-archiving an archived project emits nothing.
- Services know only event names and payload shapes — no listener or
  consumer knowledge, and no `CacheService` dependency was added to either
  service.
- Defence in depth for §6: each service's emit helper catches synchronous
  listener throws, logs `{ event, errorName, errorMessage }` at warn level,
  and swallows — an already-successful operation cannot fail because a
  listener did. Async listener failures are contained by the listeners
  themselves (below).

## Cache invalidation listener

`CacheInvalidationListener` (`src/cache/`, registered in `CacheModule`)
subscribes via `@OnEvent`:

- `task.created`, `task.deleted`, `project.archived`, `project.deleted`
  → delete `CacheKeys.projectStatistics(orgId, projectId)`.
- `task.updated` → delete only when `changes.status` is present (only a
  status change moves the per-status counts; priority/assignee/dueDate
  changes leave cached statistics valid).
- `task.assigned` → intentionally not subscribed (assignment does not
  affect counts).

Keys remain tenant-scoped because the org id travels in every payload and
`CacheKeys` builds the key. There were no previous direct invalidation
calls in services to remove — verified by search: `CacheService.del` had
no production callers before this checkpoint. (Statistics caching itself
plus the ownership-before-cache check from Checkpoint 2 are unchanged;
invalidation now removes the staleness window that Checkpoint 2 documented.)

Failure handling: the delete is wrapped in try/catch; failures log at warn
with `{ event, orgId, projectId, errorName, errorMessage }` — ids and event
name only, no payload content, secrets, or Redis connection details — and
are swallowed so the originating HTTP operation still succeeds. The
consequence of a failed invalidation is a stale entry until TTL expiry,
which is the documented, bounded degradation.

## Files changed

Created:

- `src/events/domain-events.constants.ts`
- `src/events/domain-events.types.ts`
- `src/cache/cache-invalidation.listener.ts`
- `src/cache/cache-invalidation.listener.spec.ts`
- `docs/phase6-checkpoint-4.md`

Modified:

- `src/app.module.ts` — `EventEmitterModule.forRoot({ global: true })`
- `src/tasks/tasks.service.ts` — post-commit emission for create/bulk/update/delete
- `src/projects/projects.service.ts` — `project.archived` on transition, `project.deleted` post-commit
- `src/cache/cache.module.ts` — registers the listener
- `src/tasks/tasks.service.spec.ts` — emission tests (payloads, no-events-on-failure/no-op, bulk, listener-throw tolerance)
- `src/projects/projects.service.spec.ts` — archived/deleted emission tests, post-commit ordering
- `test/phase6-project-statistics.e2e-spec.ts` — expectations updated: mutation now invalidates (MISS with fresh counts, then HIT)
- `README.md`, `docs/PROGRESS.md`

## Verification (actually run, 2026-12-24)

- `npm run type-check`, `npm run lint`, `npm run format:check`,
  `npm run build` — pass
- `npm test` — pass: 42 files passed, 8 skipped; **374 tests passed**,
  56 skipped (22 new: 11 task-event, 5 project-event, 6 listener)
- `npm run test:e2e` — pass: 13 files passed, 1 skipped; **78 tests passed**
  (statistics suite now proves event-driven invalidation: MISS → mutate →
  MISS with fresh counts → HIT)

Commit-order is proven at unit level (emission invocation order after the
repository/UnitOfWork calls, and zero emissions when the transaction body
throws after the insert). Listener failures are proven non-fatal at both
layers (service-level sync throw; listener-level cache rejection).

## Known limitations / outstanding

- Delivery is in-process and at-most-once for the current listener: if the
  process dies between commit and listener execution, the statistics entry
  simply expires by TTL. Durable delivery (BullMQ) is a later checkpoint;
  the event catalogue already carries the facts those producers need.
- `task.assigned` fires only for assignment *changes* via update, not for
  an assignee set at creation (covered by `task.created` facts); revisit if
  the notification checkpoint needs creation-time assignment facts.
- Title/description-only updates emit `task.updated` with empty `changes`;
  listeners that care should key off the present fields, as the cache
  listener does.
- No Phase 6 acceptance criterion is claimed demonstrated by this document.
