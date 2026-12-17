import { INestApplication } from '@nestjs/common';
import { TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { configureApp } from '../src/app.setup.js';
import { createTestModuleBuilder, issueTestAuthorization } from './test-app.js';

describe('Projects BUG-03 (e2e)', () => {
  const orgId = '11111111-1111-4111-8111-111111111111';
  let app: INestApplication<App>;
  let authorization: string;

  const api = () =>
    request.agent(app.getHttpServer()).set('Authorization', authorization);

  beforeEach(async () => {
    const moduleFixture: TestingModule =
      await createTestModuleBuilder().compile();

    app = moduleFixture.createNestApplication({ bodyParser: false });
    configureApp(app);
    await app.init();
    authorization = issueTestAuthorization(app);
  });

  afterEach(async () => {
    await app.close();
  });

  it('rejects nextTaskNumber mass assignment and keeps task numbering sequential', async () => {
    const created = await api()
      .post('/api/v1/projects')
      .set(
        'Authorization',
        issueTestAuthorization(app, { organizationId: orgId }),
      )
      .send({ key: 'BUG03', name: 'BUG-03 verification' })
      .expect(201);

    const rejected = await api()
      .patch(`/api/v1/projects/${created.body.id}`)
      .set(
        'Authorization',
        issueTestAuthorization(app, { organizationId: orgId }),
      )
      .send({ nextTaskNumber: 50 })
      .expect(400);

    expect(JSON.stringify(rejected.body.message)).toContain('nextTaskNumber');

    const updated = await api()
      .patch(`/api/v1/projects/${created.body.id}`)
      .set(
        'Authorization',
        issueTestAuthorization(app, { organizationId: orgId }),
      )
      .send({ name: 'Renamed verification project' })
      .expect(200);

    expect(updated.body).toMatchObject({
      id: created.body.id,
      key: created.body.key,
      name: 'Renamed verification project',
    });
    expect(updated.body).not.toHaveProperty('nextTaskNumber');

    const firstTask = await api()
      .post(`/api/v1/projects/${created.body.id}/tasks`)
      .set(
        'Authorization',
        issueTestAuthorization(app, { organizationId: orgId }),
      )
      .send({ title: 'First task' })
      .expect(201);

    const secondTask = await api()
      .post(`/api/v1/projects/${created.body.id}/tasks`)
      .set(
        'Authorization',
        issueTestAuthorization(app, { organizationId: orgId }),
      )
      .send({ title: 'Second task' })
      .expect(201);

    expect(firstTask.body).toMatchObject({
      number: 1,
      key: `${created.body.key}-1`,
    });
    expect(secondTask.body).toMatchObject({
      number: 2,
      key: `${created.body.key}-2`,
    });
  });
});
