/**
 * Typed BullMQ job payloads for the notifications queue.
 *
 * Payloads carry ids and minimal facts only — never titles, emails,
 * tokens, or other content the worker could read from the database
 * if it needed it. `orgId` is included so every layer downstream
 * (idempotency log, email lookup) stays tenant-scoped.
 */
export interface TaskAssignedJobPayload {
  readonly orgId: string;
  readonly taskId: string;
  readonly assigneeId: string;
  readonly assignedById: string;
  readonly requestId: string | undefined;
  readonly occurredAt: string;
}
