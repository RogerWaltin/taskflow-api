import { describe, expect, it, vi } from 'vitest';
import type { ConfigService } from '@nestjs/config';
import type { Queue } from 'bullmq';

import type { TaskAssignedEvent } from '../events/domain-events.types.js';
import { DomainEvents } from '../events/domain-events.constants.js';
import { NotificationJobNames } from './notifications.constants.js';
import { NotificationsProducer } from './notifications.producer.js';
import {
  asPinoLogger,
  createFakePinoLogger,
} from '../../test/support/fake-pino-logger.js';

const event: TaskAssignedEvent = {
  orgId: '11111111-1111-4111-8111-111111111111',
  requestId: 'req-42',
  occurredAt: '2026-12-29T00:00:00.000Z',
  taskId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  assigneeId: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
  assignedById: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
};

function setup(
  queueOverrides: Partial<{ add: ReturnType<typeof vi.fn> }> = {},
) {
  const queue = {
    add: vi.fn().mockResolvedValue({ id: 'job-1' }),
    ...queueOverrides,
  };
  const configService = {
    getOrThrow: vi.fn((key: string): number =>
      key === 'QUEUE_ATTEMPTS' ? 5 : 2000,
    ),
  };
  const logger = createFakePinoLogger();
  const producer = new NotificationsProducer(
    queue as unknown as Queue,
    configService as unknown as ConfigService,
    asPinoLogger(logger),
  );
  return { producer, queue, configService, logger };
}

describe('NotificationsProducer.onTaskAssigned', () => {
  it('enqueues a task-assigned job with tenant-scoped payload and configured retry options', async () => {
    const { producer, queue } = setup();

    await producer.onTaskAssigned(event);

    expect(queue.add).toHaveBeenCalledTimes(1);
    expect(queue.add).toHaveBeenCalledWith(
      NotificationJobNames.TASK_ASSIGNED,
      {
        orgId: event.orgId,
        taskId: event.taskId,
        assigneeId: event.assigneeId,
        assignedById: event.assignedById,
        requestId: event.requestId,
        occurredAt: event.occurredAt,
      },
      {
        attempts: 5,
        backoff: { type: 'exponential', delay: 2000 },
        removeOnComplete: { count: 1000 },
        removeOnFail: { count: 5000 },
      },
    );
  });

  it('reads attempts and backoff from validated configuration', async () => {
    const { producer, queue, configService } = setup();
    configService.getOrThrow.mockImplementation((key: string) =>
      key === 'QUEUE_ATTEMPTS' ? 3 : 250,
    );

    await producer.onTaskAssigned(event);

    expect(configService.getOrThrow).toHaveBeenCalledWith('QUEUE_ATTEMPTS');
    expect(configService.getOrThrow).toHaveBeenCalledWith('QUEUE_BACKOFF_MS');
    expect(queue.add).toHaveBeenCalledWith(
      NotificationJobNames.TASK_ASSIGNED,
      expect.anything(),
      {
        attempts: 3,
        backoff: { type: 'exponential', delay: 250 },
        removeOnComplete: { count: 1000 },
        removeOnFail: { count: 5000 },
      },
    );
  });

  it('logs the enqueued job id without payload content', async () => {
    const { producer, logger } = setup();

    await producer.onTaskAssigned(event);

    expect(logger.info).toHaveBeenCalledWith(
      expect.objectContaining({
        jobId: 'job-1',
        orgId: event.orgId,
        taskId: event.taskId,
      }),
      'notification job enqueued',
    );
  });

  it('swallows enqueue failures after warn-logging, so committed operations never fail', async () => {
    const queue = {
      add: vi.fn().mockRejectedValue(new Error('Connection is closed')),
    };
    const { producer, logger } = setup(queue);

    await expect(producer.onTaskAssigned(event)).resolves.toBeUndefined();
    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({
        event: DomainEvents.TASK_ASSIGNED,
        orgId: event.orgId,
        taskId: event.taskId,
        errorName: 'Error',
      }),
      'failed to enqueue notification job',
    );
  });
});
