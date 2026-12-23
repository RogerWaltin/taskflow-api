import 'reflect-metadata';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { LoggerModule } from 'nestjs-pino';
import type { Redis } from 'ioredis';
import { describe, expect, it } from 'vitest';

import { validateEnvironment } from '../src/config/env.validation.js';
import {
  CACHE_REDIS_CLIENT,
  QUEUE_REDIS_CLIENT,
} from '../src/redis/redis.constants.js';
import { RedisModule } from '../src/redis/redis.module.js';

// This test needs real Redis instances. It is skipped unless set:
//
//   docker compose up -d redis-cache redis-queue
//   $env:REDIS_INTEGRATION_TEST_URL='redis://localhost:6379'
//   $env:QUEUE_REDIS_INTEGRATION_TEST_URL='redis://localhost:6380'
//   npm test -- test/redis.integration.spec.ts
//
// Both URLs are required because this checkpoint's whole point is
// that the two instances are separate servers with separate policies.
const cacheTestUrl = process.env.REDIS_INTEGRATION_TEST_URL;
const queueTestUrl = process.env.QUEUE_REDIS_INTEGRATION_TEST_URL;
const enabled = Boolean(cacheTestUrl && queueTestUrl);

describe.skipIf(!enabled)('redis connection lifecycle (integration)', () => {
  it('pings both instances through the Nest providers and closes them', async () => {
    const previousCacheUrl = process.env.REDIS_URL;
    const previousQueueUrl = process.env.QUEUE_REDIS_URL;
    process.env.REDIS_URL = cacheTestUrl;
    process.env.QUEUE_REDIS_URL = queueTestUrl;

    try {
      const module = await Test.createTestingModule({
        imports: [
          ConfigModule.forRoot({
            isGlobal: true,
            ignoreEnvFile: true,
            validate: validateEnvironment,
          }),
          LoggerModule.forRoot({ pinoHttp: { level: 'silent' } }),
          RedisModule,
        ],
      }).compile();

      const cache = module.get<Redis>(CACHE_REDIS_CLIENT);
      const queue = module.get<Redis>(QUEUE_REDIS_CLIENT);

      try {
        await expect(cache.ping()).resolves.toBe('PONG');
        await expect(queue.ping()).resolves.toBe('PONG');
        await expect(cache.config('GET', 'maxmemory-policy')).resolves.toEqual(
          expect.arrayContaining(['allkeys-lru']),
        );
        await expect(queue.config('GET', 'maxmemory-policy')).resolves.toEqual(
          expect.arrayContaining(['noeviction']),
        );
      } finally {
        await module.close();
      }

      // module.close() awaits graceful quit, but the client status
      // flips to `end` on the socket close event just after.
      await waitForEnd(cache);
      await waitForEnd(queue);
      expect(cache.status).toBe('end');
      expect(queue.status).toBe('end');
    } finally {
      restoreEnv('REDIS_URL', previousCacheUrl);
      restoreEnv('QUEUE_REDIS_URL', previousQueueUrl);
    }
  });
});

function waitForEnd(client: Redis): Promise<void> {
  if (client.status === 'end') {
    return Promise.resolve();
  }
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`timed out waiting for Redis client to end`)),
      5_000,
    );
    client.once('end', () => {
      clearTimeout(timer);
      resolve();
    });
  });
}

function restoreEnv(name: string, value: string | undefined): void {
  if (value === undefined) {
    delete process.env[name];
  } else {
    process.env[name] = value;
  }
}
