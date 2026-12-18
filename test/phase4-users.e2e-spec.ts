import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { configureApp } from '../src/app.setup.js';
import { UserRole } from '../src/users/user-role.enum.js';
import { InMemoryUsersRepository } from '../src/users/repositories/users.repository.memory.js';
import { UsersRepository } from '../src/users/repositories/users.repository.js';
import type { UserRecord } from '../src/users/users.types.js';
import { createTestModuleBuilder, issueTestAuthorization } from './test-app.js';

// Phase 4 checkpoint 6: tenant-scoped user management and last-admin rule
// over real HTTP, using the in-memory users repository.
describe('Phase 4 checkpoint 6 user management (e2e)', () => {
  const orgA = '11111111-1111-4111-8111-111111111111';
  const orgB = '22222222-2222-4222-8222-222222222222';
  const soloAdminId = '33333333-3333-4333-8333-333333333333';
  const secondAdminId = '44444444-4444-4444-8444-444444444444';
  const memberId = '55555555-5555-4555-8555-555555555555';
  const outsiderAdminId = '66666666-6666-4666-8666-666666666666';
  const missingId = '77777777-7777-4777-8777-777777777777';

  let app: INestApplication<App>;
  let users: InMemoryUsersRepository;

  const token = (
    userId: string,
    organizationId: string,
    role: UserRole,
  ): string => issueTestAuthorization(app, { userId, organizationId, role });

  const asSoloAdmin = () => token(soloAdminId, orgA, UserRole.ADMIN);
  const asSecondAdmin = () => token(secondAdminId, orgA, UserRole.ADMIN);
  const asMember = () => token(memberId, orgA, UserRole.MEMBER);
  const asManager = () => token(memberId, orgA, UserRole.MANAGER);
  const asAdminB = () => token(outsiderAdminId, orgB, UserRole.ADMIN);

  const api = (authorization: string) =>
    request.agent(app.getHttpServer()).set('Authorization', authorization);

  function seedUser(overrides: Partial<UserRecord>): UserRecord {
    const now = '2026-12-18T10:00:00.000Z';
    return users.seedUser({
      id: memberId,
      organizationId: orgA,
      email: 'member@example.com',
      name: 'Example Member',
      role: UserRole.MEMBER,
      isActive: true,
      createdAt: now,
      updatedAt: now,
      ...overrides,
    });
  }

  beforeAll(async () => {
    const module = await createTestModuleBuilder().compile();
    app = module.createNestApplication({ bodyParser: false });
    configureApp(app);
    await app.init();
    users = app.get(UsersRepository) as InMemoryUsersRepository;
  });

  afterAll(async () => {
    await app.close();
  });

  it('lets an ADMIN create an active user in their organization (201, safe DTO)', async () => {
    const response = await api(asSoloAdmin())
      .post('/api/v1/users')
      .send({
        email: '  New.Person@Example.com ',
        name: 'New Person',
        role: 'MANAGER',
        password: 'a-long-secure-passphrase',
      })
      .expect(201);

    expect(response.body).toMatchObject({
      email: 'new.person@example.com',
      name: 'New Person',
      role: 'MANAGER',
      isActive: true,
    });
    expect(response.body).not.toHaveProperty('passwordHash');
    expect(response.body).not.toHaveProperty('password');
    expect(response.body).not.toHaveProperty('organizationId');
  });

  it('rejects non-admin user creation with 403', async () => {
    const body = {
      email: 'blocked@example.com',
      name: 'Blocked',
      role: 'MEMBER',
      password: 'a-long-secure-passphrase',
    };

    await api(asMember()).post('/api/v1/users').send(body).expect(403);
    await api(asManager()).post('/api/v1/users').send(body).expect(403);
  });

  it('rejects duplicate email with 409 and unknown properties with 400', async () => {
    await api(asSoloAdmin())
      .post('/api/v1/users')
      .send({
        email: 'new.person@example.com',
        name: 'Duplicate',
        role: 'MEMBER',
        password: 'a-long-secure-passphrase',
      })
      .expect(409);

    await api(asSoloAdmin())
      .post('/api/v1/users')
      .send({
        email: 'overposted@example.com',
        name: 'Overposted',
        role: 'MEMBER',
        password: 'a-long-secure-passphrase',
        organizationId: orgB,
      })
      .expect(400);

    await api(asSoloAdmin())
      .post('/api/v1/users')
      .send({
        email: 'badrole@example.com',
        name: 'Bad Role',
        role: 'SUPERUSER',
        password: 'a-long-secure-passphrase',
      })
      .expect(400);

    await api(asSoloAdmin())
      .post('/api/v1/users')
      .send({
        email: 'shortpw@example.com',
        name: 'Short Password',
        role: 'MEMBER',
        password: 'short',
      })
      .expect(400);
  });

  it('lets every role read users in their own organization only', async () => {
    seedUser({
      id: soloAdminId,
      email: 'admin@example.com',
      role: UserRole.ADMIN,
    });
    seedUser({});

    const asMemberList = await api(asMember()).get('/api/v1/users').expect(200);
    const emails = (asMemberList.body.data as { email: string }[]).map(
      (user) => user.email,
    );
    expect(emails).toContain('member@example.com');
    expect(asMemberList.body.data[0]).not.toHaveProperty('passwordHash');

    const fetched = await api(asManager())
      .get(`/api/v1/users/${memberId}`)
      .expect(200);
    expect(fetched.body.email).toBe('member@example.com');

    // Cross-tenant and missing targets are indistinguishable 404s.
    await api(asAdminB()).get(`/api/v1/users/${memberId}`).expect(404);
    await api(asSoloAdmin()).get(`/api/v1/users/${missingId}`).expect(404);

    const orgBList = await api(asAdminB()).get('/api/v1/users').expect(200);
    expect(orgBList.body.data).toEqual([]);
  });

  it('changes roles as ADMIN and rejects every other case', async () => {
    seedUser({});

    const changed = await api(asSoloAdmin())
      .patch(`/api/v1/users/${memberId}/role`)
      .send({ role: 'MANAGER' })
      .expect(200);
    expect(changed.body.role).toBe('MANAGER');
    expect(changed.body).not.toHaveProperty('passwordHash');

    // Non-admins cannot change roles.
    await api(asManager())
      .patch(`/api/v1/users/${memberId}/role`)
      .send({ role: 'MEMBER' })
      .expect(403);

    // Invalid role is a validation error.
    await api(asSoloAdmin())
      .patch(`/api/v1/users/${memberId}/role`)
      .send({ role: 'SUPERUSER' })
      .expect(400);

    // Client cannot smuggle other fields through this endpoint.
    await api(asSoloAdmin())
      .patch(`/api/v1/users/${memberId}/role`)
      .send({ role: 'MEMBER', email: 'hijack@example.com' })
      .expect(400);

    // Cross-tenant and missing targets are 404.
    await api(asAdminB())
      .patch(`/api/v1/users/${memberId}/role`)
      .send({ role: 'ADMIN' })
      .expect(404);
    await api(asSoloAdmin())
      .patch(`/api/v1/users/${missingId}/role`)
      .send({ role: 'ADMIN' })
      .expect(404);
  });

  it('protects the last active ADMIN and allows demotion with a second ADMIN', async () => {
    // Org A currently has exactly one active ADMIN (soloAdmin).
    await api(asSoloAdmin())
      .patch(`/api/v1/users/${soloAdminId}/role`)
      .send({ role: 'MEMBER' })
      .expect(409);

    // Promote a second ADMIN, then demotion of the first succeeds.
    seedUser({
      id: secondAdminId,
      email: 'second-admin@example.com',
      role: UserRole.ADMIN,
    });

    const demoted = await api(asSecondAdmin())
      .patch(`/api/v1/users/${soloAdminId}/role`)
      .send({ role: 'MANAGER' })
      .expect(200);
    expect(demoted.body.role).toBe('MANAGER');
  });

  it('does not expose the obsolete POST /organizations endpoint', async () => {
    await api(asSoloAdmin())
      .post('/api/v1/organizations')
      .send({ name: 'Should Not Exist' })
      .expect(404);
  });
});
