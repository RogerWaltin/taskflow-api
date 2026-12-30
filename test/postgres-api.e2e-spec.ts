import { randomUUID } from 'node:crypto';
import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import {
  createMigratedTestDataSource,
  insertOrganization,
  insertUser,
  truncateAllTables,
} from './support/repository-test-database.js';
import { assertSafeTestDatabaseUrl } from './support/safe-test-database.js';
import { CACHE_REDIS_CLIENT } from '../src/redis/redis.constants.js';
import {
  NOTIFICATIONS_QUEUE,
  NOTIFICATIONS_WORKER,
} from '../src/notifications/notifications.constants.js';
import { issueTestAuthorization } from './test-app.js';
import { FakeCacheRedisClient } from './support/fake-cache-redis.js';
import { FakeNotificationsQueue } from './support/fake-notifications-queue.js';

const databaseTestUrl = process.env.DATABASE_TEST_URL;
const safeTestDatabase = databaseTestUrl
  ? assertSafeTestDatabaseUrl(databaseTestUrl)
  : undefined;

// Opt-in: this suite boots the real application against PostgreSQL and
// truncates its tables between tests. The DataSource provider is replaced with
// the guarded test connection, but projects and tasks are NOT overridden, so
// the production repository bindings are the ones under test.
//
//   $env:DATABASE_TEST_URL='postgresql://taskflow:taskflow@localhost:5433/taskflow_test'
//   npm run test:e2e -- --no-file-parallelism test/postgres-api.e2e-spec.ts
describe.skipIf(!safeTestDatabase)(
  'PostgreSQL-backed API regression (e2e)',
  () => {
    const orgA = '11111111-1111-4111-8111-111111111111';
    const orgB = '22222222-2222-4222-8222-222222222222';
    const assigneeId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const orgBUserId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

    let app: INestApplication<App>;
    let dataSource: DataSource;
    let authorization: string;

    const api = () =>
      request.agent(app.getHttpServer()).set('Authorization', authorization);

    beforeAll(async () => {
      dataSource = await createMigratedTestDataSource(
        safeTestDatabase?.url as string,
      );

      // Only the DataSource is real (PostgreSQL is the subject of this
      // suite); the Redis-backed providers use the fast-suite fakes as
      // in test/test-app.ts, so throttled auth routes never dial a real
      // Redis and shutdown never waits on a real BullMQ worker.
      const notificationsWorker = {
        on: () => notificationsWorker,
        close: async () => undefined,
      };
      const module = await Test.createTestingModule({
        imports: [AppModule],
      })
        .overrideProvider(DataSource)
        .useValue(dataSource)
        .overrideProvider(CACHE_REDIS_CLIENT)
        .useValue(new FakeCacheRedisClient())
        .overrideProvider(NOTIFICATIONS_QUEUE)
        .useValue(new FakeNotificationsQueue())
        .overrideProvider(NOTIFICATIONS_WORKER)
        .useValue(notificationsWorker)
        .compile();

      app = module.createNestApplication({ bodyParser: false });
      configureApp(app);
      await app.init();
      // The token subject must be a user that exists in the database:
      // task creation now stores it as created_by_id (FK to users).
      authorization = issueTestAuthorization(app, {
        organizationId: orgA,
        userId: assigneeId,
      });
    });

    afterAll(async () => {
      if (app) {
        await app.close();
      }

      if (dataSource?.isInitialized) {
        await dataSource.destroy();
      }
    });

    beforeEach(async () => {
      await truncateAllTables(dataSource);
      await insertOrganization(dataSource, 'Organization A', orgA);
      await insertOrganization(dataSource, 'Organization B', orgB);
      await insertUser(dataSource, orgA, 'Assignee A', assigneeId);
      await insertUser(dataSource, orgB, 'User B', orgBUserId);
    });

    async function createProject(
      organizationId = orgA,
      key = 'AB',
      name = 'Alpha',
    ): Promise<{ id: string; key: string }> {
      const response = await api()
        .post('/api/v1/projects')
        .set(
          'Authorization',
          issueTestAuthorization(app, {
            organizationId: organizationId,
            userId: organizationId === orgB ? orgBUserId : assigneeId,
          }),
        )
        .send({ key, name })
        .expect(201);

      return response.body;
    }

    async function createTask(
      projectId: string,
      payload: Record<string, unknown> = { title: 'A task' },
      organizationId = orgA,
    ): Promise<Record<string, unknown>> {
      const response = await api()
        .post(`/api/v1/projects/${projectId}/tasks`)
        .set(
          'Authorization',
          issueTestAuthorization(app, {
            organizationId: organizationId,
            userId: organizationId === orgB ? orgBUserId : assigneeId,
          }),
        )
        .send(payload)
        .expect(201);

      return response.body;
    }

    it('serves the project lifecycle through PostgreSQL', async () => {
      const created = await createProject();

      expect(created).toMatchObject({
        key: 'AB',
        name: 'Alpha',
        description: null,
        status: 'ACTIVE',
      });
      expect(created).not.toHaveProperty('organizationId');
      expect(created).not.toHaveProperty('nextTaskNumber');

      const fetched = await api()
        .get(`/api/v1/projects/${created.id}`)
        .set(
          'Authorization',
          issueTestAuthorization(app, {
            organizationId: orgA,
            userId: assigneeId,
          }),
        )
        .expect(200);
      expect(fetched.body).toEqual(created);

      const listed = await api()
        .get('/api/v1/projects?sort=name')
        .set(
          'Authorization',
          issueTestAuthorization(app, {
            organizationId: orgA,
            userId: assigneeId,
          }),
        )
        .expect(200);
      expect(
        listed.body.data.map((project: { id: string }) => project.id),
      ).toEqual([created.id]);
      expect(listed.body.meta).toMatchObject({
        page: 1,
        limit: 20,
        total: 1,
        totalPages: 1,
      });

      const updated = await api()
        .patch(`/api/v1/projects/${created.id}`)
        .set(
          'Authorization',
          issueTestAuthorization(app, {
            organizationId: orgA,
            userId: assigneeId,
          }),
        )
        .send({ name: 'Renamed', status: 'ARCHIVED' })
        .expect(200);
      expect(updated.body).toMatchObject({
        id: created.id,
        name: 'Renamed',
        status: 'ARCHIVED',
      });

      await api()
        .delete(`/api/v1/projects/${created.id}`)
        .set(
          'Authorization',
          issueTestAuthorization(app, {
            organizationId: orgA,
            userId: assigneeId,
          }),
        )
        .expect(204);

      await api()
        .get(`/api/v1/projects/${created.id}`)
        .set(
          'Authorization',
          issueTestAuthorization(app, {
            organizationId: orgA,
            userId: assigneeId,
          }),
        )
        .expect(404);
    });

    it('paginates projects in the database', async () => {
      const first = await createProject(orgA, 'P1', 'One');
      const second = await createProject(orgA, 'P2', 'Two');
      const third = await createProject(orgA, 'P3', 'Three');

      const pageOne = await api()
        .get('/api/v1/projects?page=1&limit=2')
        .set(
          'Authorization',
          issueTestAuthorization(app, {
            organizationId: orgA,
            userId: assigneeId,
          }),
        )
        .expect(200);
      const pageTwo = await api()
        .get('/api/v1/projects?page=2&limit=2')
        .set(
          'Authorization',
          issueTestAuthorization(app, {
            organizationId: orgA,
            userId: assigneeId,
          }),
        )
        .expect(200);

      expect(pageOne.body.meta).toMatchObject({
        page: 1,
        limit: 2,
        total: 3,
        totalPages: 2,
      });
      expect(pageOne.body.data).toHaveLength(2);
      expect(pageTwo.body.meta.total).toBe(3);
      expect(pageTwo.body.data).toHaveLength(1);

      const returnedIds = [
        ...pageOne.body.data.map((project: { id: string }) => project.id),
        ...pageTwo.body.data.map((project: { id: string }) => project.id),
      ];
      expect(new Set(returnedIds)).toEqual(
        new Set([first.id, second.id, third.id]),
      );
    });

    it('creates tasks, allocates numbers, and serves filtered lists through PostgreSQL', async () => {
      const project = await createProject();

      const first = await createTask(project.id, { title: 'First task' });
      const second = await createTask(project.id, {
        title: 'Second task',
        priority: 'HIGH',
        assigneeId,
        dueDate: '2026-05-01T00:00:00.000Z',
      });

      expect(first).toMatchObject({
        projectId: project.id,
        number: 1,
        key: 'AB-1',
        status: 'TODO',
        priority: 'MEDIUM',
        assigneeId: null,
        dueDate: null,
      });
      expect(second).toMatchObject({
        number: 2,
        key: 'AB-2',
        priority: 'HIGH',
        assigneeId,
        dueDate: '2026-05-01T00:00:00.000Z',
      });

      const listed = await api()
        .get(`/api/v1/projects/${project.id}/tasks`)
        .set(
          'Authorization',
          issueTestAuthorization(app, {
            organizationId: orgA,
            userId: assigneeId,
          }),
        )
        .expect(200);
      expect(
        listed.body.data.map((task: { number: number }) => task.number),
      ).toEqual([2, 1]);
      expect(listed.body.meta.total).toBe(2);

      const filtered = await api()
        .get(`/api/v1/projects/${project.id}/tasks?priority=HIGH`)
        .set(
          'Authorization',
          issueTestAuthorization(app, {
            organizationId: orgA,
            userId: assigneeId,
          }),
        )
        .expect(200);
      expect(
        filtered.body.data.map((task: { number: number }) => task.number),
      ).toEqual([2]);

      const unassigned = await api()
        .get(`/api/v1/projects/${project.id}/tasks?unassigned=true`)
        .set(
          'Authorization',
          issueTestAuthorization(app, {
            organizationId: orgA,
            userId: assigneeId,
          }),
        )
        .expect(200);
      expect(
        unassigned.body.data.map((task: { number: number }) => task.number),
      ).toEqual([1]);

      const updated = await api()
        .patch(`/api/v1/tasks/${first.id}`)
        .set(
          'Authorization',
          issueTestAuthorization(app, {
            organizationId: orgA,
            userId: assigneeId,
          }),
        )
        .send({ title: 'Renamed task', status: 'IN_PROGRESS' })
        .expect(200);
      expect(updated.body).toMatchObject({
        id: first.id,
        title: 'Renamed task',
        status: 'IN_PROGRESS',
        number: 1,
      });

      const fetched = await api()
        .get(`/api/v1/tasks/${first.id}`)
        .set(
          'Authorization',
          issueTestAuthorization(app, {
            organizationId: orgA,
            userId: assigneeId,
          }),
        )
        .expect(200);
      expect(fetched.body).toEqual(updated.body);

      await api()
        .delete(`/api/v1/tasks/${first.id}`)
        .set(
          'Authorization',
          issueTestAuthorization(app, {
            organizationId: orgA,
            userId: assigneeId,
          }),
        )
        .expect(204);

      await api()
        .get(`/api/v1/tasks/${first.id}`)
        .set(
          'Authorization',
          issueTestAuthorization(app, {
            organizationId: orgA,
            userId: assigneeId,
          }),
        )
        .expect(404);
    });

    it('bulk creates tasks atomically with sequential task numbers', async () => {
      const project = await createProject();
      const response = await api()
        .post(`/api/v1/projects/${project.id}/tasks/bulk`)
        .set(
          'Authorization',
          issueTestAuthorization(app, {
            organizationId: orgA,
            userId: assigneeId,
          }),
        )
        .send({
          tasks: [
            { title: 'Bulk task one', priority: 'HIGH' },
            { title: 'Bulk task two' },
          ],
        })
        .expect(201);

      expect(response.body).toHaveLength(2);
      expect(
        response.body.map((task: { number: number }) => task.number),
      ).toEqual([1, 2]);
      expect(response.body.map((task: { key: string }) => task.key)).toEqual([
        'AB-1',
        'AB-2',
      ]);

      const rows = await dataSource.query<{ next_task_number: number }[]>(
        `SELECT next_task_number
         FROM projects
         WHERE id = $1 AND organization_id = $2`,
        [project.id, orgA],
      );
      expect(rows[0]?.next_task_number).toBe(3);
    });

    it('rejects a batch with an invalid item and persists nothing', async () => {
      const project = await createProject();
      const tasks = Array.from({ length: 40 }, (_, index) => ({
        title: index === 36 ? '' : `Bulk task ${index + 1}`,
      }));

      const response = await api()
        .post(`/api/v1/projects/${project.id}/tasks/bulk`)
        .set(
          'Authorization',
          issueTestAuthorization(app, {
            organizationId: orgA,
            userId: assigneeId,
          }),
        )
        .send({ tasks })
        .expect(400);

      // Envelope v2: field and message are separate (Phase 2's 422 +
      // prefixed-message shape was retired); nothing persists either way.
      expect(response.body.error.code).toBe('VALIDATION_FAILED');
      expect(response.body.error.details).toContainEqual(
        expect.objectContaining({ field: 'tasks.36.title' }),
      );
      expect(JSON.stringify(response.body)).toContain(
        'title must be longer than or equal to 1 characters',
      );

      const counts = await dataSource.query<
        { task_count: number; next_task_number: number }[]
      >(
        `SELECT
           (SELECT COUNT(*)::int FROM tasks
            WHERE organization_id = $1 AND project_id = $2) AS task_count,
           next_task_number
         FROM projects
         WHERE organization_id = $1 AND id = $2`,
        [orgA, project.id],
      );
      expect(counts[0]).toEqual({ task_count: 0, next_task_number: 1 });
    });

    it('rejects an empty bulk request', async () => {
      const project = await createProject();
      await api()
        .post(`/api/v1/projects/${project.id}/tasks/bulk`)
        .set(
          'Authorization',
          issueTestAuthorization(app, {
            organizationId: orgA,
            userId: assigneeId,
          }),
        )
        .send({ tasks: [] })
        .expect(400);
    });

    it('rejects a bulk request with more than fifty items', async () => {
      const project = await createProject();
      const tasks = Array.from({ length: 51 }, (_, index) => ({
        title: `Task ${index + 1}`,
      }));
      await api()
        .post(`/api/v1/projects/${project.id}/tasks/bulk`)
        .set(
          'Authorization',
          issueTestAuthorization(app, {
            organizationId: orgA,
            userId: assigneeId,
          }),
        )
        .send({ tasks })
        .expect(400);
    });

    it('allocates distinct task numbers for concurrent creates', async () => {
      const project = await createProject();

      const responses = await Promise.all(
        Array.from({ length: 5 }, (_, index) =>
          api()
            .post(`/api/v1/projects/${project.id}/tasks`)
            .set(
              'Authorization',
              issueTestAuthorization(app, {
                organizationId: orgA,
                userId: assigneeId,
              }),
            )
            .send({ title: `Concurrent task ${index + 1}` })
            .expect(201),
        ),
      );

      expect(
        responses
          .map((response) => response.body.number as number)
          .sort((a, b) => a - b),
      ).toEqual([1, 2, 3, 4, 5]);

      const rows = await dataSource.query<{ next_task_number: number }[]>(
        'SELECT next_task_number FROM projects WHERE id = $1',
        [project.id],
      );
      expect(rows[0]?.next_task_number).toBe(6);
    });

    it('keeps organization scopes isolated through PostgreSQL', async () => {
      const project = await createProject(orgA);
      const task = await createTask(project.id);

      await api()
        .get(`/api/v1/projects/${project.id}`)
        .set(
          'Authorization',
          issueTestAuthorization(app, {
            organizationId: orgB,
            userId: assigneeId,
          }),
        )
        .expect(404);

      await api()
        .post(`/api/v1/projects/${project.id}/tasks`)
        .set(
          'Authorization',
          issueTestAuthorization(app, {
            organizationId: orgB,
            userId: assigneeId,
          }),
        )
        .send({ title: 'Cross-tenant task' })
        .expect(404);

      await api()
        .get(`/api/v1/projects/${project.id}/tasks`)
        .set(
          'Authorization',
          issueTestAuthorization(app, {
            organizationId: orgB,
            userId: assigneeId,
          }),
        )
        .expect(404);

      await api()
        .get(`/api/v1/tasks/${task.id}`)
        .set(
          'Authorization',
          issueTestAuthorization(app, {
            organizationId: orgB,
            userId: assigneeId,
          }),
        )
        .expect(404);

      await api()
        .delete(`/api/v1/projects/${project.id}`)
        .set(
          'Authorization',
          issueTestAuthorization(app, {
            organizationId: orgB,
            userId: assigneeId,
          }),
        )
        .expect(404);

      await api()
        .get(`/api/v1/projects/${project.id}`)
        .set(
          'Authorization',
          issueTestAuthorization(app, {
            organizationId: orgA,
            userId: assigneeId,
          }),
        )
        .expect(200);
    });

    it('deletes a project and its tasks from PostgreSQL', async () => {
      const project = await createProject();
      const task = await createTask(project.id);

      await api()
        .delete(`/api/v1/projects/${project.id}`)
        .set(
          'Authorization',
          issueTestAuthorization(app, {
            organizationId: orgA,
            userId: assigneeId,
          }),
        )
        .expect(204);

      await api()
        .get(`/api/v1/tasks/${task.id}`)
        .set(
          'Authorization',
          issueTestAuthorization(app, {
            organizationId: orgA,
            userId: assigneeId,
          }),
        )
        .expect(404);

      const rows = await dataSource.query<{ count: number }[]>(
        'SELECT COUNT(*)::int AS count FROM tasks',
      );
      expect(rows[0]?.count).toBe(0);
    });

    it('walks the organization-wide task feed without gaps or duplicates', async () => {
      const project = await createProject();
      for (let index = 0; index < 45; index += 1) {
        await createTask(project.id, { title: `Feed task ${index + 1}` });
      }

      const pages: Record<string, unknown>[][] = [];
      let cursor: string | null = null;
      for (let page = 0; page < 3; page += 1) {
        const response = await api()
          .get(
            `/api/v1/tasks?limit=20${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`,
          )
          .set(
            'Authorization',
            issueTestAuthorization(app, {
              organizationId: orgA,
              userId: assigneeId,
            }),
          )
          .expect(200);
        pages.push(response.body.data as Record<string, unknown>[]);
        cursor = response.body.meta.nextCursor as string | null;
        expect(response.body.meta.hasMore).toBe(page < 2);
      }

      expect(pages.map((page) => page.length)).toEqual([20, 20, 5]);
      const ids = pages.flat().map((task) => task.id);
      expect(new Set(ids).size).toBe(45);
      expect(cursor).toBeNull();

      await api()
        .get('/api/v1/tasks?limit=20&cursor=not-a-valid-cursor')
        .set(
          'Authorization',
          issueTestAuthorization(app, {
            organizationId: orgA,
            userId: assigneeId,
          }),
        )
        .expect(400);

      // MAX_PAGE_SIZE is the single configured source of truth (capped at 500 by env validation).
      await api()
        .get('/api/v1/tasks?limit=501')
        .set(
          'Authorization',
          issueTestAuthorization(app, {
            organizationId: orgA,
            userId: assigneeId,
          }),
        )
        .expect(400);
    });

    it('preserves microsecond timestamp ordering across cursor boundaries', async () => {
      const project = await createProject();
      const older = await createTask(project.id, {
        title: 'Older microsecond task',
      });
      const middle = await createTask(project.id, {
        title: 'Middle microsecond task',
      });
      const newer = await createTask(project.id, {
        title: 'Newer microsecond task',
      });

      await dataSource.query(
        'UPDATE tasks SET created_at = $1::timestamptz WHERE id = $2',
        ['2026-12-01T12:00:00.123454Z', older.id],
      );
      await dataSource.query(
        'UPDATE tasks SET created_at = $1::timestamptz WHERE id = $2',
        ['2026-12-01T12:00:00.123455Z', middle.id],
      );
      await dataSource.query(
        'UPDATE tasks SET created_at = $1::timestamptz WHERE id = $2',
        ['2026-12-01T12:00:00.123456Z', newer.id],
      );

      const titles: string[] = [];
      let cursor: string | null = null;
      for (let page = 0; page < 3; page += 1) {
        const response = await api()
          .get(
            `/api/v1/tasks?limit=1${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`,
          )
          .set(
            'Authorization',
            issueTestAuthorization(app, {
              organizationId: orgA,
              userId: assigneeId,
            }),
          )
          .expect(200);
        titles.push(response.body.data[0].title as string);
        cursor = response.body.meta.nextCursor as string | null;
      }

      expect(titles).toEqual([
        'Newer microsecond task',
        'Middle microsecond task',
        'Older microsecond task',
      ]);
      expect(cursor).toBeNull();
    });

    it('applies project, status, and assignee filters to the task feed', async () => {
      const projectA = await createProject(orgA, 'FA', 'Filter project A');
      const projectB = await createProject(orgA, 'FB', 'Filter project B');
      const assignedTask = await createTask(projectA.id, {
        title: 'Assigned in-progress task',
        assigneeId,
      });
      await api()
        .patch(`/api/v1/tasks/${assignedTask.id}`)
        .set(
          'Authorization',
          issueTestAuthorization(app, {
            organizationId: orgA,
            userId: assigneeId,
          }),
        )
        .send({ status: 'IN_PROGRESS' })
        .expect(200);
      await createTask(projectA.id, { title: 'Unassigned TODO task' });
      await createTask(projectB.id, { title: 'Other project TODO task' });

      const projectResponse = await api()
        .get(`/api/v1/tasks?projectId=${projectA.id}`)
        .set(
          'Authorization',
          issueTestAuthorization(app, {
            organizationId: orgA,
            userId: assigneeId,
          }),
        )
        .expect(200);
      expect(projectResponse.body.data).toHaveLength(2);
      expect(
        projectResponse.body.data.every(
          (task: { project: { id: string } }) =>
            task.project.id === projectA.id,
        ),
      ).toBe(true);

      const statusResponse = await api()
        .get('/api/v1/tasks?status=IN_PROGRESS')
        .set(
          'Authorization',
          issueTestAuthorization(app, {
            organizationId: orgA,
            userId: assigneeId,
          }),
        )
        .expect(200);
      expect(
        statusResponse.body.data.map((task: { id: string }) => task.id),
      ).toContain(assignedTask.id);

      const assigneeResponse = await api()
        .get(`/api/v1/tasks?assigneeId=${assigneeId}`)
        .set(
          'Authorization',
          issueTestAuthorization(app, {
            organizationId: orgA,
            userId: assigneeId,
          }),
        )
        .expect(200);
      expect(
        assigneeResponse.body.data.map((task: { id: string }) => task.id),
      ).toEqual([assignedTask.id]);
    });

    it('keeps the task feed scoped to the requesting organization', async () => {
      const projectA = await createProject(orgA, 'AA', 'Organization A');
      const projectB = await createProject(orgB, 'BB', 'Organization B');
      await createTask(projectA.id, { title: 'Private A task' }, orgA);
      await createTask(projectB.id, { title: 'Private B task' }, orgB);

      const response = await api()
        .get('/api/v1/tasks')
        .set(
          'Authorization',
          issueTestAuthorization(app, {
            organizationId: orgA,
            userId: assigneeId,
          }),
        )
        .expect(200);

      expect(response.body.data).toHaveLength(1);
      expect(response.body.data[0].title).toBe('Private A task');
    });

    it('rejects task changes in an archived project', async () => {
      const project = await createProject();
      const task = await createTask(project.id);

      await api()
        .patch(`/api/v1/projects/${project.id}`)
        .set(
          'Authorization',
          issueTestAuthorization(app, {
            organizationId: orgA,
            userId: assigneeId,
          }),
        )
        .send({ status: 'ARCHIVED' })
        .expect(200);

      await api()
        .post(`/api/v1/projects/${project.id}/tasks`)
        .set(
          'Authorization',
          issueTestAuthorization(app, {
            organizationId: orgA,
            userId: assigneeId,
          }),
        )
        .send({ title: 'Blocked task' })
        .expect(409);

      await api()
        .patch(`/api/v1/tasks/${task.id}`)
        .set(
          'Authorization',
          issueTestAuthorization(app, {
            organizationId: orgA,
            userId: assigneeId,
          }),
        )
        .send({ title: 'Blocked update' })
        .expect(409);

      await api()
        .delete(`/api/v1/tasks/${task.id}`)
        .set(
          'Authorization',
          issueTestAuthorization(app, {
            organizationId: orgA,
            userId: assigneeId,
          }),
        )
        .expect(409);
    });

    it('rotates refresh tokens, detects replay, and revokes the entire family', async () => {
      const unique = randomUUID();
      const registration = await api()
        .post('/api/v1/auth/register')
        .send({
          organizationName: `Refresh Org ${unique}`,
          name: 'Refresh Test User',
          email: `refresh-${unique}@example.com`,
          password: 'a-long-secure-passphrase',
        })
        .expect(201);

      expect(registration.body).toHaveProperty('accessToken');
      expect(registration.body).toHaveProperty('refreshToken');
      expect(registration.body.user).not.toHaveProperty('passwordHash');

      const firstRefresh = registration.body.refreshToken as string;
      const rotated = await api()
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: firstRefresh })
        .expect(200);

      expect(rotated.body.refreshToken).not.toBe(firstRefresh);

      await api()
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: firstRefresh })
        .expect(401);

      await api()
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: rotated.body.refreshToken })
        .expect(401);
    });

    it('allows only one concurrent refresh and revokes the winning replacement', async () => {
      const unique = randomUUID();
      const registration = await api()
        .post('/api/v1/auth/register')
        .send({
          organizationName: `Concurrent Refresh Org ${unique}`,
          name: 'Concurrent Refresh User',
          email: `concurrent-refresh-${unique}@example.com`,
          password: 'a-long-secure-passphrase',
        })
        .expect(201);

      const originalToken = registration.body.refreshToken as string;
      const responses = await Promise.all([
        api()
          .post('/api/v1/auth/refresh')
          .send({ refreshToken: originalToken }),
        api()
          .post('/api/v1/auth/refresh')
          .send({ refreshToken: originalToken }),
      ]);

      expect(responses.map((response) => response.status).sort()).toEqual([
        200, 401,
      ]);

      const winner = responses.find((response) => response.status === 200);
      expect(winner?.body.refreshToken).toBeTruthy();

      await api()
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: winner?.body.refreshToken })
        .expect(401);
    });

    it('makes logout idempotent and invalidates the refresh family', async () => {
      const unique = randomUUID();
      const registration = await api()
        .post('/api/v1/auth/register')
        .send({
          organizationName: `Logout Org ${unique}`,
          name: 'Logout Test User',
          email: `logout-${unique}@example.com`,
          password: 'a-long-secure-passphrase',
        })
        .expect(201);

      const refreshToken = registration.body.refreshToken as string;
      await api()
        .post('/api/v1/auth/logout')
        .send({ refreshToken })
        .expect(204);
      await api()
        .post('/api/v1/auth/logout')
        .send({ refreshToken })
        .expect(204);
      await api()
        .post('/api/v1/auth/refresh')
        .send({ refreshToken })
        .expect(401);
      await api()
        .post('/api/v1/auth/logout')
        .send({ refreshToken: 'not-a-valid-token' })
        .expect(204);
    });
  },
);
