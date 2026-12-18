import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { configureApp } from '../src/app.setup.js';
import { UserRole } from '../src/users/user-role.enum.js';

// Phase 4 checkpoint 6: IP rate limiting on register/login/refresh.
// A low limit (3) is configured through the validated environment before
// AppModule is imported (ConfigModule snapshots env at import time), so
// test-app is imported dynamically in beforeAll and the suite never waits
// for a real window.
const RATE_LIMIT = 3;
process.env.AUTH_RATE_LIMIT_MAX = String(RATE_LIMIT);
process.env.AUTH_RATE_LIMIT_WINDOW_SECONDS = '60';

function fakeLoginDataSource(): DataSource {
  const chain = {
    addSelect: () => chain,
    where: () => chain,
    getOne: async () => null,
  };
  let nextId = 0;
  const repository = {
    createQueryBuilder: () => chain,
    findOneBy: async () => null,
    create: (value: Record<string, unknown>) => value,
    save: async (value: Record<string, unknown>) => ({
      ...value,
      id: `00000000-0000-4000-8000-${String(++nextId).padStart(12, '0')}`,
      createdAt: new Date(),
      updatedAt: new Date(),
    }),
    update: async () => ({ affected: 0 }),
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

describe('Phase 4 checkpoint 6 rate limiting (e2e)', () => {
  let app: INestApplication<App>;
  const previousMax = process.env.AUTH_RATE_LIMIT_MAX;
  const previousWindow = process.env.AUTH_RATE_LIMIT_WINDOW_SECONDS;

  const server = () => request.agent(app.getHttpServer());

  beforeAll(async () => {
    const { createTestModuleBuilder } = await import('./test-app.js');

    const module = await createTestModuleBuilder()
      .overrideProvider(DataSource)
      .useValue(fakeLoginDataSource())
      .compile();
    app = module.createNestApplication({ bodyParser: false });
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    if (previousMax === undefined) delete process.env.AUTH_RATE_LIMIT_MAX;
    else process.env.AUTH_RATE_LIMIT_MAX = previousMax;
    if (previousWindow === undefined)
      delete process.env.AUTH_RATE_LIMIT_WINDOW_SECONDS;
    else process.env.AUTH_RATE_LIMIT_WINDOW_SECONDS = previousWindow;
  });

  it('allows requests below the limit and returns 429 with Retry-After above it (login)', async () => {
    // Unknown email -> the generic 401. The limiter counts these attempts.
    for (let attempt = 0; attempt < RATE_LIMIT; attempt += 1) {
      await server()
        .post('/api/v1/auth/login')
        .send({
          email: 'unknown@example.com',
          password: 'a-long-secure-passphrase',
        })
        .expect(401);
    }

    const blocked = await server()
      .post('/api/v1/auth/login')
      .send({
        email: 'unknown@example.com',
        password: 'a-long-secure-passphrase',
      })
      .expect(429);

    const retryAfter = Number(blocked.headers['retry-after']);
    expect(Number.isFinite(retryAfter)).toBe(true);
    expect(retryAfter).toBeGreaterThan(0);
    expect(retryAfter).toBeLessThanOrEqual(60);
  });

  it('throttles refresh independently', async () => {
    for (let attempt = 0; attempt < RATE_LIMIT; attempt += 1) {
      await server()
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: 'not-a-real-refresh-token' })
        .expect(401);
    }

    const blocked = await server()
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: 'not-a-real-refresh-token' })
      .expect(429);
    expect(blocked.headers['retry-after']).toBeDefined();
  });

  it('throttles register independently', async () => {
    const body = {
      organizationName: 'Rate Limited Org',
      name: 'Rate Limited User',
      email: 'rate-limited@example.com',
      password: 'a-long-secure-passphrase',
    };

    for (let attempt = 0; attempt < RATE_LIMIT; attempt += 1) {
      await server().post('/api/v1/auth/register').send(body).expect(201);
    }

    await server().post('/api/v1/auth/register').send(body).expect(429);
  });

  it('does not throttle unrelated endpoints', async () => {
    const { issueTestAuthorization } = await import('./test-app.js');
    const authorization = issueTestAuthorization(app, {
      organizationId: '11111111-1111-4111-8111-111111111111',
      role: UserRole.ADMIN,
    });

    for (let attempt = 0; attempt < RATE_LIMIT + 2; attempt += 1) {
      await server()
        .get('/api/v1/projects')
        .set('Authorization', authorization)
        .expect(200);
    }
  });
});
