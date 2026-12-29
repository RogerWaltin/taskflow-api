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
  NOTIFICATIONS_QUEUE,
  NOTIFICATIONS_WORKER,
  NotificationJobNames,
} from '../src/notifications/notifications.constants.js';
import { NotificationLogsRepository } from '../src/notifications/repositories/notification-logs.repository.js';
import { InMemoryNotificationLogsRepository } from '../src/notifications/repositories/notification-logs.repository.memory.js';
import { TasksRepository } from '../src/tasks/Repositories/tasks.repository.js';
import { UsersRepository } from '../src/users/repositories/users.repository.js';
import type { TaskAssignedJobPayload } from '../src/notifications/notifications.types.js';
import { NotificationsModule } from '../src/notifications/notifications.module.js';
import { RedisModule } from '../src/redis/redis.module.js';

// Opt-in: needs a real queue Redis (the CP1 redis-queue service is
// disposable test infrastructure here — the suite obliterates the
// notifications queue afterwards). Run with:
//
//   docker compose up -d redis-queue
//   $env:QUEUE_REDIS_INTEGRATION_TEST_URL='redis://localhost:6380'
//   npm test -- test/notifications-queue.integration.spec.ts
const queueTestUrl = process.env.QUEUE_REDIS_INTEGRATION_TEST_URL;

describe.skipIf(!queueTestUrl)(
  'notifications queue producer (integration)',
  () => {
    it('task.assigned event enqueues a job in the real queue Redis', async () => {
      // Polling budget below exceeds the default 5s test timeout.
      const previousQueueUrl = process.env.QUEUE_REDIS_URL;
      process.env.QUEUE_REDIS_URL = queueTestUrl;

      try {
        // Producer-only suite: replace the worker (and the processor's
        // repository dependencies) so no real consumption races the
        // waiting-job assertions.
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
          .overrideProvider(NOTIFICATIONS_WORKER)
          .useValue({ on: () => undefined, close: async () => undefined })
          .overrideProvider(TasksRepository)
          .useValue({ findById: async () => null })
          .overrideProvider(UsersRepository)
          .useValue({ findById: async () => null })
          .overrideProvider(NotificationLogsRepository)
          .useValue(new InMemoryNotificationLogsRepository())
          .compile();

        // app.init() is required: @OnEvent subscriptions are made by
        // the event-emitter module during application init, not at
        // compile time.
        const app = module.createNestApplication();
        await app.init();
        const queue =
          app.get<Queue<TaskAssignedJobPayload>>(NOTIFICATIONS_QUEUE);
        const emitter = app.get(EventEmitter2);

        try {
          await queue.obliterate({ force: true });

          const event: TaskAssignedEvent = {
            orgId: '11111111-1111-4111-8111-111111111111',
            requestId: 'req-integration',
            occurredAt: new Date().toISOString(),
            taskId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
            assigneeId: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
            assignedById: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
          };
          emitter.emit(DomainEvents.TASK_ASSIGNED, event);

          // Producer handling is asynchronous; poll briefly for the job.
          let jobs: Awaited<ReturnType<typeof queue.getJobs>> = [];
          const deadline = Date.now() + 10_000;
          while (Date.now() < deadline) {
            jobs = await queue.getJobs(['waiting', 'prioritized', 'delayed']);
            if (jobs.length > 0) break;
            await new Promise((resolve) => setTimeout(resolve, 100));
          }

          expect(jobs).toHaveLength(1);
          const [job] = jobs;
          expect(job?.name).toBe(NotificationJobNames.TASK_ASSIGNED);
          expect(job?.data).toEqual({
            orgId: event.orgId,
            taskId: event.taskId,
            assigneeId: event.assigneeId,
            assignedById: event.assignedById,
            requestId: event.requestId,
            occurredAt: event.occurredAt,
          });
          expect(job?.opts.attempts).toBe(5);
          expect(job?.opts.backoff).toEqual({
            type: 'exponential',
            delay: 2000,
          });
        } finally {
          await queue.obliterate({ force: true }).catch(() => undefined);
          await app.close();
        }
      } finally {
        if (previousQueueUrl === undefined) {
          delete process.env.QUEUE_REDIS_URL;
        } else {
          process.env.QUEUE_REDIS_URL = previousQueueUrl;
        }
      }
    }, 30_000);
  },
);
