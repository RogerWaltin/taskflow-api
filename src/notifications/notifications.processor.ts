import { Inject, Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { UnrecoverableError } from 'bullmq';
import type { Job } from 'bullmq';

import { TasksRepository } from '../tasks/Repositories/tasks.repository.js';
import { UsersRepository } from '../users/repositories/users.repository.js';
import { EmailSender } from './email-sender.js';
import { NotificationLogsRepository } from './repositories/notification-logs.repository.js';
import { taskAssignedIdempotencyKey } from './notifications.types.js';
import type { TaskAssignedJobPayload } from './notifications.types.js';

/**
 * Consumes `task-assigned` jobs (Checkpoint 6). BullMQ owns the
 * retry policy (attempts/backoff were set by the producer); this
 * processor only decides, per attempt:
 *
 * 1. Malformed payload, or the task/recipient no longer exists →
 *    `UnrecoverableError`: BullMQ does not retry; the job is a
 *    poison job and lands in the failed set for inspection.
 * 2. Already delivered (idempotency log says `sent`) → succeed
 *    silently without sending again.
 * 3. Delivery claimed by another live attempt →
 *    `NotificationClaimConflictError`, an ordinary error: BullMQ
 *    retries after backoff and a later attempt observes the
 *    outcome (sent → step 2; failed/stale → reclaim and retry).
 * 4. Otherwise claim, send via `EmailSender`, then mark sent.
 *    A send failure marks the log `failed` and rethrows so BullMQ
 *    retries; the log is only ever `sent` after a successful send.
 *
 * Known window (documented, accepted with the fake sender): a
 * crash between a successful send and `markSent` leaves the row
 * `processing`; after the stale-claim window a retry reclaims and
 * re-sends. A real provider closes this by honouring the
 * `idempotencyKey` we pass through.
 *
 * Tenant safety: every lookup is scoped by the payload's `orgId`
 * through the existing org-scoped repositories. Payload ids are
 * data, never trusted identity — no authenticated context is
 * derived from a job.
 */
@Injectable()
export class NotificationsProcessor {
  constructor(
    @Inject(TasksRepository)
    private readonly tasksRepository: TasksRepository,
    @Inject(UsersRepository)
    private readonly usersRepository: UsersRepository,
    @Inject(NotificationLogsRepository)
    private readonly notificationLogs: NotificationLogsRepository,
    private readonly emailSender: EmailSender,
    @InjectPinoLogger(NotificationsProcessor.name)
    private readonly logger: PinoLogger,
  ) {}

  async handle(job: Job<TaskAssignedJobPayload>): Promise<void> {
    const payload = parsePayload(job.data);
    const idempotencyKey = taskAssignedIdempotencyKey(payload);

    const task = await this.tasksRepository.findById(
      payload.orgId,
      payload.taskId,
    );
    if (task && task.assigneeId !== payload.assigneeId) {
      // The assignment this job describes is no longer current (the
      // task was reassigned or unassigned after enqueueing). The
      // newer assignment has its own job; notifying the stale
      // assignee would be wrong, so drop this one permanently.
      this.logger.warn(
        {
          orgId: payload.orgId,
          taskId: payload.taskId,
          recipientUserId: payload.assigneeId,
          jobId: job.id,
        },
        'notification skipped: task assignee changed since enqueue',
      );
      throw new UnrecoverableError(
        `Task ${payload.taskId} is no longer assigned to ${payload.assigneeId}`,
      );
    }
    if (!task) {
      this.logger.warn(
        { orgId: payload.orgId, taskId: payload.taskId, jobId: job.id },
        'notification skipped: task not found in organization',
      );
      throw new UnrecoverableError(
        `Task ${payload.taskId} not found in organization ${payload.orgId}`,
      );
    }

    const recipient = await this.usersRepository.findById(
      payload.orgId,
      payload.assigneeId,
    );
    if (!recipient || !recipient.isActive) {
      this.logger.warn(
        {
          orgId: payload.orgId,
          taskId: payload.taskId,
          recipientUserId: payload.assigneeId,
          jobId: job.id,
        },
        'notification skipped: recipient not found or inactive',
      );
      throw new UnrecoverableError(
        `Recipient ${payload.assigneeId} not found in organization ${payload.orgId}`,
      );
    }

    const claim = await this.notificationLogs.claimDelivery({
      orgId: payload.orgId,
      taskId: payload.taskId,
      recipientUserId: payload.assigneeId,
      idempotencyKey,
    });
    if (claim.outcome === 'already-sent') {
      this.logger.info(
        {
          orgId: payload.orgId,
          taskId: payload.taskId,
          recipientUserId: payload.assigneeId,
          jobId: job.id,
        },
        'notification already delivered; duplicate suppressed',
      );
      return;
    }

    // Titles are user-controlled: collapse CR/LF so a crafted title
    // can never smuggle extra headers/content into a future real
    // email provider's message.
    const safeTitle = task.title.replace(/[\r\n]+/g, ' ').trim();
    try {
      await this.emailSender.send({
        to: recipient.email,
        subject: `Task assigned: ${safeTitle}`,
        text:
          `You were assigned task #${task.number} "${safeTitle}" ` +
          `in project ${task.projectId}.`,
        idempotencyKey,
      });
    } catch (error) {
      await this.notificationLogs
        .markFailed(payload.orgId, idempotencyKey)
        .catch(() => undefined);
      throw error;
    }

    await this.notificationLogs.markSent(payload.orgId, idempotencyKey);
    this.logger.info(
      {
        orgId: payload.orgId,
        taskId: payload.taskId,
        recipientUserId: payload.assigneeId,
        jobId: job.id,
      },
      'notification delivered',
    );
  }
}

function parsePayload(data: unknown): TaskAssignedJobPayload {
  if (!isRecord(data)) {
    throw new UnrecoverableError('Malformed notification job payload');
  }
  const payload: TaskAssignedJobPayload = {
    orgId: requireString(data, 'orgId'),
    taskId: requireString(data, 'taskId'),
    assigneeId: requireString(data, 'assigneeId'),
    assignedById: requireString(data, 'assignedById'),
    requestId: typeof data.requestId === 'string' ? data.requestId : undefined,
    occurredAt: requireString(data, 'occurredAt'),
  };
  if (Number.isNaN(Date.parse(payload.occurredAt))) {
    throw new UnrecoverableError(
      'Malformed notification job payload: occurredAt is not a timestamp',
    );
  }
  return payload;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function requireString(data: Record<string, unknown>, field: string): string {
  const value = data[field];
  if (typeof value !== 'string' || value.length === 0) {
    throw new UnrecoverableError(
      `Malformed notification job payload: ${field} is missing`,
    );
  }
  return value;
}
