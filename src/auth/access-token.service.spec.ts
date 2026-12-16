import { ConfigService } from '@nestjs/config';
import { createHmac } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';

import { UserRole } from '../users/user-role.enum.js';
import { AccessTokenService } from './access-token.service.js';

const testSettings = {
  JWT_ACCESS_SECRET: 'test-only-access-secret-that-is-at-least-32-characters',
  JWT_ACCESS_TTL_SECONDS: 900,
  JWT_ISSUER: 'taskflow',
  JWT_AUDIENCE: 'taskflow-api',
};

function signedToken(
  payload: Record<string, unknown>,
  header: Record<string, unknown> = { alg: 'HS256', typ: 'JWT' },
): string {
  const encodedHeader = Buffer.from(JSON.stringify(header)).toString(
    'base64url',
  );
  const encodedPayload = Buffer.from(JSON.stringify(payload)).toString(
    'base64url',
  );
  const unsigned = encodedHeader + '.' + encodedPayload;
  const signature = createHmac('sha256', testSettings.JWT_ACCESS_SECRET)
    .update(unsigned)
    .digest('base64url');
  return unsigned + '.' + signature;
}

describe('AccessTokenService', () => {
  it('signs an HS256 token with the required identity and lifetime claims', () => {
    const settings = {
      JWT_ACCESS_SECRET:
        'test-only-access-secret-that-is-at-least-32-characters',
      JWT_ACCESS_TTL_SECONDS: 900,
      JWT_ISSUER: 'taskflow',
      JWT_AUDIENCE: 'taskflow-api',
    };
    type SettingsKey = keyof typeof settings;
    const configService = {
      getOrThrow: <T = unknown>(key: string) =>
        settings[key as SettingsKey] as T,
    };
    const service = new AccessTokenService(configService as never);

    const result = service.issue({
      id: '22222222-2222-4222-8222-222222222222',
      organizationId: '11111111-1111-4111-8111-111111111111',
      role: UserRole.ADMIN,
    });

    const [encodedHeader, encodedPayload, signature] =
      result.accessToken.split('.');
    const header = JSON.parse(
      Buffer.from(encodedHeader, 'base64url').toString('utf8'),
    ) as Record<string, string>;
    const payload = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf8'),
    ) as Record<string, string | number>;

    expect(result.tokenType).toBe('Bearer');
    expect(result.expiresIn).toBe(900);
    expect(header).toEqual({ alg: 'HS256', typ: 'JWT' });
    expect(payload).toMatchObject({
      sub: '22222222-2222-4222-8222-222222222222',
      org: '11111111-1111-4111-8111-111111111111',
      role: UserRole.ADMIN,
      iss: 'taskflow',
      aud: 'taskflow-api',
    });
    expect(payload.exp as number).toBe((payload.iat as number) + 900);
    expect(payload.jti).toEqual(expect.any(String));

    const expectedSignature = createHmac('sha256', settings.JWT_ACCESS_SECRET)
      .update(`${encodedHeader}.${encodedPayload}`)
      .digest('base64url');
    expect(signature).toBe(expectedSignature);
  });
  describe('verify', () => {
    const now = Math.floor(Date.now() / 1000);
    const validPayload = {
      sub: '22222222-2222-4222-8222-222222222222',
      org: '11111111-1111-4111-8111-111111111111',
      role: UserRole.ADMIN,
      iss: 'taskflow',
      aud: 'taskflow-api',
      iat: now,
      exp: now + 900,
      jti: 'token-id',
    };
    let verifier: AccessTokenService;

    beforeEach(() => {
      verifier = new AccessTokenService({
        getOrThrow: <T = unknown>(key: string) =>
          testSettings[key as keyof typeof testSettings] as T,
      } as unknown as ConfigService);
    });

    it('verifies a valid token and returns its claims', () => {
      expect(verifier.verify(signedToken(validPayload))).toMatchObject(
        validPayload,
      );
    });

    it('rejects malformed tokens and tampered signatures', () => {
      expect(() => verifier.verify('not-a-jwt')).toThrow();
      const parts = signedToken(validPayload).split('.');
      expect(() =>
        verifier.verify(parts[0] + '.' + parts[1] + '.tampered'),
      ).toThrow();
    });

    it('rejects algorithms other than HS256', () => {
      expect(() =>
        verifier.verify(signedToken(validPayload, { alg: 'none', typ: 'JWT' })),
      ).toThrow();
    });

    it.each([
      ['issuer', { iss: 'other-issuer' }],
      ['audience', { aud: 'other-api' }],
      ['expired token', { exp: now - 1 }],
      ['future issued-at', { iat: now + 60 }],
    ])('rejects an invalid %s claim', (_label, override) => {
      expect(() =>
        verifier.verify(signedToken({ ...validPayload, ...override })),
      ).toThrow();
    });
  });
});
