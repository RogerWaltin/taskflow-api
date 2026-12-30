import 'reflect-metadata';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { LoggerModule } from 'nestjs-pino';
import { describe, expect, it, vi } from 'vitest';

import { CacheModule } from '../src/cache/cache.module.js';
import { CacheKeys } from '../src/cache/cache-keys.js';
import { CacheService } from '../src/cache/cache.service.js';
import { validateEnvironment } from '../src/config/env.validation.js';
import { CACHE_REDIS_CLIENT } from '../src/redis/redis.constants.js';
import { RedisModule, createRedisClient } from '../src/redis/redis.module.js';
import {
  asPinoLogger,
  createFakePinoLogger,
} from './support/fake-pino-logger.js';

// Opt-in: needs the real cache Redis (CP1 redis-cache service).
//
//   docker compose up -d redis-cache
//   $env:REDIS_INTEGRATION_TEST_URL='redis://localhost:6379'
//   npm test -- test/cache-resilience.integration.spec.ts
const redisIntegrationUrl = process.env.REDIS_INTEGRATION_TEST_URL;

describe.skipIf(!redisIntegrationUrl)(
  'CacheService resilience (real Redis integration)',
  () => {
    it('MISS → HIT, jittered TTL, single-flight, invalidation, and BYPASS against a dead port', async () => {
      const previousRedisUrl = process.env.REDIS_URL;
      process.env.REDIS_URL = redisIntegrationUrl;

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
            CacheModule,
          ],
        }).compile();
        const app = module.createNestApplication();
        await app.init();

        const cacheService = app.get(CacheService);
        const key = CacheKeys.projectStatistics(
          'org-integration',
          'project-integration',
        );
        const loader = vi.fn().mockResolvedValue({ totalTasks: 3 });

        try {
          await cacheService.del(key);

          // Cold miss stores with a jittered TTL in [60, 72].
          await expect(cacheService.getOrSet(key, 60, loader)).resolves.toEqual(
            { value: { totalTasks: 3 }, status: 'MISS' },
          );
          const rawClient = app.get(CACHE_REDIS_CLIENT) as {
            ttl: (k: string) => Promise<number>;
          };
          const ttl = await rawClient.ttl(key);
          expect(ttl).toBeGreaterThan(0);
          expect(ttl).toBeLessThanOrEqual(72);

          // Warm hit does not run the loader.
          loader.mockClear();
          await expect(cacheService.getOrSet(key, 60, loader)).resolves.toEqual(
            { value: { totalTasks: 3 }, status: 'HIT' },
          );
          expect(loader).not.toHaveBeenCalled();

          // Invalidation regression: after del, the next read recomputes.
          await cacheService.del(key);
          await expect(cacheService.getOrSet(key, 60, loader)).resolves.toEqual(
            { value: { totalTasks: 3 }, status: 'MISS' },
          );
          expect(loader).toHaveBeenCalledTimes(1);

          // Single-flight against the real client: clear, then fire
          // concurrent misses sharing one loader execution.
          await cacheService.del(key);
          loader.mockClear();
          const burst = await Promise.all(
            Array.from({ length: 10 }, () =>
              cacheService.getOrSet(key, 60, loader),
            ),
          );
          expect(loader).toHaveBeenCalledTimes(1);
          for (const result of burst) {
            expect(result.value).toEqual({ totalTasks: 3 });
          }
        } finally {
          await cacheService.del(key).catch(() => undefined);
          await app.close();
        }

        // Dead-port client: bounded retries then BYPASS with loader value.
        const deadClient = createRedisClient(
          'redis://localhost:6399',
          'taskflow-cache-down-test',
        );
        try {
          const downService = new CacheService(
            deadClient,
            asPinoLogger(createFakePinoLogger()),
            () => 0,
          );
          const downLoader = vi.fn().mockResolvedValue({ totalTasks: 9 });
          await expect(
            downService.getOrSet(key, 60, downLoader),
          ).resolves.toEqual({ value: { totalTasks: 9 }, status: 'BYPASS' });
          expect(downLoader).toHaveBeenCalledTimes(1);
        } finally {
          deadClient.disconnect();
        }
      } finally {
        if (previousRedisUrl === undefined) {
          delete process.env.REDIS_URL;
        } else {
          process.env.REDIS_URL = previousRedisUrl;
        }
      }
    }, 60_000);
  },
);
