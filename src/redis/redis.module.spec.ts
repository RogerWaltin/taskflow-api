import 'reflect-metadata';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { LoggerModule } from 'nestjs-pino';
import type { Redis } from 'ioredis';
import { describe, expect, it, vi } from 'vitest';

import { validateEnvironment } from '../config/env.validation.js';
import { CACHE_REDIS_CLIENT, QUEUE_REDIS_CLIENT } from './redis.constants.js';
import {
  REDIS_CLIENT_OPTIONS,
  REDIS_MAX_RECONNECT_ATTEMPTS,
  RedisLifecycleService,
  RedisModule,
  createRedisClient,
  redisRetryStrategy,
} from './redis.module.js';

function fakeClient(status: string) {
  return {
    status,
    on: vi.fn(),
    quit: vi.fn().mockResolvedValue('OK'),
    disconnect: vi.fn(),
  };
}

describe('Redis client factory', () => {
  it('creates a lazy client with bounded timeouts and retries', () => {
    const client = createRedisClient(
      'redis://localhost:6379',
      'taskflow-test-cache',
    );

    try {
      // Lazy: no connection is attempted until the first command, so
      // `wait` proves startup cannot block on Redis availability.
      expect(client.status).toBe('wait');
      expect(client.options.lazyConnect).toBe(true);
      expect(client.options.connectTimeout).toBe(
        REDIS_CLIENT_OPTIONS.connectTimeout,
      );
      expect(client.options.commandTimeout).toBe(
        REDIS_CLIENT_OPTIONS.commandTimeout,
      );
      expect(client.options.maxRetriesPerRequest).toBe(3);
      expect(client.options.connectionName).toBe('taskflow-test-cache');
    } finally {
      client.disconnect();
    }
  });

  it('bounds reconnection attempts with capped backoff', () => {
    expect(redisRetryStrategy(1)).toBe(200);
    expect(redisRetryStrategy(REDIS_MAX_RECONNECT_ATTEMPTS)).toBe(1_000);
    expect(redisRetryStrategy(REDIS_MAX_RECONNECT_ATTEMPTS + 1)).toBeNull();
  });
});

describe('RedisLifecycleService', () => {
  it('disconnects never-connected lazy clients without quitting', async () => {
    const cache = fakeClient('wait');
    const queue = fakeClient('wait');
    const logger = { error: vi.fn() };
    const service = new RedisLifecycleService(
      cache as unknown as Redis,
      queue as unknown as Redis,
      logger as never,
    );

    await service.onModuleDestroy();

    expect(cache.quit).not.toHaveBeenCalled();
    expect(queue.quit).not.toHaveBeenCalled();
    expect(cache.disconnect).toHaveBeenCalledTimes(1);
    expect(queue.disconnect).toHaveBeenCalledTimes(1);
  });

  it('quits connected clients gracefully', async () => {
    const cache = fakeClient('ready');
    const queue = fakeClient('ready');
    const service = new RedisLifecycleService(
      cache as unknown as Redis,
      queue as unknown as Redis,
      { error: vi.fn() } as never,
    );

    await service.onModuleDestroy();

    expect(cache.quit).toHaveBeenCalledTimes(1);
    expect(queue.quit).toHaveBeenCalledTimes(1);
    expect(cache.disconnect).not.toHaveBeenCalled();
  });

  it('falls back to disconnect when quit fails, and still closes the other client', async () => {
    const cache = fakeClient('ready');
    cache.quit.mockRejectedValue(new Error('connection reset'));
    const queue = fakeClient('ready');
    const service = new RedisLifecycleService(
      cache as unknown as Redis,
      queue as unknown as Redis,
      { error: vi.fn() } as never,
    );

    await service.onModuleDestroy();

    expect(cache.disconnect).toHaveBeenCalledTimes(1);
    expect(queue.quit).toHaveBeenCalledTimes(1);
  });

  it('logs connection errors without the client URL', () => {
    const cache = fakeClient('wait');
    const queue = fakeClient('wait');
    const logger = { error: vi.fn() };
    new RedisLifecycleService(
      cache as unknown as Redis,
      queue as unknown as Redis,
      logger as never,
    );

    const cacheErrorHandler = cache.on.mock.calls[0][1] as (
      error: Error,
    ) => void;
    const failure = Object.assign(new Error('connect ECONNREFUSED'), {
      code: 'ECONNREFUSED',
    });
    cacheErrorHandler(failure);

    expect(logger.error).toHaveBeenCalledWith(
      { connection: 'cache', errorCode: 'ECONNREFUSED' },
      'cache Redis connection error',
    );
    expect(JSON.stringify(logger.error.mock.calls)).not.toContain('redis://');
  });
});

describe('RedisModule providers', () => {
  it('provides two distinct lazy clients from validated config and closes them on module destroy', async () => {
    const module = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          validate: validateEnvironment,
        }),
        // The lifecycle service logs through the global nestjs-pino
        // logger, exactly as AppModule provides it in production.
        LoggerModule.forRoot({ pinoHttp: { level: 'silent' } }),
        RedisModule,
      ],
    }).compile();

    const cache = module.get<Redis>(CACHE_REDIS_CLIENT);
    const queue = module.get<Redis>(QUEUE_REDIS_CLIENT);

    expect(cache).not.toBe(queue);
    expect(cache.status).toBe('wait');
    expect(queue.status).toBe('wait');
    expect(cache.options.connectionName).toBe('taskflow-cache');
    expect(queue.options.connectionName).toBe('taskflow-queue');

    await module.close();

    expect(cache.status).toBe('end');
    expect(queue.status).toBe('end');
  });
});
