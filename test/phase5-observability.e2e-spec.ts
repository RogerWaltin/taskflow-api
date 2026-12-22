import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { DataSource } from 'typeorm';

import { configureApp } from '../src/app.setup.js';
import { UserRole } from '../src/users/user-role.enum.js';
import { createTestModuleBuilder, issueTestAuthorization } from './test-app.js';

/**
 * Minimal DataSource whose login query resolves "unknown email", so
 * login attempts reach the throttler/guard path instead of failing in
 * the shared test stub (same pattern as phase4-rate-limit.e2e-spec.ts).
 */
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

describe('Phase 5 observability and error envelope (e2e)', () => {
  const orgId = '11111111-1111-4111-8111-111111111111';
  let app: INestApplication<App>;
  let authorization: string;

  const api = () => request(app.getHttpServer());

  async function createProject(key = 'PH5A'): Promise<{ id: string }> {
    const response = await api()
      .post('/api/v1/projects')
      .set('Authorization', authorization)
      .send({ key, name: 'Phase 5 Project' })
      .expect(201);
    return response.body as { id: string };
  }

  beforeEach(async () => {
    const module = await createTestModuleBuilder()
      .overrideProvider(DataSource)
      .useValue(fakeLoginDataSource())
      .compile();
    app = module.createNestApplication({ bodyParser: false });
    configureApp(app);
    await app.init();
    authorization = issueTestAuthorization(app, { organizationId: orgId });
  });

  afterEach(async () => {
    await app.close();
  });

  it('echoes a valid X-Request-Id and replaces an invalid one', async () => {
    const valid = await api()
      .get('/api/v1/projects')
      .set('Authorization', authorization)
      .set('X-Request-Id', 'ok-id-12345')
      .expect(200);
    expect(valid.headers['x-request-id']).toBe('ok-id-12345');
    expect(valid.headers['server-timing']).toMatch(/^total;dur=\d+$/);

    const invalid = await api()
      .get('/api/v1/projects')
      .set('Authorization', authorization)
      .set('X-Request-Id', 'abc')
      .expect(200);
    expect(invalid.headers['x-request-id']).not.toBe('abc');
    expect(invalid.headers['x-request-id']).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
  });

  it('returns Error Envelope v2 for validation failures with details', async () => {
    const response = await api()
      .post('/api/v1/projects')
      .set('Authorization', authorization)
      .set('X-Request-Id', 'validation-1')
      .send({ key: 'T', name: 'Invalid key' })
      .expect(400);

    expect(response.headers['x-request-id']).toBe('validation-1');
    expect(response.headers['server-timing']).toMatch(/^total;dur=\d+$/);
    expect(response.body).toMatchObject({
      error: {
        code: 'VALIDATION_FAILED',
        status: 400,
        requestId: 'validation-1',
        path: '/api/v1/projects',
      },
    });
    expect(response.body.error.details[0].field).toBe('key');
    expect(response.body.error.timestamp).toMatch(/Z$/);
  });

  it('maps nested bulk validation errors to dotted detail fields', async () => {
    const project = await createProject('PH5B');
    const response = await api()
      .post(`/api/v1/projects/${project.id}/tasks/bulk`)
      .set('Authorization', authorization)
      .send({ tasks: [{ title: '' }] })
      .expect(400);
    expect(response.body.error.code).toBe('VALIDATION_FAILED');
    expect(response.body.error.details[0].field).toBe('tasks.0.title');
  });

  it('returns UNAUTHENTICATED with WWW-Authenticate and a request id', async () => {
    const response = await api()
      .get('/api/v1/projects')
      .set('X-Request-Id', 'unauth-test-1')
      .expect(401);
    expect(response.headers['www-authenticate']).toBe('Bearer');
    expect(response.headers['x-request-id']).toBe('unauth-test-1');
    // Guard rejections happen before interceptors; the timing
    // fallback middleware must still stamp Server-Timing.
    expect(response.headers['server-timing']).toMatch(/^total;dur=\d+$/);
    expect(response.body.error.code).toBe('UNAUTHENTICATED');
    expect(response.body.error.requestId).toBe('unauth-test-1');
  });

  it('returns FORBIDDEN with Server-Timing for a role rejection', async () => {
    const memberAuthorization = issueTestAuthorization(app, {
      organizationId: orgId,
      role: UserRole.MEMBER,
    });
    const response = await api()
      .post('/api/v1/projects')
      .set('Authorization', memberAuthorization)
      .send({ key: 'NOPE', name: 'Members cannot create projects' })
      .expect(403);
    expect(response.headers['server-timing']).toMatch(/^total;dur=\d+$/);
    expect(response.body.error.code).toBe('FORBIDDEN');
  });

  it('returns RATE_LIMITED with Retry-After and Server-Timing', async () => {
    for (let attempt = 0; attempt < 10; attempt++) {
      await api()
        .post('/api/v1/auth/login')
        .send({
          email: 'nobody@example.com',
          password: 'a-long-secure-passphrase',
        })
        .expect(401);
    }

    const limited = await api()
      .post('/api/v1/auth/login')
      .send({
        email: 'nobody@example.com',
        password: 'a-long-secure-passphrase',
      })
      .expect(429);
    expect(limited.headers['retry-after']).toBeDefined();
    expect(limited.headers['server-timing']).toMatch(/^total;dur=\d+$/);
    expect(limited.body.error.code).toBe('RATE_LIMITED');
  });

  it('returns NOT_FOUND envelope for unknown routes', async () => {
    const response = await api()
      .get('/api/v1/does-not-exist')
      .set('Authorization', authorization)
      .expect(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
  });

  it('returns MALFORMED_JSON for unparsable bodies', async () => {
    const response = await api()
      .post('/api/v1/projects')
      .set('Authorization', authorization)
      .set('Content-Type', 'application/json')
      .send('{"key":')
      .expect(400);
    expect(response.body.error.code).toBe('MALFORMED_JSON');
    expect(response.headers['x-request-id']).toBeDefined();
  });

  it('returns UNSUPPORTED_MEDIA_TYPE for an unsupported charset without echoing it', async () => {
    const response = await api()
      .post('/api/v1/projects')
      .set('Authorization', authorization)
      .set('Content-Type', 'application/json; charset=secret-charset-9000')
      .send('{"key":"TF","name":"Charset"}')
      .expect(415);
    expect(response.body.error.code).toBe('UNSUPPORTED_MEDIA_TYPE');
    expect(response.body.error.status).toBe(415);
    expect(JSON.stringify(response.body)).not.toContain('secret-charset-9000');
    expect(JSON.stringify(response.body)).not.toContain('SECRET-CHARSET-9000');
  });

  it.each(['__proto__', 'constructor', 'prototype'])(
    'maps prototype-sensitive key %s to VALIDATION_FAILED, not MALFORMED_JSON',
    async (key) => {
      const response = await api()
        .post('/api/v1/projects')
        .set('Authorization', authorization)
        .set('Content-Type', 'application/json')
        .send(
          `{"key":"PP","name":"prototype probe","${key}":{"polluted":true}}`,
        )
        .expect(400);
      expect(response.body.error.code).toBe('VALIDATION_FAILED');
      expect(response.body.error.details).toEqual([
        {
          field: 'body',
          errors: ['Request body contains a prohibited property'],
        },
      ]);
      expect(JSON.stringify(response.body)).not.toContain(
        'Prototype-sensitive',
      );
      expect(({} as { polluted?: boolean }).polluted).toBeUndefined();
    },
  );

  it('returns PAYLOAD_TOO_LARGE over the 256 KiB limit', async () => {
    const response = await api()
      .post('/api/v1/projects')
      .set('Authorization', authorization)
      .send({ key: 'BIG5', name: 'A'.repeat(300 * 1024) })
      .expect(413);
    expect(response.body.error.code).toBe('PAYLOAD_TOO_LARGE');
  });

  it('returns PROJECT_ARCHIVED when writing to an archived project', async () => {
    const project = await createProject('PH5C');
    await api()
      .patch(`/api/v1/projects/${project.id}`)
      .set('Authorization', authorization)
      .send({ status: 'ARCHIVED' })
      .expect(200);

    const response = await api()
      .post(`/api/v1/projects/${project.id}/tasks`)
      .set('Authorization', authorization)
      .send({ title: 'Too late' })
      .expect(409);
    expect(response.body.error.code).toBe('PROJECT_ARCHIVED');
  });

  it('returns INVALID_STATUS_TRANSITION for a disallowed transition', async () => {
    const project = await createProject('PH5D');
    const task = await api()
      .post(`/api/v1/projects/${project.id}/tasks`)
      .set('Authorization', authorization)
      .send({ title: 'Flow' })
      .expect(201);

    const response = await api()
      .patch(`/api/v1/tasks/${task.body.id}`)
      .set('Authorization', authorization)
      .send({ status: 'DONE' })
      .expect(422);
    expect(response.body.error.code).toBe('INVALID_STATUS_TRANSITION');
  });

  it('returns ASSIGNEE_NOT_IN_ORGANIZATION for an unknown assignee', async () => {
    const project = await createProject('PH5E');
    const response = await api()
      .post(`/api/v1/projects/${project.id}/tasks`)
      .set('Authorization', authorization)
      .send({
        title: 'Unassignable',
        assigneeId: '99999999-9999-4999-8999-999999999999',
      })
      .expect(422);
    expect(response.body.error.code).toBe('ASSIGNEE_NOT_IN_ORGANIZATION');
    expect(response.body.error.details[0].field).toBe('assigneeId');
  });

  it('sanitizes dev-only diagnostic errors', async () => {
    const boom = await api().get('/api/v1/diagnostics/error').expect(500);
    expect(boom.body.error.code).toBe('INTERNAL_ERROR');
    expect(boom.body.error.message).toBe('An unexpected error occurred');
    expect(JSON.stringify(boom.body)).not.toContain('boom');
    expect(boom.headers['x-request-id']).toBe(boom.body.error.requestId);
    expect(boom.headers['server-timing']).toMatch(/^total;dur=\d+$/);

    const text = await api().get('/api/v1/diagnostics/non-error').expect(500);
    expect(text.body.error.code).toBe('INTERNAL_ERROR');
    expect(text.body.error.message).toBe('An unexpected error occurred');
    expect(JSON.stringify(text.body)).not.toContain('"unexpected"');
  });

  it('serves the slow diagnostic route', async () => {
    const response = await api().get('/api/v1/diagnostics/slow').expect(200);
    expect(response.body).toEqual({ ok: true });
    expect(response.headers['server-timing']).toMatch(/^total;dur=\d+$/);
  });
});
