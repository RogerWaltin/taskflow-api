import { UnauthenticatedException } from '../common/errors/app.exception.js';
import { describe, expect, it, vi } from 'vitest';

import { RefreshTokenService } from './refresh-token.service.js';

describe('RefreshTokenService', () => {
  const config = {
    getOrThrow: vi.fn((key: string) => {
      const values: Record<string, string | number> = {
        JWT_REFRESH_SECRET: 'refresh-secret-that-is-long-enough-for-tests',
        JWT_REFRESH_TTL_SECONDS: 604800,
        JWT_ISSUER: 'taskflow',
        JWT_AUDIENCE: 'taskflow-api',
      };
      return values[key];
    }),
  };

  it('issues a verifiable HS256 refresh token with its row identifiers', () => {
    const service = new RefreshTokenService(config as never);
    const issued = service.issue('user-id', 'family-id');
    const claims = service.verify(issued.token);

    expect(claims).toMatchObject({
      sub: 'user-id',
      jti: issued.id,
      fam: 'family-id',
      iss: 'taskflow',
      aud: 'taskflow-api',
    });
    expect(issued.expiresAt.getTime()).toBe(claims.exp * 1000);
    expect(service.hash(issued.token)).toHaveLength(64);
    expect(service.matches(issued.token, service.hash(issued.token))).toBe(
      true,
    );
  });

  it('rejects a token signed with another secret', () => {
    const service = new RefreshTokenService(config as never);
    const issued = service.issue('user-id');
    const otherConfig = {
      getOrThrow: (key: string) =>
        key === 'JWT_REFRESH_SECRET'
          ? 'different-refresh-secret-that-is-long-enough'
          : config.getOrThrow(key),
    };
    const verifier = new RefreshTokenService(otherConfig as never);

    expect(() => verifier.verify(issued.token)).toThrow(
      UnauthenticatedException,
    );
  });

  it('rejects tampering and never accepts an access-token algorithm', () => {
    const service = new RefreshTokenService(config as never);
    const issued = service.issue('user-id');
    const [header, payload, signature] = issued.token.split('.');
    const tampered = `${header}.${payload}x.${signature}`;

    expect(() => service.verify(tampered)).toThrow(UnauthenticatedException);

    const noneHeader = Buffer.from(
      JSON.stringify({ alg: 'none', typ: 'JWT' }),
    ).toString('base64url');
    const invalidAlgorithm = `${noneHeader}.${payload}.${signature}`;
    expect(() => service.verify(invalidAlgorithm)).toThrow(
      UnauthenticatedException,
    );
  });
});
