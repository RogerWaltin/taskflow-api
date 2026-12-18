import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { configureApp } from '../src/app.setup.js';
import { createTestModuleBuilder } from './test-app.js';

// Phase 4 checkpoint 7 (AC4.9): with the DEFAULT configuration
// (AUTH_RATE_LIMIT_MAX=10, AUTH_RATE_LIMIT_WINDOW_SECONDS=60 — no env
// overrides in this file), the 11th login attempt within the window
// returns 429 with Retry-After. Unknown-email logins return the generic
// 401 and still count toward the limit, so no database is needed.
function fakeUnknownUserDataSource(): DataSource {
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
  } as unknown as DataSource;
}

describe('Phase 4 checkpoint 7 default rate limit (AC4.9, e2e)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    const module = await createTestModuleBuilder()
      .overrideProvider(DataSource)
      .useValue(fakeUnknownUserDataSource())
      .compile();
    app = module.createNestApplication({ bodyParser: false });
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('allows 10 logins and returns 429 with Retry-After on the 11th', async () => {
    const body = {
      email: 'nobody@example.com',
      password: 'a-long-secure-passphrase',
    };

    for (let attempt = 1; attempt <= 10; attempt += 1) {
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send(body);
      expect(response.status, `attempt ${attempt}`).toBe(401);
    }

    const blocked = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send(body)
      .expect(429);

    const retryAfter = Number(blocked.headers['retry-after']);
    expect(Number.isFinite(retryAfter)).toBe(true);
    expect(retryAfter).toBeGreaterThan(0);
    expect(retryAfter).toBeLessThanOrEqual(60);
  });
});
