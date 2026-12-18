import { createHmac } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { configureApp } from '../src/app.setup.js';
import { AccessTokenService } from '../src/auth/access-token.service.js';
import { RefreshTokenService } from '../src/auth/refresh-token.service.js';
import { UserRole } from '../src/users/user-role.enum.js';
import { createTestModuleBuilder } from './test-app.js';

// Phase 4 checkpoint 7 (AC4.2): every specified invalid-token variant is
// rejected over HTTP with 401 + WWW-Authenticate: Bearer. Unit-level
// claim checks live in access-token.service.spec.ts; this suite proves
// the guard behaviour end to end.
const ACCESS_SECRET = 'test-only-access-secret-that-is-at-least-32-characters';
const REFRESH_SECRET =
  'test-only-refresh-secret-that-is-at-least-32-characters';

function sign(
  payload: Record<string, unknown>,
  secret: string,
  header: Record<string, unknown> = { alg: 'HS256', typ: 'JWT' },
): string {
  const encodedHeader = Buffer.from(JSON.stringify(header)).toString(
    'base64url',
  );
  const encodedPayload = Buffer.from(JSON.stringify(payload)).toString(
    'base64url',
  );
  const unsigned = `${encodedHeader}.${encodedPayload}`;
  const signature = createHmac('sha256', secret)
    .update(unsigned)
    .digest('base64url');
  return `${unsigned}.${signature}`;
}

describe('Phase 4 checkpoint 7 token rejection (AC4.2, e2e)', () => {
  const orgId = '11111111-1111-4111-8111-111111111111';
  const userId = '22222222-2222-4222-8222-222222222222';

  let app: INestApplication<App>;
  let validToken: string;

  const now = Math.floor(Date.now() / 1000);
  const validClaims = {
    sub: userId,
    org: orgId,
    role: UserRole.ADMIN,
    iss: 'taskflow',
    aud: 'taskflow-api',
    iat: now,
    exp: now + 900,
    jti: '11111111-1111-4111-8111-111111111111',
  };

  async function expectBearer401(token?: string): Promise<void> {
    const agent = request(app.getHttpServer()).get('/api/v1/projects');
    if (token !== undefined) {
      agent.set('Authorization', `Bearer ${token}`);
    }
    const response = await agent.expect(401);
    expect(response.headers['www-authenticate']).toBe('Bearer');
  }

  beforeAll(async () => {
    const module = await createTestModuleBuilder().compile();
    app = module.createNestApplication({ bodyParser: false });
    configureApp(app);
    await app.init();

    validToken = app.get(AccessTokenService).issue({
      id: userId,
      organizationId: orgId,
      role: UserRole.ADMIN,
    }).accessToken;
  });

  afterAll(async () => {
    await app.close();
  });

  it('accepts a valid token (control)', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/projects')
      .set('Authorization', `Bearer ${validToken}`)
      .expect(200);
  });

  it('rejects a missing Authorization header', async () => {
    await expectBearer401();
  });

  it('rejects a garbage token', async () => {
    await expectBearer401('not-a-real-token');
  });

  it('rejects an expired token', async () => {
    const expired = sign(
      { ...validClaims, iat: now - 1200, exp: now - 300 },
      ACCESS_SECRET,
    );
    await expectBearer401(expired);
  });

  it('rejects a tampered payload (role escalation without re-signing)', async () => {
    const [headerPart, , signaturePart] = validToken.split('.');
    const forgedPayload = Buffer.from(
      JSON.stringify({ ...validClaims, role: UserRole.ADMIN }),
    ).toString('base64url');
    await expectBearer401(`${headerPart}.${forgedPayload}.${signaturePart}`);
  });

  it('rejects a tampered signature', async () => {
    const [headerPart, payloadPart] = validToken.split('.');
    await expectBearer401(`${headerPart}.${payloadPart}.tampered`);
  });

  it('rejects an alg:none token', async () => {
    const noneToken = sign(validClaims, ACCESS_SECRET, {
      alg: 'none',
      typ: 'JWT',
    });
    await expectBearer401(noneToken);
  });

  it('rejects a token signed with the refresh secret', async () => {
    await expectBearer401(sign(validClaims, REFRESH_SECRET));
  });

  it('rejects a real refresh token presented as an access token', async () => {
    const refreshToken = app.get(RefreshTokenService).issue(userId).token;
    await expectBearer401(refreshToken);
  });

  it('rejects tokens with the wrong issuer or audience', async () => {
    await expectBearer401(
      sign({ ...validClaims, iss: 'other-issuer' }, ACCESS_SECRET),
    );
    await expectBearer401(
      sign({ ...validClaims, aud: 'other-api' }, ACCESS_SECRET),
    );
  });
});
