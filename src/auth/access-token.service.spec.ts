import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';

import { UserRole } from '../users/user-role.enum.js';
import { AccessTokenService } from './access-token.service.js';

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
});
