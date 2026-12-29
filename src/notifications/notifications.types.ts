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

/** Lifecycle states of one logical notification delivery. */
export const NOTIFICATION_STATUSES = {
  PROCESSING: 'processing',
  SENT: 'sent',
  FAILED: 'failed',
} as const;

export type NotificationStatus =
  (typeof NOTIFICATION_STATUSES)[keyof typeof NOTIFICATION_STATUSES];

/**
 * One row of the database-backed idempotency log. The
 * `(organizationId, idempotencyKey)` pair is unique in PostgreSQL;
 * that constraint — not BullMQ job ids or in-memory state — is what
 * makes duplicate processing safe across worker instances.
 */
export interface NotificationLogRecord {
  readonly id: string;
  readonly organizationId: string;
  readonly taskId: string;
  readonly recipientUserId: string;
  readonly idempotencyKey: string;
  readonly status: NotificationStatus;
  readonly sentAt: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

/**
 * Stable logical identity of one notification: one assignment event
 * (fixed `occurredAt`) for one org/task/assignee. Redelivery of the
 * same job reuses the key; a later re-assignment has a new
 * `occurredAt` and therefore a new key.
 */
export function taskAssignedIdempotencyKey(
  payload: TaskAssignedJobPayload,
): string {
  return (
    `task-assigned:${payload.orgId}:${payload.taskId}:` +
    `${payload.assigneeId}:${payload.occurredAt}`
  );
}
