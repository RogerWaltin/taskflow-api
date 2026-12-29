import { Inject, Injectable, Module, OnModuleDestroy } from '@nestjs/common';
import { Queue } from 'bullmq';

import { QUEUE_REDIS_CLIENT } from '../redis/redis.constants.js';
import { RedisModule } from '../redis/redis.module.js';
import type { QueueRedisClient } from '../redis/redis.types.js';
import {
  NOTIFICATIONS_QUEUE,
  NOTIFICATIONS_QUEUE_NAME,
} from './notifications.constants.js';
import { NotificationsProducer } from './notifications.producer.js';
import type { TaskAssignedJobPayload } from './notifications.types.js';

/**
 * Closes the BullMQ queue handle on module shutdown. The underlying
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
 * BullMQ producer boundary for notifications.
 *
 * Registration is a provider factory: Nest creates ONE `Queue`
 * instance for the `notifications` queue, backed by the *existing*
 * queue Redis client from Checkpoint 1 (BullMQ accepts an ioredis
 * instance as its connection). No second Redis connection is made.
 *
 * Caveat recorded for the later worker checkpoint: BullMQ workers
 * need blocking connections configured with
 * `maxRetriesPerRequest: null`. The shared Checkpoint 1 client is
 * tuned for bounded producer commands (timeouts, max 3 retries), so
 * a future worker will create its own blocking connection from
 * `QUEUE_REDIS_URL` rather than reusing this producer client.
 */
@Module({
  imports: [RedisModule],
  providers: [
    {
      provide: NOTIFICATIONS_QUEUE,
      inject: [QUEUE_REDIS_CLIENT],
      useFactory: (redis: QueueRedisClient) =>
        new Queue<TaskAssignedJobPayload>(NOTIFICATIONS_QUEUE_NAME, {
          connection: redis,
        }),
    },
    NotificationsProducer,
    NotificationsQueueLifecycle,
  ],
  // Exported so a future processor module and integration tests can
  // reference the same queue instance; feature services never inject it.
  exports: [NOTIFICATIONS_QUEUE],
})
export class NotificationsModule {}
