import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import type { EntityManager } from 'typeorm';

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

interface NotificationLogRow {
  id: string;
  organization_id: string;
  task_id: string;
  recipient_user_id: string;
  idempotency_key: string;
  status: string;
  sent_at: Date | string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

/**
 * TypeORM's `query()` returns `[row, …]` for INSERT…RETURNING but
 * `[[row, …]]` for UPDATE…RETURNING. Normalise defensively.
 */
function firstRow(result: unknown): NotificationLogRow | undefined {
  if (!Array.isArray(result)) return undefined;
  const first: unknown = result[0];
  if (Array.isArray(first)) {
    return first[0] as NotificationLogRow | undefined;
  }
  return first as NotificationLogRow | undefined;
}

function toRecord(row: NotificationLogRow): NotificationLogRecord {
  return {
    id: row.id,
    organizationId: row.organization_id,
    taskId: row.task_id,
    recipientUserId: row.recipient_user_id,
    idempotencyKey: row.idempotency_key,
    status: row.status as NotificationLogRecord['status'],
    sentAt: row.sent_at ? new Date(row.sent_at).toISOString() : null,
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

const COLUMNS =
  'id, organization_id, task_id, recipient_user_id, idempotency_key, status, sent_at, created_at, updated_at';

/**
 * PostgreSQL-backed idempotency log. The claim is two atomic SQL
 * statements guarded by the `(organization_id, idempotency_key)`
 * unique constraint:
 *
 * 1. `INSERT … ON CONFLICT DO NOTHING RETURNING …` — exactly one
 *    concurrent caller wins and owns the delivery.
 * 2. Losers re-read the row: `sent` → already-sent; `failed`, or
 *    `processing` untouched for `PROCESSING_STALE_AFTER_MS` (a
 *    crashed worker) → a guarded `UPDATE … WHERE status = …`
 *    reclaims it, and only the reclaim winner proceeds; a live
 *    `processing` row → `NotificationClaimConflictError` (BullMQ
 *    retries with backoff).
 */
@Injectable()
export class PostgresNotificationLogsRepository extends NotificationLogsRepository {
  constructor(
    @InjectDataSource() private readonly source: DataSource | EntityManager,
  ) {
    super();
  }

  async claimDelivery(input: ClaimDeliveryInput): Promise<ClaimDeliveryResult> {
    const inserted = await this.source.query<NotificationLogRow[]>(
      `INSERT INTO notification_logs
         (organization_id, task_id, recipient_user_id, idempotency_key, status)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (organization_id, idempotency_key) DO NOTHING
       RETURNING ${COLUMNS}`,
      [
        input.orgId,
        input.taskId,
        input.recipientUserId,
        input.idempotencyKey,
        NOTIFICATION_STATUSES.PROCESSING,
      ],
    );
    const insertedRow = firstRow(inserted);
    if (insertedRow) {
      return { outcome: 'claimed', log: toRecord(insertedRow) };
    }

    const existing = await this.findRow(input.orgId, input.idempotencyKey);
    if (!existing) {
      // The row vanished between insert-conflict and read (concurrent
      // delete); treat as a conflict and let the retry re-claim.
      throw new NotificationClaimConflictError(input.idempotencyKey);
    }
    if (existing.status === NOTIFICATION_STATUSES.SENT) {
      return { outcome: 'already-sent', log: toRecord(existing) };
    }

    const staleBefore = new Date(Date.now() - PROCESSING_STALE_AFTER_MS);
    const reclaimed = await this.source.query<NotificationLogRow[]>(
      `UPDATE notification_logs
       SET status = $3, updated_at = now(), sent_at = NULL
       WHERE id = $1 AND organization_id = $2
         AND (status = $4 OR (status = $5 AND updated_at < $6))
       RETURNING ${COLUMNS}`,
      [
        existing.id,
        input.orgId,
        NOTIFICATION_STATUSES.PROCESSING,
        NOTIFICATION_STATUSES.FAILED,
        NOTIFICATION_STATUSES.PROCESSING,
        staleBefore,
      ],
    );
    const reclaimedRow = firstRow(reclaimed);
    if (!reclaimedRow) {
      throw new NotificationClaimConflictError(input.idempotencyKey);
    }
    return { outcome: 'claimed', log: toRecord(reclaimedRow) };
  }

  async markSent(orgId: string, idempotencyKey: string): Promise<void> {
    // Guarded by status: a slow worker finishing after a reclaim
    // must not flip a row another attempt has already settled.
    await this.source.query(
      `UPDATE notification_logs
       SET status = $3, sent_at = now(), updated_at = now()
       WHERE organization_id = $1 AND idempotency_key = $2
         AND status = $4`,
      [
        orgId,
        idempotencyKey,
        NOTIFICATION_STATUSES.SENT,
        NOTIFICATION_STATUSES.PROCESSING,
      ],
    );
  }

  async markFailed(orgId: string, idempotencyKey: string): Promise<void> {
    await this.source.query(
      `UPDATE notification_logs
       SET status = $3, updated_at = now()
       WHERE organization_id = $1 AND idempotency_key = $2
         AND status = $4`,
      [
        orgId,
        idempotencyKey,
        NOTIFICATION_STATUSES.FAILED,
        NOTIFICATION_STATUSES.PROCESSING,
      ],
    );
  }

  async findByIdempotencyKey(
    orgId: string,
    idempotencyKey: string,
  ): Promise<NotificationLogRecord | null> {
    const row = await this.findRow(orgId, idempotencyKey);
    return row ? toRecord(row) : null;
  }

  private async findRow(
    orgId: string,
    idempotencyKey: string,
  ): Promise<NotificationLogRow | undefined> {
    const rows = await this.source.query<NotificationLogRow[]>(
      `SELECT ${COLUMNS} FROM notification_logs
       WHERE organization_id = $1 AND idempotency_key = $2`,
      [orgId, idempotencyKey],
    );
    return rows[0];
  }
}
