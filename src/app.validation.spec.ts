import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestModuleBuilder } from '../test/test-app.js';
import { configureApp } from './app.setup.js';
import { AccessTokenService } from './auth/access-token.service.js';
import { AuthService } from './auth/auth.service.js';
import { UserRole } from './users/user-role.enum.js';
import { ProjectsService } from './projects/projects.service.js';
import { TasksService } from './tasks/tasks.service.js';

describe('request validation boundary', () => {
  const orgId = '11111111-1111-4111-8111-111111111111';
  const projectId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  let app: INestApplication<App>;
  let authService: { register: ReturnType<typeof vi.fn> };
  let projectsService: { createProject: ReturnType<typeof vi.fn> };
  let tasksService: { createTask: ReturnType<typeof vi.fn> };
  let authorization: string;

  beforeEach(async () => {
    authService = { register: vi.fn() };
    projectsService = { createProject: vi.fn() };
    tasksService = { createTask: vi.fn() };

    // createTestModuleBuilder() supplies the fast-suite stand-ins every
    // other HTTP suite uses: stubbed DataSource, in-memory repositories,
    // and fakes for the Redis-backed providers (cache client behind the
    // throttler storage, BullMQ queue and worker). Without them the real
    // clients dial localhost Redis: throttled routes fail closed with
    // 500 before DTO validation, and the real worker's blocking
    // connection makes app.close() hang past the hook timeout.
    const module = await createTestModuleBuilder()
      .overrideProvider(AuthService)
      .useValue(authService)
      .overrideProvider(ProjectsService)
      .useValue(projectsService)
      .overrideProvider(TasksService)
      .useValue(tasksService)
      .compile();

    // The global JwtAuthGuard (and RolesGuard) run before the validation
    // pipe, so protected routes need a Bearer token whose role may use the
    // route to reach DTO validation (401/403 otherwise).
    const { accessToken } = module.get(AccessTokenService).issue({
      id: '22222222-2222-4222-8222-222222222222',
      organizationId: orgId,
      role: UserRole.MANAGER,
    });
    authorization = `Bearer ${accessToken}`;

    app = module.createNestApplication({ bodyParser: false });
    configureApp(app);
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  it('rejects role over-posting during registration before calling the service', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        organizationName: 'Acme Corporation',
        name: 'Roger Waltin',
        email: 'roger@example.com',
        password: 'a-long-secure-passphrase',
        role: 'ADMIN',
      })
      .expect(400);

    expect(authService.register).not.toHaveBeenCalled();
  });

  it('rejects passwords shorter than 12 characters during registration', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        organizationName: 'Acme Corporation',
        name: 'Roger Waltin',
        email: 'roger@example.com',
        password: 'too-short',
      })
      .expect(400);

    expect(authService.register).not.toHaveBeenCalled();
  });

  it('rejects invalid project DTO input before calling the project service', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/projects')
      .set('Authorization', authorization)
      .send({ key: 'T', name: 'Invalid key' })
      .expect(400);

    expect(projectsService.createProject).not.toHaveBeenCalled();
  });

  it('rejects invalid task DTO input before calling the task service', async () => {
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/tasks`)
      .set('Authorization', authorization)
      .send({ title: '', unknown: true })
      .expect(400);

    expect(tasksService.createTask).not.toHaveBeenCalled();
  });

  it('rejects prototype-sensitive JSON keys before calling project service', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/projects')
      .set('Authorization', authorization)
      .set('Content-Type', 'application/json')
      .send(
        '{"key":"PP","name":"prototype probe","__proto__":{"polluted":true}}',
      )
      .expect(400);

    expect(projectsService.createProject).not.toHaveBeenCalled();
    expect(({} as { polluted?: boolean }).polluted).toBeUndefined();
  });

  it('rejects JSON bodies larger than 256 KiB', async () => {
    const body = JSON.stringify({
      key: 'BIG01',
      name: 'A'.repeat(256 * 1024),
    });

    await request(app.getHttpServer())
      .post('/api/v1/projects')
      .set('Authorization', authorization)
      .set('Content-Type', 'application/json')
      .send(body)
      .expect(413);

    expect(projectsService.createProject).not.toHaveBeenCalled();
  });
});
