import type { NotificationLogRecord } from '../notifications.types.js';

export interface ClaimDeliveryInput {
  readonly orgId: string;
  readonly taskId: string;
  readonly recipientUserId: string;
  readonly idempotencyKey: string;
}

/**
 * Outcome of `claimDelivery`:
 * - `claimed`: this caller now owns the delivery attempt (the row
 *   is in `processing` state, claimed by this call).
 * - `already-sent`: a previous attempt already delivered; the
 *   caller must not send again.
 * A live `processing` row owned by someone else, or a lost race to
 * reclaim a failed/stale row, is signalled by throwing
 * `NotificationClaimConflictError` so BullMQ retries later.
 */
export type ClaimDeliveryResult =
  | { readonly outcome: 'claimed'; readonly log: NotificationLogRecord }
  | { readonly outcome: 'already-sent'; readonly log: NotificationLogRecord };

export class NotificationClaimConflictError extends Error {
  constructor(idempotencyKey: string) {
    super(
      `Notification delivery already in progress for key ${idempotencyKey}`,
    );
    this.name = 'NotificationClaimConflictError';
  }
}

/**
 * How long a `processing` row may sit untouched before another
 * worker may reclaim it (covers a worker crashing mid-delivery).
 * Injected stores compare against `updatedAt`.
 */
export const PROCESSING_STALE_AFTER_MS = 30_000;

export abstract class NotificationLogsRepository {
  /**
   * Atomically claims the right to attempt one logical delivery,
   * or reports that it was already sent. Implementations must make
   * the claim safe under concurrent calls for the same key.
   */
  abstract claimDelivery(
    input: ClaimDeliveryInput,
  ): Promise<ClaimDeliveryResult>;

  /** Marks a claimed delivery as successfully sent. */
  abstract markSent(orgId: string, idempotencyKey: string): Promise<void>;

  /** Marks a claimed delivery as failed (retryable by a later attempt). */
  abstract markFailed(orgId: string, idempotencyKey: string): Promise<void>;

  abstract findByIdempotencyKey(
    orgId: string,
    idempotencyKey: string,
  ): Promise<NotificationLogRecord | null>;
}
