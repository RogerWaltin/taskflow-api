import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { testDataSource } from './test-data-source.js';

describe('Phase 1 regression and Phase 2 acceptance (e2e)', () => {
  const orgA = '11111111-1111-4111-8111-111111111111';
  const orgB = '22222222-2222-4222-8222-222222222222';
  const assigneeId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  let app: INestApplication<App>;
  let projectSequence = 0;

  const api = () => request(app.getHttpServer());

  async function createProject(
    organizationId = orgA,
    key?: string,
  ): Promise<{ id: string; key: string }> {
    projectSequence += 1;
    const projectKey = key ?? `P${String(projectSequence).padStart(4, '0')}`;
    const response = await api()
      .post('/api/v1/projects')
      .set('X-Org-Id', organizationId)
      .send({ key: projectKey, name: `Project ${projectKey}` })
      .expect(201);

    return { id: response.body.id, key: response.body.key };
  }

  async function createTask(
    organizationId: string,
    projectId: string,
    body: object = { title: 'Acceptance task' },
  ): Promise<{ id: string; number: number }> {
    const response = await api()
      .post(`/api/v1/projects/${projectId}/tasks`)
      .set('X-Org-Id', organizationId)
      .send(body)
      .expect(201);

    return { id: response.body.id, number: response.body.number };
  }

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(DataSource)
      .useValue(testDataSource)
      .compile();

    app = module.createNestApplication({ bodyParser: false });
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  describe('AC2.2 request edge cases', () => {
    it('validates and transforms project DTOs, and rejects invalid project IDs', async () => {
      const overPosted = await api()
        .post('/api/v1/projects')
        .set('X-Org-Id', orgA)
        .send({ key: 'TF', name: 'X', isAdmin: true })
        .expect(400);
      expect(JSON.stringify(overPosted.body.message)).toContain(
        'property isAdmin should not exist',
      );

      await api()
        .post('/api/v1/projects')
        .set('X-Org-Id', orgA)
        .send({})
        .expect(400);

      await api()
        .post('/api/v1/projects')
        .set('X-Org-Id', orgA)
        .send({ key: 'SPACE', name: '      ' })
        .expect(400);

      const normalized = await api()
        .post('/api/v1/projects')
        .set('X-Org-Id', orgA)
        .send({ key: 'tf', name: '  Normalized project  ' })
        .expect(201);
      expect(normalized.body.key).toBe('TF');
      expect(normalized.body.name).toBe('Normalized project');

      for (const key of ['T', '1AB', 'ABCDEF']) {
        await api()
          .post('/api/v1/projects')
          .set('X-Org-Id', orgA)
          .send({ key, name: 'Invalid key case' })
          .expect(400);
      }

      const project = await createProject();
      await api()
        .patch(`/api/v1/projects/${project.id}`)
        .set('X-Org-Id', orgA)
        .send({ key: 'NEW' })
        .expect(400);

      await api()
        .get('/api/v1/projects/not-a-uuid')
        .set('X-Org-Id', orgA)
        .expect(400);
    });

    it('rejects invalid pagination, repeated filters, and unsafe sort terms', async () => {
      for (const query of [
        'limit=0',
        'limit=101',
        'limit=abc',
        'page=0',
        'page=1.5',
        'status=ACTIVE&status=ARCHIVED',
        'sort=password',
        'sort=name,name',
        'sort=name,,key',
        'sort=name,key,createdAt,status',
      ]) {
        await api()
          .get(`/api/v1/projects?${query}`)
          .set('X-Org-Id', orgA)
          .expect(400);
      }

      const project = await createProject();
      await createTask(orgA, project.id, {
        title: 'Assigned task',
        assigneeId,
        priority: 'HIGH',
      });

      for (const query of [
        'unassigned=yes',
        `unassigned=true&assigneeId=${assigneeId}`,
        'assigneeId=not-a-uuid',
        'status=TODO,INVALID&priority=HIGH',
        'status=TODO&status=DONE',
        'limit=abc',
        'page=0',
        'sort=secret',
        'sort=number,number',
        'sort=number,,priority',
        'sort=number,priority,dueDate,createdAt',
      ]) {
        await api()
          .get(`/api/v1/projects/${project.id}/tasks?${query}`)
          .set('X-Org-Id', orgA)
          .expect(400);
      }
    });

    it('rejects invalid task fields and permits explicitly clearing an assignee', async () => {
      const project = await createProject();

      for (const body of [
        { title: 'Wrong-case priority', priority: 'high' },
        { title: 'Date-only due date', dueDate: '2026-11-17' },
        {
          title: 'Impossible calendar date',
          dueDate: '2026-02-30T00:00:00Z',
        },
      ]) {
        await api()
          .post(`/api/v1/projects/${project.id}/tasks`)
          .set('X-Org-Id', orgA)
          .send(body)
          .expect(400);
      }

      const task = await createTask(orgA, project.id, {
        title: 'Assigned task',
        assigneeId,
      });
      const cleared = await api()
        .patch(`/api/v1/tasks/${task.id}`)
        .set('X-Org-Id', orgA)
        .send({ assigneeId: null })
        .expect(200);
      expect(cleared.body.assigneeId).toBeNull();
    });

    it('rejects malformed JSON and prototype-sensitive JSON keys', async () => {
      await api()
        .post('/api/v1/projects')
        .set('X-Org-Id', orgA)
        .set('Content-Type', 'application/json')
        .send('{"key":"BADJS","name":')
        .expect(400);

      await api()
        .post('/api/v1/projects')
        .set('X-Org-Id', orgA)
        .set('Content-Type', 'application/json')
        .send('{"key":"PROTO","name":"Probe","__proto__":{"polluted":true}}')
        .expect(400);
      expect(({} as { polluted?: boolean }).polluted).toBeUndefined();
    });
  });

  describe('AC2.7 Phase 1 regression scenarios', () => {
    it('keeps organization scoping, tenant-local project keys, and required org headers', async () => {
      const projectA = await createProject(orgA, 'TEN1');
      const projectB = await createProject(orgB, 'TEN1');
      expect(projectB.id).not.toBe(projectA.id);

      const taskA = await createTask(orgA, projectA.id);
      await api()
        .get(`/api/v1/projects/${projectA.id}`)
        .set('X-Org-Id', orgB)
        .expect(404);
      await api()
        .get(`/api/v1/tasks/${taskA.id}`)
        .set('X-Org-Id', orgB)
        .expect(404);
      await api()
        .patch(`/api/v1/tasks/${taskA.id}`)
        .set('X-Org-Id', orgB)
        .send({ title: 'Cross-tenant update' })
        .expect(404);

      await api().get('/api/v1/projects').expect(400);
      await api().get('/api/v1/projects').set('X-Org-Id', 'abc').expect(400);
      await api()
        .get('/api/v1/route-that-does-not-exist')
        .set('X-Org-Id', orgA)
        .expect(404);
    });

    it('preserves task transitions, archived-project rules, numbering, and deletes', async () => {
      const project = await createProject();
      const first = await createTask(orgA, project.id);
      const second = await createTask(orgA, project.id);

      await api()
        .patch(`/api/v1/tasks/${first.id}`)
        .set('X-Org-Id', orgA)
        .send({ status: 'TODO' })
        .expect(200);
      await api()
        .patch(`/api/v1/tasks/${first.id}`)
        .set('X-Org-Id', orgA)
        .send({ status: 'DONE' })
        .expect(422);

      await api()
        .patch(`/api/v1/projects/${project.id}`)
        .set('X-Org-Id', orgA)
        .send({ status: 'ARCHIVED' })
        .expect(200);
      await api()
        .post(`/api/v1/projects/${project.id}/tasks`)
        .set('X-Org-Id', orgA)
        .send({ title: 'Blocked while archived' })
        .expect(409);
      await api()
        .patch(`/api/v1/tasks/${first.id}`)
        .set('X-Org-Id', orgA)
        .send({ title: 'Blocked while archived' })
        .expect(409);
      await api()
        .delete(`/api/v1/tasks/${first.id}`)
        .set('X-Org-Id', orgA)
        .expect(409);

      await api()
        .patch(`/api/v1/projects/${project.id}`)
        .set('X-Org-Id', orgA)
        .send({ status: 'ACTIVE' })
        .expect(200);

      await api()
        .delete(`/api/v1/tasks/${first.id}`)
        .set('X-Org-Id', orgA)
        .expect(204);
      await api()
        .delete(`/api/v1/tasks/${first.id}`)
        .set('X-Org-Id', orgA)
        .expect(404);

      const third = await createTask(orgA, project.id);
      expect([first.number, second.number, third.number]).toEqual([1, 2, 3]);

      await api()
        .delete(`/api/v1/projects/${project.id}`)
        .set('X-Org-Id', orgA)
        .expect(204);
      await api()
        .get(`/api/v1/tasks/${second.id}`)
        .set('X-Org-Id', orgA)
        .expect(404);
      await api()
        .delete(`/api/v1/projects/${project.id}`)
        .set('X-Org-Id', orgA)
        .expect(404);
    });
  });
});
