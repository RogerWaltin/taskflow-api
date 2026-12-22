import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { configureApp } from '../src/app.setup.js';
import {
  createFakeAuthDataSource,
  type FakeAuthDataSource,
} from './support/fake-auth-data-source.js';
import { createTestModuleBuilder } from './test-app.js';

// Phase 4 checkpoint 7 (AC4.1 byte-identical failures, AC4.4 role
// over-posting, AC4.10 sensitive-data scan): exercises real HTTP
// register/login/refresh/me/project/user responses against a stateful
// fake DataSource and deep-scans every serialized body.
describe('Phase 4 checkpoint 7 sensitive-data scan (AC4.1/AC4.4/AC4.10, e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: FakeAuthDataSource;
  const responses: { label: string; text: string; body: unknown }[] = [];
  let issuedAccessToken = '';
  let issuedRefreshToken = '';

  const server = () => request.agent(app.getHttpServer());

  async function record(
    label: string,
    promise: Promise<request.Response>,
  ): Promise<request.Response> {
    const response = await promise;
    responses.push({ label, text: response.text, body: response.body });
    return response;
  }

  function collectKeys(value: unknown, into: Set<string>): void {
    if (Array.isArray(value)) {
      value.forEach((item) => collectKeys(item, into));
    } else if (value !== null && typeof value === 'object') {
      for (const [key, entry] of Object.entries(value)) {
        into.add(key);
        collectKeys(entry, into);
      }
    }
  }

  beforeAll(async () => {
    dataSource = createFakeAuthDataSource();
    const module = await createTestModuleBuilder()
      .overrideProvider(DataSource)
      .useValue(dataSource)
      .compile();
    app = module.createNestApplication({ bodyParser: false });
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('registers an organization and first ADMIN (201, tokens issued)', async () => {
    const response = await record(
      'register',
      server().post('/api/v1/auth/register').send({
        organizationName: 'Scan Org',
        name: 'Scan Admin',
        email: 'scan-admin@example.com',
        password: 'a-long-secure-passphrase',
      }),
    );
    expect(response.status).toBe(201);
    issuedAccessToken = response.body.accessToken as string;
    issuedRefreshToken = response.body.refreshToken as string;
    expect(issuedAccessToken).toBeTruthy();
    expect(issuedRefreshToken).toBeTruthy();
    expect(response.body.user.role).toBe('ADMIN');
  });

  it('rejects role over-posting on registration with 400 and creates nothing', async () => {
    const evil = {
      organizationName: 'Evil Org',
      name: 'Evil User',
      email: 'evil@example.com',
      password: 'a-long-secure-passphrase',
    };

    await record(
      'register-role',
      server()
        .post('/api/v1/auth/register')
        .send({ ...evil, role: 'ADMIN' }),
    ).then((r) => expect(r.status).toBe(400));
    await record(
      'register-org',
      server()
        .post('/api/v1/auth/register')
        .send({ ...evil, organizationId: 'someone-elses-org' }),
    ).then((r) => expect(r.status).toBe(400));
    await record(
      'register-isActive',
      server()
        .post('/api/v1/auth/register')
        .send({ ...evil, email: 'evil2@example.com', isActive: true }),
    ).then((r) => expect(r.status).toBe(400));

    expect(dataSource.__usersByEmail.has('evil@example.com')).toBe(false);
    expect(dataSource.__usersByEmail.has('evil2@example.com')).toBe(false);
  });

  it('returns byte-identical 401 bodies for unknown email and wrong password (AC4.1)', async () => {
    const unknown = await record(
      'login-unknown',
      server().post('/api/v1/auth/login').send({
        email: 'nobody@example.com',
        password: 'a-long-secure-passphrase',
      }),
    );
    const wrongPassword = await record(
      'login-wrong-password',
      server().post('/api/v1/auth/login').send({
        email: 'scan-admin@example.com',
        password: 'a-different-long-passphrase',
      }),
    );

    expect(unknown.status).toBe(401);
    expect(wrongPassword.status).toBe(401);
    // Envelope v2 bodies differ only in per-request fields
    // (requestId/timestamp); the error itself must be identical so
    // the response cannot reveal whether the account exists.
    const stripPerRequestFields = (text: string) => {
      const body = JSON.parse(text) as { error: Record<string, unknown> };
      delete body.error.requestId;
      delete body.error.timestamp;
      return body;
    };
    expect(stripPerRequestFields(wrongPassword.text)).toEqual(
      stripPerRequestFields(unknown.text),
    );
  });

  it('rejects an inactive user login with the same generic body (AC4.1)', async () => {
    const stored = dataSource.__usersByEmail.get('scan-admin@example.com');
    expect(stored).toBeDefined();
    stored!.isActive = false;

    const inactive = await record(
      'login-inactive',
      server().post('/api/v1/auth/login').send({
        email: 'scan-admin@example.com',
        password: 'a-long-secure-passphrase',
      }),
    );
    expect(inactive.status).toBe(401);
    expect(inactive.text).toContain('Invalid credentials');

    stored!.isActive = true;
  });

  it('logs in, rotates refresh, and reads /auth/me', async () => {
    const login = await record(
      'login',
      server().post('/api/v1/auth/login').send({
        email: 'scan-admin@example.com',
        password: 'a-long-secure-passphrase',
      }),
    );
    expect(login.status).toBe(200);
    issuedAccessToken = login.body.accessToken as string;
    issuedRefreshToken = login.body.refreshToken as string;

    const refreshed = await record(
      'refresh',
      server()
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: issuedRefreshToken }),
    );
    expect(refreshed.status).toBe(200);
    issuedAccessToken = refreshed.body.accessToken as string;
    issuedRefreshToken = refreshed.body.refreshToken as string;

    const me = await record(
      'me',
      server()
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${issuedAccessToken}`),
    );
    expect(me.status).toBe(200);
    expect(me.body.email).toBe('scan-admin@example.com');
  });

  it('exercises project and user endpoints with the issued token', async () => {
    const auth = { Authorization: `Bearer ${issuedAccessToken}` };

    const project = await record(
      'project-create',
      server().post('/api/v1/projects').set(auth).send({
        key: 'SCAN',
        name: 'Scan Project',
      }),
    );
    expect(project.status).toBe(201);

    const users = await record(
      'users-list',
      server().get('/api/v1/users').set(auth),
    );
    expect(users.status).toBe(200);

    const created = await record(
      'user-create',
      server().post('/api/v1/users').set(auth).send({
        email: 'scan-member@example.com',
        name: 'Scan Member',
        role: 'MEMBER',
        password: 'a-long-secure-passphrase',
      }),
    );
    expect(created.status).toBe(201);
  });

  it('deep-scans every response: no secret keys, tokens only in token responses (AC4.10)', () => {
    expect(responses.length).toBeGreaterThanOrEqual(10);

    const forbiddenKeys = new Set<string>();
    for (const { body } of responses) {
      collectKeys(body, forbiddenKeys);
    }
    expect(forbiddenKeys.has('passwordHash')).toBe(false);
    expect(forbiddenKeys.has('tokenHash')).toBe(false);
    expect(forbiddenKeys.has('password')).toBe(false);

    const tokenIssuingLabels = new Set(['register', 'login', 'refresh']);
    for (const { label, text } of responses) {
      if (tokenIssuingLabels.has(label)) continue;
      expect(text, `${label} must not contain the access token`).not.toContain(
        issuedAccessToken,
      );
      expect(text, `${label} must not contain the refresh token`).not.toContain(
        issuedRefreshToken,
      );
    }
  });
});
