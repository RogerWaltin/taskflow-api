import { UnauthenticatedException } from '../common/errors/app.exception.js';
import { RequestContextService } from '../common/observability/request-context.js';
import {
  asPinoLogger,
  createFakePinoLogger,
} from '../../test/support/fake-pino-logger.js';
import { DataSource } from 'typeorm';
import { describe, expect, it, vi } from 'vitest';

import { UserRole } from '../users/user-role.enum.js';
import { AuthService } from './auth.service.js';
import { AccessTokenService } from './access-token.service.js';
import { PasswordHasher } from './password-hasher.service.js';
import { RefreshTokenService } from './refresh-token.service.js';

describe('AuthService.getCurrentUser', () => {
  const identity = {
    sub: '22222222-2222-4222-8222-222222222222',
    org: '11111111-1111-4111-8111-111111111111',
    role: UserRole.ADMIN,
    iss: 'taskflow',
    aud: 'taskflow-api',
    iat: 100,
    exp: 200,
    jti: 'token-id',
  };

  it('loads the active user in the token organization and maps safe fields', async () => {
    const user = {
      id: identity.sub,
      organizationId: identity.org,
      email: 'roger@example.com',
      name: 'Roger',
      role: UserRole.ADMIN,
      createdAt: new Date('2026-12-16T10:00:00.000Z'),
    };
    const findOneBy = vi.fn().mockResolvedValue(user);
    const service = new AuthService(
      {
        getRepository: vi.fn().mockReturnValue({ findOneBy }),
      } as unknown as DataSource,
      {} as PasswordHasher,
      {} as AccessTokenService,
      {} as RefreshTokenService,
      new RequestContextService(),
      asPinoLogger(createFakePinoLogger()),
    );

    await expect(service.getCurrentUser(identity)).resolves.toEqual({
      id: user.id,
      organizationId: user.organizationId,
      email: user.email,
      name: user.name,
      role: user.role,
      createdAt: '2026-12-16T10:00:00.000Z',
    });
    expect(findOneBy).toHaveBeenCalledWith({
      id: identity.sub,
      organizationId: identity.org,
      isActive: true,
    });
  });

  it('rejects an inactive or missing account', async () => {
    const findOneBy = vi.fn().mockResolvedValue(null);
    const service = new AuthService(
      {
        getRepository: vi.fn().mockReturnValue({ findOneBy }),
      } as unknown as DataSource,
      {} as PasswordHasher,
      {} as AccessTokenService,
      {} as RefreshTokenService,
      new RequestContextService(),
      asPinoLogger(createFakePinoLogger()),
    );
    await expect(service.getCurrentUser(identity)).rejects.toBeInstanceOf(
      UnauthenticatedException,
    );
  });
});
