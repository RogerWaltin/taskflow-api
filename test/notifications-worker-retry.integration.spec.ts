import 'reflect-metadata';
import { ConfigModule } from '@nestjs/config';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { Test } from '@nestjs/testing';
import { LoggerModule } from 'nestjs-pino';
import { EventEmitter2 } from '@nestjs/event-emitter';
import type { Queue } from 'bullmq';
import { describe, expect, it } from 'vitest';

import { validateEnvironment } from '../src/config/env.validation.js';
import { DomainEvents } from '../src/events/domain-events.constants.js';
import type { TaskAssignedEvent } from '../src/events/domain-events.types.js';
import {
  EmailSender,
  FakeEmailSender,
} from '../src/notifications/email-sender.js';
import { NOTIFICATIONS_QUEUE } from '../src/notifications/notifications.constants.js';
import { NotificationsModule } from '../src/notifications/notifications.module.js';
import { taskAssignedIdempotencyKey } from '../src/notifications/notifications.types.js';
import { NotificationLogsRepository } from '../src/notifications/repositories/notification-logs.repository.js';
import { InMemoryNotificationLogsRepository } from '../src/notifications/repositories/notification-logs.repository.memory.js';
import { RedisModule } from '../src/redis/redis.module.js';
import { TasksRepository } from '../src/tasks/Repositories/tasks.repository.js';
import { UsersRepository } from '../src/users/repositories/users.repository.js';
import { UserRole } from '../src/users/user-role.enum.js';

// Opt-in (real queue Redis): proves BullMQ itself retries a failing
// job and lands it in the failed set — complementing the processor
// unit tests, which only simulate throws. Short attempts/backoff are
// injected via env so the drill runs in well under a second of waits.
//
//   docker compose up -d redis-queue
//   $env:QUEUE_REDIS_INTEGRATION_TEST_URL='redis://localhost:6380'
//   npm test -- test/notifications-worker-retry.integration.spec.ts
const queueTestUrl = process.env.QUEUE_REDIS_INTEGRATION_TEST_URL;

const orgId = '11111111-1111-4111-8111-111111111111';
const taskId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const assigneeId = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';

const event: TaskAssignedEvent = {
  orgId,
  requestId: 'req-retry-integration',
  occurredAt: '2026-12-29T00:00:00.000Z',
  taskId,
  assigneeId,
  assignedById: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
};

async function waitFor(
  condition: () => Promise<boolean>,
  timeoutMs = 15_000,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await condition()) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error('Timed out waiting for condition');
}

describe.skipIf(!queueTestUrl)(
  'notifications worker retries (real Redis)',
  () => {
    it('retries a failing send to exhaustion and retains the failed job', async () => {
      const previousQueueUrl = process.env.QUEUE_REDIS_URL;
      const previousAttempts = process.env.QUEUE_ATTEMPTS;
      const previousBackoff = process.env.QUEUE_BACKOFF_MS;
      process.env.QUEUE_REDIS_URL = queueTestUrl;
      process.env.QUEUE_ATTEMPTS = '3';
      process.env.QUEUE_BACKOFF_MS = '100';

      try {
        const notificationLogs = new InMemoryNotificationLogsRepository();
        const module = await Test.createTestingModule({
          imports: [
            ConfigModule.forRoot({
              isGlobal: true,
              ignoreEnvFile: true,
              validate: validateEnvironment,
            }),
            LoggerModule.forRoot({ pinoHttp: { level: 'silent' } }),
            EventEmitterModule.forRoot({ global: true }),
            RedisModule,
            NotificationsModule,
          ],
        })
          .overrideProvider(TasksRepository)
          .useValue({
            findById: async (taskOrgId: string, id: string) =>
              taskOrgId === orgId && id === taskId
                ? {
                    id: taskId,
                    projectId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
                    number: 3,
                    title: 'Retry integration task',
                    organizationId: orgId,
                    assigneeId,
                  }
                : null,
          })
          .overrideProvider(UsersRepository)
          .useValue({
            findById: async (userOrgId: string, id: string) =>
              userOrgId === orgId && id === assigneeId
                ? {
                    id: assigneeId,
                    organizationId: orgId,
                    email: 'assignee@example.com',
                    name: 'Assignee',
                    role: UserRole.MEMBER,
                    isActive: true,
                  }
                : null,
          })
          .overrideProvider(NotificationLogsRepository)
          .useValue(notificationLogs)
          .compile();

        const app = module.createNestApplication();
        await app.init();
        const queue = app.get<Queue>(NOTIFICATIONS_QUEUE);
        const emitter = app.get(EventEmitter2);
        const emailSender = app.get(EmailSender) as FakeEmailSender;
        emailSender.failuresRemaining = 99;

        try {
          await queue.obliterate({ force: true });
          emitter.emit(DomainEvents.TASK_ASSIGNED, event);

          await waitFor(async () => {
            const failed = await queue.getJobs(['failed']);
            return failed.length === 1;
          });

          const [failedJob] = await queue.getJobs(['failed']);
          expect(failedJob?.attemptsMade).toBe(3);
          expect(emailSender.attempts).toHaveLength(3);
          expect(emailSender.sent).toHaveLength(0);

          const key = taskAssignedIdempotencyKey({
            orgId: event.orgId,
            taskId: event.taskId,
            assigneeId: event.assigneeId,
            assignedById: event.assignedById,
            requestId: event.requestId,
            occurredAt: event.occurredAt,
          });
          expect(
            (await notificationLogs.findByIdempotencyKey(orgId, key))?.status,
          ).toBe('failed');

          const completed = await queue.getJobs(['completed']);
          expect(completed).toHaveLength(0);
        } finally {
          await queue.obliterate({ force: true }).catch(() => undefined);
          await app.close();
        }
      } finally {
        const restore = (name: string, value: string | undefined) => {
          if (value === undefined) delete process.env[name];
          else process.env[name] = value;
        };
        restore('QUEUE_REDIS_URL', previousQueueUrl);
        restore('QUEUE_ATTEMPTS', previousAttempts);
        restore('QUEUE_BACKOFF_MS', previousBackoff);
      }
    }, 60_000);
  },
);
