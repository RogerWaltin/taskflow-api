import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { configureApp } from '../src/app.setup.js';
import { CacheKeys } from '../src/cache/cache-keys.js';
import { CACHE_REDIS_CLIENT } from '../src/redis/redis.constants.js';
import { createTestModuleBuilder, issueTestAuthorization } from './test-app.js';
import { FakeCacheRedisClient } from './support/fake-cache-redis.js';

/**
 * Fast-suite coverage of GET /projects/:id/stats: in-memory
 * repositories plus the fake cache Redis client wired in
 * `createTestModuleBuilder`, so run-to-run behaviour (MISS then HIT,
 * tenant isolation ahead of any cache hit) is exercised end to end
 * over HTTP without external services. The PostgreSQL aggregate
 * itself is covered by the opt-in integration suite.
 */
describe('Phase 6 project statistics (e2e)', () => {
  const orgId = '11111111-1111-4111-8111-111111111111';
  const otherOrgId = '22222222-2222-4222-8222-222222222222';
  let app: INestApplication<App>;
  let authorization: string;
  let cacheRedis: FakeCacheRedisClient;

  const api = () => request(app.getHttpServer());

  async function createProject(key: string): Promise<string> {
    const response = await api()
      .post('/api/v1/projects')
      .set('Authorization', authorization)
      .send({ key, name: 'Stats Project' })
      .expect(201);
    return (response.body as { id: string }).id;
  }

  async function createTask(projectId: string, title: string): Promise<string> {
    const response = await api()
      .post(`/api/v1/projects/${projectId}/tasks`)
      .set('Authorization', authorization)
      .send({ title })
      .expect(201);
    return (response.body as { id: string }).id;
  }

  async function transition(taskId: string, status: string): Promise<void> {
    await api()
      .patch(`/api/v1/tasks/${taskId}`)
      .set('Authorization', authorization)
      .send({ status })
      .expect(200);
  }

  async function taskInStatus(
    projectId: string,
    title: string,
    target: 'TODO' | 'IN_PROGRESS' | 'IN_REVIEW' | 'DONE',
  ): Promise<string> {
    const taskId = await createTask(projectId, title);
    if (target === 'TODO') return taskId;
    await transition(taskId, 'IN_PROGRESS');
    if (target === 'IN_PROGRESS') return taskId;
    await transition(taskId, 'IN_REVIEW');
    if (target === 'IN_REVIEW') return taskId;
    await transition(taskId, 'DONE');
    return taskId;
  }

  beforeEach(async () => {
    const module = await createTestModuleBuilder().compile();
    app = module.createNestApplication({ bodyParser: false });
    configureApp(app);
    await app.init();
    authorization = issueTestAuthorization(app, { organizationId: orgId });
    cacheRedis = app.get(CACHE_REDIS_CLIENT) as FakeCacheRedisClient;
  });

  afterEach(async () => {
    await app.close();
  });

  it('returns zero counts for a project with no tasks', async () => {
    const projectId = await createProject('ST00');

    const response = await api()
      .get(`/api/v1/projects/${projectId}/stats`)
      .set('Authorization', authorization)
      .expect(200);

    expect(response.body).toEqual({
      totalTasks: 0,
      todo: 0,
      inProgress: 0,
      inReview: 0,
      done: 0,
    });
    expect(response.headers['x-cache']).toBe('MISS');
  });

  it('returns per-status counts and caches them (MISS then HIT)', async () => {
    const projectId = await createProject('ST01');
    await taskInStatus(projectId, 'todo one', 'TODO');
    await taskInStatus(projectId, 'todo two', 'TODO');
    await taskInStatus(projectId, 'wip', 'IN_PROGRESS');
    await taskInStatus(projectId, 'review', 'IN_REVIEW');
    await taskInStatus(projectId, 'shipped', 'DONE');

    const first = await api()
      .get(`/api/v1/projects/${projectId}/stats`)
      .set('Authorization', authorization)
      .expect(200);

    expect(first.body).toEqual({
      totalTasks: 5,
      todo: 2,
      inProgress: 1,
      inReview: 1,
      done: 1,
    });
    expect(first.headers['x-cache']).toBe('MISS');

    // The MISS stored its result under the tenant-scoped stats key.
    const cacheKey = CacheKeys.projectStatistics(orgId, projectId);
    expect(cacheRedis.peek(cacheKey)).toBe(JSON.stringify(first.body));

    // Mutating tasks after the MISS publishes task events; the cache
    // invalidation listener (Phase 6 Checkpoint 4) drops the stale
    // entry, so the next read is a fresh MISS with updated counts …
    await taskInStatus(projectId, 'late task', 'TODO');
    const second = await api()
      .get(`/api/v1/projects/${projectId}/stats`)
      .set('Authorization', authorization)
      .expect(200);

    expect(second.body).toEqual({
      totalTasks: 6,
      todo: 3,
      inProgress: 1,
      inReview: 1,
      done: 1,
    });
    expect(second.headers['x-cache']).toBe('MISS');

    // … and an immediate repeat is served from the cache again.
    const third = await api()
      .get(`/api/v1/projects/${projectId}/stats`)
      .set('Authorization', authorization)
      .expect(200);

    expect(third.body).toEqual(second.body);
    expect(third.headers['x-cache']).toBe('HIT');
  });

  it('does not leak cached statistics across organisations', async () => {
    const projectId = await createProject('ST02');
    await taskInStatus(projectId, 'secret counts', 'DONE');

    // Warm the cache as the owning organisation.
    await api()
      .get(`/api/v1/projects/${projectId}/stats`)
      .set('Authorization', authorization)
      .expect(200);

    const foreignAuthorization = issueTestAuthorization(app, {
      organizationId: otherOrgId,
    });
    const response = await api()
      .get(`/api/v1/projects/${projectId}/stats`)
      .set('Authorization', foreignAuthorization)
      .expect(404);

    expect(response.body).not.toHaveProperty('totalTasks');
    expect(response.headers['x-cache']).toBeUndefined();
  });

  it('returns 404 for a missing project', async () => {
    const missingId = '33333333-3333-4333-8333-333333333333';
    await api()
      .get(`/api/v1/projects/${missingId}/stats`)
      .set('Authorization', authorization)
      .expect(404);
  });
});
