import { Inject, Injectable, Module, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { Redis } from 'ioredis';

import { CACHE_REDIS_CLIENT, QUEUE_REDIS_CLIENT } from './redis.constants.js';
import type { CacheRedisClient, QueueRedisClient } from './redis.types.js';

/**
 * Bounded connection behaviour shared by both clients.
 *
 * - `lazyConnect`: creating the client opens no socket. The connection
 *   is established on the first command, so application startup never
 *   blocks on Redis being available (this is what lets a future cache
 *   fail open when Redis is down).
 * - `connectTimeout` / `commandTimeout`: no single connection attempt
 *   or command may hang indefinitely (ioredis 5.11 defaults both to
 *   10s; 5s is the local-infrastructure budget used here). Verified
 *   against the installed ioredis types — `commandTimeout` exists in
 *   `RedisOptions` and is not assumed.
 * - `maxRetriesPerRequest: 3`: queued commands fail after a bounded
 *   number of reconnection attempts instead of waiting forever.
 *   (`null` would wait forever; that setting belongs to a future
 *   blocking BullMQ worker connection, not to this shared client.)
 * - `retryStrategy`: at most 5 reconnection attempts with capped
 *   backoff, after which the client stops retrying.
 */
export const REDIS_CLIENT_OPTIONS = {
  lazyConnect: true,
  connectTimeout: 5_000,
  commandTimeout: 5_000,
  maxRetriesPerRequest: 3,
} as const;

export const REDIS_MAX_RECONNECT_ATTEMPTS = 5;

export function redisRetryStrategy(times: number): number | null {
  if (times > REDIS_MAX_RECONNECT_ATTEMPTS) {
    return null;
  }
  return Math.min(times * 200, 2_000);
}

/**
 * Creates one Redis client from an already-validated URL. Exported for
 * focused tests; production code paths go through the Nest providers
 * below.
 */
export function createRedisClient(url: string, connectionName: string): Redis {
  return new Redis(url, {
    connectionName,
    ...REDIS_CLIENT_OPTIONS,
    retryStrategy: redisRetryStrategy,
  });
}

async function closeClient(client: Redis): Promise<void> {
  // A lazy client that never connected (`wait`) must not be `quit()`:
  // `quit()` would trigger a connection attempt just to close it.
  // `disconnect()` tears such a client down without touching the network.
  if (client.status === 'ready' || client.status === 'connecting') {
    try {
      await client.quit();
      return;
    } catch {
      // Fall through to a hard disconnect so shutdown never hangs on
      // one broken connection.
    }
  }
  client.disconnect();
}

/**
 * Owns Redis connection lifecycle for the whole application: attaches
 * sanitized error logging (connection name and error code only — never
 * the URL, which may carry credentials) and closes both clients when
 * the Nest module is destroyed. `main.ts` already enables shutdown
 * hooks, so this runs on SIGINT/SIGTERM as well as in tests that close
 * the testing module.
 */
@Injectable()
export class RedisLifecycleService implements OnModuleDestroy {
  constructor(
    @Inject(CACHE_REDIS_CLIENT)
    private readonly cacheClient: CacheRedisClient,
    @Inject(QUEUE_REDIS_CLIENT)
    private readonly queueClient: QueueRedisClient,
    @InjectPinoLogger(RedisLifecycleService.name)
    private readonly logger: PinoLogger,
  ) {
    this.cacheClient.on('error', (error: Error) => {
      this.logger.error(
        { connection: 'cache', errorCode: errorCode(error) },
        'cache Redis connection error',
      );
    });
    this.queueClient.on('error', (error: Error) => {
      this.logger.error(
        { connection: 'queue', errorCode: errorCode(error) },
        'queue Redis connection error',
      );
    });
  }

  async onModuleDestroy(): Promise<void> {
    await Promise.allSettled([
      closeClient(this.cacheClient),
      closeClient(this.queueClient),
    ]);
  }
}

function errorCode(error: Error): string {
  const code = (error as { code?: unknown }).code;
  return typeof code === 'string' && code.length > 0 ? code : error.name;
}

@Module({
  providers: [
    {
      provide: CACHE_REDIS_CLIENT,
      inject: [ConfigService],
      useFactory: (configService: ConfigService): CacheRedisClient =>
        createRedisClient(
          configService.getOrThrow<string>('REDIS_URL'),
          'taskflow-cache',
        ),
    },
    {
      provide: QUEUE_REDIS_CLIENT,
      inject: [ConfigService],
      useFactory: (configService: ConfigService): QueueRedisClient =>
        createRedisClient(
          configService.getOrThrow<string>('QUEUE_REDIS_URL'),
          'taskflow-queue',
        ),
    },
    RedisLifecycleService,
  ],
  // Only the module boundary may hand out the clients, and only so the
  // future CacheModule/QueuesModule can import this module. Nothing in
  // the current codebase injects these tokens.
  exports: [CACHE_REDIS_CLIENT, QUEUE_REDIS_CLIENT],
})
export class RedisModule {}
