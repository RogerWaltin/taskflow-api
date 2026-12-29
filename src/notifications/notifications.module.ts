import {
  Inject,
  Injectable,
  Module,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Queue, Worker } from 'bullmq';
import { Redis } from 'ioredis';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';

import { TasksRepositoryModule } from '../tasks/tasks-repository.module.js';
import { UsersRepositoryModule } from '../users/users-repository.module.js';
import { QUEUE_REDIS_CLIENT } from '../redis/redis.constants.js';
import { RedisModule } from '../redis/redis.module.js';
import type { QueueRedisClient } from '../redis/redis.types.js';
import { EmailSender, FakeEmailSender } from './email-sender.js';
import {
  NOTIFICATIONS_QUEUE,
  NOTIFICATIONS_QUEUE_NAME,
  NOTIFICATIONS_WORKER,
} from './notifications.constants.js';
import { NotificationsProcessor } from './notifications.processor.js';
import { NotificationsProducer } from './notifications.producer.js';
import type { TaskAssignedJobPayload } from './notifications.types.js';
import { PostgresNotificationLogsRepository } from './repositories/notification-logs.repository.postgres.js';
import { NotificationLogsRepository } from './repositories/notification-logs.repository.js';

/**
 * Closes the BullMQ Queue handle on module shutdown. The underlying
 * ioredis connection is owned (and closed) by `RedisModule`'s
 * lifecycle service, so close failures here are tolerated — the
 * shared client is shut down either way.
 */
@Injectable()
class NotificationsQueueLifecycle implements OnModuleDestroy {
  constructor(
    @Inject(NOTIFICATIONS_QUEUE)
    private readonly queue: Queue<TaskAssignedJobPayload>,
  ) {}

  async onModuleDestroy(): Promise<void> {
    try {
      await this.queue.close();
    } catch {
      // RedisModule closes the shared connection; nothing to clean up.
    }
  }
}

/**
 * Owns the worker's lifecycle: attaches structured outcome logging
 * and closes the worker gracefully on shutdown (BullMQ waits for
 * in-flight jobs up to its drain behaviour before disconnecting).
 */
@Injectable()
class NotificationsWorkerLifecycle implements OnModuleInit, OnModuleDestroy {
  constructor(
    @Inject(NOTIFICATIONS_WORKER)
    private readonly worker: Worker<TaskAssignedJobPayload>,
    @InjectPinoLogger(NotificationsWorkerLifecycle.name)
    private readonly logger: PinoLogger,
  ) {}

  onModuleInit(): void {
    this.worker.on('completed', (job) => {
      this.logger.info(
        { jobId: job?.id, jobName: job?.name },
        'notification job completed',
      );
    });
    this.worker.on('failed', (job, error) => {
      this.logger.warn(
        {
          jobId: job?.id,
          jobName: job?.name,
          attemptsMade: job?.attemptsMade,
          errorName: error instanceof Error ? error.name : 'UnknownError',
          errorMessage: error instanceof Error ? error.message : undefined,
        },
        'notification job failed',
      );
    });
    this.worker.on('error', (error) => {
      this.logger.error(
        {
          errorName: error instanceof Error ? error.name : 'UnknownError',
          errorMessage: error instanceof Error ? error.message : undefined,
        },
        'notification worker error',
      );
    });
  }

  async onModuleDestroy(): Promise<void> {
    // Bound the wait: with queue Redis unreachable, BullMQ's close
    // can otherwise stall shutdown. Log and move on after 10s —
    // the process is exiting regardless.
    const closing = this.worker.close();
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(
        () => reject(new Error('Worker close timed out after 10000ms')),
        10_000,
      );
    });
    try {
      await Promise.race([closing, timeout]);
    } catch (error) {
      closing.catch(() => undefined);
      this.logger.warn(
        {
          errorName: error instanceof Error ? error.name : 'UnknownError',
          errorMessage: error instanceof Error ? error.message : undefined,
        },
        'notification worker close failed or timed out',
      );
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
}

/**
 * BullMQ boundary for notifications: producer queue, worker, and
 * the processor/email/idempotency collaborators.
 *
 * Registration is provider factories: Nest creates ONE `Queue` for
 * the `notifications` queue over the *existing* Checkpoint 1 queue
 * Redis client, and ONE `Worker` over its own dedicated blocking
 * connection (`maxRetriesPerRequest: null`, as BullMQ requires for
 * blocking commands — deliberately different from the bounded
 * producer client, which is unchanged). The worker factory is a
 * separate token so fast tests can override it without ever
 * constructing a real worker.
 */
@Module({
  imports: [RedisModule, TasksRepositoryModule, UsersRepositoryModule],
  providers: [
    {
      provide: NOTIFICATIONS_QUEUE,
      inject: [QUEUE_REDIS_CLIENT],
      useFactory: (redis: QueueRedisClient) =>
        new Queue<TaskAssignedJobPayload>(NOTIFICATIONS_QUEUE_NAME, {
          connection: redis,
        }),
    },
    {
      provide: NOTIFICATIONS_WORKER,
      inject: [ConfigService, NotificationsProcessor],
      useFactory: (
        configService: ConfigService,
        processor: NotificationsProcessor,
      ) => {
        const connection = new Redis(
          configService.getOrThrow<string>('QUEUE_REDIS_URL'),
          {
            maxRetriesPerRequest: null,
            connectionName: 'taskflow-notifications-worker',
          },
        );
        return new Worker<TaskAssignedJobPayload>(
          NOTIFICATIONS_QUEUE_NAME,
          async (job) => processor.handle(job),
          { connection, concurrency: 5 },
        );
      },
    },
    {
      provide: EmailSender,
      useClass: FakeEmailSender,
    },
    {
      provide: NotificationLogsRepository,
      useClass: PostgresNotificationLogsRepository,
    },
    NotificationsProducer,
    NotificationsProcessor,
    NotificationsQueueLifecycle,
    NotificationsWorkerLifecycle,
  ],
  // Exported so future modules and integration tests can reference
  // the same queue instance; feature services never inject it.
  exports: [NOTIFICATIONS_QUEUE],
})
export class NotificationsModule {}
