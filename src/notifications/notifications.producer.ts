import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OnEvent } from '@nestjs/event-emitter';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import type { Queue } from 'bullmq';

import { DomainEvents } from '../events/domain-events.constants.js';
import type { TaskAssignedEvent } from '../events/domain-events.types.js';
import {
  NOTIFICATIONS_QUEUE,
  NotificationJobNames,
} from './notifications.constants.js';
import type { TaskAssignedJobPayload } from './notifications.types.js';

/**
 * Translates domain events into BullMQ jobs.
 *
 * The split of responsibilities (teach this pattern):
 * - *Services* publish facts (`task.assigned`) after committing.
 * - *Producers* (this class) listen for facts and call
 *   `queue.add(...)`, which writes one job into Redis. `add` returns
 *   as soon as Redis acknowledges the write — the actual work
 *   happens later, in a *worker* process that pops jobs off the
 *   queue (a later checkpoint).
 * - *Workers/processors* consume jobs and perform the side effect
 *   (here, eventually sending the notification email).
 *
 * Enqueue failures are caught and warn-logged: the originating task
 * update already committed, so a Redis outage must degrade
 * notification delivery, never fail the HTTP operation. The cost —
 * a lost notification until jobs are durable/produced transactionally —
 * is accepted for this checkpoint; the outbox pattern is a later
 * concern.
 */
@Injectable()
export class NotificationsProducer {
  constructor(
    @Inject(NOTIFICATIONS_QUEUE)
    private readonly queue: Queue<TaskAssignedJobPayload>,
    private readonly configService: ConfigService,
    @InjectPinoLogger(NotificationsProducer.name)
    private readonly logger: PinoLogger,
  ) {}

  @OnEvent(DomainEvents.TASK_ASSIGNED)
  async onTaskAssigned(event: TaskAssignedEvent): Promise<void> {
    const payload: TaskAssignedJobPayload = {
      orgId: event.orgId,
      taskId: event.taskId,
      assigneeId: event.assigneeId,
      assignedById: event.assignedById,
      requestId: event.requestId,
      occurredAt: event.occurredAt,
    };

    try {
      const job = await this.queue.add(
        NotificationJobNames.TASK_ASSIGNED,
        payload,
        {
          attempts: this.configService.getOrThrow<number>('QUEUE_ATTEMPTS'),
          backoff: {
            type: 'exponential',
            delay: this.configService.getOrThrow<number>('QUEUE_BACKOFF_MS'),
          },
          // Bounded retention on the noeviction queue Redis: recent
          // completions/ failures stay inspectable, history does not
          // grow without limit.
          removeOnComplete: { count: 1000 },
          removeOnFail: { count: 5000 },
        },
      );
      this.logger.info(
        {
          jobId: job.id,
          jobName: NotificationJobNames.TASK_ASSIGNED,
          orgId: event.orgId,
          taskId: event.taskId,
        },
        'notification job enqueued',
      );
    } catch (error) {
      this.logger.warn(
        {
          event: DomainEvents.TASK_ASSIGNED,
          orgId: event.orgId,
          taskId: event.taskId,
          errorName: error instanceof Error ? error.name : 'UnknownError',
          errorMessage: error instanceof Error ? error.message : undefined,
        },
        'failed to enqueue notification job',
      );
    }
  }
}
