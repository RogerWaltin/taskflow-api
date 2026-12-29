import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { configureApp } from '../src/app.setup.js';
import { CACHE_REDIS_CLIENT } from '../src/redis/redis.constants.js';
import { createRedisClient } from '../src/redis/redis.module.js';

// Opt-in multi-instance drill: needs the real cache Redis. Two Nest
// applications (instances A and B) share one Redis-backed throttler
// store; allowance consumed against A must block requests to B.
//
//   docker compose up -d redis-cache
//   $env:REDIS_INTEGRATION_TEST_URL='redis://localhost:6379'
//   npm test -- test/rate-limit-distributed.integration.spec.ts
const redisIntegrationUrl = process.env.REDIS_INTEGRATION_TEST_URL;
const RATE_LIMIT = 3;
process.env.AUTH_RATE_LIMIT_MAX = String(RATE_LIMIT);
process.env.AUTH_RATE_LIMIT_WINDOW_SECONDS = '60';

function fakeLoginDataSource(): DataSource {
  const chain = {
    addSelect: () => chain,
    where: () => chain,
    getOne: async () => null,
  };
  const repository = {
    createQueryBuilder: () => chain,
    findOneBy: async () => null,
  };
  return {
    isInitialized: false,
    manager: {},
    destroy: async () => undefined,
    getRepository: () => repository,
    transaction: async (work: (manager: unknown) => unknown) =>
      work({ getRepository: () => repository }),
  } as unknown as DataSource;
}

describe.skipIf(!redisIntegrationUrl)(
  'distributed rate limiting (real Redis, two instances)',
  () => {
    let appA: INestApplication<App>;
    let appB: INestApplication<App>;
    let sharedClient: ReturnType<typeof createRedisClient>;
    const previousMax = process.env.AUTH_RATE_LIMIT_MAX;
    const previousWindow = process.env.AUTH_RATE_LIMIT_WINDOW_SECONDS;

    const loginBody = {
      email: 'unknown@example.com',
      password: 'a-long-secure-passphrase',
    };

    async function deleteThrottleKeys(): Promise<void> {
      const keys: string[] = [];
      let cursor = '0';
      do {
        const [nextCursor, batch] = (await sharedClient.scan(
          cursor,
          'MATCH',
          'throttle:*',
          'COUNT',
          100,
        )) as [string, string[]];
        cursor = nextCursor;
        keys.push(...batch);
      } while (cursor !== '0');
      if (keys.length > 0) {
        await sharedClient.del(...keys);
      }
    }

    beforeAll(async () => {
      const { createTestModuleBuilder } = await import('./test-app.js');
      sharedClient = createRedisClient(
        redisIntegrationUrl as string,
        'taskflow-throttle-integration',
      );
      await deleteThrottleKeys();

      const buildApp = async (): Promise<INestApplication<App>> => {
        const module = await createTestModuleBuilder()
          .overrideProvider(DataSource)
          .useValue(fakeLoginDataSource())
          .overrideProvider(CACHE_REDIS_CLIENT)
          .useValue(sharedClient)
          .compile();
        const app = module.createNestApplication({ bodyParser: false });
        configureApp(app);
        await app.init();
        return app;
      };

      appA = await buildApp();
      appB = await buildApp();
    });

    afterAll(async () => {
      await deleteThrottleKeys().catch(() => undefined);
      sharedClient.disconnect();
      await appA?.close();
      await appB?.close();
      if (previousMax === undefined) delete process.env.AUTH_RATE_LIMIT_MAX;
      else process.env.AUTH_RATE_LIMIT_MAX = previousMax;
      if (previousWindow === undefined) {
        delete process.env.AUTH_RATE_LIMIT_WINDOW_SECONDS;
      } else {
        process.env.AUTH_RATE_LIMIT_WINDOW_SECONDS = previousWindow;
      }
    });

    it('shares one allowance across instances: A consumes it, B is blocked', async () => {
      for (let attempt = 0; attempt < RATE_LIMIT; attempt += 1) {
        await request(appA.getHttpServer())
          .post('/api/v1/auth/login')
          .send(loginBody)
          .expect(401);
      }

      // Instance B has its own in-memory nothing — only the shared
      // Redis counter can block this first B request.
      const blockedOnB = await request(appB.getHttpServer())
        .post('/api/v1/auth/login')
        .send(loginBody)
        .expect(429);
      expect(blockedOnB.headers['retry-after']).toBeDefined();

      // And instance A stays blocked too.
      await request(appA.getHttpServer())
        .post('/api/v1/auth/login')
        .send(loginBody)
        .expect(429);
    }, 30_000);
  },
);
