/**
 * BullMQ naming for the notifications queue.
 *
 * A *queue* is the named, Redis-backed list that jobs wait in
 * (`notifications`); a *job* is one unit of work added to it, with
 * its own name describing what to do (`task-assigned`). Workers in a
 * later checkpoint consume jobs from this queue by name.
 */
export const NOTIFICATIONS_QUEUE_NAME = 'notifications';

/** Injection token for the BullMQ `Queue` instance. */
export const NOTIFICATIONS_QUEUE = 'NOTIFICATIONS_QUEUE';

/** Injection token for the BullMQ `Worker` instance. */
export const NOTIFICATIONS_WORKER = 'NOTIFICATIONS_WORKER';

/** Job names within the notifications queue. */
export const NotificationJobNames = {
  TASK_ASSIGNED: 'task-assigned',
} as const;

export type NotificationJobName =
  (typeof NotificationJobNames)[keyof typeof NotificationJobNames];
