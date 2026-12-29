import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';

import { NOTIFICATION_STATUSES } from '../notifications.types.js';
import type { NotificationLogRecord } from '../notifications.types.js';
import {
  NotificationClaimConflictError,
  PROCESSING_STALE_AFTER_MS,
} from './notification-logs.repository.js';
import type {
  ClaimDeliveryInput,
  ClaimDeliveryResult,
} from './notification-logs.repository.js';
import { NotificationLogsRepository } from './notification-logs.repository.js';

interface MutableRecord {
  id: string;
  organizationId: string;
  taskId: string;
  recipientUserId: string;
  idempotencyKey: string;
  status: NotificationLogRecord['status'];
  sentAt: string | null;
  createdAt: string;
  updatedAt: string;
}

function toRecord(record: MutableRecord): NotificationLogRecord {
  return { ...record };
}

/**
 * In-memory test double mirroring the PostgreSQL claim semantics.
 * The check-and-set section of `claimDelivery` contains no `await`,
 * so claims are atomic within this process's event loop — the same
 * mutual-exclusion guarantee the unique constraint provides across
 * real worker instances.
 */
@Injectable()
export class InMemoryNotificationLogsRepository extends NotificationLogsRepository {
  private readonly rows = new Map<string, MutableRecord>();

  private key(orgId: string, idempotencyKey: string): string {
    return `${orgId}::${idempotencyKey}`;
  }

  async claimDelivery(input: ClaimDeliveryInput): Promise<ClaimDeliveryResult> {
    const mapKey = this.key(input.orgId, input.idempotencyKey);
    const existing = this.rows.get(mapKey);
    const now = new Date().toISOString();

    if (!existing) {
      const record: MutableRecord = {
        id: randomUUID(),
        organizationId: input.orgId,
        taskId: input.taskId,
        recipientUserId: input.recipientUserId,
        idempotencyKey: input.idempotencyKey,
        status: NOTIFICATION_STATUSES.PROCESSING,
        sentAt: null,
        createdAt: now,
        updatedAt: now,
      };
      this.rows.set(mapKey, record);
      return { outcome: 'claimed', log: toRecord(record) };
    }

    if (existing.status === NOTIFICATION_STATUSES.SENT) {
      return { outcome: 'already-sent', log: toRecord(existing) };
    }

    const isStaleProcessing =
      existing.status === NOTIFICATION_STATUSES.PROCESSING &&
      Date.parse(existing.updatedAt) < Date.now() - PROCESSING_STALE_AFTER_MS;
    if (existing.status === NOTIFICATION_STATUSES.FAILED || isStaleProcessing) {
      existing.status = NOTIFICATION_STATUSES.PROCESSING;
      existing.sentAt = null;
      existing.updatedAt = now;
      return { outcome: 'claimed', log: toRecord(existing) };
    }

    throw new NotificationClaimConflictError(input.idempotencyKey);
  }

  async markSent(orgId: string, idempotencyKey: string): Promise<void> {
    const record = this.rows.get(this.key(orgId, idempotencyKey));
    if (record && record.status === NOTIFICATION_STATUSES.PROCESSING) {
      const now = new Date().toISOString();
      record.status = NOTIFICATION_STATUSES.SENT;
      record.sentAt = now;
      record.updatedAt = now;
    }
  }

  async markFailed(orgId: string, idempotencyKey: string): Promise<void> {
    const record = this.rows.get(this.key(orgId, idempotencyKey));
    if (record && record.status === NOTIFICATION_STATUSES.PROCESSING) {
      record.status = NOTIFICATION_STATUSES.FAILED;
      record.updatedAt = new Date().toISOString();
    }
  }

  async findByIdempotencyKey(
    orgId: string,
    idempotencyKey: string,
  ): Promise<NotificationLogRecord | null> {
    const record = this.rows.get(this.key(orgId, idempotencyKey));
    return record ? toRecord(record) : null;
  }
}
