import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { configureApp } from '../src/app.setup.js';
import { TasksRepository } from '../src/tasks/Repositories/tasks.repository.js';
import { UserRole } from '../src/users/user-role.enum.js';
import {
  createTestModuleBuilder,
  issueTestAuthorization,
  seedTestUser,
} from './test-app.js';

// Phase 4 checkpoint 5: RBAC matrix, guard-before-pipe precedence,
// JWT-derived tenant identity, and task ownership over real HTTP.
describe('Phase 4 checkpoint 5 RBAC and ownership (e2e)', () => {
  const orgA = '11111111-1111-4111-8111-111111111111';
  const orgB = '22222222-2222-4222-8222-222222222222';
  const adminId = '33333333-3333-4333-8333-333333333333';
  const managerId = '44444444-4444-4444-8444-444444444444';
  const creatorId = '55555555-5555-4555-8555-555555555555';
  const assigneeId = '66666666-6666-4666-8666-666666666666';
  const outsiderId = '77777777-7777-4777-8777-777777777777';

  let app: INestApplication<App>;
  let sequence = 0;

  const token = (
    userId: string,
    organizationId: string,
    role: UserRole,
  ): string => issueTestAuthorization(app, { userId, organizationId, role });

  const asAdminA = () => token(adminId, orgA, UserRole.ADMIN);
  const asManagerA = () => token(managerId, orgA, UserRole.MANAGER);
  const asCreator = () => token(creatorId, orgA, UserRole.MEMBER);
  const asAssignee = () => token(assigneeId, orgA, UserRole.MEMBER);
  const asOutsider = () => token(outsiderId, orgA, UserRole.MEMBER);
  const asAdminB = () => token(adminId, orgB, UserRole.ADMIN);

  const api = (authorization: string) =>
    request.agent(app.getHttpServer()).set('Authorization', authorization);

  async function createProject(authorization: string): Promise<{
    id: string;
    key: string;
  }> {
    sequence += 1;
    const key = `RB${sequence}`;
    const response = await api(authorization)
      .post('/api/v1/projects')
      .send({ key, name: `RBAC project ${key}` })
      .expect(201);
    return response.body as { id: string; key: string };
  }

  async function createTask(
    authorization: string,
    projectId: string,
    body: Record<string, unknown> = { title: 'RBAC task' },
  ): Promise<{ id: string }> {
    const response = await api(authorization)
      .post(`/api/v1/projects/${projectId}/tasks`)
      .send(body)
      .expect(201);
    return response.body as { id: string };
  }

  beforeAll(async () => {
    const module = await createTestModuleBuilder().compile();
    app = module.createNestApplication({ bodyParser: false });
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('rejects missing and malformed tokens with 401 and a Bearer challenge', async () => {
    const missing = await request(app.getHttpServer())
      .get('/api/v1/projects')
      .expect(401);
    expect(missing.headers['www-authenticate']).toBe('Bearer');

    const malformed = await request(app.getHttpServer())
      .get('/api/v1/projects')
      .set('Authorization', 'Bearer not-a-real-token')
      .expect(401);
    expect(malformed.headers['www-authenticate']).toBe('Bearer');
  });

  it('enforces the project role matrix', async () => {
    // MEMBER cannot create or update projects.
    await api(asCreator())
      .post('/api/v1/projects')
      .send({ key: 'NOPE1', name: 'Nope' })
      .expect(403);

    const project = await createProject(asManagerA());
    await api(asCreator())
      .patch(`/api/v1/projects/${project.id}`)
      .send({ name: 'Renamed by member' })
      .expect(403);

    // Archiving goes through the same update route, so it is equally
    // restricted for MEMBERs.
    await api(asCreator())
      .patch(`/api/v1/projects/${project.id}`)
      .send({ status: 'ARCHIVED' })
      .expect(403);

    // MANAGER can update but not delete; ADMIN can delete.
    await api(asManagerA())
      .patch(`/api/v1/projects/${project.id}`)
      .send({ name: 'Renamed by manager' })
      .expect(200);
    await api(asManagerA())
      .delete(`/api/v1/projects/${project.id}`)
      .expect(403);
    await api(asAdminA()).delete(`/api/v1/projects/${project.id}`).expect(204);

    // Reads are open to every role, including the task feed.
    const readable = await createProject(asAdminA());
    await api(asCreator()).get(`/api/v1/projects/${readable.id}`).expect(200);
    await api(asCreator()).get('/api/v1/tasks').expect(200);
  });

  it('restricts bulk task creation to ADMIN/MANAGER and lets any role create a single task', async () => {
    const project = await createProject(asAdminA());

    await api(asCreator())
      .post(`/api/v1/projects/${project.id}/tasks/bulk`)
      .send({ tasks: [{ title: 'Bulk' }] })
      .expect(403);

    const bulk = await api(asManagerA())
      .post(`/api/v1/projects/${project.id}/tasks/bulk`)
      .send({ tasks: [{ title: 'Bulk one' }, { title: 'Bulk two' }] })
      .expect(201);
    expect(bulk.body).toHaveLength(2);

    const single = await createTask(asCreator(), project.id);
    expect(single.id).toBeDefined();
  });

  it('rejects a spoofed creator id in the request body', async () => {
    const project = await createProject(asAdminA());
    await api(asCreator())
      .post(`/api/v1/projects/${project.id}/tasks`)
      .send({ title: 'Spoof', createdById: outsiderId })
      .expect(400);
  });

  it('applies guard-before-pipe precedence', async () => {
    // Invalid body, no token -> 401 (authentication first).
    await request(app.getHttpServer())
      .post('/api/v1/projects')
      .send({ key: 'x' })
      .expect(401);

    // Invalid body, MEMBER on an ADMIN/MANAGER route -> 403 (role before pipe).
    await api(asCreator())
      .post('/api/v1/projects')
      .send({ key: 'x' })
      .expect(403);

    // Invalid body, MANAGER on the same route -> 400 (reaches the pipe).
    await api(asManagerA())
      .post('/api/v1/projects')
      .send({ key: 'x' })
      .expect(400);
  });

  it('keeps tenants isolated: cross-tenant access is 404 and a forged X-Org-Id changes nothing', async () => {
    const project = await createProject(asAdminA());
    const task = await createTask(asCreator(), project.id);

    await api(asAdminB()).get(`/api/v1/projects/${project.id}`).expect(404);
    await api(asAdminB())
      .patch(`/api/v1/projects/${project.id}`)
      .send({ name: 'Cross-tenant' })
      .expect(404);
    await api(asAdminB()).delete(`/api/v1/projects/${project.id}`).expect(404);
    await api(asAdminB()).get(`/api/v1/tasks/${task.id}`).expect(404);
    await api(asAdminB())
      .patch(`/api/v1/tasks/${task.id}`)
      .send({ title: 'Cross-tenant' })
      .expect(404);
    await api(asAdminB()).delete(`/api/v1/tasks/${task.id}`).expect(404);

    const listed = await api(asAdminB()).get('/api/v1/projects').expect(200);
    expect(listed.body.data).toEqual([]);

    // Forged header alongside org A token: still org A's data.
    const forged = await api(asAdminA())
      .get('/api/v1/projects')
      .set('X-Org-Id', orgB)
      .expect(200);
    expect(forged.body.data.map((p: { id: string }) => p.id)).toContain(
      project.id,
    );
  });

  it('enforces task ownership for MEMBER updates and deletes', async () => {
    seedTestUser(app, { id: assigneeId, organizationId: orgA });
    const project = await createProject(asAdminA());
    const task = await createTask(asCreator(), project.id, {
      title: 'Owned task',
      assigneeId,
    });

    // Creator attribution stays internal.
    const fetched = await api(asAdminA())
      .get(`/api/v1/tasks/${task.id}`)
      .expect(200);
    expect(fetched.body).not.toHaveProperty('createdById');

    // Unrelated MEMBER: 403 for update and delete.
    await api(asOutsider())
      .patch(`/api/v1/tasks/${task.id}`)
      .send({ title: 'Hijack' })
      .expect(403);
    await api(asOutsider()).delete(`/api/v1/tasks/${task.id}`).expect(403);

    // Assignee MEMBER may update fields but not change the assignee,
    // and may not delete.
    await api(asAssignee())
      .patch(`/api/v1/tasks/${task.id}`)
      .send({ title: 'Assignee progress' })
      .expect(200);
    await api(asAssignee())
      .patch(`/api/v1/tasks/${task.id}`)
      .send({ assigneeId: outsiderId })
      .expect(403);
    await api(asAssignee()).delete(`/api/v1/tasks/${task.id}`).expect(403);

    // Creator MEMBER may update and delete.
    await api(asCreator())
      .patch(`/api/v1/tasks/${task.id}`)
      .send({ title: 'Creator edit' })
      .expect(200);
    await api(asCreator()).delete(`/api/v1/tasks/${task.id}`).expect(204);
  });

  it('treats legacy null-creator tasks as not created by any MEMBER', async () => {
    const project = await createProject(asAdminA());
    const repository = app.get(TasksRepository);
    const legacy = await repository.create(orgA, project.id, 900, {
      title: 'Legacy task',
      assigneeId,
    });

    await api(asCreator())
      .patch(`/api/v1/tasks/${legacy.id}`)
      .send({ title: 'Not mine' })
      .expect(403);
    await api(asCreator()).delete(`/api/v1/tasks/${legacy.id}`).expect(403);

    await api(asAssignee())
      .patch(`/api/v1/tasks/${legacy.id}`)
      .send({ title: 'Assigned legacy work' })
      .expect(200);
  });
});
